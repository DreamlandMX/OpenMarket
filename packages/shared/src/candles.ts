import type { Candle } from './types.ts';
import { floorTime, type Interval } from './time.ts';

/** 价格为正、高低价包住开收价、成交量不为负 */
export function isValidCandle(c: Candle): boolean {
  return [c.time, c.open, c.high, c.low, c.close, c.volume].every(Number.isFinite)
    && c.low > 0 && c.volume >= 0
    && c.high >= Math.max(c.open, c.close) && c.low <= Math.min(c.open, c.close);
}

/** 把小周期合成大周期。输入要按时间升序。 */
export function aggregate(candles: Candle[], to: Interval): Candle[] {
  const out: Candle[] = [];
  for (const c of candles) {
    const time = floorTime(to, c.time), last = out.at(-1);
    if (last?.time === time) {
      last.high = Math.max(last.high, c.high);
      last.low = Math.min(last.low, c.low);
      last.close = c.close;
      last.volume += c.volume;
    } else out.push({ ...c, time });
  }
  return out;
}

/** 左闭右开的时间段 */
export type Range = [from: number, to: number];

/** want 里没有被 have 覆盖的部分 */
export function missingRanges(want: Range, have: Range[]): Range[] {
  const out: Range[] = [];
  let at = want[0];
  for (const [a, b] of [...have].sort((x, y) => x[0] - y[0])) {
    if (b <= at) continue;
    if (a >= want[1]) break;
    if (a > at) out.push([at, a]);
    at = Math.max(at, b);
  }
  if (at < want[1]) out.push([at, want[1]]);
  return out;
}

export function mergeRanges(ranges: Range[]): Range[] {
  const out: Range[] = [];
  for (const [a, b] of [...ranges].sort((x, y) => x[0] - y[0])) {
    const last = out.at(-1);
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}
