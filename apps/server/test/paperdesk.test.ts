import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { floorTime, paperMoney, type Candle, type PaperAct, type PaperReply, type Script } from '@om/shared';
import type { Job, Runner } from '../src/alerts/script.ts';
import { Store } from '../src/db/store.ts';
import { Market } from '../src/market/market.ts';
import { PaperStore } from '../src/paper/book.ts';
import { PaperDesk, type Said } from '../src/paper/desk.ts';
import type { Follow } from '../../web/src/pine/follow.ts';
import { Fake } from './fake.ts';

const MIN = 60_000, S = 'hl:BTC', wait = () => new Promise(r => setTimeout(r, 20));
class FakeRunner implements Runner { jobs: Job[] = []; drops = 0; answer: (j: Job) => Follow | Error = j => flat(j); async run(_k: string, j: Job) { this.jobs.push(j); const a = this.answer(j); if (a instanceof Error) throw a; return { signals: [], lines: {}, follow: a }; } drop() { this.drops++; } stop() {} }
const flat = (j: Job, more: Partial<Follow> = {}): Follow => ({ time: j.bars.at(-1)!.time, close: j.bars.at(-1)!.close, from: j.bars[0]!.time, bars: j.bars.length, equity: 1000, lots: [], entries: [], exits: [], guards: [], slow: [], most: 1, done: [], missing: [], ...more });
const script: Script = { id: 'sc', source: '//@version=6\nstrategy("我的策略")\nstrategy.entry("L", strategy.long)', on: true, hidden: false, inputs: {} };
let fake: Fake, book: PaperStore, market: Market, runner: FakeRunner, desk: PaperDesk, now: number, t0: number, said: Said[], n = 0; const all: PaperDesk[] = [];
const open = async () => { desk = new PaperDesk({ store: book, market, runner, scripts: () => [script], now: () => now, tell: s => said.push(s) }); all.push(desk); await desk.start(); desk.ensure(); };
beforeEach(async () => { vi.spyOn(console, 'warn').mockImplementation(() => {}); now = (Math.floor(Date.now() / MIN / 50) - 1) * 50 * MIN + 25 * MIN + 10_000; t0 = floorTime('1m', now); said = []; fake = new Fake(); fake.now = now; fake.start0 = now - 864e5 * 5; market = new Market(new Store(':memory:'), [fake], () => now); runner = new FakeRunner(); market.start(); await market.instruments(); book = new PaperStore(':memory:', undefined); await open(); });
afterEach(() => { for (const d of all.splice(0)) d.stop(); market.stop(); vi.restoreAllMocks(); });
const send = (act: Partial<PaperAct> & { do: PaperAct['do'] }, o: { id?: string; at?: number } = {}): Promise<PaperReply> => desk.handle({ id: o.id ?? `request-${++n}`, at: o.at ?? now, act: { account: hand().id, symbol: S, side: 1, type: 'market', qty: 10, ...act } as PaperAct });
const hand = () => desk.accounts.find(a => !a.run)!, bot = () => desk.accounts.find(a => a.run)!;
/** 假行情这一分钟是 125 开、126 收 */
const P = 126, tick = (close: number, m = 0, more: Partial<Candle> = {}) => { now = Math.max(now, t0 + m * MIN + 10_000); fake.now = now; fake.bars.get('1m')!({ time: t0 + m * MIN, open: m ? close : 125, high: Math.max(close, m ? close : 127), low: Math.min(close, m ? close : 123), close, volume: 1, ...more }); };

