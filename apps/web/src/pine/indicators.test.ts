import { expect, it } from 'vitest';
import { compute, indicatorOf, type Candle, type Instrument } from '@om/shared';
import { infoOf, pack } from './market.ts';
import type { Plot } from './result.ts';
import { runScript } from './run.ts';

/** 内置指标和同样公式的 Pine 脚本对数值。两边的代码互不相干，一边写错就会对不上 */
const NVDA: Instrument = { id: 'bitget:NVDAUSDT', code: 'NVDA', name: 'NVDA', kind: 'stock-perp', underlying: 'NVDA', priceTick: 0.01, pricePrecision: 2, volumePrecision: 2, session: '24x7' };
let p = 100;
const BARS: Candle[] = Array.from({ length: 900 }, (_, i) => { const open = p; p += Math.sin(i / 7) * 1.5 + ((i * 7919) % 13 - 6) / 5; return { time: 1_700_006_400_000 + i * 900_000, open, close: p, high: Math.max(open, p) + 0.3 + (i * 31 % 7) / 10, low: Math.min(open, p) - 0.3 - (i * 17 % 5) / 10, volume: 1000 + (i * 7907) % 977 }; });
const PINE: Record<string, [body: string, ...lines: string[]]> = {
  WMA: ['', 'ta.wma(close, 20)'], HMA: ['', 'ta.hma(close, 9)'],
  DEMA: ['e = ta.ema(close, 20)', '2 * e - ta.ema(e, 20)'], TEMA: ['a = ta.ema(close, 20)\nb = ta.ema(a, 20)\nc = ta.ema(b, 20)', '3 * (a - b) + c'],
  VWMA: ['', 'ta.vwma(close, 20)'], ALMA: ['', 'ta.alma(close, 9, 0.85, 6)'], LSMA: ['', 'ta.linreg(close, 25, 0)'],
  TRIMA: ['', 'ta.sma(ta.sma(close, 10), 11)'], ZLEMA: ['', 'ta.ema(2 * close - close[9], 20)'],
  MCGINLEY: ['var float m = na\nm := na(m[1]) ? ta.ema(close, 14) : m[1] + (close - m[1]) / (14 * math.pow(close / m[1], 4))', 'm'],
  KAMA: ['n = math.sum(math.abs(close - close[1]), 10)\ne = n != 0 ? math.abs(close - close[10]) / n : 0\ns = math.pow(e * (2.0 / 3 - 2.0 / 31) + 2.0 / 31, 2)\nvar float k = na\nk := nz(k[1], close) + s * (close - nz(k[1], close))', 'k'],
  ICHIMOKU: ['d(n) => math.avg(ta.lowest(low, n), ta.highest(high, n))\nc = d(9)\nb = d(26)\nx = math.avg(c, b)\ny = d(52)', 'c', 'b', 'x[25]', 'y[25]'],
  ALLIGATOR: ['a = ta.rma(hl2, 13)\nb = ta.rma(hl2, 8)\nc = ta.rma(hl2, 5)', 'a[8]', 'b[5]', 'c[3]'],
  CHANDELIER: ['a = 3 * ta.atr(22)', 'ta.highest(high, 22) - a', 'ta.lowest(low, 22) + a'],
  PPO: ['f = ta.ema(close, 12)\ns = ta.ema(close, 26)\nv = (f - s) / s * 100\ng = ta.ema(v, 9)', 'v - g', 'v', 'g'],
  VORTEX: ['r = math.sum(ta.atr(1), 14)', 'math.sum(math.abs(high - low[1]), 14) / r', 'math.sum(math.abs(low - high[1]), 14) / r'],
  AROON: ['', '100 * (ta.highestbars(high, 15) + 14) / 14', '100 * (ta.lowestbars(low, 15) + 14) / 14'],
  DPO: ['m = ta.sma(close, 21)', 'close - m[11]'],
  KST: ['f(r, s) => ta.sma(ta.roc(close, r), s)\nk = f(10, 10) + 2 * f(15, 10) + 3 * f(20, 10) + 4 * f(30, 15)', 'k', 'ta.sma(k, 9)'],
  COPPOCK: ['', 'ta.wma(ta.roc(close, 14) + ta.roc(close, 11), 10)'],
  CHOP: ['', '100 * math.log10(math.sum(ta.atr(1), 14) / (ta.highest(high, 14) - ta.lowest(low, 14))) / math.log10(14)'],
  MASS: ['s = high - low\ne = ta.ema(s, 9)', 'math.sum(e / ta.ema(e, 9), 25)'],
  STOCH: ['k = ta.sma(ta.stoch(close, high, low, 14), 1)', 'k', 'ta.sma(k, 3)'],
  WT: ['e = ta.ema(hlc3, 10)\nd = ta.ema(math.abs(hlc3 - e), 10)\nw = ta.ema((hlc3 - e) / (0.015 * d), 21)', 'w', 'ta.sma(w, 4)'],
  SQZ: ['m = math.avg(math.avg(ta.highest(high, 20), ta.lowest(low, 20)), ta.sma(close, 20))', 'ta.linreg(close - m, 20, 0)'],
  CMO: ['', 'ta.cmo(close, 9)'],
  TSI: ['c = ta.change(close)\nv = 100 * ta.ema(ta.ema(c, 25), 13) / ta.ema(ta.ema(math.abs(c), 25), 13)', 'v', 'ta.ema(v, 13)'],
  SMI: ['h = ta.highest(high, 10)\nl = ta.lowest(low, 10)\nv = 200 * ta.ema(ta.ema(close - math.avg(h, l), 3), 3) / ta.ema(ta.ema(h - l, 3), 3)', 'v', 'ta.ema(v, 3)'],
  UO: ['h = math.max(high, close[1])\nl = math.min(low, close[1])\nb = close - l\nr = h - l\nf(n) => math.sum(b, n) / math.sum(r, n)', '100 * (4 * f(7) + 2 * f(14) + f(28)) / 7'],
  FISHER: ['h = ta.highest(hl2, 9)\nl = ta.lowest(hl2, 9)\nvar float v = 0.0\nv := .66 * ((hl2 - l) / (h - l) - .5) + .67 * nz(v[1])\nv := v > .99 ? .999 : v < -.99 ? -.999 : v\nvar float f = 0.0\nf := .5 * math.log((1 + v) / (1 - v)) + .5 * nz(f[1])', 'f', 'f[1]'],
  CRSI: ['var float u = 0.0\nu := close == close[1] ? 0 : close > close[1] ? (nz(u[1]) <= 0 ? 1 : nz(u[1]) + 1) : (nz(u[1]) >= 0 ? -1 : nz(u[1]) - 1)', 'math.avg(ta.rsi(close, 3), ta.rsi(u, 2), ta.percentrank(ta.roc(close, 1), 100))'],
  RVGI: ['v = math.sum(ta.swma(close - open), 10) / math.sum(ta.swma(high - low), 10)', 'v', 'ta.swma(v)'],
  AC: ['a = ta.sma(hl2, 5) - ta.sma(hl2, 34)', 'a - ta.sma(a, 5)'],
  ERAY: ['e = ta.ema(close, 13)', 'high - e', 'low - e'],
  ADOSC: ['', 'ta.ema(ta.accdist, 3) - ta.ema(ta.accdist, 10)'],
  VOSC: ['l = ta.ema(volume, 10)', '100 * (ta.ema(volume, 5) - l) / l'], RVOL: ['', 'volume / ta.sma(volume, 20)'],
  EFI: ['', 'ta.ema(ta.change(close) * volume, 13)'],
  KVO: ['s = ta.change(hlc3) >= 0 ? volume : -volume\nv = ta.ema(s, 34) - ta.ema(s, 55)', 'v', 'ta.ema(v, 13)'],
  BBW: ['', 'ta.bbw(close, 20, 2)'], PB: ['[m, u, l] = ta.bb(close, 20, 2)', '(close - l) / (u - l)'],
  NATR: ['', '100 * ta.atr(14) / close'], STDDEV: ['', 'ta.stdev(close, 20)'],
  HV: ['', '100 * ta.stdev(math.log(close / close[1]), 10) * math.sqrt(365 * 96)'],
  CHV: ['', 'ta.roc(ta.ema(high - low, 10), 10)'],
  ULCER: ['h = ta.highest(close, 14)\nd = 100 * (close - h) / h', 'math.sqrt(ta.sma(d * d, 14))'],
};
it.each(Object.entries(PINE))('%s 和 Pine 算的一致', async (code, [body, ...lines]) => {
  const source = `//@version=6\nindicator("测试")\n${body}\n${lines.map((l, i) => `plot(${l}, "p${i}")`).join('\n')}`;
  const r = await runScript({ source, inputs: {}, bars: pack(BARS, '15m'), info: infoOf(NVDA), timeframe: '15' }, async () => { throw new Error('没有行情'); });
  const d = indicatorOf(code)!, mine = compute(d, BARS.map(({ time: timestamp, ...b }) => ({ ...b, timestamp })), d.params.map(x => x.value));
  lines.forEach((_, i) => { const got = r.layers.find((l): l is Plot => l.kind === 'plot' && l.title === `p${i}`)!.values; for (const at of [600, 750, 899]) { const want = got[at]!, v = mine[at]![d.lines[i]!.key]!; expect(Math.abs(v - want) / Math.max(1, Math.abs(want)), `${code} ${d.lines[i]!.label} 第 ${at} 根：${v} 和 ${want}`).toBeLessThan(1e-6); } });
});
