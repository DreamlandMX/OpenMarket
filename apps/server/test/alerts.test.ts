import { inHours } from '@om/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AlertInput, Candle } from '@om/shared';
import { floorTime } from '@om/shared';
import { buildApp } from '../src/app.ts';
import { desktop, type Note } from '../src/alerts/notify.ts';
import { loud, player, speaker, voice, wave } from '../src/alerts/sound.ts';
import { ScriptRunner, type Job, type Runner } from '../src/alerts/script.ts';
import { Alerts } from '../src/alerts/watch.ts';
import { Store } from '../src/db/store.ts';
import { Market } from '../src/market/market.ts';
import type { Signal } from '../../web/src/pine/result.ts';
import { Fake } from './fake.ts';

const MIN = 60_000;
const settle = () => new Promise(r => setTimeout(r, 30));
class FakeRunner implements Runner {
  jobs: Job[] = []; dropped: string[] = []; answer: (j: Job) => Signal[] = () => []; lines: (j: Job) => Record<string, number[]> = () => ({});
  async run(_k: string, j: Job) { this.jobs.push(j); return { signals: this.answer(j), lines: this.lines(j) }; }
  drop(k: string) { this.dropped.push(k); } stop() {}
}
const played: string[] = [];
let fake: Fake, store: Store, market: Market, runner: FakeRunner, alerts: Alerts, notes: Note[], now: number, t0: number;
const make = async () => { alerts = new Alerts(store, market, async n => { notes.push(n); return ''; }, runner, () => now, Object.assign(async (t: string, s: number) => { played.push(`${t} ${s}`); return ''; }, { stop() { played.push('停'); } })); await alerts.start(); };
beforeEach(async () => {
  // 假行情每 50 分钟一个来回，固定在上涨的一半，结果不随运行时间变
  now = (Math.floor(Date.now() / MIN / 50) - 1) * 50 * MIN + 25 * MIN + 10_000; t0 = floorTime('1m', now); notes = [];
  fake = new Fake(); fake.now = now; fake.start0 = now - 86400_000 * 5; store = new Store(':memory:'); market = new Market(store, [fake], () => now); runner = new FakeRunner();
  market.start(); await market.instruments(); await make();
});
afterEach(() => { alerts.stop(); market.stop(); });

const price = (o: Partial<AlertInput> = {}): AlertInput => ({ id: 'p', symbol: 'hl:BTC', interval: '1m', rule: { kind: 'price', cross: 'up', value: 1000 }, when: 'once', note: '', sound: true, on: true, ...o });
const bar = (n: number, close: number, more: Partial<Candle> = {}): Candle => ({ time: t0 + n * MIN, open: close, high: close, low: close, close, volume: 1, ...more });
const push = (c: Candle) => fake.bars.get('1m')?.(c);
/** 走到第 n 根刚开始后几秒，让前一根收盘 */
const go = (n: number) => { now = t0 + n * MIN + 5000; alerts.tick(); };
const add = async (a: AlertInput) => { expect(alerts.put(a)).toBe(''); await settle(); };
const events = () => alerts.state().events;

