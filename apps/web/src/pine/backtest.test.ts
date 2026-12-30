import { expect, it } from 'vitest';
import type { Candle, Instrument } from '@om/shared';
import { BARS as MOST, fillsOf, isStrategy, joinCalls, ownQty, tinyBet, WHOLE } from './backtest.ts';
import type { Deal } from './result.ts';
import { infoOf, pack } from './market.ts';
import { runScript, type Fetch } from './run.ts';
import { SAMPLES } from './samples.ts';

/* 每个策略都另写一份简单的回测，和 PineTS 逐笔对账 */
const BTC: Instrument = { id: 'binance:BTCUSDT', code: 'BTC/USDT', name: 'BTC', kind: 'crypto-spot', underlying: 'BTC', priceTick: 0.01, pricePrecision: 2, volumePrecision: 5, session: '24x7' };
const cent = (v: number) => Math.round(v * 100) / 100;
/** 走势固定，开盘会跳空，K 线有长有短 */
const bars: Candle[] = (() => { let s = 11, p = 500; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647 - 0.5; return Array.from({ length: 2500 }, (_, i) => { const open = cent(p + rnd() * 2), close = cent(open + rnd() * 9 + Math.sin(i / 40) * 0.8); p = close; return { time: 1_700_006_400_000 + i * 900_000, open, close, high: cent(Math.max(open, close) + Math.abs(rnd()) * 4), low: cent(Math.min(open, close) - Math.abs(rnd()) * 4), volume: 5 }; }); })();
const none: Fetch = async () => { throw new Error('没有行情'); };
const run = async (source: string, inputs = {}) => (await runScript({ source: `//@version=6\n${source}`, inputs, bars: pack(bars, '15m'), info: infoOf(BTC), timeframe: '15' }, none)).backtest!;
const mean = (n: number, i: number) => { let s = 0; for (let j = 0; j < n; j++) s += bars[i - j]!.close; return s / n; };
/** 1 上穿，-1 下穿 */
const cross = (i: number) => { if (i < 30) return 0; const a = mean(10, i) - mean(30, i), b = mean(10, i - 1) - mean(30, i - 1); return a > 0 && b <= 0 ? 1 : a < 0 && b >= 0 ? -1 : 0; };
type Row = [at: number, entry: number, out: number, exit: number, size: number];
const rows = (b: Awaited<ReturnType<typeof run>>): Row[] => b.deals.filter(d => d.exit !== undefined).map(d => [d.entryAt, d.entry, d.exitAt!, d.exit!, d.buy ? d.size : -d.size]);
const same = (got: Row[], want: Row[]) => { expect(got.length).toBeGreaterThan(15); expect(got).toHaveLength(want.length); got.forEach((g, i) => g.forEach((v, j) => expect(v).toBeCloseTo(want[i]![j]!, 5))); };
const head = 'a = ta.sma(close, 10)\nb = ta.sma(close, 30)\nup = ta.crossover(a, b)\ndn = ta.crossunder(a, b)\n';

