import { expect, it } from 'vitest';
import { newPaper, paperMoney, paperMove, type Candle, type Instrument, type PaperAccount, type PaperFill, type PaperRun } from '@om/shared';
import { infoOf, pack } from '../../web/src/pine/market.ts';
import { runScript } from '../../web/src/pine/run.ts';
import type { Follow } from '../../web/src/pine/follow.ts';
import { feedError, followStep } from '../src/paper/follow.ts';

const S = 'bitget:BTCUSDT', BTC = { id: S, code: 'BTC', name: 'BTC', kind: 'crypto-perp', underlying: 'BTC', priceTick: 0.01, pricePrecision: 2, volumePrecision: 4, session: '24x7' } as Instrument, STEP = 15 * 6e4, T0 = 1.7e12 - 1.7e12 % STEP;
let seed = 5; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
let last = 100; const minutes: Candle[] = Array.from({ length: 200 * 15 }, (_, i) => { const open = +(last * (1 + (rnd() < 0.05 ? (rnd() - 0.5) * 0.01 : 0))).toFixed(2), close = +(open * (1 + (rnd() - 0.5) * 0.008)).toFixed(2); last = close; return { time: T0 + i * 6e4, open, close, high: +(Math.max(open, close) + rnd() * 0.1).toFixed(2), low: +(Math.min(open, close) - rnd() * 0.1).toFixed(2), volume: 1 }; });
const bars: Candle[] = Array.from({ length: 200 }, (_, i) => { const m = minutes.slice(i * 15, i * 15 + 15); return { time: m[0]!.time, open: m[0]!.open, close: m[14]!.close, high: Math.max(...m.map(x => x.high)), low: Math.min(...m.map(x => x.low)), volume: 15 }; });
const cache = new Map<string, Promise<Follow>>(), at = (source: string, n: number) => { const key = `${n} ${source}`; if (!cache.has(key)) cache.set(key, runScript({ source: `//@version=6\n${source}`, inputs: {}, bars: pack(bars.slice(0, n), '15m'), info: infoOf(BTC), timeframe: '15' }, async () => { throw new Error('无'); }, { follow: true }).then(r => r.follow!)); return cache.get(key)!; };
const begin = (source: string, set: Partial<PaperRun> = {}, money: object = { fee: 0, slip: 0 }): PaperAccount => ({ ...newPaper('account-1', '策略', T0, money), run: { name: 'a', script: 's', source, inputs: {}, symbol: S, interval: '15m', from: T0, state: 'on', links: [], slow: [], hold: 100, ...set } });
const START = 60;
/** 从第 from 根走到第 to 根。down 里的那几根电脑关着 */
async function live(a: PaperAccount, from: number, to: number, o: { down?: [number, number]; each?: (f: Follow, n: number) => void } = {}) {
  const fills: PaperFill[] = [], theory = new Map<number, number>(); let id = 0, seen = a.run!.bar; const base = a.balance + a.positions.reduce((x, p) => x + p.fee, 0), tag = Math.round(rnd() * 1e9); const digits = () => 4;
  for (let n = from; n < to; n++) {
    const off = !!o.down && n >= o.down[0] && n < o.down[1];
    if (!off) { const f = await at(a.run!.source, n), r = followStep(a, f, { at: bars[n]!.time + 2000, price: bars[n]!.open, next: seen === undefined || seen === bars[n - 2]!.time, live: true, wait: false, digits, id: () => `i-${tag}-${++id}` }); seen = f.time; fills.push(...r.fills); r.theory.forEach(t => theory.set(t.n, t.price)); o.each?.(f, n); }
    for (const m of minutes.slice(n * 15, n * 15 + 15)) paperMove(a, { symbol: S, at: m.time + 6e4, ...(m.time > bars[n]!.time && { first: m.open }), hi: m.high, lo: m.low, last: m.close, how: off ? 'late' : 'live' }, { digits, fills });
    const made = fills.reduce((x, f) => x + (f.profit ?? 0), 0), open = a.positions.reduce((x, p) => x + p.fee, 0); expect(a.balance).toBeCloseTo(base + made - open, 4); expect(new Set(a.positions.map(p => p.side)).size).toBeLessThanOrEqual(1);
  }
  return { fills, theory };
}
const held = (a: PaperAccount) => a.positions.reduce((n, p) => n + p.side * p.qty, 0), owns = (f: Follow) => f.lots.reduce((n, l) => n + l.side * l.size, 0);
const pre = 'f = ta.sma(close, 3)\ns = ta.sma(close, 8)\n', whole = 'default_qty_type=strategy.percent_of_equity, default_qty_value=90';

