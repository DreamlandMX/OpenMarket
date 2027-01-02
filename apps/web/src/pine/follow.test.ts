import { expect, it } from 'vitest';
import type { Candle, Instrument } from '@om/shared';
import { slowKinds, type Follow } from './follow.ts';
import { infoOf, pack } from './market.ts';
import { runScript, type Fetch } from './run.ts';

const BTC = { id: 'bitget:BTCUSDT', code: 'BTCUSDT', name: 'BTC', kind: 'crypto-perp', underlying: 'BTC', priceTick: 0.1, pricePrecision: 1, volumePrecision: 3 } as unknown as Instrument, none: Fetch = async () => { throw new Error('没有行情'); };
let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
let last = 100; const bars: Candle[] = Array.from({ length: 160 }, (_, i) => { const open = +(last * (1 + (rnd() < 0.3 ? (rnd() - 0.5) * 0.04 : 0))).toFixed(1), close = +(open * (1 + (rnd() - 0.5) * 0.03)).toFixed(1), high = +(Math.max(open, close) + rnd()).toFixed(1), low = +(Math.min(open, close) - rnd()).toFixed(1); last = close; return { time: 1.7e12 + i * 9e5, open, high, low, close, volume: 1 }; });
const run = async (source: string, n: number, list = bars): Promise<Follow> => (await runScript({ source: `//@version=6\n${source}`, inputs: {}, bars: pack(list.slice(0, n), '15m'), info: infoOf(BTC), timeframe: '15' }, none, { follow: true })).follow!;
const body = 'f = ta.sma(close, 3)\ns = ta.sma(close, 8)\n';
/** 照着收盘时取到的单子，猜下一根一开盘手里会有哪几批 */
const guess = (f: Follow) => { let side = Math.sign(f.lots.reduce((n, l) => n + l.side * l.size, 0)), left = f.lots.filter(l => !f.exits.some(x => !x.from || x.from === l.id)).map(l => l.key); if (!left.length) side = 0; const time = f.time + 9e5;
  for (const e of f.entries.filter(e => e.type === 'market')) { if (side && e.side !== side) left = []; else if (left.length >= f.most) continue; side = e.side; left.push(`${e.id}@${time}`); } return left.sort(); };

