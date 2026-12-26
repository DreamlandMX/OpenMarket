import { cellOf, flowStep, intervalMs, isPair, nextTime, type Candle, type FlowPage, type HistoryPage, type Interval, type SymbolId } from '@om/shared';

/** 一个价位上的买和卖 */
export type Cell = [buy: number, sell: number];
/** 一根 K 线里每个价位的买卖。real 是按真实成交算的，不然是按小周期 K 线估的 */
export interface Print { cells: Map<number, Cell>; real: boolean }
/** 估算用多小的 K 线。一根里大约有几十根小的 */
export const lowerOf = (i: Interval): Interval => { const ms = intervalMs(i); return ms <= 36e5 ? '1m' : ms <= 144e5 ? '5m' : ms <= 432e5 ? '15m' : ms <= 864e5 ? '30m' : ms <= 6048e5 ? '4h' : '1d'; };
/** 把一根小 K 线的量平摊到它走过的价位上，涨的算买，跌的算卖，没动的一半一半 */
export function spread(c: Pick<Candle, 'open' | 'high' | 'low' | 'close' | 'volume'>, step: number, into: Map<number, Cell>) {
  const a = cellOf(c.low, step), b = Math.max(a, cellOf(c.high, step)), v = c.volume / (b - a + 1), up = c.close > c.open ? 1 : c.close < c.open ? 0 : 0.5; if (!(v > 0)) return;
  for (let n = a; n <= b; n++) { const at = into.get(n); if (at) { at[0] += v * up; at[1] += v * (1 - up); } else into.set(n, [v * up, v * (1 - up)]); }
}
/** 几格并成一格 */
export function grouped(cells: ReadonlyMap<number, Cell>, by: number): Map<number, Cell> {
  if (by === 1) return cells as Map<number, Cell>; const out = new Map<number, Cell>();
  for (const [n, [b, s]] of cells) { const g = Math.floor(n / by), at = out.get(g); if (at) { at[0] += b; at[1] += s; } else out.set(g, [b, s]); } return out;
}
export interface Totals { buy: number; sell: number; /** 成交最多的那一格 */ peak: number; most: number }
export function totals(cells: ReadonlyMap<number, Cell>): Totals { let buy = 0, sell = 0, peak = NaN, most = 0; for (const [n, [b, s]] of cells) { buy += b; sell += s; if (b + s > most) { most = b + s; peak = n; } } return { buy, sell, peak, most }; }

