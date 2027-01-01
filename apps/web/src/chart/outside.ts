import { TURN, turning } from './shades.ts';
import type { Chart, IndicatorCreate } from 'klinecharts';
import { compute, isUsStock, floorTime, indicatorOf, isPair, nextTime, type Candle, type Instrument, type Interval, type OiPeriod, type Past, type PointPage, type SymbolId } from '@om/shared';
import type { Source } from './compare.ts';
import { CLOSE, everyOf, feedOf, foreign, isOutside, MOVE, OPEN, type Added, type Rows as Remote } from './indicators.ts';

type Row = Record<string, number>;
export interface Sources extends Source { points: (id: SymbolId, kind: 'funding' | 'oi', period: OiPeriod, to: number | undefined, signal: AbortSignal) => Promise<PointPage>; reports: (id: SymbolId, signal: AbortSignal) => Promise<Past[]> }

/** 图上每一根到什么时候为止。砖形图里几块砖的时间各差 1 毫秒，先退回到那根 K 线的开头 */
export const endsOf = (bars: readonly { timestamp: number }[], interval: Interval) => bars.map(b => nextTime(interval, floorTime(interval, b.timestamp)));
/** 每一根收盘时，已经有的数据里最新的是第几个。times 从旧到新，还没有时是 -1 */
export function latest(ends: readonly number[], times: readonly number[]): number[] { let j = -1; return ends.map(end => { while (j + 1 < times.length && times[j + 1]! <= end) j++; return j; }); }

/** 用别的周期算好，再放到图上。只用已经收盘的，所以画出来以后不会再变，回放时也不会提前露出来 */
export function stretched(a: Added, all: readonly Added[], every: Interval, own: readonly Candle[], ends: readonly number[], now: number, us = false): Row[] {
  const d = indicatorOf(a.code)!, made = compute(d, own.map(b => ({ ...b, timestamp: b.time })), a.params, feedOf(a, all), us), closes = own.map(b => nextTime(every, b.time)), cap = Math.max(now, own.at(-1)?.time ?? 0);
  const turns = [...d.lines.filter(l => l.fade).map(l => l.key), ...turning(a.code)], rows = made.map((r, i): Row => { const b = own[i]!, out: Row = { ...r, [OPEN]: b.open, [CLOSE]: b.close }; for (const l of d.lines) if (l.tone === 'move') out[MOVE + l.key] = (r[l.key] ?? 0) - (made[i - 1]?.[l.key] ?? 0); else if (l.tone === 'candle') out[MOVE + l.key] = b.close - b.open; for (const k of turns) if (r[k] !== undefined) out[TURN + k] = r[k] - (made[i - 1]?.[k] ?? 0); return out; });
  return latest(ends.map(e => Math.min(e, cap)), closes).map(j => rows[j] ?? {});
}
/** 最近 n 次涨跌的相关性。两边都有数据的 K 线才算，所以一边停盘不影响 */
export function correlation(bars: readonly { timestamp: number; close: number }[], other: (time: number) => number | undefined, n: number): (number | undefined)[] {
  const xs: number[] = [], ys: number[] = []; let px: number | undefined, py: number | undefined, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
  const move = (now: number, was: number) => was > 0 && now > 0 ? now / was - 1 : now - was, add = (x: number, y: number, s: 1 | -1) => { sx += s * x; sy += s * y; sxx += s * x * x; syy += s * y * y; sxy += s * x * y; };
  return bars.map(b => {
    const y = other(b.timestamp) ?? other(b.timestamp - b.timestamp % 60_000); if (y === undefined) return undefined;
    if (px !== undefined && py !== undefined) { xs.push(move(b.close, px)); ys.push(move(y, py)); add(xs.at(-1)!, ys.at(-1)!, 1); if (xs.length > n) add(xs[xs.length - n - 1]!, ys[ys.length - n - 1]!, -1); }
    px = b.close; py = y; if (xs.length < n) return undefined;
    const vx = sxx - sx * sx / n, vy = syy - sy * sy / n; return vx > 1e-18 && vy > 1e-18 ? Math.max(-1, Math.min(1, (sxy - sx * sy / n) / Math.sqrt(vx * vy))) : undefined;
  });
}
/** 资金费率：一根 K 线里结算了几次就取平均，没有结算的接着用上一次的 */
export function settled(points: readonly (readonly [number, number])[], ends: readonly number[]): (number | undefined)[] {
  const at = latest(ends, points.map(p => p[0])); return at.map((j, i) => { if (j < 0) return undefined; const from = Math.min(j, i ? at[i - 1]! + 1 : j); let s = 0; for (let n = from; n <= j; n++) s += points[n]![1]; return s / (j - from + 1); });
}
/** 图的周期越短，持仓量记得越密。前面密的没有了，用一天一次的接上 */
export const oiPeriod = (ms: number): OiPeriod => ms < 36e5 ? '5m' : ms < 864e5 ? '1H' : '4H';