describe('后台提醒', () => {
  it('价格上穿一次就停，写进历史，通知一次', async () => {
    await add(price({ note: '注意' })); push(bar(0, 900)); push(bar(0, 1001)); push(bar(0, 900)); push(bar(0, 1002));
    expect(events()).toHaveLength(1); expect(events()[0]).toMatchObject({ symbol: 'hl:BTC', price: 1001, title: 'BTC 1m 价格 上穿 1,000', text: '注意' });
    expect(alerts.state().alerts[0]).toMatchObject({ on: false, bar: t0 }); expect(notes).toHaveLength(1); expect(fake.bars.size).toBe(0);
  });
  it('触发时也交给外部通知，说明这条勾没勾；安静时段不交', async () => {
    const sent: [string, string | undefined, boolean][] = []; alerts.away = (n, forced) => { sent.push([n.title, n.price, forced]); };
    await add(price()); await add(price({ id: 'q', away: true, name: '乙' })); push(bar(0, 900)); push(bar(0, 1001)); expect(sent.map(s => s[2]).sort()).toEqual([false, true]); expect(sent[0]![1]).toMatch(/^1001/);
    await alerts.announce('标题', '内容'); expect(notes.at(-1)).toMatchObject({ title: '标题', text: '内容' }); expect(sent).toHaveLength(2);
  });
  it('建的时候已经在另一边不算，盘中冲高又回落算', async () => {
    await add(price({ rule: { kind: 'price', cross: 'up', value: 50 } })); push(bar(0, 120)); push(bar(0, 130)); expect(events()).toHaveLength(0);
    await add(price({ id: 'q' })); push(bar(0, 130)); push(bar(0, 140, { high: 1005 })); expect(events()).toHaveLength(1);
  });
  it('每根最多一次，下一根还能再触发', async () => {
    await add(price({ when: 'bar' })); push(bar(0, 900)); push(bar(0, 1001)); push(bar(0, 900)); push(bar(0, 1001)); expect(events()).toHaveLength(1);
    push(bar(1, 900)); push(bar(1, 1001)); expect(events()).toHaveLength(2); expect(alerts.state().alerts[0]!.on).toBe(true);
  });
  it('每分钟最多一次，过了一分钟同一根里还能再触发', async () => {
    await add(price({ when: 'minute' })); const cross = () => { push(bar(0, 900)); push(bar(0, 1001)); };
    cross(); cross(); now += 59_000; cross(); expect(events()).toHaveLength(1); now += 1000; push(bar(0, 1002)); expect(events()).toHaveLength(1); cross(); expect(events()).toHaveLength(2); expect(alerts.state().alerts[0]!.on).toBe(true);
  });
  it('大于、小于和通道只看现在，已经满足就马上提醒；进入通道要真的进去', async () => {
    await add(price({ rule: { kind: 'price', cross: 'above', value: 1000 } })); push(bar(0, 900)); alerts.tick(); expect(events()).toHaveLength(0); push(bar(0, 1001)); alerts.tick(); expect(events()).toHaveLength(1);
    await add(price({ id: 'q', rule: { kind: 'price', cross: 'inside', value: 1100, low: 1000 } })); push(bar(0, 1002)); alerts.tick(); expect(events()[0]!.title).toBe('BTC 1m 价格 在通道内 1,000 到 1,100');
    await add(price({ id: 'e', rule: { kind: 'price', cross: 'enter', value: 3000, low: 2000 } })); push(bar(0, 1500)); alerts.tick(); push(bar(1, 1600)); alerts.tick(); expect(events()).toHaveLength(2); push(bar(1, 2500)); alerts.tick(); expect(events()).toHaveLength(3);
  });
  it('几根内涨了多少；收盘时才判断的也行', async () => {
    await add(price({ when: 'close', rule: { kind: 'price', cross: 'riseP', value: 10, bars: 2 } })); for (const [i, p] of [1000, 1000, 1000, 1050].entries()) { push(bar(i, p)); go(i); }
    // 前面从一百多跳上来的不算在内
    alerts.clearEvents(); push(bar(4, 1101)); go(4); expect(events()).toHaveLength(0); push(bar(5, 1101)); go(5); expect(events()).toHaveLength(1); push(bar(6, 1101)); go(6); expect(events()).toHaveLength(1); expect(events()[0]!.title).toContain('2 根 K 线内上涨 10%');
  });
  it('几个条件同时满足才提醒，有名称时条件写在下面，占位符换成当时的内容', async () => {
    const also = [{ kind: 'price' as const, cross: 'below' as const, value: 1100 }];
    await add(price({ when: 'bar', also, name: '突破', note: '{{ticker}} 到 {{close}} {{nope}}' })); push(bar(0, 900)); alerts.tick(); push(bar(1, 1200)); alerts.tick(); expect(events()).toHaveLength(0);
    push(bar(1, 1050)); alerts.tick(); push(bar(1, 1051)); alerts.tick(); expect(events()).toHaveLength(1); expect(events()[0]).toMatchObject({ title: 'BTC 1m 突破', text: 'BTC 到 1050 {{nope}}' });
    await add(price({ id: 'n', name: '只有名称', rule: { kind: 'price', cross: 'above', value: 1 }, also })); push(bar(1, 1052)); alerts.tick(); expect(events()[0]!.text).toBe('价格 大于 1，并且 价格 小于 1,100');
    alerts.stop(); await make(); expect(alerts.state().alerts.find(a => a.id === 'p')).toMatchObject({ also, name: '突破' });
  });
  it('收盘时才判断，中途穿过又回来不算', async () => {
    await add(price({ when: 'close' })); push(bar(0, 1005)); push(bar(0, 900)); push(bar(1, 900)); go(1); expect(events()).toHaveLength(0);
    push(bar(1, 1001)); expect(events()).toHaveLength(0); push(bar(2, 1001)); go(2); expect(events()).toHaveLength(1);
    push(bar(3, 1002)); go(3); expect(events()).toHaveLength(1);
  });
  it('到期自动停用；过期的不让保存', async () => {
    await add(price({ until: now + 1000 })); now += 2000; alerts.tick(); expect(alerts.state().alerts[0]!.on).toBe(false); expect(fake.bars.size).toBe(0);
    expect(alerts.put(price({ until: now - 1 }))).toContain('到期');
  });
  it('重启后接着看，同一根不重复', async () => {
    await add(price({ when: 'bar' })); push(bar(0, 900)); push(bar(0, 1001)); expect(events()).toHaveLength(1);
    alerts.stop(); await make(); await settle(); push(bar(0, 900)); push(bar(0, 1001)); expect(events()).toHaveLength(1);
    push(bar(1, 900)); push(bar(1, 1001)); expect(events()).toHaveLength(2);
  });
  it('断线恢复后不补报中间的穿越', async () => {
    await add(price({ when: 'close' })); push(bar(0, 900)); now = t0 + 5 * MIN + 5000; fake.now = now;
    fake.resync.forEach(f => f()); await settle(); push(bar(5, 1100)); alerts.tick(); expect(events()).toHaveLength(0);
  });
  it('指标：盘中穿过，刚建好时已经穿过的不算', async () => {
    const rule: AlertInput['rule'] = { kind: 'indicator', code: 'MA', params: [2, 3, 4], line: '$price', cross: 'down', value: 'a' };
    const line = (await import('@om/shared')).indicatorOf('MA')!; rule.params = line.params.map(p => Math.max(p.min, 2)); rule.value = line.lines[0]!.key;
    await add(price({ rule, when: 'bar' })); push(bar(0, 500)); alerts.tick(); expect(events()).toHaveLength(0);
    push(bar(0, 1)); alerts.tick(); expect(events()).toHaveLength(1); push(bar(0, 500)); alerts.tick(); push(bar(0, 1)); alerts.tick(); expect(events()).toHaveLength(1);
    await add(price({ id: 'late', rule, when: 'bar' })); push(bar(0, 2)); alerts.tick(); expect(events()).toHaveLength(1);
  });
  it('套着的指标：RSI 上穿、下穿它的均线，和手工算的时间一样，重启后接着算', async () => {
    const { compute, indicatorOf } = await import('@om/shared'), key = indicatorOf('MA')!.lines[0]!.key, rule = (cross: 'up' | 'down'): AlertInput['rule'] => ({ kind: 'indicator', code: 'MA', params: [5], line: '$source', cross, value: key, feed: { code: 'RSI', params: [14], line: 'v' } });
    const past = (await market.page('hl:BTC', '1m', undefined, 1000)).candles.filter(c => c.time < t0), all = [...past], closes = Array.from({ length: 40 }, (_, i) => 120 + 15 * Math.sin(i / 3));
    await add(price({ id: 'up', when: 'close', rule: rule('up') })); await add(price({ id: 'down', when: 'close', rule: rule('down') })); await add(price({ id: 'plain', when: 'close', rule: { ...rule('up'), line: key, cross: 'below', value: 100 } as AlertInput['rule'], also: [{ kind: 'indicator', code: 'MA', params: [5], line: key, cross: 'above', value: 100 }] }));
    for (const [i, c] of closes.entries()) { if (i === 20) { alerts.stop(); await make(); await settle(); } push(bar(i, c)); all.push(bar(i, c)); go(i + 1); }
    const rsi = compute(indicatorOf('RSI')!, all.map(({ time: timestamp, ...b }) => ({ ...b, timestamp })), [14]).map(r => r['v']!), avg = (i: number) => rsi.slice(i - 4, i + 1).reduce((x, y) => x + y) / 5, want = { up: [] as number[], down: [] as number[] };
    for (let i = past.length; i < all.length; i++) { if (rsi[i - 1]! < avg(i - 1) && rsi[i]! >= avg(i)) want.up.push(all[i]!.close); if (rsi[i - 1]! > avg(i - 1) && rsi[i]! <= avg(i)) want.down.push(all[i]!.close); }
    const got = (id: string) => events().filter(e => e.alert === id).map(e => e.price).reverse();
    expect(want.up.length + want.down.length).toBeGreaterThan(3); expect(got('up')).toEqual(want.up); expect(got('down')).toEqual(want.down); /* 同名同参数、来源不同的两个条件要分开算，才会都满足 */ expect(got('plain').length).toBeGreaterThan(30); expect(events().find(e => e.alert === 'up')!.title).toBe('BTC 1m RSI 14 上穿 MA 5');
  });
  it('脚本：收盘后按标题取当根信号，相同脚本只算一次，出错不影响别的', async () => {
    const rule = { kind: 'script' as const, name: 'S', source: 'indicator("S")', inputs: {}, signal: 'Buy' };
    runner.answer = j => { if (j.source.includes('bad')) throw new Error('坏了'); const time = j.bars.at(-1)!.time; return [{ kind: 'alertcondition', title: 'Buy', message: '{{ticker}} at {{close}} {{x}}', time }, { kind: 'alertcondition', title: 'Buy', message: 'old', time: time - MIN }, { kind: 'alert', title: '', message: 'dyn', time }]; };
    await add(price({ id: 'a', rule, when: 'close' })); await add(price({ id: 'b', rule: { ...rule, signal: '' }, when: 'close' })); await add(price({ id: 'c', rule: { ...rule, signal: 'Sell' }, when: 'close' })); await add(price({ id: 'd', rule: { ...rule, source: 'bad' }, when: 'close' }));
    expect(events()).toHaveLength(0); expect(alerts.state().alerts.find(a => a.id === 'd')!.error).toBe('坏了');
    runner.jobs = []; push(bar(0, 7)); push(bar(1, 8)); go(1); await settle();
    expect(runner.jobs.map(j => j.bars.at(-1)!.time)).toEqual([t0, t0]); expect(runner.jobs[0]!.bars.length).toBeGreaterThan(1500);
    expect(events().map(e => [e.alert, e.text]).sort()).toEqual([['a', 'BTC at 7 {{x}}'], ['b', 'dyn']]);
    alerts.remove('a'); alerts.remove('b'); alerts.remove('c'); expect(runner.dropped).toHaveLength(1);
  });
  it('策略信号：和脚本自己的提醒分开算，按买卖挑，只通知一次', async () => {
    const rule = { kind: 'script' as const, name: 'S', source: 'strategy("S")', inputs: {}, signal: '@any' };
    runner.answer = j => { const time = j.bars.at(-1)!.time; return j.orders ? [{ kind: 'order', title: 'buy', message: '开多 L，下一根开盘成交', time }, { kind: 'order', title: 'sell', message: '旧的', time: time - MIN }] : []; };
    for (const signal of ['@any', '@buy', '@sell', '']) await add(price({ id: `s${signal.slice(1)}`, rule: { ...rule, signal }, when: 'close' }));
    expect(events()).toHaveLength(0); runner.jobs = []; push(bar(0, 7)); push(bar(1, 8)); go(1); await settle(); expect(runner.jobs.map(j => !!j.orders).sort()).toEqual([false, true]); expect(runner.jobs.find(j => j.orders)!.bars.length).toBeGreaterThan(3500);
    expect(events().map(e => [e.alert, e.text]).sort()).toEqual([['sany', '开多 L，下一根开盘成交'], ['sbuy', '开多 L，下一根开盘成交']]); expect(events()[0]!.title).toContain('策略');
  });
  it('几个周期一起看：各看各的 K 线，满足后只通知一次，不满足过才再通知', async () => {
    const five = (n: number, close: number): Candle => ({ time: floorTime('5m', t0) + n * 5 * MIN, open: close, high: close, low: close, close, volume: 1 }), big = (c: Candle) => fake.bars.get('5m')?.(c);
    const both = { rule: { kind: 'price', cross: 'above', value: 500 }, also: [{ kind: 'price', cross: 'above', value: 500, every: '5m' }] } as const;
    await add(price({ id: 'm', when: 'close', rule: both.rule, also: [...both.also] })); expect([...fake.bars.keys()].sort()).toEqual(['1m', '5m']);
    // 分钟线够了，5 分钟线还没收完，不算
    big(five(0, 900)); push(bar(0, 900)); push(bar(1, 900)); go(1); expect(events()).toHaveLength(0);
    const end = (five(1, 0).time - t0) / MIN; for (let n = 2; n <= end; n++) { push(bar(n, 900)); if (n === end) big(five(1, 900)); go(n); } expect(events()).toHaveLength(1); expect(events()[0]!.title).toContain('BTC 1m 价格 大于 500，并且 5m 价格 大于 500');
    push(bar(end + 1, 900)); go(end + 1); push(bar(end + 2, 100)); go(end + 2); expect(events()).toHaveLength(1); expect(alerts.state().alerts[0]!.held).toBe(true);
    push(bar(end + 3, 900)); go(end + 3); expect(alerts.state().alerts[0]!.held).toBeUndefined(); push(bar(end + 4, 900)); go(end + 4); expect(events()).toHaveLength(2);
    alerts.remove('m'); expect(fake.bars.size).toBe(0);
  });
  it('几个周期一起看，盘中没收完的也算；大周期没取到先等着', async () => {
    const both: Partial<AlertInput> = { id: 'n', when: 'bar', rule: { kind: 'price', cross: 'above', value: 500 }, also: [{ kind: 'price', cross: 'above', value: 500, every: '5m' }] };
    await add(price(both)); push(bar(0, 900)); alerts.tick(); expect(events()).toHaveLength(0); fake.bars.get('5m')!({ time: floorTime('5m', t0), open: 900, high: 900, low: 900, close: 900, volume: 1 }); push(bar(0, 901)); alerts.tick(); expect(events()).toHaveLength(1);
    push(bar(1, 900)); go(1); expect(events()).toHaveLength(1); push(bar(1, 100)); alerts.tick(); expect(alerts.state().alerts[0]!.held).toBeUndefined(); push(bar(1, 900)); alerts.tick(); expect(events()).toHaveLength(2);
  });
  it('脚本画的线：收盘后按数值判断，套在它上面的指标也行，同一份只算一次', async () => {
    const own = { source: 'indicator("S")', inputs: { n: 1 } }, rule = { kind: 'plot' as const, name: 'S', ...own, line: 'A', cross: 'up' as const, value: 5, main: true, names: { A: 'S 甲', B: 'S 乙' } }, drawn = { ...own, plot: 'A', name: 'S 甲', main: true };
    // 甲就是收盘价，乙一直是 6
    runner.lines = j => ({ A: j.bars.map(b => b.close), B: j.bars.map(() => 6) });
    await add(price({ id: 'n', rule, when: 'bar' })); await add(price({ id: 'two', rule: { ...rule, value: 'B' }, when: 'close' })); await add(price({ id: 'ma', rule: { kind: 'indicator', code: 'MA', params: [2], line: '$source', cross: 'above', value: 'v', feed: drawn }, when: 'close' }));
    await add(price({ id: 'and', rule: { ...rule, cross: 'above' }, also: [{ kind: 'price', cross: 'above', value: 6.5 }], when: 'close' })); await add(price({ id: 'lost', rule: { ...rule, line: 'C', names: { C: 'S 丙' } }, when: 'close' }));
    expect(alerts.state().alerts.find(a => a.id === 'n')!.when).toBe('close'); expect(alerts.state().alerts.find(a => a.id === 'lost')!.error).toContain('没有这条线'); expect(events()).toHaveLength(0);
    push(bar(0, 4)); push(bar(1, 5.5)); go(1); await settle(); runner.jobs = []; push(bar(2, 7)); go(2); await settle();
    expect(runner.jobs).toHaveLength(1); expect(runner.jobs[0]!.lines.toSorted()).toEqual(['A', 'B', 'C']); expect(events().map(e => e.alert).sort()).toEqual(['ma', 'n']); expect(events().find(e => e.alert === 'ma')!.title).toContain('S 甲 大于');
    push(bar(3, 7)); go(3); await settle(); expect(events().map(e => e.alert).sort()).toEqual(['and', 'ma', 'ma', 'n', 'two']); expect(events().find(e => e.alert === 'two')!.title).toBe('BTC 1m S 甲 上穿 S 乙');
  });
  it('行情取不到时标出原因', async () => { fake.fail = true; await add(price({ symbol: 'hl:ETH' })); expect(alerts.state().alerts[0]!.error).toContain('断网'); });
  it('数量上限', () => {
    const rule = { kind: 'script' as const, name: 'S', source: 'x', inputs: {}, signal: '' };
    for (let i = 0; i < 10; i++) expect(alerts.put(price({ id: `s${i}`, rule: { ...rule, inputs: { i } } }))).toBe(''); expect(alerts.put(price({ id: 's10', rule }))).toContain('10');
    for (let i = 0; i < 90; i++) expect(alerts.put(price({ id: `p${i}`, on: false }))).toBe(''); expect(alerts.put(price({ id: 'more' }))).toContain('100');
  });
  it('历史只留 500 条', () => { for (let i = 0; i < 510; i++) store.addEvent({ alert: 'a', symbol: 'hl:BTC', interval: '1m', time: i, price: 1, title: '', text: '' }); expect(events()).toHaveLength(500); expect(events()[0]!.time).toBe(509); });
  it('接口：保存、删除、格式不对的拒绝', async () => {
    const app = await buildApp(market, store, undefined, alerts), headers = { host: '127.0.0.1:4310' };
    const put = (payload: unknown, id = 'p') => app.inject({ method: 'PUT', url: `/api/alerts/${id}`, headers, payload: payload as object });
    expect((await put(price())).statusCode).toBe(200); expect((await put(price({ symbol: 'hl:NOPE' }))).statusCode).toBe(404); expect((await put(price(), 'other')).statusCode).toBe(400); expect((await put({ ...price(), rule: {} })).statusCode).toBe(400);
    expect((await app.inject({ url: '/api/alerts', headers })).json().alerts).toHaveLength(1);
    expect((await app.inject({ method: 'DELETE', url: '/api/alerts/p', headers: { ...headers, origin: 'https://evil.example' } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'DELETE', url: '/api/alerts/p', headers })).statusCode).toBe(200); expect(alerts.state().alerts).toHaveLength(0); await app.close();
  });
  it('选了声音就放那个声音，不再叠加 Windows 的；关掉的不响', async () => {
    played.length = 0;
    await add(price({ tone: 'male', seconds: 5 })); await add(price({ id: 'q', sound: false })); await add(price({ id: 'r' })); push(bar(0, 900)); push(bar(0, 1001));
    expect(played).toEqual(['male 5']); expect(notes.map(n => n.sound)).toEqual([false, false, true]);
    const app = await buildApp(market, store, undefined, alerts), hear = (payload: object) => app.inject({ method: 'POST', url: '/api/alert-sound', headers: { host: '127.0.0.1:4310' }, payload });
    expect((await hear({ tone: 'bell', seconds: 0 })).json()).toEqual({ error: '' }); expect(played.at(-1)).toBe('bell 0'); await app.inject({ method: 'DELETE', url: '/api/alert-sound', headers: { host: '127.0.0.1:4310' } }); expect(played.at(-1)).toBe('停'); expect((await hear({ tone: 'x', seconds: 2 })).statusCode).toBe(400); expect((await hear({ tone: 'bell', seconds: 999 })).statusCode).toBe(400); await app.close();
  });
  it('关掉桌面通知和弹窗；时段以外只记在记录里', async () => {
    played.length = 0; const real = now; await add(price({ desktop: false, popup: false, tone: 'bell' })); push(bar(0, 900)); push(bar(0, 1001));
    expect(notes).toHaveLength(0); expect(played).toEqual(['bell 3']); expect(events()[0]!.quiet).toBe(true);
    // 周日中午休市
    expect(inHours('extended', Date.parse('2026-12-20T17:00:00Z'))).toBe(false); expect(inHours('regular', Date.parse('2026-12-22T21:30:00Z'))).toBe(false); expect(inHours('extended', Date.parse('2026-12-22T21:30:00Z'))).toBe(true); expect(inHours('regular', Date.parse('2026-12-22T15:00:00Z'))).toBe(true);
    await add(price({ id: 'h', hours: 'regular', tone: 'bell' })); now = Date.parse('2026-12-20T17:00:00Z'); push(bar(0, 900)); push(bar(0, 1001)); now = real;
    expect(events()).toHaveLength(2); expect(events()[0]!.quiet).toBe(true); expect(played).toHaveLength(1); expect(notes).toHaveLength(0);
  });
  it('停掉正在放的，排队的也不放', async () => {
    let n = 0; const say = speaker((_t, _s, stop) => { n++; return new Promise(done => stop!.addEventListener('abort', () => done(''))); }), two = [say('bell', 60), say('bell', 60)]; await settle(); say.stop(); await Promise.all(two); expect(n).toBe(1);
    void say('bell', 60); await settle(); expect(n).toBe(2); say.stop();
  });
  it('声音正好这么长；同时触发很多条时最多排两个', async () => {
    for (const t of ['chime', 'bell', 'alarm'] as const) { const b = wave(t, 2); expect((b.length - 44) / 2 / 22050).toBe(2); let top = 0; for (let i = 44; i < b.length; i += 2) top = Math.max(top, Math.abs(b.readInt16LE(i))); expect(top).toBeGreaterThan(8000); expect(top).toBeLessThan(32767); }
    for (const who of ['male', 'female'] as const) {
      const once = voice(who, 0), five = voice(who, 5), one = once.length - 44; expect(one / 2 / 48000).toBeGreaterThan(0.4); expect(one / 2 / 48000).toBeLessThan(1.2); expect((five.length - 44) / 2 / 48000).toBe(5); expect(five.readUInt32LE(40)).toBe(five.length - 44); expect(five.readUInt32LE(4)).toBe(five.length - 8);
      // 第二遍和第一遍一样，最后不会念到一半
      const step = one + 28800; expect(five.subarray(44 + step, 44 + step + one).equals(once.subarray(44))).toBe(true); const times = Math.floor((5 * 96000 - one) / step) + 1; expect(times).toBeGreaterThan(3); expect(five.subarray(44 + (times - 1) * step + one).every(x => x === 0)).toBe(true);
    }
    let n = 0; const say = speaker(async () => { n++; await settle(); return ''; }); await Promise.all([1, 2, 3, 4].map(() => say('bell', 1))); expect(n).toBe(2);
  });
  it('通知一条一条发，积压太多的不发', async () => {
    let busy = 0, most = 0; const send = desktop(async () => { most = Math.max(most, ++busy); await settle(); busy--; return ''; });
    const all = await Promise.all(Array.from({ length: 12 }, () => send({ title: '', text: '', sound: false }))); expect(most).toBe(1); expect(all.filter(Boolean)).toHaveLength(2);
  });
});