describe('手动下单', () => {
  it('市价单按现在的成交价加滑点，写进账本，重开还在', async () => {
    expect(await send({ do: 'order' })).toMatchObject({ ok: true }); expect(hand().positions[0]).toMatchObject({ qty: 10, price: P * 1.0002 }); expect(book.fills(hand().id, 9)).toHaveLength(1); const before = JSON.stringify(book.accounts()); const again = new PaperDesk({ store: book, market, runner, scripts: () => [], now: () => now }); expect(JSON.stringify(again.accounts)).toBe(before);
  });
  it('同一个编号再来几次，包括同时来，都只买一份', async () => {
    const r = { id: 'same-same', at: now }, act = { do: 'order' } as const; const got = await Promise.all([send(act, r), send(act, r), send(act, r)]); got.push(await send(act, r), await send({ do: 'order', qty: 99 }, r)); expect(new Set(got.map(g => JSON.stringify(g))).size).toBe(1); expect(hand().positions[0]!.qty).toBe(10); expect(hand().count).toBe(1);
  });
  it('过期的、差太多的不成交；平仓隔久了要再确认；撤单不过期', async () => {
    expect(await send({ do: 'order' }, { at: now - 61_000 })).toMatchObject({ ok: false, text: expect.stringContaining('过期') }); expect(await send({ do: 'order', seen: 120 })).toMatchObject({ ok: false, text: expect.stringContaining('差了') }); await send({ do: 'order' }); const pos = hand().positions[0]!.id;
    expect(await send({ do: 'close', pos }, { at: now - 11 * MIN })).toMatchObject({ ok: false, again: true }); expect(await send({ do: 'close', pos }, { at: now - 9 * MIN })).toMatchObject({ ok: true }); await send({ do: 'order', type: 'limit', price: 100 }); expect(await send({ do: 'cancel', order: hand().orders[0]!.id }, { at: now - 864e5 })).toMatchObject({ ok: true });
  });
  it('止损按行情触发并通知；下单以前这一分钟到过的低点不算', async () => {
    await send({ do: 'order', stop: 124 }); tick(126); expect(hand().positions).toHaveLength(1); tick(125.5); expect(hand().positions).toHaveLength(1); tick(123.5); expect(hand().positions).toEqual([]); expect(book.fills(hand().id, 1)[0]).toMatchObject({ why: 'stop', price: 123.5 * 0.9998 }); expect(said[0]!.title).toContain('模拟'); expect(said[0]!.title).toContain('止损');
  });
  it('价格一下跳得离谱，要等下一笔确认', async () => {
    await send({ do: 'order', stop: 110 }); tick(60, 1); expect(hand().positions).toHaveLength(1); tick(126, 1, { low: 60 }); expect(hand().positions).toHaveLength(1); tick(60, 2); expect(hand().positions).toHaveLength(1); tick(61, 2); expect(hand().positions).toEqual([]); expect(book.fills(hand().id, 1)[0]!.price).toBeCloseTo(61 * 0.9998, 6);
  });
  it('写账本失败时，账户保持原样，不说成交了', async () => { vi.spyOn(console, 'error').mockImplementation(() => {}); const w = vi.spyOn(book, 'write').mockImplementation(() => { throw new Error('硬盘满了'); }); expect(await send({ do: 'order' })).toMatchObject({ ok: false, text: '硬盘满了' }); expect(hand().positions).toEqual([]); w.mockRestore(); expect(await send({ do: 'order' })).toMatchObject({ ok: true }); });
  it('止损碰到了却没记上账：说一声，位置不往前走，下一笔再来', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {}); await send({ do: 'order', stop: 110 }); const w = vi.spyOn(book, 'write').mockImplementation(() => { throw new Error('硬盘满了'); }); tick(109); tick(109.5); expect(hand().positions).toHaveLength(1); expect(said.filter(s => s.title.includes('没有记上'))).toHaveLength(1); w.mockRestore(); tick(126, 0, { low: 109 }); expect(hand().positions).toEqual([]); expect(book.fills(hand().id, 1)[0]!.why).toBe('stop');
  });
  it('重置以后是新编号，以前的指令进不来', async () => { const old = hand().id; await send({ do: 'order' }); expect(await send({ do: 'reset', start: 5000, fee: 0, slip: 0 })).toMatchObject({ ok: true }); expect(hand().id).not.toBe(old); expect(hand()).toMatchObject({ balance: 5000, positions: [] }); expect(await send({ do: 'order', account: old })).toMatchObject({ ok: false }); expect(desk.accounts).toHaveLength(1); });
  it('看报价：同时问只取一次，时钟往回调也照样更新，卡住的过十秒另问', async () => {
    let at = 1000; const clock = vi.spyOn(performance, 'now').mockImplementation(() => at), page = vi.spyOn(market, 'page'), n = () => page.mock.calls.length; const [a, b] = await Promise.all([desk.quote('hl:BTC'), desk.quote('hl:BTC')]); expect(a).toBe(b); expect(a).toMatchObject({ price: P }); expect(n()).toBe(1); vi.spyOn(Date, 'now').mockReturnValue(0); at += 1300; await desk.quote('hl:BTC'); expect(n()).toBe(2);
    at += 1300; page.mockReturnValue(new Promise(() => {})); void desk.quote('hl:BTC'); at += 5000; void desk.quote('hl:BTC'); expect(n()).toBe(3); at += 6000; void desk.quote('hl:BTC'); expect(n()).toBe(4); clock.mockRestore(); vi.restoreAllMocks();
  });
  it('不能做的品种说得出为什么', async () => { expect(await send({ do: 'order', symbol: 'gate:X' })).toMatchObject({ ok: false }); });
});
describe('停机以后补算', () => {
  const sleep = async (ms: number, change?: (t: number) => Candle) => { desk.stop(); all.splice(all.indexOf(desk), 1); now += ms; fake.now = now; if (change) { const was = fake.getCandles.bind(fake); fake.getCandles = async (s, i, r, o) => { const step = { '1m': MIN, '1h': 60 * MIN }[i as string]; if (!step) return was(s, i, r, o); const out: Candle[] = []; for (let t = floorTime(i, r[0]); t < r[1] && t <= now; t += step) { const list = Array.from({ length: step / MIN }, (_, k) => change(t + k * MIN)); out.push({ time: t, open: list[0]!.open, close: list.at(-1)!.close, high: Math.max(...list.map(c => c.high)), low: Math.min(...list.map(c => c.low)), volume: 1 }); } return out; }; } };
  const same = (t: number, v: number): Candle => ({ time: t, open: v, high: v, low: v, close: v, volume: 1 });
  let keep: PaperStore; beforeEach(() => { keep = book; vi.spyOn(keep, 'close').mockImplementation(() => {}); });
  it('关着的时候碰过止损，按那时的价平掉，标成补算', async () => { await send({ do: 'order', stop: 110 }); const hit = t0 + 30 * MIN; await sleep(90 * MIN, t => same(t, t === hit ? 109 : P)); await open(); expect(hand().positions).toEqual([]); expect(book.fills(hand().id, 1)[0]).toMatchObject({ why: 'stop', how: 'late', at: hit + MIN }); });
  it('关了好几天，只取碰到价的那一小时的分钟线，结果一样', async () => { await send({ do: 'order', stop: 110, take: 140 }); const hit = floorTime('1h', t0) + 50 * 60 * MIN + 10 * MIN; await sleep(4 * 864e5, t => same(t, t === hit ? 150 : t === hit + 5 * MIN ? 100 : P)); fake.calls = []; await open(); expect(book.fills(hand().id, 1)[0]).toMatchObject({ why: 'take', how: 'late', price: 150 }); });
  it('没有分钟线的那一段，按不利的算并写明', async () => { await send({ do: 'order', stop: 110, take: 140 }); const hit = floorTime('1h', t0) + 50 * 60 * MIN + 10 * MIN; await sleep(4 * 864e5, t => same(t, t === hit ? 150 : t === hit + 5 * MIN ? 100 : P)); const page = market.page.bind(market); vi.spyOn(market, 'page').mockImplementation((s, i, to, l, o) => to !== undefined && i === '1m' ? Promise.resolve({ candles: [], hasMore: false }) : page(s, i, to, l, o)); await open(); expect(book.fills(hand().id, 1)[0]).toMatchObject({ why: 'stop', how: 'guess' }); });
  it('醒来还没补完就下的单，不会被下单以前的低点打掉', async () => {
    await send({ do: 'order', type: 'limit', price: 50, qty: 1 }); const hole = t0 + 30 * MIN; await sleep(90 * MIN, t => same(t, t === hole ? 90 : P)); await open(); let go = () => {}; const since = market.since.bind(market); vi.spyOn(market, 'since').mockImplementation(async (...a) => { await new Promise<void>(r => { go = r; }); return since(...a); });
    now += 60 * MIN; fake.now = now; const dip = now - 30 * MIN, was = fake.getCandles.bind(fake); fake.getCandles = async (s, i, r, o) => (await was(s, i, r, o)).map(c => i === '1m' && c.time === floorTime('1m', dip) ? { ...c, low: 90, close: 90 } : c); fake.resync.forEach(f => f()); await wait();
    expect(await send({ do: 'order', stop: 110 })).toMatchObject({ ok: true }); expect(await send({ do: 'order', type: 'limit', price: 100 })).toMatchObject({ ok: true }); go(); await wait(); await wait(); expect(hand().positions).toHaveLength(1); expect(hand().orders).toHaveLength(2);
  });
  it('关机以后的第一段分钟线没取到，整段重来，不会悄悄略过', async () => {
    await send({ do: 'order', stop: 110 }); await sleep(8 * 60 * MIN, t => same(t, P)); const page = market.page.bind(market); vi.spyOn(market, 'page').mockImplementation((s, i, to, l, o) => to !== undefined && i === '1m' ? Promise.reject(new Error('超时')) : page(s, i, to, l, o)); const seen = JSON.stringify([...keep.marks()]); await open(); desk.stop(); all.splice(all.indexOf(desk), 1); expect(JSON.stringify([...keep.marks()])).toBe(seen);
    vi.mocked(market.page).mockImplementation((s, i, to, l, o) => to !== undefined && i === '1m' ? Promise.resolve({ candles: [], hasMore: false }) : page(s, i, to, l, o)); await open(); expect(said.at(-1)!.title).toContain('没查到'); expect(hand().positions).toHaveLength(1);
  });
  it('取不到行情时不乱动，账户还在', async () => { await send({ do: 'order', stop: 110 }); await sleep(90 * MIN); fake.fail = true; await open(); expect(hand().positions).toHaveLength(1); });
});
describe('策略', () => {
  const start = async (more: object = {}) => send({ do: 'run', script: 'sc', interval: '5m', start: 10_000, fee: 0, slip: 0, ...more } as never);
  const next = async (k: number) => { now = floorTime('5m', t0) + k * 5 * MIN + 2500; fake.now = now; fake.bars.get('1m')?.(Fake.bar(floorTime('1m', now))); await wait(); desk.tick(); await wait(); };
  it('收盘后算一次，按现价开仓；停止后全平，进程用完就关', async () => {
    expect(await start()).toMatchObject({ ok: true }); expect(bot().run).toMatchObject({ name: '我的策略', state: 'on' }); const jobs = runner.jobs.length; expect(runner.drops).toBeGreaterThan(0); desk.tick(); await wait(); expect(runner.jobs).toHaveLength(jobs); runner.answer = j => flat(j, { entries: [{ id: 'L', side: 1, qty: 5, type: 'market' }] }); await next(1); expect(runner.jobs).toHaveLength(jobs + 1); expect(bot().positions).toHaveLength(1); expect(bot().run!.links[0]).toMatchObject({ lot: 'L', early: true });
    desk.tick(); await wait(); expect(runner.jobs).toHaveLength(jobs + 1); expect(await send({ do: 'end', account: bot().id })).toMatchObject({ ok: true }); expect(bot()).toMatchObject({ positions: [], run: { state: 'halted', ended: true } }); await next(2); expect(runner.jobs).toHaveLength(jobs + 1);
  });
  it('脚本算不出来，试几次后停下来并通知，持仓的止损还在看', async () => { await start(); runner.answer = j => flat(j, { entries: [{ id: 'L', side: 1, qty: 5, type: 'market' }], guards: [{ from: 'L', stop: 50 }] }); await next(1); runner.answer = () => new Error('脚本坏了'); await next(2); expect(bot().run!.state).toBe('on'); for (let i = 0; i < 3; i++) { now += 41_000; fake.now = now; desk.tick(); await wait(); } expect(bot().run).toMatchObject({ state: 'halted', why: '脚本坏了' }); expect(said.at(-1)!.title).toContain('策略停了'); expect(bot().positions[0]!.stop).toBe(50); });
  it('空仓时出错停了，点继续以后真的接着算；算到一半暂停又继续，同一根只做一次', async () => {
    await start(); runner.answer = () => new Error('脚本坏了'); await next(1); for (let i = 0; i < 3; i++) { now += 41_000; fake.now = now; desk.tick(); await wait(); } expect(bot().run!.state).toBe('halted'); runner.answer = j => flat(j); expect(await send({ do: 'resume', account: bot().id })).toMatchObject({ ok: true }); await wait(); const n = runner.jobs.length; await next(3); expect(runner.jobs).toHaveLength(n + 1);
    const waits: (() => void)[] = []; vi.spyOn(runner, 'run').mockImplementation(async (_k, j) => { await new Promise<void>(r => waits.push(r)); return { signals: [], lines: {}, follow: flat(j, { entries: [{ id: 'L', side: 1, qty: 5, type: 'market' }] }) }; }); await next(4); await send({ do: 'pause', account: bot().id }); await send({ do: 'resume', account: bot().id }); await wait(); desk.tick(); await wait(); expect(waits).toHaveLength(2); for (const go of waits) { go(); await wait(); } expect(book.fills(bot().id, 9)).toHaveLength(1);
  });
  it('缺行情时不动，不会拿半截结果买卖', async () => { await start(); runner.answer = j => flat(j, { missing: ['没有 X 的行情'], entries: [{ id: 'L', side: 1, qty: 5, type: 'market' }] }); await next(1); expect(bot().positions).toEqual([]); expect(bot().run!.state).toBe('on'); });
  it('最多两个；指标不能跟；策略账户不能手动下单', async () => { await start(); await start(); expect(await start()).toMatchObject({ ok: false, text: expect.stringContaining('最多') }); expect(await send({ do: 'order', account: bot().id })).toMatchObject({ ok: false }); script.source = 'indicator("x")'; expect(await start()).toMatchObject({ ok: false }); script.source = '//@version=6\nstrategy("我的策略")\nstrategy.entry("L", strategy.long)'; });
  it('开始时策略已经有持仓，这一笔不跟', async () => { runner.answer = j => flat(j, { trade: 5, lots: [{ key: 'L@5', id: 'L', side: 1, size: 1, price: 1, time: 5 }] }); expect((await start()).text).toContain('从下一笔'); await next(1); expect(bot().positions).toEqual([]); });
  it('跟单用的脚本和参数是开始时的那份', async () => { await start(); const source = script.source; script.source = 'strategy("改过")'; await next(1); expect(runner.jobs.at(-1)!.source).toBe(source); script.source = source; });
});
it('权益随行情变，不写账本', async () => { await send({ do: 'order' }); const w = vi.spyOn(book, 'write'); tick(130); expect(paperMoney(hand()).equity).toBeGreaterThan(10_030); expect(w).not.toHaveBeenCalled(); });
describe('多个账户、委托记录和每日限额', () => {
  const open = (name: string, id?: string) => send({ do: 'open', name, start: 5000, fee: 0, slip: 0 } as never, id ? { id } : {}), by = (name: string) => desk.accounts.find(a => a.name === name)!, past = (id = hand().id) => desk.past(id, 99), v: object = { v: 2 };
  it('新建、改名、收起来；点两次只建一个；最多 5 个，至少留一个', async () => {
    await Promise.all([open('练习二', 'open-once'), open('练习二', 'open-once')]); await open('练习二', 'open-once'); expect(desk.accounts.map(a => a.name)).toEqual(['手动账户', '练习二']); expect(by('练习二').id).toBe('open-once'); expect(await open('练习二')).toMatchObject({ ok: false, text: expect.stringContaining('已经有') }); for (const n of ['三', '四', '五']) expect(await open(n)).toMatchObject({ ok: true }); expect(await open('六')).toMatchObject({ ok: false, text: expect.stringContaining('最多 5 个') });
    expect(await send({ do: 'rename', account: by('三').id, name: '四' } as never)).toMatchObject({ ok: false }); expect(await send({ do: 'rename', account: by('三').id, name: '短线' } as never)).toMatchObject({ ok: true }); await send({ do: 'order', account: by('短线').id, ...v }); expect(await send({ do: 'away', account: by('短线').id })).toMatchObject({ ok: false, text: expect.stringContaining('持仓') });
    for (const n of ['四', '五', '练习二']) expect(await send({ do: 'away', account: by(n).id })).toMatchObject({ ok: true }); expect(desk.accounts.map(a => a.name)).toEqual(['手动账户', '短线']); expect(desk.away().map(a => a.name).sort()).toEqual(['五', '四', '练习二']); await send({ do: 'close', account: by('短线').id, pos: by('短线').positions[0]!.id }); await send({ do: 'away', account: by('短线').id }); expect(await send({ do: 'away' })).toMatchObject({ ok: false, text: expect.stringContaining('至少留一个') });
  });
  it('旧手机碰到两个账户：开仓不收，平仓、撤单照常', async () => { await send({ do: 'order' }); await send({ do: 'order', type: 'limit', price: 100 }); await open('练习二'); expect(await send({ do: 'order' })).toMatchObject({ ok: false, text: expect.stringContaining('先更新') }); expect(await send({ do: 'cancel', order: hand().orders[0]!.id })).toMatchObject({ ok: true }); expect(await send({ do: 'close', pos: hand().positions[0]!.id })).toMatchObject({ ok: true }); expect(await send({ do: 'order', ...v })).toMatchObject({ ok: true }); });
  it('成交、撤掉、被拒、过期、止损都有一条，时间和编号都在', async () => {
    await send({ do: 'order', stop: 124 }); await send({ do: 'order', type: 'limit', price: 100, qty: 1 }); await send({ do: 'cancel', order: hand().orders[0]!.id }); await send({ do: 'order', qty: 0.001, type: 'limit', price: 1 }); await send({ do: 'order' }, { at: now - 61_000 }); await send({ do: 'order', type: 'stop', price: 130, qty: 2 }); tick(131); tick(123);
    expect(past().map(p => [p.type, p.state]).reverse()).toEqual([['market', 'done'], ['limit', 'cancel'], ['limit', 'no'], ['market', 'late'], ['stop', 'done'], ['loss', 'done']]); for (const p of past()) { expect(p.at).toBeGreaterThan(0); expect(p.end).toBeGreaterThanOrEqual(p.at - 61_000); } const nos = past().map(p => p.no); expect(new Set(nos).size).toBe(nos.length); expect(desk.logs(hand().id, 99).length).toBeGreaterThanOrEqual(8);
    expect(desk.trades().trades).toMatchObject([{ symbol: S, side: 1, qty: 12, why: 'stop' }]); expect(desk.trades().names).toEqual({ [hand().id]: '手动账户' });
  });
  it('重置以后还能翻看以前的，交易归在同一个账户下；限额和今天用掉的带过去', async () => {
    await send({ do: 'limits', limits: { deals: 2 } } as never); await send({ do: 'order' }); await send({ do: 'order', type: 'limit', price: 100 }); await send({ do: 'close', pos: hand().positions[0]!.id }); const old = hand().id; await send({ do: 'reset', start: 800, fee: 0, slip: 0 }); expect(hand()).toMatchObject({ root: old, limits: { deals: 2 }, day: { deals: 1 } }); expect(past(old)[0]).toMatchObject({ state: 'cancel', why: '账户重置了' });
    await send({ do: 'order', qty: 1 }); expect(hand().day!.locked).toBe('deals'); expect(await send({ do: 'order', qty: 1 })).toMatchObject({ ok: false, text: expect.stringContaining('最多开 2 笔') }); expect(said.some(s => s.title.includes('不能再开新仓'))).toBe(true); expect(desk.trades().trades[0]).toMatchObject({ root: old, account: old }); expect(await send({ do: 'limits', limits: { deals: 3 } } as never)).toMatchObject({ ok: true, text: '限额改好了' }); expect(await send({ do: 'order', qty: 1 })).toMatchObject({ ok: true });
  });
  it('到了第二天自动解开；重开软件记得今天最糟的时候', async () => {
    await send({ do: 'limits', limits: { loss: 20 } } as never); await send({ do: 'order' }); tick(124.5); tick(126); const lost = hand().day!.lost; expect(lost).toBeGreaterThan(14); vi.spyOn(book, 'close').mockImplementation(() => {}); desk.stop(); all.splice(0); await new Promise<void>(r => { r(); }); desk = new PaperDesk({ store: book, market, runner, scripts: () => [], now: () => now }); all.push(desk); expect(hand().day!.lost).toBe(lost); await desk.start(); tick(123.9); expect(hand().day!.locked).toBe('loss'); now += 864e5; fake.now = now; desk.tick(); await wait(); expect(hand().day).toMatchObject({ lost: 0 }); expect(hand().day!.locked).toBeUndefined();
  });
});
