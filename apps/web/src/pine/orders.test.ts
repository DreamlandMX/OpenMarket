import { expect, it } from 'vitest';
import type { Candle, Instrument } from '@om/shared';
import { infoOf, pack } from './market.ts';
import { runScript, type Fetch } from './run.ts';

const BTC = { id: 'bitget:BTCUSDT', code: 'BTCUSDT', name: 'BTC', kind: 'crypto-perp', underlying: 'BTC', priceTick: 0.1, pricePrecision: 1, volumePrecision: 3 } as unknown as Instrument, none: Fetch = async () => { throw new Error('no'); };
let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
let last = 100; const bars: Candle[] = Array.from({ length: 160 }, (_, i) => { const open = +(last * (1 + (rnd() < 0.2 ? (rnd() - 0.5) * 0.02 : 0))).toFixed(1), close = +(open * (1 + (rnd() - 0.5) * 0.03)).toFixed(1), high = +(Math.max(open, close) + rnd()).toFixed(1), low = +(Math.min(open, close) - rnd()).toFixed(1); last = close; return { time: 1.7e12 + i * 9e5, open, high, low, close, volume: 1 }; });
const run = (source: string, n: number, orders: boolean) => runScript({ source: `//@version=6\n${source}`, inputs: {}, bars: pack(bars.slice(0, n), '15m'), info: infoOf(BTC), timeframe: '15' }, none, { ...(orders && { alerts: true, orders }) });
const body = 'f = ta.sma(close, 3)\ns = ta.sma(close, 8)\n';
it.each([
  ['每根都重复下单，真成交了才算', `strategy("a")\n${body}if f > s\n    strategy.entry("L", strategy.long)\nif f < s\n    strategy.close("L")`],
  ['反手', `strategy("a")\n${body}if ta.crossover(f, s)\n    strategy.entry("L", strategy.long)\nif ta.crossunder(f, s)\n    strategy.entry("S", strategy.short)`],
  ['带止盈止损和滑点', `strategy("a", slippage=2)\n${body}if ta.crossover(f, s)\n    strategy.entry("L", strategy.long)\nstrategy.exit("X", "L", stop=strategy.position_avg_price * 0.985, limit=strategy.position_avg_price * 1.02)`],
  ['等突破再买', `strategy("a")\n${body}strategy.entry("L", strategy.long, stop=high * 1.004)\nif f < s\n    strategy.close_all()`],
  ['收盘就成交', `strategy("a", process_orders_on_close=true)\n${body}if f > s\n    strategy.entry("L", strategy.long)\nif f < s\n    strategy.close("L")`],
])('一根一根收盘时报的信号，和最后的成交一笔不多一笔不少：%s', async (_, source) => {
  const full = (await run(source, bars.length, false)).backtest!, told: [number, boolean][] = [], real = new Map<string, [number, boolean]>(), first = 60;
  for (let n = first; n <= bars.length; n++) for (const s of (await run(source, n, true)).alerts!) { expect(s.kind).toBe('order'); expect(s.time).toBe(bars[n - 1]!.time); told.push([s.message.endsWith('下一根开盘成交') ? n : n - 1, s.title === 'buy']); }
  for (const d of full.deals) { real.set(`${d.entryAt} in ${d.buy}`, [d.entryAt, d.buy]); if (d.exit !== undefined) real.set(`${d.exitAt} out ${d.buy}`, [d.exitAt!, !d.buy]); }
  const text = (l: [number, boolean][]) => l.filter(([i]) => i > first && i < bars.length).map(([i, b]) => `${i} ${b ? '买' : '卖'}`).sort();
  expect(text([...real.values()]).length).toBeGreaterThan(6); expect(text(told)).toEqual(text([...real.values()]));
}, 60_000);
it('没有要策略信号时不多接一根', async () => { const r = await run(`strategy("a")\n${body}plot(f)`, 100, false); expect(r.count).toBe(100); expect(r.alerts).toBeUndefined(); });
