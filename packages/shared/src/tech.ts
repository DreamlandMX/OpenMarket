import { compute, indicatorOf } from './indicators.ts';
import { rateBars, type Grade } from './rating.ts';
import type { Interval } from './time.ts';
import type { Candle } from './types.ts';

/** 筛选器按指标筛时能选的周期 */
export const SCAN_INTERVALS = ['5m', '15m', '30m', '1h', '2h', '4h', '1d', '1w'] as const satisfies Interval[];
export type ScanInterval = typeof SCAN_INTERVALS[number];
export const isScanInterval = (v: unknown): v is ScanInterval => (SCAN_INTERVALS as readonly unknown[]).includes(v);
/** 一次最多算这么多个品种；200 日均线和刚刚的交叉要这么多根 */
export const MAX_SCAN = 1000, SCAN_BARS = 260;
/** 日线多取一些，才看得到今年以来和一年的涨跌 */
export const scanBars = (i: ScanInterval) => i === '1d' ? 380 : SCAN_BARS;
/** 一个品种的指标。历史不够长的那一项没有。off 是现价比均线高百分之几 */
export interface Tech { rsi?: number; off20?: number; off50?: number; off200?: number; /** 最近 3 根里收盘价上穿或跌破 20 均线 */ cross20?: 'up' | 'down'; /** 最近 5 根里 50 均线上穿或下穿 200 均线 */ gold?: 'up' | 'down'; /** 技术评级和平均分 */ grade?: Grade; score?: number; /** 最近 3 根里 MACD 金叉或死叉，和现在柱子在零的哪一边 */ macd?: 'up' | 'down'; hist?: number; /** 收盘价在布林带里的位置，0 是下轨，100 是上轨 */ band?: number; /** 最后一根创了多少根的新高、新低，写最长的那个 */ high?: number; low?: number; /** 现价比一周、一个月、一年前，和去年最后一天高百分之几 */ week?: number; month?: number; year?: number; ytd?: number; /** 最近两根里量大的那根，是它前面 20 根平均的几倍 */ surge?: number }
/** 新高和新低看这么多根 */
export const EXTREMES = [250, 60, 20] as const;
/** 算好的放在 rows 里，算不出来的是 null；left 是还没算完的个数 */
export interface ScanResult { rows: Record<string, Tech | null>; left: number }
/** 用 Pine 脚本筛：一次最多算这么多个品种，每个取这么多根 */
export const MAX_SCRIPT_SCAN = 300, SCRIPT_SCAN_BARS = 500;
/** 一个品种的脚本结果。v 是每条线最后一根的数值，hit 是最近两根里触发的提醒的标题，空的是脚本里的 alert() */
export interface ScriptRow { v: Record<string, number>; hit: string[] }
/** lines 是脚本画的线，算过一个品种才知道 */
export interface ScriptScan { rows: Record<string, ScriptRow | null>; left: number; lines: { key: string; name: string }[]; error?: string }

/** a 在最近 n 根里有没有穿过 b，现在还在那一边才算 */
function justCrossed(a: readonly number[], b: readonly number[], n: number): 'up' | 'down' | undefined {
  const end = a.length - 1, side = (i: number) => Math.sign(a[i]! - b[i]!), now = side(end); if (!now) return undefined;
  for (let i = end - 1; i >= Math.max(0, end - n); i--) { const s = side(i); if (Number.isNaN(s)) return undefined; if (s === -now) return now > 0 ? 'up' : 'down'; }
  return undefined;
}
/** 刚开始的那根量还没走完，所以连上一根一起看 */
function surgeOf(bars: readonly Candle[]): number | undefined {
  const one = (i: number) => { const past = bars.slice(i - 20, i), sum = past.reduce((a, b) => a + b.volume, 0); return past.length === 20 && sum > 0 ? bars[i]!.volume / (sum / 20) : NaN; }, end = bars.length - 1, v = Math.max(...[end, end - 1].filter(i => i >= 20).map(one).filter(Number.isFinite)); return Number.isFinite(v) ? v : undefined;
}
/** 现价比 t 那时的收盘价高百分之几。历史没有那么早的没有 */
function since(bars: readonly Candle[], t: number): number | undefined { const b = bars.findLast(x => x.time <= t); return b && b.close > 0 ? (bars.at(-1)!.close / b.close - 1) * 100 : undefined; }
export function techOf(bars: readonly Candle[]): Tech | null {
  if (bars.length < 21) return null;
  const list = bars.map(({ time, ...b }) => ({ ...b, timestamp: time })), close = bars.map(b => b.close), last = close.at(-1)!;
  const line = (code: string, n: number) => compute(indicatorOf(code)!, list, [n]).map(r => r?.v ?? NaN), [m20, m50, m200] = [20, 50, 200].map(n => line('MA', n)) as [number[], number[], number[]];
  const rsi = line('RSI', 14).at(-1)!, off = (m: number[]) => { const v = m.at(-1)!; return Number.isFinite(v) && v > 0 ? (last / v - 1) * 100 : undefined; }, rating = rateBars(bars)?.all;
  const macd = compute(indicatorOf('MACD')!, list, [12, 26, 9]), dif = macd.map(r => r?.dif ?? NaN), dea = macd.map(r => r?.dea ?? NaN), hist = dif.at(-1)! - dea.at(-1)!, pb = compute(indicatorOf('PB')!, list, [20, 2]).at(-1)?.v, end = bars.at(-1)!, past = bars.slice(0, -1);
  const newest = (beats: (b: Candle) => boolean) => EXTREMES.find(n => past.length >= n - 1 && past.slice(1 - n).every(beats));
  const DAY = 864e5, all = { week: since(bars, end.time - 7 * DAY), month: since(bars, end.time - 30 * DAY), year: since(bars, end.time - 365 * DAY), ytd: since(bars, Date.UTC(new Date(end.time).getUTCFullYear(), 0, 1) - 1), rsi: Number.isFinite(rsi) ? rsi : undefined, off20: off(m20), off50: off(m50), off200: off(m200), cross20: justCrossed(close, m20, 3), gold: justCrossed(m50, m200, 5), grade: rating?.grade, score: rating?.score, macd: justCrossed(dif, dea, 3), hist: Number.isFinite(hist) ? hist : undefined, band: pb !== undefined && Number.isFinite(pb) ? pb * 100 : undefined, high: newest(b => end.high > b.high), low: newest(b => end.low < b.low), surge: surgeOf(bars) };
  return Object.fromEntries(Object.entries(all).filter(e => e[1] !== undefined)) as Tech;
}
