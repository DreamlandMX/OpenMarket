import { createContext } from 'react';

/** 几格图的十字线按时间对齐。null 是光标离开了 */
type Follow = (time: number | null) => void;
export class CrossSync {
  on = true; readonly #all = new Set<Follow>();
  join(f: Follow) { this.#all.add(f); return () => { this.#all.delete(f); }; }
  move(by: Follow, time: number | null) { if (this.on || time === null) for (const f of this.#all) if (f !== by) f(time); }
}

/** 画面右边到了什么时间。time 是 null 表示就在最新 */
export interface Spot { time: number | null; interval: string; /** 一根 K 线多宽 */ space: number }
/** 几格图一起左右移动。只听光标所在的那一格，免得互相推来推去 */
export class TimeSync {
  on = false; driver: object | null = null; readonly #all = new Map<object, (s: Spot) => void>();
  join(who: object, f: (s: Spot) => void) { this.#all.set(who, f); return () => { this.#all.delete(who); if (this.driver === who) this.driver = null; }; }
  move(by: object, s: Spot) { if (this.on && this.driver === by) for (const [who, f] of this.#all) if (who !== by) f(s); }
}
/** 每个标签页一份，没看着的那些不跟着动 */
export const Syncs = createContext<{ readonly cross: CrossSync; readonly time: TimeSync }>({ cross: new CrossSync(), time: new TimeSync() });
/** 这个时间之前最近的一根，最少是第一根 */
export function lastBefore(bars: readonly { timestamp: number }[], time: number) { let lo = 0, hi = bars.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (bars[mid]!.timestamp <= time) lo = mid + 1; else hi = mid; } return Math.max(0, lo - 1); }
/** 这个时间在哪一根里。不在任何一根里时是 -1 */
export function barAt(bars: readonly { timestamp: number }[], time: number, end: (open: number) => number) {
  let lo = 0, hi = bars.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (bars[mid]!.timestamp <= time) lo = mid + 1; else hi = mid; }
  return lo && time < end(bars[lo - 1]!.timestamp) ? lo - 1 : -1;
}