it.each([
  ['每根都重复下单', `strategy("a")\n${body}if f > s\n    strategy.entry("L", strategy.long)\nif f < s\n    strategy.close("L")`],
  ['反手', `strategy("a", default_qty_type=strategy.percent_of_equity, default_qty_value=90)\n${body}if ta.crossover(f, s)\n    strategy.entry("L", strategy.long)\nif ta.crossunder(f, s)\n    strategy.entry("S", strategy.short)`],
  ['分几次加仓再全平', `strategy("a", pyramiding=3)\n${body}if f > s\n    strategy.entry("L" + str.tostring(bar_index % 5), strategy.long, qty=2)\nif f < s\n    strategy.close_all()`],
  ['先平再反手', `strategy("a")\n${body}if ta.crossover(f, s)\n    strategy.close("S")\n    strategy.entry("L", strategy.long)\nif ta.crossunder(f, s)\n    strategy.close("L")\n    strategy.entry("S", strategy.short)`],
])('收盘时取到的单子，和下一根一开盘真的成交的一样：%s', async (_, source) => {
  let trades = 0, now = await run(source, 40); for (let n = 41; n <= 130; n++) { const next = await run(source, n); expect(guess(now), `第 ${n} 根`).toEqual(next.lots.map(l => l.key).sort()); if (next.lots.some(l => l.time === next.time)) trades++; now = next; } expect(trades).toBeGreaterThan(4);
}, 60_000);
it('止损止盈的价格取得到，和引擎最后成交的一样', async () => {
  const source = `strategy("a")\n${body}if ta.crossover(f, s)\n    strategy.entry("L", strategy.long)\n    strategy.exit("X", "L", stop=close * 0.985, limit=close * 1.02)`; let seen = 0;
  for (let n = 30; n < 130; n++) { const f = await run(source, n); expect(f.slow).toEqual([]); if (!f.lots.length || !f.guards.length) continue; seen++; expect(f.guards).toEqual([{ from: 'L', stop: expect.any(Number), take: expect.any(Number) }]); const after = await run(source, n + 1), b = bars[n]!, g = f.guards[0]!; expect(after.lots.some(l => l.key === f.lots[0]!.key)).toBe(!(b.low <= g.stop! || b.high >= g.take!)); } expect(seen).toBeGreaterThan(3);
}, 60_000);
it('假的 K 线不会混进来：下一根跳空开盘，也不影响这一根收盘时的结果', async () => {
  const source = `strategy("a")\n${body}if f > s\n    strategy.entry("L", strategy.long, qty=10)\nif f < s\n    strategy.close("L")`; let n = 30; while (!(await run(source, n)).entries.length) n++;
  const f = await run(source, n); expect(f.lots).toEqual([]); expect(f.trade).toBeUndefined(); expect(f.entries).toEqual([{ id: 'L', side: 1, qty: 10, type: 'market' }]); expect(f.time).toBe(bars[n - 1]!.time);
  const jump = [...bars.slice(0, n), { ...bars[n]!, open: 120, high: 121, low: 119, close: 120 }], g = await run(source, n + 1, jump); expect(g.lots).toMatchObject([{ id: 'L', size: 10, price: 120 }]); expect(g.trade).toBe(bars[n]!.time);
});
it('挂着等价格的开仓单取得到价', async () => { const f = await run(`strategy("a")\nstrategy.entry("B", strategy.long, stop=high + 50)\nstrategy.entry("D", strategy.short, limit=high + 60)`, 50); expect(f.entries.map(e => [e.id, e.type, e.side])).toEqual([['B', 'stop', 1], ['D', 'limit', -1]]); expect(f.entries[0]!.price).toBeCloseTo(bars[49]!.high + 50, 6); });
it('平了又开同一边的，算新的一笔', async () => {
  const source = `strategy("a")\nif bar_index % 10 < 9\n    strategy.entry("L", strategy.long)\nelse\n    strategy.close("L")`, starts = new Set<number>(); for (let n = 20; n < 60; n++) { const f = await run(source, n); if (f.trade) starts.add(f.trade); } expect(starts.size).toBeGreaterThanOrEqual(4);
}, 30_000);
it('取不准的几种写得出来；算不完就报错，不截短；指标不能跟', async () => {
  expect(slowKinds('strategy("a", process_orders_on_close=true)\nstrategy.exit("x", trail_points=5, trail_offset=2)')).toEqual(['收盘时就成交', '移动止损']); expect(slowKinds('// strategy.risk.max_drawdown\nx = "strategy.order("')).toEqual([]); const f = await run(`strategy("a")\n${body}if f > s\n    strategy.entry("L", strategy.long)\nstrategy.exit("X", "L", profit=20, loss=10)`, 90); expect(f.slow).toEqual(['按跳数写的止盈止损']);
  await expect(run('indicator("a")\nplot(close)', 50)).rejects.toThrow('NOT_STRATEGY'); const heavy = `strategy("a")\nfloat t = 0\nfor i = 0 to 400000\n    t += math.sin(i)\nif t > 0\n    strategy.entry("L", strategy.long)`;
  await expect(runScript({ source: `//@version=6\n${heavy}`, inputs: {}, bars: pack(bars, '15m'), info: infoOf(BTC), timeframe: '15' }, none, { follow: true, budget: 1500 })).rejects.toThrow('STRATEGY_SLOW');
}, 60_000);
it('要的别的行情没有取到，写得出缺了什么', async () => { const f = await run(`strategy("a")\nx = request.security("BINANCE:ETHUSDT", "60", close)\nif x > 0\n    strategy.entry("L", strategy.long)`, 50); expect(f.missing.join()).toContain('没有行情'); });