it.each([[90, 0], [100, 0], [90, 0.1]])('只做多，用百分之 %s 的资金，手续费百分之 %s：钱不够的单会被拒绝', async (part, fee) => {
  const out: Row[] = []; let cash = 10_000, q = 0, entry = 0, from = 0, want = 0, size = 0, fees = 0, refused = 0;
  bars.forEach((b, i) => {
    if (want > 0) { if (size * b.open > cash + 1e-6) refused++; else { q = size; entry = b.open; from = i; fees += q * entry * fee / 100; cash -= q * entry * fee / 100; } }
    else if (want < 0) { out.push([from, entry, i, b.open, q]); fees += q * b.open * fee / 100; cash += q * (b.open - entry) - q * b.open * fee / 100; q = 0; }
    const c = cross(i); want = 0; if (c > 0 && !q) { want = 1; size = Math.floor(cash * part / 100 / (1 + fee / 100) / b.close * 1e8 + 1e-6) / 1e8; } if (c < 0 && q) want = -1;
  });
  const r = await run(`strategy("t", initial_capital=10000, default_qty_type=strategy.percent_of_equity, default_qty_value=${part}, commission_type=strategy.commission.percent, commission_value=${fee})\n${head}if up\n    strategy.entry("L", strategy.long)\nif dn\n    strategy.close("L")`);
  same(rows(r), out); expect(r.net).toBeCloseTo(cash - 10_000, 2); expect(r.fees).toBeCloseTo(fees, 2); expect(refused > 0).toBe(part === 100); expect(r.free).toBe(!fee);
  expect(r.wins + r.losses + r.evens).toBe(out.length); expect(r.wins).toBe(out.filter(o => (o[3] - o[1]) * o[4] - (o[1] + o[3]) * o[4] * fee / 100 > 0).length);
  expect(r.equity).toHaveLength(2500); expect(r.equity.at(-1)!).toBeCloseTo(10_000 + r.net + r.open, 6);
});
it('反手做多做空', async () => {
  const out: Row[] = []; let q = 0, entry = 0, from = 0, want = 0;
  bars.forEach((b, i) => { if (want && want !== q) { if (q) out.push([from, entry, i, b.open, q]); q = want; entry = b.open; from = i; } want = cross(i); });
  const r = await run(`strategy("t")\n${head}if up\n    strategy.entry("L", strategy.long, 1)\nif dn\n    strategy.entry("S", strategy.short, 1)`);
  same(rows(r), out); expect(r.deals.at(-1)!.exit).toBeUndefined(); expect(r.open).toBeCloseTo((bars.at(-1)!.close - entry) * q, 6); expect(r.net).toBeCloseTo(out.reduce((a, o) => a + (o[3] - o[1]) * o[4], 0), 4);
});
it('止盈止损：跳空按开盘价成交，同一根里先走近的那头', async () => {
  const out: Row[] = []; let q = 0, entry = 0, from = 0, want = 0;
  bars.forEach((b, i) => {
    if (want && !q) { q = 1; entry = b.open; from = i; } want = 0;
    if (q) {
      const top = cent(entry + 8), stop = cent(entry - 5), upFirst = b.high - b.open < b.open - b.low, hit = b.high >= top, cut = b.low <= stop;
      const exit = b.open >= top || b.open <= stop ? b.open : hit && cut ? upFirst ? top : stop : hit ? top : cut ? stop : 0;
      if (exit) { out.push([from, entry, i, exit, 1]); q = 0; }
    }
    if (cross(i) > 0 && !q) want = 1;
  });
  same(rows(await run(`strategy("t")\n${head}if up\n    strategy.entry("L", strategy.long, 1)\nstrategy.exit("X", "L", profit=800, loss=500)`)), out);
});
it('加仓最多三次，按先进先出平仓', async () => {
  const out: Row[] = [], held: [number, number][] = []; let add = false, all = false;
  bars.forEach((b, i) => {
    if (all) for (const [at, p] of held.splice(0)) out.push([at, p, i, b.open, 2]); if (add && held.length < 3) held.push([i, b.open]);
    all = cross(i) < 0 && held.length > 0; add = i % 9 === 0 && i >= 30 && mean(10, i) > mean(30, i);
  });
  const r = await run(`strategy("t", pyramiding=3)\n${head}if bar_index % 9 == 0 and a > b\n    strategy.entry("L", strategy.long, 2)\nif dn\n    strategy.close_all()`);
  same(rows(r), out);
  const f = fillsOf(r), outs = f.filter(x => x.profit !== undefined); expect(outs.length).toBeLessThanOrEqual(out.length); expect(outs.reduce((a, x) => a + x.size, 0)).toBe(out.length * 2); expect(f.every((x, i) => !i || f[i - 1]!.at <= x.at)).toBe(true);
});
it('参数窗口里的设置盖过脚本，去掉后恢复，不合适的忽略', async () => {
  const src = `strategy("t", initial_capital=5000, default_qty_type=strategy.cash, default_qty_value=1000)\n${head}if up\n    strategy.entry("L", strategy.long)\nif dn\n    strategy.close("L")`, a = await run(src), b = await run(src, { '@initial_capital': 8000, '@commission_value': 0.2, '@slippage': 3, '@default_qty_type': 'fixed', '@default_qty_value': 2 }), c = await run(src, { '@initial_capital': -1, '@slippage': 0.5, '@default_qty_type': 'x' });
  expect(a.capital).toBe(5000); expect(b).toMatchObject({ capital: 8000, free: false }); expect(b.deals[0]!.size).toBe(2); expect(b.deals[0]!.entry).toBeCloseTo(a.deals[0]!.entry + 0.03, 6); expect(b.fees).toBeGreaterThan(0); expect(c.net).toBe(a.net);
  const { inputs } = await runScript({ source: `//@version=6\n${src}`, inputs: { '@initial_capital': 8000 }, bars: pack(bars.slice(0, 100), '15m'), info: infoOf(BTC), timeframe: '15' }, none);
  expect(inputs.map(i => [i.key, i.value, i.defval]).slice(0, 3)).toEqual([['@initial_capital', 8000, 5000], ['@default_qty_type', 'cash', 'cash'], ['@default_qty_value', 1000, 1000]]);
});
it('太慢时不给一半的结果', async () => {
  const slow = `//@version=6\nstrategy("t")\nx = 0.0\nfor i = 0 to 20000\n    x += math.sin(i)\nplot(x)`, job = { source: slow, inputs: {}, bars: pack(bars, '15m'), info: infoOf(BTC), timeframe: '15' };
  await expect(runScript(job, none, { budget: 1500 })).rejects.toThrow('STRATEGY_SLOW');
}, 20_000);
it('示例的止损价是按自己的开仓价算的', async () => {
  const r = (await runScript({ source: SAMPLES[3]!, inputs: { stopPct: 1 }, bars: pack(bars, '15m'), info: infoOf(BTC), timeframe: '15' }, none)).backtest!, stops = r.deals.filter(d => d.exitName?.includes('止损'));
  expect(stops.length).toBeGreaterThan(5);
  // 跳空时按开盘价，会更差一点，但不会更好
  for (const d of stops) { const dir = d.buy ? 1 : -1, stop = d.entry * (1 - dir * 0.01); expect((d.exit! - stop) * dir).toBeLessThan(0.011); expect(d.exitAt).toBeGreaterThan(d.entryAt); }
});
it('认出策略脚本', () => { expect(SAMPLES.map(isStrategy)).toEqual([false, false, false, true]); expect(isStrategy('// strategy("x")\nindicator("a")\nstrategy.entry("b")')).toBe(false); expect(MOST).toBe(10_000); });