it.each([
  ['反手', `strategy("a", ${whole})\n${pre}if ta.crossover(f, s)\n    strategy.entry("L", strategy.long)\nif ta.crossunder(f, s)\n    strategy.entry("S", strategy.short)`],
  ['开了再平', `strategy("a", ${whole})\n${pre}if f > s\n    strategy.entry("L", strategy.long)\nif f < s\n    strategy.close("L")`],
  ['三次加仓', `strategy("a", pyramiding=3, default_qty_type=strategy.percent_of_equity, default_qty_value=30)\n${pre}if f > s\n    strategy.entry("L" + str.tostring(bar_index % 5), strategy.long)\nif f < s\n    strategy.close_all()`],
])('市价进出的策略，账户每一笔都和策略同一个价，方向也一样：%s', async (_, source) => {
  const a = begin(source), start = await at(source, START); a.run!.links = start.lots.map(l => ({ lot: l.key, group: '', size: l.size })); if (start.trade) a.run!.skip = String(start.trade); a.run!.next = start.entries.map(e => e.id); a.run!.bar = start.time;
  const { fills, theory } = await live(a, START + 1, 180); expect(fills.length).toBeGreaterThanOrEqual(10); expect(theory.size).toBeGreaterThan(fills.length * 0.7); for (const [n, price] of theory) expect(fills.find(f => f.n === n)!.price).toBeCloseTo(price, 1);
  const f = await at(source, 180); expect(f.slow).toEqual([]); if (a.run!.skip !== String(f.trade)) expect(Math.sign(held(a))).toBe(Math.sign(owns(f)));
}, 60_000);
it('策略和账户的钱不一样多，策略减仓时账户也只会减', async () => {
  const source = `strategy("a", pyramiding=3, ${whole})\n${pre}if f > s and bar_index % 4 == 0\n    strategy.entry("L" + str.tostring(bar_index % 3), strategy.long, qty=3000)\nif bar_index % 7 == 0\n    strategy.close_all(comment="x")\nif bar_index % 5 == 0\n    strategy.close("L1", qty_percent=40)`, a = begin(source); a.balance = a.peak = 3000; a.start = 3000; let own = 0, mine = 0, cuts = 0;
  const fills: PaperFill[] = []; for (let n = START; n < 180; n++) { const f = await at(source, n), before = owns(f); const r = followStep(a, f, { at: bars[n]!.time, price: bars[n]!.open, next: true, live: true, wait: false, digits: () => 4, id: () => `i-${n}-${fills.length}-${Math.round(rnd() * 1e9)}` }); fills.push(...r.fills); if (before < own && f.entries.length === 0) { cuts++; expect(held(a)).toBeLessThanOrEqual(mine + 1e-9); } own = before; mine = held(a); expect(held(a)).toBeGreaterThanOrEqual(0); } expect(cuts).toBeGreaterThan(5);
}, 60_000);
it('分批加仓只平其中一批，账户也只平对应的那一批', () => {
  const a = begin('x'), f = (lots: [string, number][], more: Partial<Follow> = {}): Follow => ({ time: T0, close: 100, from: T0, bars: 9, equity: 20_000, trade: T0 - 1, lots: lots.map(([id, size]) => ({ key: `${id}@1`, id, side: 1, size, price: 100, time: 1 })), entries: [], exits: [], guards: [], slow: [], most: 3, done: [], missing: [], ...more }), m = { at: T0, price: 100, next: true, live: true, wait: false, digits: () => 4, id: (() => { let i = 0; return () => `z-${++i}`; })() };
  a.positions = [['p1', 80], ['p2', 20]].map(([id, qty]) => ({ id: id as string, group: 'g', symbol: S, side: 1, qty: qty as number, price: 100, at: T0, last: 100, fee: 0, made: 0 })); a.run!.links = [{ lot: 'A@1', group: 'g', size: 100, pos: 'p1' }, { lot: 'B@1', group: 'g', size: 100, pos: 'p2' }];
  followStep(a, f([['A', 100]]), m); expect(a.positions.map(p => [p.id, p.qty])).toEqual([['p1', 80]]); followStep(a, f([['A', 60]]), m); expect(a.positions[0]!.qty).toBeCloseTo(48, 6);
});
const GUARDED = `strategy("a", ${whole})\n${pre}if ta.crossover(f, s)\n    strategy.entry("L", strategy.long)\n    strategy.exit("X", "L", stop=close * 0.99, limit=close * 1.01)`;
it('带止盈止损的：止盈的价一定是买了以后真的出现过的，账户先止损后策略再平也不会变成做空', async () => {
  const a = begin(GUARDED, {}, { fee: 0.0005, slip: 0.0002 }), { fills } = await live(a, START, 190, { each: () => expect(held(a)).toBeGreaterThanOrEqual(0) }); expect(fills.filter(f => f.why === 'stop').length).toBeGreaterThan(0); expect(fills.filter(f => f.why === 'take').length).toBeGreaterThan(0);
  for (const f of fills.filter(f => f.why === 'take')) { const from = fills.find(x => x.open && x.pos === f.pos)!.at, seen = minutes.filter(m => m.time + 6e4 > from && m.time + 6e4 <= f.at); expect(Math.max(...seen.map(m => m.high))).toBeGreaterThan(f.price - 1e-9); }
}, 60_000);
it('开盘先冲到 106 又跌回来才买到的，不会按 105 止盈', () => {
  const a = begin('x'), f: Follow = { time: T0, close: 100, from: T0, bars: 9, equity: 1000, lots: [], entries: [{ id: 'L', side: 1, qty: 10, type: 'market' }], exits: [], guards: [{ from: 'L', stop: 95, take: 105 }], slow: [], most: 1, done: [], missing: [] }, fills: PaperFill[] = []; let i = 0; const m = { at: T0, price: 98, next: true, live: true, wait: false, digits: () => 4, id: () => `q-${++i}` };
  fills.push(...followStep(a, f, m).fills); paperMove(a, { symbol: S, at: T0 + 1, hi: 98.5, lo: 97, last: 97, how: 'live' }, { digits: () => 4, fills }); const later = followStep(a, { ...f, time: T0 + STEP, entries: [], guards: [], lots: [], done: [{ key: `L@${T0 + STEP}`, price: 105 }] }, { ...m, at: T0 + STEP, price: 97 }); expect(later.fills).toHaveLength(1); expect(later.fills[0]!.price).toBeCloseTo(97, 6); expect(later.fills[0]!.profit).toBeLessThan(0);
});
it('停机期间策略平了又买回来，不会当成同一笔；停机时新开的不补，下一笔照常跟', async () => {
  const source = `strategy("a", ${whole})\n${pre}if f > s\n    strategy.entry("L", strategy.long)\nif f < s\n    strategy.close("L")`; let n = START; while (!((await at(source, n)).lots.length && (await at(source, n - 1)).lots.length)) n++; const first = (await at(source, n)).trade!; let to = n + 2; for (;; to++) { const f = await at(source, to); if (f.trade && f.trade > first && f.trade < f.time) break; }
  const a = begin(source), r = await live(a, n - 8 > START ? n - 8 : START, to, { down: [n + 1, to] }); const f = await at(source, to), got = followStep(a, f, { at: bars[to]!.time + 2000, price: bars[to]!.open, next: false, live: true, wait: false, digits: () => 4, id: () => `n-${Math.round(rnd() * 1e9)}` });
  expect(r.fills.length).toBeGreaterThan(0); expect(a.positions).toEqual([]); expect(got.fills.every(x => !x.open)).toBe(true); expect(a.run!.skip).toBe(String(f.trade)); const later = await live(a, to + 1, to + 40); expect(later.fills.some(x => x.open)).toBe(true); expect(later.fills.find(x => x.open)!.at).toBeGreaterThan(f.trade!);
}, 60_000);
it('暂停时不开新仓，已有的照样平', async () => { const source = `strategy("a", ${whole})\n${pre}if ta.crossover(f, s)\n    strategy.entry("L", strategy.long)\nif ta.crossunder(f, s)\n    strategy.entry("S", strategy.short)`, a = begin(source); let n = START; await live(a, n, n += 25); expect(a.positions).toHaveLength(1); a.run!.state = 'paused'; const { fills } = await live(a, n, n + 40); expect(fills.every(f => !f.open)).toBe(true); expect(a.positions).toEqual([]); }, 60_000);
it('挂着等突破的开仓单，账户也挂上，只有一边会成交', async () => {
  const source = `strategy("a", ${whole})\nhi = ta.highest(high, 10)\nlo = ta.lowest(low, 10)\nstrategy.entry("L", strategy.long, stop=hi)\nstrategy.entry("S", strategy.short, stop=lo)`, a = begin(source), { fills } = await live(a, START, 180, { each: () => expect(paperMoney(a).free).toBeGreaterThanOrEqual(0) }); expect(fills.filter(f => f.open).length).toBeGreaterThan(5);
}, 60_000);
it('每一笔用多少可以自己定；策略只用一点点钱时就按定的来', () => { const a = begin('x', { use: 0.5 }); let i = 0; const f: Follow = { time: T0, close: 100, from: T0, bars: 9, equity: 1e6, lots: [], entries: [{ id: 'L', side: 1, qty: 1, type: 'market' }], exits: [], guards: [], slow: [], most: 1, done: [], missing: [] }; followStep(a, f, { at: T0, price: 100, next: true, live: true, wait: false, digits: () => 4, id: () => `u-${++i}` }); expect(a.positions[0]!.qty).toBe(50); });
it('脚本写明两家交易所的同名品种，不让跟', () => {
  const other = { ...BTC, id: 'binance:BTCUSDT', code: 'BTC/USDT', kind: 'crypto-spot' } as Instrument, all = [BTC, other]; expect(feedError('request.security("BITGET:BTCUSDT", "60", close)', {}, all, BTC)).toBeUndefined(); expect(feedError('request.security("BINANCE:BTCUSDT", "60", close)', {}, all, BTC)).toContain('分不清'); expect(feedError('request.security("KRAKEN:BTCUSD", "60", close)', {}, all, BTC)).toContain('取不到'); expect(feedError('// "KRAKEN:BTCUSD"\nplot(close)', { x: 'BINANCE:BTCUSDT' }, all, BTC)).toContain('分不清');
});