type Want = { kind: 'bars'; id: SymbolId; interval: Interval; warm: number } | { kind: 'funding'; id: SymbolId } | { kind: 'oi'; id: SymbolId; period: OiPeriod } | { kind: 'company'; id: SymbolId };
interface Series { want: Want; bars: Map<number, Candle>; points: Map<number, number>; reports: Past[]; first: number | undefined; hasMore: boolean; busy: boolean; done: boolean; error: string; none: string; from: string; version: number; abort: AbortController; stop?: () => void; again?: ReturnType<typeof setTimeout> }
const keyOf = (w: Want) => [w.kind, w.id, w.kind === 'bars' ? w.interval : w.kind === 'oi' ? w.period : ''].join(' ');
/** 大周期往前最多取多少根，资金费率最多往回一年 */
const MOST = 20_000, YEAR = 366 * 864e5, FRESH = 5 * 60_000;
let tags = 0, versions = 0;

/** 主图的 K 线算不出来的指标，数值从这里取：别的周期、别的品种、资金费率、持仓量、财报 */
export class Outside {
  readonly #source: Sources; readonly #changed: () => void; readonly #now: () => number; readonly #tag = `out${++tags}`;
  #chart: Chart | null = null; #items: readonly Added[] = []; #symbol: Instrument | null = null; #interval: Interval = '1d'; #need: number | undefined; #frame = 0; readonly #all = new Map<string, Series>(); readonly #sent = new Map<string, number>(); readonly #made = new Map<string, { key: string; rows: Row[] }>();
  constructor(source: Sources, changed: () => void, now: () => number = Date.now) { this.#source = source; this.#changed = changed; this.#now = now; }

  attach(k: Chart) { this.#chart = k; return () => { cancelAnimationFrame(this.#frame); for (const key of [...this.#all.keys()]) this.#drop(key); for (const id of this.#sent.keys()) foreign.delete(`${this.#tag} ${id}`); this.#sent.clear(); this.#made.clear(); this.#items = []; this.#chart = null; }; }
  set(items: readonly Added[], symbol: Instrument, interval: Interval) {
    if (this.#symbol?.id !== symbol.id || this.#interval !== interval) { this.#need = undefined; this.#made.clear(); }
    this.#items = items; this.#symbol = symbol; this.#interval = interval; const mine = items.filter(a => isOutside(a, items, interval)), wants = new Map<string, Want>();
    for (const a of mine) for (const w of this.#wants(a)) { const key = keyOf(w), had = wants.get(key); wants.set(key, had?.kind === 'bars' && w.kind === 'bars' ? { ...w, warm: Math.max(had.warm, w.warm) } : w); }
    for (const key of [...this.#all.keys()]) if (!wants.has(key)) this.#drop(key);
    for (const [key, want] of wants) { const had = this.#all.get(key); if (had) had.want = want; else this.#all.set(key, { want, bars: new Map(), points: new Map(), reports: [], first: undefined, hasMore: true, busy: false, done: false, error: '', none: '', from: '', version: ++versions, abort: new AbortController() }); }
    for (const id of [...this.#sent.keys()]) if (!mine.some(a => a.id === id)) { foreign.delete(`${this.#tag} ${id}`); this.#sent.delete(id); this.#made.delete(id); }
    for (const a of mine) if (!this.#sent.has(a.id)) { this.#sent.set(a.id, 0); foreign.set(`${this.#tag} ${a.id}`, bars => this.#rows(a.id, bars as { timestamp: number; close: number }[])); }
    this.#fillAll();
  }
  #wants(a: Added): Want[] {
    const id = this.#symbol!.id, need = indicatorOf(a.code)!.needs;
    if (need === 'other') return a.with && a.with.id !== id ? [{ kind: 'bars', id: a.with.id, interval: this.#interval, warm: a.params[0]! + 10 }] : [];
    if (need === 'funding') return isPair(id) ? [] : [{ kind: 'funding', id }]; if (need === 'company') return isPair(id) ? [] : [{ kind: 'company', id }];
    if (need === 'oi') return isPair(id) ? [] : [{ kind: 'oi', id, period: oiPeriod(nextTime(this.#interval, 0)) }, { kind: 'oi', id, period: '1D' }];
    return [{ kind: 'bars', id, interval: everyOf(a, this.#items)!, warm: Math.max(300, ...a.params.map(p => p * 3)) }];
  }
  #of(a: Added) { return this.#wants(a).flatMap(w => this.#all.get(keyOf(w)) ?? []); }
  /** 主图最早到哪一根，这边也要取到那里 */
  reach(first: number | undefined) { this.#need = first; if (first !== undefined) this.#fillAll(); }
  /** 这个品种换了一家数据，它的 K 线重新取 */
  renew(id: SymbolId) { let some = false; for (const [key, s] of [...this.#all]) if (s.want.kind === 'bars' && s.want.id === id) { this.#drop(key); some = true; } if (some && this.#symbol && this.#interval) this.set(this.#items, this.#symbol, this.#interval); }
  #drop(key: string) { const s = this.#all.get(key); this.#all.delete(key); s?.abort.abort(); s?.stop?.(); clearTimeout(s?.again); }
  #fillAll() { for (const s of this.#all.values()) void this.#fill(s); }

  #lacks(s: Series): boolean {
    if (!s.done) return true; if (!s.hasMore || this.#need === undefined || s.first === undefined) return false; const { want } = s;
    if (want.kind === 'bars') { if (s.bars.size >= MOST) return false; let before = 0; for (const t of s.bars.keys()) if (t < this.#need && ++before >= want.warm) return false; return true; }
    // 密的只取近的，再往前由一天一次的接上
    if (want.kind === 'oi' && want.period !== '1D' && s.points.size >= 3000) return false;
    return s.first > (want.kind === 'funding' ? Math.max(this.#need, this.#now() - YEAR) : this.#need);
  }
  async #fill(s: Series) {
    if (s.busy) return; s.busy = true; const { signal } = s.abort;
    while (this.#lacks(s)) {
      try { await this.#take(s, signal); if (signal.aborted) return; s.done = true; s.error = ''; s.version = ++versions; }
      catch (e) { if (signal.aborted) return; s.error = (e as Error).message; this.draw(); await new Promise(r => setTimeout(r, 5000)); if (signal.aborted) return; }
      this.draw();
    }
    s.busy = false;
  }
  async #take(s: Series, signal: AbortSignal) {
    const { want } = s;
    if (want.kind === 'company') { s.reports = await this.#source.reports(want.id, signal); s.hasMore = false; s.none = s.reports.length ? '' : '没有这家公司的季度财报'; return; }
    if (want.kind === 'bars') {
      const got = await this.#source.page(want.id, want.interval, s.first, signal); if (signal.aborted) return; const { first } = s, older = got.candles.filter(c => first === undefined || c.time < first);
      for (const c of older) s.bars.set(c.time, c); s.first = older[0]?.time ?? first; s.hasMore = got.hasMore && older.length > 0;
      const forming = want.interval === this.#interval && want.id !== this.#symbol?.id;
      // 大周期只用收盘的，没收盘时的每次跳动不用重算
      s.stop ??= this.#source.follow(want.id, want.interval, older.at(-1)?.time, c => { const fresh = !s.bars.has(c.time); s.bars.set(c.time, c); s.first ??= c.time; if (fresh || forming) { s.version = ++versions; this.draw(); } }); return;
    }
    const got = await this.#source.points(want.id, want.kind, want.kind === 'oi' ? want.period : '1D', s.first, signal); if (signal.aborted) return;
    for (const [t, v] of got.points) s.points.set(t, v); s.first = got.points[0] ? Math.min(got.points[0][0], s.first ?? Infinity) : s.first; s.hasMore = got.hasMore; s.none = s.points.size ? '' : got.none ?? '没有历史数据'; if (got.from) s.from = got.from;
    if (!got.none) s.again ??= setTimeout(() => void this.#renew(s), FRESH);
  }
  /** 隔几分钟取一次最新的 */
  async #renew(s: Series) {
    const { want } = s, { signal } = s.abort; if (want.kind !== 'funding' && want.kind !== 'oi') return;
    try { const got = await this.#source.points(want.id, want.kind, want.kind === 'oi' ? want.period : '1D', undefined, signal); if (signal.aborted) return; const had = s.points.size; for (const [t, v] of got.points) if (s.first === undefined || t >= s.first) s.points.set(t, v); if (s.points.size !== had) { s.version = ++versions; this.draw(); } } catch { /* 下次再取 */ }
    if (!signal.aborted) s.again = setTimeout(() => void this.#renew(s), FRESH);
  }

  #rows(id: string, bars: readonly { timestamp: number; close: number }[]): Row[] {
    const a = this.#items.find(x => x.id === id), blank = () => bars.map((): Row => ({})); if (!a || !this.#symbol) return blank(); const d = indicatorOf(a.code)!, list = this.#of(a); if (d.needs !== 'other' && !list.length) return blank();
    const sorted = (s: Series) => [...s.bars.values()].sort((x, y) => x.time - y.time), one = (vs: (number | undefined)[]) => vs.map((v): Row => v === undefined ? {} : { v });
    if (d.needs === 'other') { const s = list[0]; return s ? one(correlation(bars, t => s.bars.get(t)?.close, a.params[0]!)) : blank(); }
    // 主图每跳一次价都会来问一遍，数据和根数没变就用上次的
    const key = `${list.map(s => s.version)} ${bars.length} ${bars[0]?.timestamp} ${bars.at(-1)?.timestamp} ${a.code} ${a.params} ${JSON.stringify(feedOf(a, this.#items))} ${everyOf(a, this.#items)}`, had = this.#made.get(id); if (had?.key === key) return had.rows;
    const ends = endsOf(bars, this.#interval); let rows: Row[];
    if (d.needs === 'company') { const past = list[0]!.reports, at = latest(ends, past.map(p => Date.parse(`${p.at}T21:00:00Z`))); rows = at.map((j): Row => { const p = past[j]; return !p ? {} : a.code === 'EPS' ? p.eps === undefined ? {} : { v: p.eps } : { ...(p.revenue !== undefined && { rev: p.revenue }), ...(p.income !== undefined && { net: p.income }) }; }); }
    else if (d.needs === 'funding') rows = one(settled([...list[0]!.points].sort((x, y) => x[0] - y[0]), ends));
    else if (d.needs === 'oi') { const near = [...list[0]!.points].sort((x, y) => x[0] - y[0]), from = near[0]?.[0] ?? Infinity, all = [...[...list[1]!.points].filter(p => p[0] < from).sort((x, y) => x[0] - y[0]), ...near]; rows = one(latest(ends, all.map(p => p[0])).map(j => all[j]?.[1])); }
    else rows = stretched(a, this.#items, everyOf(a, this.#items)!, sorted(list[0]!), ends, this.#now(), !!this.#symbol && isUsStock(this.#symbol));
    this.#made.set(id, { key, rows }); return rows;
  }
  /** 给图表库的取数口。用图上的 K 线就能算的没有 */
  remote = (a: Added): Remote | undefined => { if (!this.#sent.has(a.id)) return undefined; const rev = this.#rev(a); this.#sent.set(a.id, rev); return { key: `${this.#tag} ${a.id}`, rev }; };
  #rev(a: Added) { return Math.max(0, ...this.#of(a).map(s => s.version)); }
  /** 名称旁边的说明：数据来自哪里，或者为什么没有 */
  note(a: Added): string {
    if (!this.#sent.has(a.id) || !this.#symbol) return ''; const need = indicatorOf(a.code)!.needs, list = this.#of(a);
    if (need === 'other' && a.with?.id === this.#symbol.id) return '和自己比总是 1，换一个品种'; if (!list.length) return '合成的图没有这项数据';
    const has = list.some(s => s.bars.size || s.points.size || s.reports.length); if (has) return list.find(s => s.from)?.from ?? '';
    return list.some(s => s.error) ? '暂时取不到，过一会儿再试' : list.every(s => s.done) ? list.find(s => s.none)?.none ?? '没有数据' : '正在取数据';
  }
  /** 一帧最多画一次 */
  draw() { cancelAnimationFrame(this.#frame); this.#frame = requestAnimationFrame(() => {
    const k = this.#chart; if (!k) return; for (const [id, was] of this.#sent) { const a = this.#items.find(x => x.id === id); if (a && this.#rev(a) !== was && k.getIndicators({ id }).length) k.overrideIndicator({ id, extendData: { ...k.getIndicators({ id })[0]!.extendData as object, rows: this.remote(a) } } as unknown as IndicatorCreate); }
    this.#changed();
  }); }
}