it('钱不够被强制平掉的一点点，并回原来那一笔，不算一笔交易', async () => {
  const flip = (part: number) => run(`strategy("t", initial_capital=10000, default_qty_type=strategy.percent_of_equity, default_qty_value=${part}, commission_type=strategy.commission.percent, commission_value=0.05)\n${head}if up\n    strategy.entry("L", strategy.long)\nif dn\n    strategy.entry("S", strategy.short)`), r = await flip(100), done = r.deals.filter(d => d.exit !== undefined);
  expect(r.deals.some(d => d.exitName === 'Margin call')).toBe(false); expect(new Set(r.deals.map(d => d.entryAt)).size).toBe(r.deals.length); expect(r.wins + r.losses + r.evens).toBe(done.length);
  expect(done.reduce((n, d) => n + d.profit, 0) + r.deals.filter(d => d.exit === undefined).reduce((n, d) => n + d.profit, 0)).toBeCloseTo(r.net + r.open, 4);
  const d = (v: Partial<Deal>): Deal => ({ buy: true, name: 'L', size: 1, entry: 100, entryAt: 1, entryTime: 1, profit: 10, percent: 10, fee: 1, exitName: 'S', exit: 110, exitAt: 9, exitTime: 9, ...v }), call = d({ size: 0.01, profit: -0.02, fee: 0.01, exit: 98, exitAt: 3, exitTime: 3, exitName: 'Margin call' });
  const [one, ...none] = joinCalls([call, d({})]); expect(none).toEqual([]); expect(one).toMatchObject({ exit: 110, exitAt: 9, exitName: 'S' }); expect(one!.size).toBeCloseTo(1.01); expect(one!.profit).toBeCloseTo(9.98); expect(one!.fee).toBeCloseTo(1.01);
  expect(joinCalls([call, { ...call, exitAt: 5, exit: 90 }])).toMatchObject([{ exitAt: 5, exit: 90, exitName: '保证金不够，被强制平仓' }]);
});
it('每次只买很小一部分时说出来；脚本自己写了数量的认得出来', async () => {
  const src = `strategy("t", initial_capital=1000000)\n${head}if up\n    strategy.entry("L", strategy.long)\nif dn\n    strategy.close("L")`, small = await run(src), full = await run(src, WHOLE); expect(tinyBet(small)).toMatchObject({ size: 1 }); expect(tinyBet(small)!.share).toBeLessThan(1); expect(tinyBet(full)).toBeUndefined();
  expect(['strategy.entry("L", strategy.long)', 'strategy.entry("L", strategy.long, comment="a")', 'strategy.entry("L", strategy.long, 5)', 'strategy.entry("L", strategy.long, qty = 5)', 'strategy.order("L", strategy.short, n * 2)'].map(ownQty)).toEqual([false, false, true, true, true]);
});