describe('脚本进程', () => {
  const job = async (source: string, count = 300): Promise<Job> => ({ source, inputs: {}, lines: ['P', 'none'], bars: Array.from({ length: count }, (_, i) => ({ ...Fake.bar(t0 + (i - count) * MIN) })), instrument: (await market.instruments())[0]!, interval: '1m' });
  it('取得到最后一根收盘的提醒，接着算也对，代码有错会说明', async () => {
    const r = new ScriptRunner(market);
    try {
      const j = await job('//@version=6\nindicator("T")\nalertcondition(close > open, "Up", "m {{close}}")\nif close > 0\n    alert("dyn " + str.tostring(bar_index), alert.freq_once_per_bar_close)\nplot(close, "P")');
      const out = await r.run('k', j), last = j.bars.at(-1)!.time;
      expect(out.signals.filter(s => s.time === last)).toEqual(expect.arrayContaining([{ kind: 'alertcondition', title: 'Up', message: 'm {{close}}', time: last }, { kind: 'alert', title: '', message: 'dyn 299', time: last }]));
      const more = { ...j, bars: [...j.bars, Fake.bar(t0)] }, next = await r.run('k', more); expect(Array.from(out.lines['P']!)).toEqual(j.bars.map(b => b.close)); expect(Object.keys(out.lines)).toEqual(['P']); expect(Array.from(next.lines['P']!)).toEqual(more.bars.map(b => b.close)); expect(next.signals.filter(s => s.time === t0 && s.kind === 'alert')).toHaveLength(1);
      const told = (await r.run('k3', { ...await job('//@version=6\nstrategy("T")\nif bar_index == 299\n    strategy.entry("L", strategy.long)'), orders: true })).signals; expect(told).toEqual([{ kind: 'order', title: 'buy', message: '开多 L，下一根开盘成交', time: last }]);
      await expect(r.run('k2', await job('//@version=6\nindicator("T")\nplot(nope)'))).rejects.toThrow(/nope/);
    } finally { r.stop(); }
  }, 30_000);
});
it('音量调小声音就小，满音量原样，静音不放', async () => {
  const full = wave('bell', 1), peak = (b: Buffer) => { let m = 0; for (let i = 44; i + 1 < b.length; i += 2) m = Math.max(m, Math.abs(b.readInt16LE(i))); return m; };
  expect(loud(full, 100)).toBe(full); const half = loud(full, 50); expect(half.subarray(0, 44)).toEqual(full.subarray(0, 44)); expect(peak(half) / peak(full)).toBeCloseTo(0.25, 2); expect(await player(() => 0)('bell', 1)).toBe('');
});
