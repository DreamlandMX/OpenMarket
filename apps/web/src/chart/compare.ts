import { registerOverlay, type Chart, type Coordinate, type IndicatorCreate, type KLineData, type OverlayFigure, type YAxis } from 'klinecharts';
import { compute, indicatorOf, isSpread, lineName, type Candle, type HistoryPage, type Interval, type SymbolId } from '@om/shared';
import type { Compared } from '../lib/compared.ts';
import { fixed, signed } from '../lib/labels.ts';
import { alongside } from './axis.ts';
import { CLOSE, feedOf, foreign, isOff, MAIN, nameOf, OPEN, paneOf, widthOf, type Added, type Rows as Remote } from './indicators.ts';
import { beside, label, line, TAG_ROUND } from './overlays.ts';
import type { Tag } from './tags.ts';

type Bar = Pick<KLineData, 'timestamp' | 'close'> & Partial<Pick<KLineData, 'high' | 'low'>>;
type Closes = Pick<ReadonlyMap<number, number>, 'get'>;
type Rows = ReadonlyMap<number, Record<string, number>>;
/** 画面里的 K 线。to 不包含 */
interface Screen { bars: Bar[]; from: number; to: number }
export interface Source { page: (id: SymbolId, interval: Interval, to: number | undefined, signal: AbortSignal) => Promise<HistoryPage>; follow: (id: SymbolId, interval: Interval, last: number | undefined, push: (c: Candle) => void) => () => void }
interface Series { bars: Map<number, Candle>; closes: Closes; /** 数据变一次加一 */ version: number; /** 算好的指标，数据或参数变了再算 */ made: Map<string, { key: string; rows: Rows }>; first: number | undefined; hasMore: boolean; busy: boolean; error: string; abort: AbortController; stop?: () => void }

/** 砖形图里同一根 K 线的几块砖，时间各差 1 毫秒，要退回到那根 K 线的时间 */
const closeAt = (closes: Closes, time = NaN) => closes.get(time) ?? closes.get(time - time % 60_000);
/** 画面里第一根两边都有的 K 线，从它开始算 0%。没有时是 -1 */
export function startOf(bars: readonly Bar[], closes: Closes, from: number, to: number) { for (let i = from; i < to; i++) if (closeAt(closes, bars[i]!.timestamp) !== undefined) return i; return -1; }
/** 第 i 根的涨跌幅，0.1 是涨 10%。对不上时间就没有 */
export const changeAt = (bars: readonly Bar[], closes: Closes, start: number, i: number) => { const now = closeAt(closes, bars[i]?.timestamp), base = closeAt(closes, bars[start]?.timestamp); return now === undefined || !base ? undefined : now / base - 1; };
/** 从第 i 根往回找最近有数据的一根。刚开盘时对比品种可能还没有成交 */
export function changeBy(bars: readonly Bar[], closes: Closes, start: number, i: number) { for (; i >= start; i--) { const v = changeAt(bars, closes, start, i); if (v !== undefined) return v; } return undefined; }

const NAME = 'om_compare', ID = 'om-compare', PANE = 'candle_pane', TAG = 18;
/** 图表库会整份复制传进去的内容，所以只给一个版本号，内容从这里拿 */
const owners = new WeakMap<Chart, Compare>();
registerOverlay<number>({
  name: NAME, totalStep: 2, needDefaultPointFigure: false, needDefaultXAxisFigure: false, needDefaultYAxisFigure: false, lock: true,
  createPointFigures: ({ chart, bounding, xAxis, yAxis }) => xAxis && yAxis ? owners.get(chart)?.lines(i => xAxis.convertToPixel(i), yAxis, bounding.width) ?? [] : [],
  createYAxisFigures: ({ chart, bounding, yAxis }) => yAxis ? owners.get(chart)?.tags(yAxis, bounding) ?? [] : [],
});