interface Source { flow: (id: SymbolId, from: number, have: number | undefined, after: number | undefined, signal: AbortSignal) => Promise<FlowPage>; page: (id: SymbolId, i: Interval, to: number | undefined, signal: AbortSignal) => Promise<HistoryPage> }
const MINUTE = 60_000, /** 隔多久接一次新的成交 */ EVERY = 2000, /** 估算最多往前取几页小周期 */ PAGES = 12;
/** 足迹图的数据。只取看得见的那一段，往左拖了再往前取 */
export class Flow {
  readonly #from: Source; readonly #changed: () => void;
  #id: SymbolId | null = null; #interval: Interval = '1h'; #tick = 0.01; #step = 0; #since = Infinity; #spans: FlowPage['spans'] = []; #supported = true;
  #minutes = new Map<number, number[]>(); #small: Candle[] = []; #done = false; #pages = 0; #cache = new Map<number, Print | null>();
  #want = Infinity; #gone = new AbortController(); #timer: ReturnType<typeof setTimeout> | undefined; #busy = { flow: false, small: false }; #asked = 0; #fresh = 0;
  constructor(from: Source, changed: () => void) { this.#from = from; this.#changed = changed; }

  /** null 是不画足迹图了，停下来 */
  set(v: { id: SymbolId; interval: Interval; tick: number } | null) {
    if (v && v.id === this.#id && v.interval === this.#interval) return; const same = v?.id === this.#id;
    this.#gone.abort(); this.#gone = new AbortController(); clearTimeout(this.#timer); this.#timer = undefined; this.#busy = { flow: false, small: false }; this.#cache.clear(); this.#small = []; this.#done = false; this.#pages = 0; this.#want = Infinity; this.#asked = this.#fresh = 0;
    if (!same || !v) { this.#minutes.clear(); this.#since = Infinity; this.#step = 0; } this.#id = v?.id ?? null; if (!v) return;
    this.#interval = v.interval; this.#tick = v.tick; this.#supported = !isPair(v.id); if (isPair(v.id)) this.#done = true;
  }
  get step() { return this.#step; }
  /** 真实成交从什么时候开始有 */
  get since() { return this.#since; }
  /** 画的时候说一声要看到多早。price 用来定一格多高 */
  need(time: number, price: number) {
    if (!this.#id) return; if (!this.#step && price > 0) this.#step = flowStep(price, this.#tick);
    if (time < this.#want) { this.#want = time; clearTimeout(this.#timer); this.#timer = undefined; } this.#timer ??= setTimeout(() => this.#tickle(), this.#asked ? 250 : 0);
  }
  /** 开始时间是 t 的那根 */
  print(t: number): Print | null {
    const had = this.#cache.get(t); if (had !== undefined) return had; if (!this.#step) return null; const end = nextTime(this.#interval, t), cells = new Map<number, Cell>(); let real = false;
    if (this.#whole(t, end)) { real = true; for (const [m, list] of this.#within(t, end)) if (m >= t && m < end) for (let n = 0; n < list.length; n += 3) { const at = cells.get(list[n]!); if (at) { at[0] += list[n + 1]!; at[1] += list[n + 2]!; } else cells.set(list[n]!, [list[n + 1]!, list[n + 2]!]); } }
    if (!cells.size) { real = false; const all = this.#small; let i = lowest(all, t); for (; i < all.length && all[i]!.time < end; i++) spread(all[i]!, this.#step, cells); }
    const out = cells.size ? { cells, real } : null; this.#cache.set(t, out); return out;
  }
  /** 这一根里的成交是不是都有。最后一段一直到现在 */
  #whole(t: number, end: number) { const n = this.#spans.length - 1; return t >= this.#since && this.#spans.some(([a, b], i) => a <= t && (i === n || end <= b)); }
  #within(t: number, end: number): Iterable<[number, number[]]> { if ((end - t) / MINUTE > this.#minutes.size) return this.#minutes; const out: [number, number[]][] = []; for (let m = t; m < end; m += MINUTE) { const l = this.#minutes.get(m); if (l) out.push([m, l]); } return out; }
  #tickle() { this.#timer = undefined; if (!this.#id) return; this.#asked++; void this.#trades(); void this.#candles(); this.#timer = setTimeout(() => this.#tickle(), EVERY); }
  /** 改了哪一段，那一段的 K 线重新算 */
  #touch(from: number, to: number) { for (const t of this.#cache.keys()) if (t <= to && nextTime(this.#interval, t) > from) this.#cache.delete(t); this.#changed(); }
  async #trades() {
    if (!this.#supported || this.#busy.flow || intervalMs(this.#interval) > 864e5 || document.hidden) return; this.#busy.flow = true; const { signal } = this.#gone;
    // 还没取到想看的那么早，就接着取
    try { while (await this.#pull(signal)); } catch { /* 下一轮再试 */ } finally { if (!signal.aborted) this.#busy.flow = false; }
  }
  async #pull(signal: AbortSignal): Promise<boolean> {
    const have = Number.isFinite(this.#since) ? this.#since : undefined, last = Math.max(0, ...have === undefined ? [] : [lastKey(this.#minutes)]);
    const p = await this.#from.flow(this.#id!, Math.max(0, Math.floor(Number.isFinite(this.#want) ? this.#want : 0)), have, have === undefined ? undefined : last || have, signal); if (signal.aborted) return false;
    if (p.since === null) { this.#supported = false; return false; }
    if (p.step !== this.#step || have !== undefined && p.since > have) { this.#minutes.clear(); this.#step = p.step; this.#cache.clear(); }
    const times = p.minutes.map(m => m[0]), from = Math.min(p.since, ...times); for (const [m, cells] of p.minutes) this.#minutes.set(m, cells); const grew = p.since !== this.#since; this.#since = p.since; this.#spans = p.spans;
    if (times.length || grew) this.#touch(grew ? from : Math.min(...times), Date.now());
    return p.more && p.since > this.#want && p.since !== have;
  }
  async #candles() {
    if (this.#busy.small || document.hidden) return; this.#busy.small = true; const { signal } = this.#gone;
    try { while (await this.#older(signal)); } catch { /* 下一轮再试 */ } finally { if (!signal.aborted) this.#busy.small = false; }
  }
  async #older(signal: AbortSignal): Promise<boolean> {
    const lower = lowerOf(this.#interval), first = this.#small[0]?.time, back = !this.#done && this.#pages < PAGES && (first === undefined || first > this.#want), now = Date.now(); if (!back && (this.#supported || now - this.#fresh < 5000 || isPair(this.#id!))) return false;
    const p = await this.#from.page(this.#id!, lower, back ? first : undefined, signal); if (signal.aborted) return false; if (!back || first === undefined) this.#fresh = now;
    const got = p.candles; if (back) { this.#pages++; if (!p.hasMore || !got.length) this.#done = true; }
    if (got.length) { const all = new Map([...this.#small, ...got].map(c => [c.time, c])); this.#small = [...all.values()].sort((a, b) => a.time - b.time); this.#touch(got[0]!.time, got.at(-1)!.time); }
    return back && !this.#done && this.#pages < PAGES && !!this.#small[0] && this.#small[0].time > this.#want;
  }
}
const lastKey = (m: ReadonlyMap<number, unknown>) => { let out = 0; for (const k of m.keys()) if (k > out) out = k; return out; };
function lowest(all: readonly Candle[], t: number) { let a = 0, b = all.length; while (a < b) { const m = (a + b) >> 1; if (all[m]!.time < t) a = m + 1; else b = m; } return a; }
