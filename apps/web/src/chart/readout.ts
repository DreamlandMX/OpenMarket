import type { Chart, KLineData } from 'klinecharts';
import type { Compare } from './compare.ts';

/** 图上现在指着哪一根。没有光标时 at 是 -1，bar 是最后一根 */
export interface Reading { chart: Chart | null; compare: Compare | null; bar: KLineData | undefined; prev: KLineData | undefined; at: number }
const NONE: Reading = { chart: null, compare: null, bar: undefined, prev: undefined, at: -1 };
/** 图每次更新左上角的数值时，也告诉数据窗口。没人看时什么都不做 */
export class Readout {
  #now = NONE; readonly #all = new Set<() => void>();
  subscribe = (f: () => void) => { this.#all.add(f); return () => { this.#all.delete(f); }; };
  state = () => this.#now;
  tell(r: Reading) { this.#now = r; this.#all.forEach(f => f()); }
  clear() { this.tell(NONE); }
}