let tags = 0, versions = 0;
/** 画在 K 线上的那些。单独一格的和主图的指标一起排，看 guestsOf */
const overlays = (c: Compared) => (c.lines ?? []).filter(a => !a.hidden && paneOf(a, c.lines!) === MAIN);
/** 一条对比现在怎么画。to 把它的价格换到主图的价格上 */
interface Shown { c: Compared; s: Series; closes: Closes; start: number; to: (v: number) => number }
export interface LineReading { id: string; name: string; values: number[] }
export interface Reading { item: Compared; /** 0.1 是涨 10%。价差是和起点差多少 */ value: number | undefined; /** 写好的数值 */ text: string; lines: LineReading[]; /** 从这一根开始算，和主图不同时才有 */ since: number | undefined; note: '' | 'loading' | 'none'; error: string }

/** 一格图的对比品种：取数、接实时行情、画线。只画主图上有的那些时间，所以回放时不会露出后面的走势 */
export class Compare {
  readonly #source: Source; readonly #css: (name: string) => string; readonly #changed: () => void; readonly #place: (axis: YAxis) => Tag[];
  #chart: Chart | null = null; #items: Compared[] = []; #codes: (id: SymbolId) => string = id => id; #interval: Interval | null = null; #need: number | undefined; #all = new Map<SymbolId, Series>(); #frame = 0; #version = 0; readonly #tag = ++tags; #sent = new Map<string, number>();
  /** place 把标签排开，不盖住现价和别的标签 */
  constructor(source: Source, css: (name: string) => string, changed: () => void, place: (axis: YAxis) => Tag[]) { this.#source = source; this.#css = css; this.#changed = changed; this.#place = place; }
  get on() { return this.#items.length > 0; }
  /** 从大家都有数据的那一根算起。上市晚的不会从半路按 0% 起步 */
  #common = false;
  get common() { return this.#common; }
  share(on: boolean) { if (on === this.#common) return; this.#common = on; this.draw(); this.#changed(); }
  /** 0% 是第几根 */
  #zero(v: Screen) { if (!this.#common) return v.from; let at = v.from; for (const c of this.#items) if (!c.hidden) { const s = this.#all.get(c.id); if (s && !(s.hasMore && (s.first === undefined || s.first > (v.bars[v.from]?.timestamp ?? 0)))) at = Math.max(at, startOf(v.bars, s.closes, v.from, v.to)); } return at; }
  #base(v: Screen) { return v.bars[this.#zero(v)]?.close; }

  attach(k: Chart) {
    this.#chart = k; owners.set(k, this); alongside.set(k, { on: () => this.on, range: () => this.#range(), base: () => this.#common ? this.#base(this.#view()) : undefined });
    return () => { cancelAnimationFrame(this.#frame); for (const id of [...this.#all.keys()]) this.#drop(id); for (const id of this.#sent.keys()) foreign.delete(`${this.#tag} ${id}`); this.#sent.clear(); this.#interval = null; owners.delete(k); alongside.delete(k); this.#chart = null; };
  }
  set(items: Compared[], interval: Interval, codes: (id: SymbolId) => string) {
    this.#items = items; this.#codes = codes;
    if (interval !== this.#interval) { for (const id of [...this.#all.keys()]) this.#drop(id); this.#interval = interval; this.#need = undefined; }
    for (const id of [...this.#all.keys()]) if (!items.some(c => c.id === id)) this.#drop(id);
    for (const { id } of items) if (!this.#all.has(id)) { const bars = new Map<number, Candle>(), s: Series = { bars, closes: { get: t => bars.get(t)?.close }, version: ++versions, made: new Map(), first: undefined, hasMore: true, busy: false, error: '', abort: new AbortController() }; this.#all.set(id, s); void this.#fill(id, s); }
    const below = items.flatMap(c => (c.lines ?? []).filter(a => paneOf(a, c.lines!) !== MAIN).map(a => a.id));
    for (const id of this.#sent.keys()) if (!below.includes(id)) { foreign.delete(`${this.#tag} ${id}`); this.#sent.delete(id); }
    for (const id of below) if (!this.#sent.has(id)) { this.#sent.set(id, 0); foreign.set(`${this.#tag} ${id}`, bars => this.#aligned(id, bars)); }
    this.draw();
  }
  /** 这个品种换了一家数据，整条重新取 */
  renew(id: SymbolId) { if (!this.#all.has(id) || !this.#interval) return; this.#drop(id); this.set(this.#items, this.#interval, this.#codes); }
  #line(id: string) { for (const c of this.#items) { const a = c.lines?.find(x => x.id === id), s = a && this.#all.get(c.id); if (a && s) return { a, s, lines: c.lines! }; } return undefined; }
  /** 单独一格的指标：它自己的每一根算好，再按时间放到主图的每一根上。对不上的空着 */
  #aligned(id: string, bars: readonly { timestamp: number }[]) {
    const at = this.#line(id); if (!at) return bars.map(() => ({})); const rows = this.#rows(at.s, at.a, at.lines);
    return bars.map(({ timestamp: t }) => { const time = rows.has(t) ? t : t - t % 60_000, row = rows.get(time), bar = at.s.bars.get(time); return row && bar ? { ...row, [OPEN]: bar.open, [CLOSE]: bar.close } : {}; });
  }
  /** 给图表库的取数口。rev 变了它才重算 */
  remote = (a: Pick<Added, 'id'>): Remote => { const rev = this.#line(a.id)?.s.version ?? 0; if (this.#sent.has(a.id)) this.#sent.set(a.id, rev); return { key: `${this.#tag} ${a.id}`, rev }; };
  /** 主图最早到哪一根，对比品种也要取到那里 */
  reach(first: number | undefined) { this.#need = first; if (first !== undefined) for (const [id, s] of this.#all) void this.#fill(id, s); this.draw(); }
  #drop(id: SymbolId) { const s = this.#all.get(id); this.#all.delete(id); s?.abort.abort(); s?.stop?.(); }

  async #fill(id: SymbolId, s: Series) {
    if (s.busy) return; s.busy = true; const interval = this.#interval!, { signal } = s.abort;
    while (s.hasMore && (s.first === undefined || this.#need !== undefined && s.first > this.#need)) {
      try {
        const got = await this.#source.page(id, interval, s.first, signal); if (signal.aborted) return;
        const { first } = s, older = got.candles.filter(c => first === undefined || c.time < first);
        for (const c of older) s.bars.set(c.time, c); s.version = ++versions;
        s.first = older[0]?.time ?? first; s.hasMore = got.hasMore && older.length > 0; s.error = '';
        s.stop ??= this.#source.follow(id, interval, older.at(-1)?.time, c => { s.bars.set(c.time, c); s.version = ++versions; s.first ??= c.time; this.draw(); });
      } catch (e) { if (signal.aborted) return; s.error = (e as Error).message; this.draw(); await new Promise(r => setTimeout(r, 3000)); if (signal.aborted) return; }
      this.draw();
    }
    s.busy = false;
  }

  #view(): Screen { const k = this.#chart, bars = k?.getDataList() ?? [], r = k?.getVisibleRange(); return { bars, from: Math.max(0, r?.from ?? 0), to: Math.min(bars.length, r?.to ?? 0) }; }
  #start(id: SymbolId, v: Screen): { closes: Closes; start: number; note: Reading['note'] } {
    const s = this.#all.get(id), left = v.bars[v.from]?.timestamp; if (!s || left === undefined) return { closes: new Map(), start: -1, note: 'loading' };
    // 前面的还没取到，这时算出来的起点不对，先不画
    if (s.hasMore && (s.first === undefined || s.first > left)) return { closes: s.closes, start: -1, note: 'loading' };
    const own = startOf(v.bars, s.closes, v.from, v.to), zero = this.#zero(v), start = own < 0 || own >= zero ? own : startOf(v.bars, s.closes, zero, v.to); return { closes: s.closes, start, note: start < 0 ? 'none' : '' };
  }
  #shown(): { v: Screen; list: Shown[] } {
    const v = this.#view(), base = this.#base(v); if (!base) return { v, list: [] };
    return { v, list: this.#items.filter(c => !c.hidden).flatMap(c => { const { closes, start } = this.#start(c.id, v), s = this.#all.get(c.id); return s && start >= 0 ? [{ c, s, closes, start, to: this.#to(c.id, v, base, closes, start) }] : []; }) };
  }
  /** 普通品种和比值：起点对齐，涨跌幅一样就一样高。价差可能是零和负数，没有涨跌幅，只能把它这一段的高低撑满主图这一段的高低 */
  #to(id: SymbolId, v: Screen, base: number, closes: Closes, start: number): (x: number) => number {
    if (!isSpread(id)) { const first = closeAt(closes, v.bars[start]?.timestamp)!; return x => base * x / first; }
    let low = Infinity, high = -Infinity, from = Infinity, to = -Infinity;
    for (let i = v.from; i < v.to; i++) { const b = v.bars[i]!, x = closeAt(closes, b.timestamp); if (x !== undefined) { low = Math.min(low, x); high = Math.max(high, x); } from = Math.min(from, b.low ?? b.close); to = Math.max(to, b.high ?? b.close); }
    return x => high > low ? from + (x - low) / (high - low) * (to - from) : (from + to) / 2;
  }
  /** 按它自己的每一根算，不受主图缺哪几根影响。all 是它的全部指标，来源从里面找 */
  #rows(s: Series, a: Added, all: readonly Added[] = []): Rows {
    const feed = feedOf(a, all), key = `${s.version} ${a.code} ${a.params} ${JSON.stringify(feed)}`, old = s.made.get(a.id); if (old?.key === key) return old.rows;
    const bars = [...s.bars.values()].sort((x, y) => x.time - y.time), out = compute(indicatorOf(a.code)!, bars.map(b => ({ ...b, timestamp: b.time })), a.params, feed), rows = new Map(bars.map((b, i) => [b.time, out[i]!])); s.made.set(a.id, { key, rows }); return rows;
  }
  /** 对比线的最低和最高，换成主图的价格，价格轴按它留地方 */
  #range(): [number, number] | null {
    const { v, list } = this.#shown(); let low = Infinity, high = -Infinity; const see = (y: number) => { if (Number.isFinite(y)) { low = Math.min(low, y); high = Math.max(high, y); } };
    for (const { c, s, closes, start, to } of list) {
      const rows = overlays(c).map(a => this.#rows(s, a, c.lines));
      for (let i = start; i < v.to; i++) { const t = v.bars[i]!.timestamp, x = closeAt(closes, t); if (x === undefined) continue; see(to(x)); const b = c.candle && s.bars.get(t); if (b) { see(to(b.high)); see(to(b.low)); } for (const r of rows) for (const y of Object.values(r.get(t) ?? {})) see(to(y)); }
    }
    return low <= high ? [low, high] : null;
  }
  #color(c: Compared) { return c.paint ?? this.#css(`--cmp${c.color + 1}`); }

  lines(x: (i: number) => number, axis: YAxis, width: number): OverlayFigure[] {
    const { v, list } = this.#shown(), out: OverlayFigure[] = [], bar = this.#chart?.getBarSpace?.().gapBar ?? 1;
    const path = (start: number, at: (i: number) => number | undefined, color: string, size: number, dash: boolean) => {
      let part: Coordinate[] = [];
      const end = () => { if (part.length > 1) out.push({ ...line(part, color, { width: size, dash }), ignoreEvent: true }); else if (part[0]) out.push({ type: 'circle', attrs: { ...part[0], r: 1.5 }, styles: { style: 'fill', color }, ignoreEvent: true }); part = []; };
      for (let i = start; i < v.to; i++) { const y = at(i); if (y === undefined || !Number.isFinite(y)) end(); else part.push({ x: x(i), y: axis.convertToPixel(y) }); }
      end();
    };
    for (const { c, s, closes, start, to } of list) {
      const color = this.#color(c), t = (i: number) => v.bars[i]!.timestamp;
      if (c.candle) for (let i = start; i < v.to; i++) { const b = s.bars.get(t(i)); if (b) out.push(...candle(x(i), bar, axis.convertToPixel(to(b.open)), axis.convertToPixel(to(b.high)), axis.convertToPixel(to(b.low)), axis.convertToPixel(to(b.close)), b.close >= b.open, color)); }
      else path(start, i => { const y = closeAt(closes, t(i)); return y === undefined ? undefined : to(y); }, color, 2, false);
      for (const a of overlays(c)) {
        const rows = this.#rows(s, a, c.lines);
        indicatorOf(a.code)!.lines.forEach((l, n) => {
          if (isOff(a, n)) return; const paint = a.colors[n] ?? color, at = (i: number) => { const y = rows.get(t(i))?.[l.key]; return y === undefined ? undefined : to(y); };
          if (l.type === 'dot') for (let i = start; i < v.to; i++) { const y = at(i); if (y !== undefined) out.push({ type: 'circle', attrs: { x: x(i), y: axis.convertToPixel(y), r: 1.5 }, styles: { style: 'fill', color: paint }, ignoreEvent: true }); }
          else path(start, at, paint, widthOf(a, n), true);
        });
      }
    }
    const text = this.#css('--panel'); for (const t of this.#place(axis)) out.push(beside(axis, width, t.y, t.name ?? '', text, t.color));
    return out;
  }
  tags(axis: YAxis, { width, height }: { width: number; height: number }): OverlayFigure[] {
    const text = this.#css('--panel'); return this.#place(axis).filter(t => t.y < height).flatMap(t => [{ type: 'rect', attrs: { x: 0, y: t.y - TAG / 2, width, height: TAG }, styles: { style: 'fill', color: t.color, borderRadius: TAG_ROUND }, ignoreEvent: true }, label(0, t.y, t.text, text)]);
  }
  /** 还没错开的标签 */
  raw(axis: YAxis): Tag[] {
    const { v, list } = this.#shown();
    return list.flatMap(({ c, closes, start, to }) => { let i = v.bars.length - 1; while (i > start && closeAt(closes, v.bars[i]!.timestamp) === undefined) i--; const now = closeAt(closes, v.bars[i]?.timestamp), p = this.#move(c.id, v, closes, start, i, false); return p === undefined || now === undefined ? [] : [{ from: 'compare' as const, name: this.#codes(c.id), color: this.#color(c), text: isSpread(c.id) ? plain(now) : percent(p), y: axis.convertToPixel(to(now)) }]; });
  }

  /** 第 i 根和起点比。by 是那一根没有数据时往回找 */
  #move(id: SymbolId, v: Screen, closes: Closes, start: number, i: number, by: boolean): number | undefined {
    if (!isSpread(id)) return (by ? changeBy : changeAt)(v.bars, closes, start, i);
    const base = closeAt(closes, v.bars[start]?.timestamp); for (; i >= start; i--) { const now = closeAt(closes, v.bars[i]?.timestamp); if (now !== undefined && base !== undefined) return +(now - base).toFixed(10); if (!by) return undefined; } return undefined;
  }
  /** 左上角的数值。at 是光标下的第几根，没有光标时看最后一根 */
  readings(at: number): { from: number | undefined; main: number | undefined; rows: Reading[] } {
    const v = this.#view(), zero = this.#zero(v), base = v.bars[zero], hover = !!v.bars[at], i = hover ? at : v.bars.length - 1, now = v.bars[i];
    return { from: base?.timestamp, main: base?.close && now && i >= zero ? now.close / base.close - 1 : undefined, rows: this.#items.map(item => {
      const { closes, start, note } = this.#start(item.id, v), value = start < 0 || hover && i < start ? undefined : this.#move(item.id, v, closes, start, i, !hover), s = this.#all.get(item.id), t = now?.timestamp;
      const lines = !s || t === undefined ? [] : overlays(item).map(a => { const d = indicatorOf(a.code)!, row = this.#rows(s, a, item.lines).get(t); return { id: a.id, name: nameOf(a, item.lines!), values: d.lines.flatMap(l => row?.[l.key] === undefined ? [] : [row[l.key]!]) }; });
      return { item, value, text: value === undefined ? '' : moveText(item.id, value), lines, since: start > zero ? v.bars[start]!.timestamp : undefined, note, error: this.#all.get(item.id)?.error ?? '' };
    }) };
  }

  /** 表格要的一次给全：先找好各自的起点，再问每一根。起点左边的也从同一根算 */
  table(): (at: number) => Map<SymbolId, number> {
    const v = this.#view(), all = this.#items.map(c => ({ id: c.id, ...this.#start(c.id, v) })).filter(x => x.start >= 0);
    return at => new Map(all.flatMap(({ id, closes, start }) => { const p = this.#move(id, v, closes, start, at, false); return p === undefined ? [] : [[id, p] as const]; }));
  }

  /** 一帧最多画一次 */
  draw() { cancelAnimationFrame(this.#frame); this.#frame = requestAnimationFrame(() => this.#draw()); }
  #draw() {
    const k = this.#chart; if (!k) return; const has = k.getOverlays({ id: ID }).length > 0;
    if (!this.#items.length) { if (!has) return; k.removeOverlay({ id: ID }); }
    else { const next = { id: ID, points: [{ value: 0 }], extendData: ++this.#version }; if (has) k.overrideOverlay(next); else k.createOverlay({ name: NAME, paneId: PANE, groupId: ID, zLevel: -1, ...next }); }
    // 单独一格的指标，它的数据变了就让图表库重算
    for (const [id, was] of this.#sent) { const rev = this.#line(id)?.s.version; if (rev !== undefined && rev !== was && k.getIndicators({ id }).length) k.overrideIndicator({ id, extendData: { rows: this.remote({ id }) } } as unknown as IndicatorCreate); }
    // 对比线变高变低时，价格轴也要重算。图表库没有公开的办法，升级 klinecharts 时要检查
    (k as unknown as { layout(o: object): void }).layout({ measureWidth: true, update: true, buildYAxisTick: true }); this.#changed();
  }
}
export const percent = (v: number) => `${signed(v * 100)}%`;
/** 价差没有百分比，写和起点差多少 */
const digits = (v: number) => Math.abs(v) >= 1000 ? 1 : Math.abs(v) >= 1 || v === 0 ? 2 : Math.min(8, 3 - Math.floor(Math.log10(Math.abs(v))));
export const plain = (v: number) => fixed(v, digits(v));
export const moveText = (id: SymbolId, v: number) => isSpread(id) ? signed(v, digits(v)) : percent(v);
/** 涨的空心，跌的实心，只用一种颜色，免得和主图的红绿混在一起 */
function candle(x: number, width: number, open: number, high: number, low: number, close: number, up: boolean, color: string): OverlayFigure[] {
  const top = Math.min(open, close), bottom = Math.max(open, close), wick = (from: number, to: number): OverlayFigure[] => to - from < 0.5 ? [] : [{ ...line([{ x, y: from }, { x, y: to }], color, { width: 1, dash: false }), ignoreEvent: true }];
  if (width < 3) return wick(Math.min(high, low), Math.max(high, low, Math.min(high, low) + 1));
  return [...wick(Math.min(high, low), top), ...wick(bottom, Math.max(high, low)), { type: 'rect', attrs: { x: x - width / 2 + 0.5, y: top, width: width - 1, height: Math.max(1, bottom - top) }, styles: { style: up ? 'stroke' : 'fill', color, borderColor: color, borderSize: 1 }, ignoreEvent: true }];
}
