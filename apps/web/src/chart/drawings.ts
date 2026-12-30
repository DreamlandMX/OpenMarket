import type { Chart, Coordinate, OverlayCreate, OverlayEvent, Point } from 'klinecharts';
import { DRAWING_POINTS, cleanOptions, hasCaption, hasText, isFree, MAX_CAPTION, isOpen, MAX_DRAWINGS, MAX_DRAWING_NAME, MAX_TEXT, type Drawing, type DrawingOptions, type DrawingPoint, type DrawingTool, type Interval, type SymbolId } from '@om/shared';
import './fib.ts';
import './gann.ts';
import './patterns.ts';
import './analysis.ts';
import './shapes.ts';
import { onPicture } from './pictures.ts';
import { inFrame } from './frames.ts';
import { isFlipped, straight } from './axis.ts';
import { regression } from './lines.ts';
import { SAMPLE_TEXT } from './notes.ts';
import { simplify } from './marks.ts';
import { emptyBook, styleKind, type Book, type DrawingPrefs, type DrawingStore, type Reader, type Style, type Tool } from './drawingStore.ts';
import { align, channelOffset, overlayName, RULER, snapping, type Look } from './overlays.ts';

/** 没选过颜色时用主题里的哪个颜色 */
export const defaultColor = (tool: Tool) => tool === 'text' ? '--ink' : tool === 'aup' ? '--up' : tool === 'adown' ? '--down' : '--accent';
/** 有的点放下后要挪到规定的位置，见 #points */
const isParallel = (tool: string) => tool === 'channel' || tool === 'fibchan', isLevel = (tool: string) => tool === 'flat' || tool === 'disjoint';
const isAdjusted = (tool: string) => isParallel(tool) || isLevel(tool) || tool === 'regress';
const isPosition = (tool: string) => tool === 'long' || tool === 'short';

/** 按住 Shift 时不摆正的：点有规定的位置，或者是图片 */
const LOOSE = new Set<string>(['long', 'short', 'regress', 'image']), THIRD = new Set<string>(['channel', 'fibchan', 'flat', 'disjoint']);
/** 按住 Shift 画成正方形的 */
const BOXES = new Set<string>(['rect', 'ellipse', 'gannbox', 'gannsqf', 'gannsq', 'dprange']);
/** 设置窗口里能改的 */
export interface DrawingChange { points: readonly DrawingPoint[]; color: string | null; width: number; dash: boolean; text: string; name: string; frames: string | undefined; locked: boolean; /** 只有某些工具才有的 */ options: DrawingOptions; /** 以后新画的也用这些 */ always?: boolean }
interface Clock { timestampToDataIndex(t: number): number; dataIndexToTimestamp(i: number): number | null; timestampToFloatIndex(t: number): number; floatIndexToTimestamp(i: number): number | null }

const GROUP = 'om-drawings', PANE = 'candle_pane', PICKED = 'om_picked', NONE: ReadonlySet<string> = new Set();

export type { Tool };
/** 会延长到画面以外的 */
const ENDLESS: ReadonlySet<string> = new Set(['ray', 'extended', 'hline', 'hray', 'vline', 'cross', 'regress', 'pitchfork', 'schiff', 'mschiff', 'fib', 'fibext', 'fibchan', 'fibtime', 'fibfan', 'fibttime', 'fibcirc', 'fibspiral', 'fibarcs', 'fibwedge', 'pitchfan', 'gannbox', 'gannsqf', 'gannsq', 'gannfan', 'cyclic', 'tcycle', 'sine', 'avwap', 'long', 'short', 'forecast', 'text', 'note', 'pnote', 'pin', 'table', 'callout', 'comment', 'plabel', 'image']);
const isDrawTool = (tool: Tool | null): tool is DrawingTool => tool !== null && tool !== 'ruler' && tool !== 'eraser';

export interface DrawingState {
  /** 正在使用的工具，null 是选择模式 */
  tool: Tool | null;
  /** 正在输入文字的那一条，新建的还不在列表里 */
  editing: Drawing | null;
  /** 正在改哪一条的设置 */
  setting: string | null;
  /** 正在挑要放到图上的图片 */
  choosing: boolean;
  /** 画笔类工具正在用的样式，边画边改 */
  pen: Pick<Drawing, 'tool' | 'color' | 'width' | 'dash'> | null;
  /** 图上留着尺子量出的结果 */
  measured: boolean;
  selected: Drawing | null;
  /** 按住 Ctrl 点选的几条，包括 selected。只选了一条时是空的 */
  picked: ReadonlySet<string>;
  /** 这个品种的全部画线，先画的在前 */
  items: Drawing[]; count: number; canUndo: boolean; canRedo: boolean;
  hidden: boolean; magnet: boolean; strong: boolean; snap: boolean;
  /** 画完一条接着画下一条 */
  keep: boolean;
  /** 锁定全部。单独锁定的记在画线自己身上 */
  locked: boolean;
  /** 没锁定、可以删的有几条 */
  free: number;
  /** 其中隐藏着的有几条 */
  freeHidden: number;
  /** 画线已从后台读到。没读到之前不能画，否则保存时会覆盖原来的 */
  ready: boolean;
  error: string;
}

/** 一张图上的画线：负责和图表库同步、撤销重做、按品种保存 */
export class DrawingLayer {
  readonly #store: DrawingStore; readonly #css: (name: string) => string; #book: Book = emptyBook();
  readonly #reader: Reader = {
    changed: () => { this.#set({ selected: this.#still() }); this.redraw(); },
    prefs: p => { this.#set({ ...p }); this.redraw(); },
    say: error => { if (error || this.#state.error) this.#set({ error }); },
  };
  #chart: Chart | null = null; #symbol: SymbolId | null = null; #precision = 2; /** 图上写几位小数。存的价格还是按品种自己的 */ #shown = 2; #interval: Interval = '1d';
  get #items() { return this.#book.items; }
  /** 连续画图时，输完文字要接着用的工具 */
  #resume: DrawingTool | null = null;
  #clip: readonly Drawing[] | null = null; #aimed: string | null = null;
  readonly #listeners = new Set<() => void>();
  #state: DrawingState = { tool: null, editing: null, setting: null, choosing: false, pen: null, measured: false, selected: null, picked: NONE, items: [], count: 0, canUndo: false, canRedo: false, hidden: false, magnet: false, strong: false, snap: false, keep: false, locked: false, free: 0, freeHidden: 0, ready: false, error: '' };

  constructor(store: DrawingStore, css: (name: string) => string) { this.#store = store; this.#css = css; store.join(this.#reader); this.#state = { ...this.#state, ...store.prefs }; }

  /** 标签页关了，以后不用再通知 */
  quit() { this.#store.leave(this.#reader); }
  subscribe = (f: () => void) => { this.#listeners.add(f); return () => { this.#listeners.delete(f); }; };
  state = () => this.#state;
  #set(s: Partial<DrawingState>) {
    if (s.selected !== undefined && s.selected?.id !== this.#state.selected?.id) this.#highlight(s.selected?.id);
    // 换了一条选中，或者什么都没选，前面点选的几条就散开
    if (s.selected !== undefined && !s.picked && this.#state.picked.size && !(s.selected && this.#state.picked.has(s.selected.id) && this.#keepPicked)) s = { ...s, picked: NONE };
    const was = this.#state.picked;
    this.#state = { ...this.#state, ...s, items: this.#items, count: this.#items.length, canUndo: this.#book.undo.length > 0, canRedo: this.#book.redo.length > 0 };
    const { tool } = this.#state;
    const free = this.#items.filter(d => !this.fixed(d)); this.#state.free = free.length; this.#state.freeHidden = free.filter(d => d.hidden).length;
    this.#state.pen = isDrawTool(tool) && isFree(tool) ? { tool, ...this.#store.style[styleKind(tool)] } : null;
    if (this.#state.picked !== was) this.#ring();
    this.#listeners.forEach(f => f());
  }
  #keepPicked = false; /** 正在处理 Ctrl 点击，图表库这时说的选中和取消都不算 */ #hold = false; #ctrl = false; /** 按着 Ctrl 拖的时候，原来那条先画一份留在原地 */ #ghost = false;

  /**
   * 圆点画在哪条线上由图表库内部的“点击信息”决定，拖动、删除和撤销都不会更新它，也没有公开的接口。
   * 不同步的话，圆点和工具条会指向不同的线，按 Delete 就会删错。升级 klinecharts 时要检查这里。
   */
  #highlight(id?: string) {
    const overlay = id ? this.#chart?.getOverlays({ id })[0] : null, none = () => {};
    if (overlay === undefined) return;
    (this.#chart as unknown as { getChartStore?(): { setClickOverlayInfo(info: object, onSelected: () => void, onDeselected: () => void): void } } | null)
      ?.getChartStore?.().setClickOverlayInfo({ paneId: PANE, overlay, figureType: overlay ? 'other' : 'none', figureIndex: -1, figure: null }, none, none);
  }

  attach(chart: Chart) {
    this.#chart = chart; this.redraw(); const box = chart.getDom?.(), move = (e: PointerEvent) => { this.#mouse = e.clientY; snapping.shift = e.shiftKey; }, press = (e: PointerEvent) => { this.#mouse = e.clientY; this.#ctrl = e.ctrlKey || e.metaKey; this.#ghost = false; snapping.shift = e.shiftKey; snapping.drag = false; };
    const off = onPicture(() => (chart as unknown as { updatePane?(level: number): void }).updatePane?.(1));
    box?.addEventListener('pointermove', move, true); box?.addEventListener('pointerdown', press, true); return () => { off(); box?.removeEventListener('pointermove', move, true); box?.removeEventListener('pointerdown', press, true); this.#chart = null; this.#mouse = null; };
  }
  /** 鼠标在屏幕上的高度。磁吸之后给的是吸过的价格，看不出原来在哪 */
  #mouse: number | null = null;

  /** 图上现在的周期。只在别的周期显示的画线不画出来 */
  at(interval: Interval) { if (interval === this.#interval) return; this.#interval = interval; if (!this.#items.some(d => d.frames)) return; this.#set({ selected: this.#still() }); this.redraw(); }
  /** 这个周期不显示它 */
  away(d: Drawing) { return !inFrame(d.frames, this.#interval); }
  /** 在哪些周期显示，不写就是都显示 */
  frames(ids: ReadonlySet<string>, v: string | undefined) { this.#commit(this.#items.map(d => { if (!ids.has(d.id)) return d; const { frames: _, ...rest } = d; return v ? { ...rest, frames: v } : rest; })); }
  async open(symbol: SymbolId, precision: number, shown = precision) {
    const other = this.#shown !== shown && symbol === this.#symbol; this.#precision = precision; this.#shown = shown; if (other) this.redraw();
    if (symbol === this.#symbol) return;
    if (this.#symbol) this.#store.close(this.#symbol, this.#reader);
    const book = this.#book = this.#store.open(symbol, this.#reader);
    this.#symbol = symbol; this.#resume = null; this.#clip = null;
    this.#set({ tool: null, editing: null, choosing: false, measured: false, selected: null, ready: book.ready });
    this.redraw();
    if (book.ready) return;
    await book.loading;
    if (this.#book === book && book.ready) { this.#set({ ready: true, error: this.#store.failing ? this.#state.error : '' }); this.redraw(); }
  }
  /** 这一格关掉了 */
  close() { if (this.#symbol) this.#store.close(this.#symbol, this.#reader); this.#symbol = null; this.#book = emptyBook(); this.#set({ tool: null, editing: null, measured: false, selected: null, ready: false }); }
  /** 换到别的格子：正在用的工具跟着走，这边不再选中 */
  leave(): Tool | null { const { tool } = this.#state; if (tool) this.pick(null); this.#set({ selected: null }); return tool; }

  pick(tool: Tool | null) {
    const erasing = this.#state.tool === 'eraser', full = isDrawTool(tool) && this.#state.ready && this.#full();
    this.#cancel(); this.#resume = null;
    if (full || (tool !== 'ruler' && !this.#state.ready)) tool = null;
    // 隐藏着画线时画新的，自己会看不到
    const show = this.#state.hidden && tool !== null && tool !== 'ruler';
    if (tool === 'image') { this.#set({ tool: null, measured: false, choosing: true, selected: null }); if (erasing) this.redraw(); return; }
    this.#set({ tool, measured: false, choosing: false, ...(show && { hidden: false }), ...(tool && { selected: null }) });
    // 用橡皮擦时画线都拖不动，进出都要重画
    if (show || erasing || tool === 'eraser') this.redraw(); else this.#begin();
  }
  /** 按住 Shift 点空白处：这一下就是尺子的起点 */
  rule() {
    const over = (this.#chart as unknown as { getChartStore?(): { getHoverOverlayInfo?(): { overlay: { name: string } | null } } } | null)?.getChartStore?.().getHoverOverlayInfo?.().overlay;
    if (!this.#state.tool && !this.#state.editing && (!over || over.name === RULER)) this.pick('ruler');
  }
  /** 不挑图片了 */
  unchoose() { this.#set({ choosing: false }); }
  /** 把存好的图片放到画面中间，宽和高是原图的像素 */
  picture(image: string, w: number, h: number) {
    const k = this.#chart, size = k?.getSize(PANE, 'main'); this.#set({ choosing: false }); if (!k || !size || !this.#state.ready || this.#full()) return;
    const s = Math.min(1, size.width * 0.4 / w, size.height * 0.5 / h), x = (size.width - w * s) / 2, y = (size.height - h * s) / 2;
    const points = (k.convertFromPixel([{ x, y }, { x: x + w * s, y: y + h * s }], { paneId: PANE }) as Partial<Point>[]).map(p => ({ time: p.timestamp ?? NaN, value: +(p.value ?? NaN).toFixed(this.#precision) })); if (!points.every(p => Number.isFinite(p.time) && Number.isFinite(p.value))) return;
    this.#add([{ id: crypto.randomUUID(), tool: 'image', image, points, ...this.#store.style.image }]);
  }
  /** 放上新的几条并选中 */
  #add(made: Drawing[]) {
    const done = made.at(-1)!; this.#set({ tool: null, hidden: false, selected: done, picked: made.length > 1 ? new Set(made.map(d => d.id)) : NONE });
    // 选中的时候图上还没有这一条，画出来后再把圆点移过来
    this.#commit([...this.#items, ...made]); this.#highlight(done.id);
  }
  #begin() { const { tool } = this.#state; if (tool === 'ruler') this.#measure(); else if (isDrawTool(tool)) this.#start(tool); }
  #full() {
    if (this.#items.length < MAX_DRAWINGS) return false;
    this.#set({ error: `每个品种最多 ${MAX_DRAWINGS} 条画线，请先删除一些` });
    return true;
  }
  /** 这条不能移动、修改和删除 */
  fixed(d: Drawing) { return this.#state.locked || d.locked === true; }
  /** 选中的那条还在、也看得到时才继续选中 */
  #still() { return this.#items.find(d => d.id === this.#state.selected?.id && !d.hidden && !this.away(d)) ?? null; }
  /** 锁定或解锁，不指定时是选中的，点选了几条就一起 */
  lock(id?: string) {
    const { picked } = this.#state; if (id === undefined && picked.size) return this.flag(picked, 'locked', this.#items.some(d => picked.has(d.id) && !d.locked));
    id ??= this.#state.selected?.id; this.#flip(id, 'locked'); }
  /** 单独隐藏或显示。锁定的也可以 */
  hide(id: string) { this.#flip(id, 'hidden'); }
  #flip(id: string | undefined, key: 'locked' | 'hidden') {
    if (this.#items.some(d => d.id === id)) this.#commit(this.#items.map(d => { if (d.id !== id) return d; const { [key]: was, ...rest } = d; return was ? rest : { ...d, [key]: true }; }));
  }
  /** 几条一起隐藏、锁定或反过来。on 是要不要 */
  flag(ids: ReadonlySet<string>, key: 'locked' | 'hidden', on: boolean) {
    if (this.#items.some(d => ids.has(d.id) && !!d[key] !== on)) this.#commit(this.#items.map(d => { if (!ids.has(d.id) || !!d[key] === on) return d; const { [key]: _, ...rest } = d; return on ? { ...d, [key]: true } : rest; }));
  }
  /** 起名字，空的就是去掉 */
  rename(id: string, text: string) {
    const name = [...text.trim()].slice(0, MAX_DRAWING_NAME).join('').trim(), old = this.#items.find(d => d.id === id); if (!old || (old.name ?? '') === name) return;
    this.#commit(this.#items.map(d => { if (d !== old) return d; const { name: _, ...rest } = d; return name ? { ...d, name } : rest; }), false);
  }
  /** 改顺序或分组，后面的盖住前面的。画线本身不变，所以锁定的也可以 */
  arrange(change: (items: readonly Drawing[]) => Drawing[]) { const next = change(this.#items); if (next.length === this.#items.length && next.some((d, i) => d !== this.#items[i])) this.#commit(next); }
  /** 几条一起删，锁定的留着 */
  removeMany(ids: ReadonlySet<string>) { if (this.#items.some(d => ids.has(d.id) && !this.fixed(d))) this.#commit(this.#items.filter(d => !ids.has(d.id) || this.fixed(d))); }
  /** 在列表里点了一条。正在用的工具先放下；看不到的不选中，免得按 Delete 删掉 */
  select(id: string) {
    if (this.#state.tool) this.pick(null);
    const d = this.#items.find(x => x.id === id); this.#set({ selected: d && !d.hidden && !this.away(d) && !this.#state.hidden ? d : null });
  }
  /** 右键点中的那条，取一次就清掉 */
  take() { const d = this.#items.find(x => x.id === this.#aimed); this.#aimed = null; return d; }
  /** 有没有复制过 */
  get clipped() { return !!this.#clip; }
  copy() { const { selected, picked } = this.#state; this.#clip = picked.size ? this.#items.filter(d => picked.has(d.id)) : selected && [selected]; }
  paste() { if (this.#clip) this.#double(this.#clip); }
  /** 复制一条，错开一点放。接着再贴时从新的这条往下排 */
  duplicate(d?: Drawing) { const { selected, picked } = this.#state, all = d ? [d] : picked.size ? this.#items.filter(x => picked.has(x.id)) : selected ? [selected] : []; this.#double(all); }
  #double(all: readonly Drawing[]) {
    const k = this.#chart, d = all[0];
    if (!d || !k || !this.#state.ready || this.#full()) return;
    if (this.#items.length + all.length > MAX_DRAWINGS) { this.#set({ error: `每个品种最多 ${MAX_DRAWINGS} 条画线，放不下这 ${all.length} 条` }); return; }
    const bars = k.getDataList(), last = bars.at(-1)?.timestamp ?? 0, end = Math.max(...all.flatMap(x => x.points.map(p => p.time)));
    const y = (k.convertToPixel({ value: d.points[0]!.value }, { paneId: PANE }) as Partial<Coordinate>).y ?? 0, [from, to] = k.convertFromPixel([{ y }, { y: y + (isFlipped(k) ? -16 : 16) }], { paneId: PANE }) as Partial<Point>[];
    const down = Math.max((from?.value ?? 0) - (to?.value ?? 0), 10 ** -this.#precision), step = 2 * (last - (bars.at(-2)?.timestamp ?? last));
    // 原来不在未来的，复制后也不放到未来，否则 VWAP 这类要用 K 线的就算不出来
    const shift = end <= last && end + step > last ? -step : step;
    const made = all.map((d): Drawing => {
      const { locked: _, hidden: __, name: ___, group: ____, ...rest } = d, points = d.points.map(p => ({ time: p.time + shift, value: +(p.value - down).toFixed(this.#precision) }));
      if (d.tool === 'regress') this.#fit(points); return { ...rest, id: crypto.randomUUID(), points };
    });
    this.#clip = made; this.#resume = null; this.#add(made);
  }
  /** 在这个价直接画一条水平线，画完选中 */
  level(value: number) {
    const time = this.#chart?.getDataList().at(-1)?.timestamp; if (time === undefined || !this.#state.ready || this.#full()) return;
    if (this.#state.tool) this.pick(null);
    const done: Drawing = { id: crypto.randomUUID(), tool: 'hline', points: [{ time, value }], ...this.#store.style[styleKind('hline')] };
    this.#add([done]);
  }
  prefer(p: Partial<DrawingPrefs>) { this.#store.set(p); }
  toggle(key: 'hidden' | keyof DrawingPrefs) { if (key !== 'hidden') return this.#store.set({ [key]: !this.#state[key] }); this.#set({ hidden: !this.#state.hidden, selected: null }); this.redraw(); }

  style(change: Style) {
    const { selected: at, pen } = this.#state, tool = pen?.tool ?? at?.tool;
    if (!tool || (!pen && at && this.fixed(at))) return;
    Object.assign(this.#store.style[styleKind(tool)], change);
    if (pen) return this.pick(tool);
    const { picked } = this.#state; if (at) this.#commit(this.#items.map(d => d.id === at.id || picked.has(d.id) && !this.fixed(d) ? { ...d, ...change } : d));
  }
  /** 打开这条画线的设置 */
  setup(d: Drawing | null | undefined) { if (d && (this.#state.tool || !this.#items.includes(d))) return; if (d && this.#state.selected?.id !== d.id) this.#set({ selected: d }); this.#set({ setting: d?.id ?? null }); }
  /** 设置还没确定，先在图上看样子。null 是换回原来的 */
  preview(id: string, v: Pick<DrawingChange, 'color' | 'width' | 'dash' | 'text' | 'options'> | null) {
    const d = this.#items.find(x => x.id === id); if (!d) return; if (!v) return this.redraw();
    const { text, options, color, width, dash } = v, { text: _, levels: __, size: ___, extend: ____, stats: _____, ...rest } = d, words = hasText(d.tool) ? text.trim() || d.text! : text.trim().slice(0, MAX_CAPTION);
    this.#chart?.overrideOverlay({ id, extendData: this.#look({ ...rest, color, width, dash, ...cleanOptions(d.tool, options), ...(words && { text: words }) }) });
  }
  /** 设置窗口点了确定，几处改动算一步。锁着的只能改名字和在哪些周期显示。填得不对时返回原因 */
  change(id: string, v: DrawingChange): string {
    const d = this.#items.find(x => x.id === id); if (!d) return '这条画线已经删掉了'; const { locked: _, name: __, frames: ___, ...kept } = d; let next: Drawing = kept;
    // 这次才勾上锁定的，一起改的样式和位置照样算
    if (!this.#state.locked && !(d.locked && v.locked)) {
      const points = isFree(d.tool) ? d.points : this.#checked(d, v.points), text = v.text.trim().slice(0, MAX_TEXT); if (typeof points === 'string') return points; if (hasText(d.tool) && !text) return '文字不能空着。不想要的话，可以把它删除';
      const { text: _, levels: __, size: ___, extend: ____, stats: _____, ...rest } = kept, own = cleanOptions(d.tool, v.options), words = hasText(d.tool) ? text : hasCaption(d.tool) ? text.replace(/\s+/g, ' ').slice(0, MAX_CAPTION).trim() : '';
      next = { ...rest, points, color: v.color, width: v.width, dash: v.dash, ...own, ...(words && { text: words }) }; if (v.always) this.#store.remember(d.tool, own); const { color, width, dash } = next; if (color !== d.color || width !== d.width || dash !== d.dash) Object.assign(this.#store.style[styleKind(d.tool)], { color, width, dash });
    }
    const name = [...v.name.trim()].slice(0, MAX_DRAWING_NAME).join('').trim(); next = { ...next, ...(v.locked && { locked: true as const }), ...(name && { name }), ...(v.frames && { frames: v.frames }) };
    const tidy = (x: Drawing) => JSON.stringify(Object.entries(x).sort(([a], [b]) => a < b ? -1 : 1)); if (tidy(next) !== tidy(d)) this.#commit(this.#items.map(x => x === d ? next : x)); return '';
  }
  /** 选过“以后新画的也这样”的设置 */
  usual(tool: DrawingTool) { return this.#store.options[tool]; }
  /** 能不能直接填价格和时间。手画的点太多 */
  canPlace(d: Drawing) { return !isFree(d.tool) && !this.fixed(d); }
  /** 设置里填的每个点的价格和时间对不对，规定了位置的点会挪回去。不对时返回原因 */
  #checked(d: Drawing, points: readonly DrawingPoint[]): string | DrawingPoint[] {
    if (points.length !== d.points.length || !points.every(p => Number.isFinite(p.time) && Number.isFinite(p.value))) return '价格或时间没有填完整';
    if (JSON.stringify(points) === JSON.stringify(d.points)) return d.points; const ps = points.map(p => ({ time: p.time, value: +p.value.toFixed(this.#precision) })), [a, b, c] = ps;
    if (isParallel(d.tool) && a && c) c.time = a.time; if ((isLevel(d.tool) || isPosition(d.tool)) && b && c) c.time = b.time;
    if (DRAWING_POINTS[d.tool] === 2 && ps.length === 2 && a!.time === b!.time && a!.value === b!.value) return '两个点不能在同一个位置';
    if (d.tool === 'regress') { if (!this.#chart || !regression(this.#chart.getDataList(), a!.time, b!.time)) return '这段时间里的 K 线不够，算不出回归线'; this.#fit(ps); } return ps;
  }
  /** 删除，不指定时是选中的，点选了几条就一起删 */
  remove(id?: string) { const { picked, selected } = this.#state; if (id === undefined && picked.size) return this.removeMany(picked); id ??= selected?.id; if (id) this.#erase(id); }
  #erase(id: string) { const d = this.#items.find(x => x.id === id); if (d && !this.fixed(d)) this.#commit(this.#items.filter(x => x !== d)); }
  /** 锁定的留着 */
  clear(all = false) { if (all) { if (this.#items.length) this.#commit([]); } else if (this.#state.free) this.#commit(this.#items.filter(d => this.fixed(d))); }
  /** 把删掉的放回来，后来画的留着 */
  putBack(old: readonly Drawing[]) { const lost = old.filter(d => !this.#items.some(x => x.id === d.id)); if (lost.length) this.#commit([...lost, ...this.#items]); }
  undo() { this.#travel(true); }
  redo() { this.#travel(false); }
  #travel(back: boolean) { if (this.#symbol && this.#store.travel(this.#symbol, this.#book, back, this.#reader)) this.#applied(); }
  #commit(next: Drawing[], redraw = true) { if (!this.#symbol) return; this.#store.commit(this.#symbol, this.#book, next, this.#reader); this.#applied(redraw); }
  #applied(redraw = true) {
    const { picked } = this.#state, left = this.#items.filter(d => picked.has(d.id) && !d.hidden && !this.away(d)), still = this.#still() ?? (left.length ? left.at(-1)! : null);
    this.#set({ selected: still, picked: left.length === picked.size ? picked : left.length > 1 ? new Set(left.map(d => d.id)) : NONE }); if (redraw) this.redraw(); }

  edit(d = this.#state.selected) { if (d && hasText(d.tool) && !this.fixed(d) && !this.#state.tool) this.#set({ editing: d }); }
  /** 输入完成。null 是取消；清空原有的文字等于删除 */
  finishEdit(text: string | null) {
    const d = this.#state.editing, value = text?.trim().slice(0, MAX_TEXT), old = this.#items.find(x => x.id === d?.id);
    if (!d) return;
    const resume = this.#resume;
    this.#set({ editing: null });
    if (value === undefined) { this.#resume = null; return; }
    this.#write(d, old, value);
    if (resume) this.pick(resume);
  }
  #write(d: Drawing, old: Drawing | undefined, value: string) {
    if (value === (old?.text ?? '')) return;
    const done: Drawing = { ...d, text: value };
    if (!value) return this.#commit(this.#items.filter(x => x !== old));
    this.#set({ selected: done });
    this.#commit(old ? this.#items.map(x => x === old ? done : x) : [...this.#items, done]);
  }
  /** 文字在图上的位置，引线标注的文字在最后一个点 */
  position(d: Drawing) {
    const p = d.points.at(-1)!, at = this.#chart?.convertToPixel({ timestamp: p.time, value: p.value }, { paneId: PANE }) as Partial<Coordinate> | undefined;
    return { x: at?.x ?? 0, y: at?.y ?? 0 };
  }

  /** 整条线都在画面外。会一直延长出去的不算 */
  unseen(d: Drawing): boolean {
    const k = this.#chart, size = k?.getSize(PANE, 'main'); if (!k || !size || ENDLESS.has(d.tool) || d.extend) return false;
    const at = (k.convertToPixel(d.points.map(p => ({ timestamp: p.time, value: p.value })), { paneId: PANE }) as Partial<Coordinate>[]).map(p => ({ x: p.x ?? NaN, y: p.y ?? NaN })); if (!at.length || at.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y))) return false;
    return at.every(p => p.x < 0) || at.every(p => p.x > size.width) || at.every(p => p.y < 0) || at.every(p => p.y > size.height);
  }

  /** 按当前数据重画全部，切换主题后也要调用 */
  redraw() {
    const k = this.#chart, erasing = this.#state.tool === 'eraser';
    if (!k) return;
    k.removeOverlay({ groupId: GROUP });
    if (this.#items.length) k.createOverlay(this.#items.map(d => ({ ...this.#overlay(d), lock: erasing || this.fixed(d), points: d.points.map(p => ({ timestamp: p.time, value: p.value })) })));
    this.#ring();
    // 尺子的结果也在这一组里，一起清掉了
    if (this.#state.measured) this.#set({ measured: false });
    this.#begin();
  }
  /** 图表库只给一条线画圆点。点选了几条时，另外几条的圆点画在这里 */
  #ring(all = this.#items) {
    const k = this.#chart, { picked, selected } = this.#state; if (!k) return; k.removeOverlay({ id: PICKED }); if (!picked.size) return;
    const points = all.filter(d => picked.has(d.id) && d.id !== selected?.id).flatMap(d => isFree(d.tool) ? [d.points[0]!, d.points.at(-1)!] : d.points);
    if (points.length) k.createOverlay({ name: PICKED, id: PICKED, groupId: GROUP, paneId: PANE, lock: true, extendData: { color: this.#css('--accent'), back: this.#css('--bg') }, points: points.map(p => ({ timestamp: p.time, value: p.value })) });
  }
  /** Ctrl 点一条：没选的加进来，选了的去掉 */
  #toggle(id: string) {
    const { selected, picked } = this.#state, now = new Set(picked.size ? picked : selected ? [selected.id] : []); if (!now.delete(id)) now.add(id);
    const last = now.has(id) ? id : [...now].at(-1), d = this.#items.find(x => x.id === last) ?? null; this.#hold = true;
    this.#set({ selected: d, picked: now.size > 1 ? now : NONE });
    // 图表库处理完点击，会把圆点放到刚点的这条上
    queueMicrotask(() => { this.#hold = false; this.#highlight(this.#state.selected?.id); });
  }
  /** 拖着其中一条时，另外几条挪同样的根数和价差 */
  #along(e: OverlayEvent<unknown>, old: Drawing): Drawing[] {
    const store = this.#clock(), { picked } = this.#state, p = e.overlay.points[0], q = old.points[0]!;
    if (!store || p?.timestamp === undefined || p.value === undefined) return [];
    const bars = Math.round(store.timestampToFloatIndex(p.timestamp) - store.timestampToFloatIndex(q.time)), rise = p.value - q.value;
    return this.#items.filter(d => picked.has(d.id) && d !== old && !this.fixed(d)).map(d => this.#shift(store, d, bars, rise));
  }
  #clock() { return (this.#chart as unknown as { getChartStore?(): Clock } | null)?.getChartStore?.(); }
  /** 整条挪几根 K 线、涨跌多少 */
  #shift(clock: Clock, d: Drawing, bars: number, rise: number): Drawing {
    const move = (t: number) => !bars ? t : (isFree(d.tool) ? clock.floatIndexToTimestamp(clock.timestampToFloatIndex(t) + bars) : clock.dataIndexToTimestamp(clock.timestampToDataIndex(t) + bars)) ?? t;
    const points = d.points.map(x => ({ time: move(x.time), value: +(x.value + rise).toFixed(this.#precision) })); if (d.tool === 'regress') this.#fit(points); return { ...d, points };
  }
  /** 用方向键挪：左右一根 K 线，上下一个像素、最少一个最小价位。点选了几条就一起，锁定的不动 */
  nudge(right: number, up: number) {
    const k = this.#chart, clock = this.#clock(), { selected, picked } = this.#state, all = this.#items.filter(d => (picked.has(d.id) || d.id === selected?.id) && !this.fixed(d)); if (!k || !clock || !all.length) return;
    // 水平线左右挪、垂直线上下挪，都看不出变化
    const only = all.length === 1 ? all[0]!.tool : ''; if (only === 'hline') right = 0; if (only === 'vline') up = 0; if (!right && !up) return;
    const y = (k.convertToPixel({ value: all[0]!.points[0]!.value }, { paneId: PANE }) as Partial<Coordinate>).y ?? 0, [a, b] = k.convertFromPixel([{ y }, { y: y - 1 }], { paneId: PANE }) as Partial<Point>[];
    const gap = (b?.value ?? 0) - (a?.value ?? 0), rise = up * (gap < 0 ? -1 : 1) * Math.max(Math.abs(gap), 10 ** -this.#precision), moved = new Map(all.map(d => [d.id, this.#shift(clock, d, right, rise)]));
    this.#commit(this.#items.map(d => moved.get(d.id) ?? d));
  }
  #straight = (tool: DrawingTool, points: Partial<Point>[], i: number, p: Partial<Point>) => {
    const k = this.#chart, from = points[i ? i - 1 : 1]; if (!k || !from || from.value === undefined || p.value === undefined || LOOSE.has(tool) || i === 2 && THIRD.has(tool)) return false;
    const [a, b] = k.convertToPixel([from, p].map(q => ({ timestamp: q.timestamp, value: q.value })), { paneId: PANE }) as Partial<Coordinate>[], top = k.getDom?.(PANE, 'main')?.getBoundingClientRect().top; if (a?.x === undefined || a.y === undefined || b?.x === undefined || b.y === undefined) return false;
    // 磁吸会把高低挪走，看方向要用鼠标真正的位置
    const [x, y] = align(b.x - a.x, (this.#mouse === null || top === undefined ? b.y : this.#mouse - top) - a.y, BOXES.has(tool));
    if (!x) { p.timestamp = from.timestamp; p.dataIndex = from.dataIndex; } const v = y ? (k.convertFromPixel([{ y: a.y + y }], { paneId: PANE }) as Partial<Point>[])[0]?.value : from.value; if (v !== undefined) p.value = v; return true;
  };
  /** 拖的是整条，不是其中一个点 */
  #whole(e: OverlayEvent<unknown>) { return !(e.figure as { key?: string } | undefined)?.key?.startsWith('overlay_figure_point'); }
  #look(d: Omit<Drawing, 'id' | 'points'>): Look { return { text: d.text, image: d.image, levels: d.levels, size: d.size, extend: d.extend, stats: d.stats, color: d.color ?? this.#css(defaultColor(d.tool)), up: this.#css('--up'), down: this.#css('--down'), ink: this.#css('--ink'), raise: this.#css('--raise'), custom: d.color !== null, width: d.width, dash: d.dash, precision: this.#shown }; }
  #mode(tool: DrawingTool) { const { magnet, strong } = this.#state; return !magnet || isFree(tool) || tool === 'image' ? 'normal' as const : strong ? 'strong_magnet' as const : 'weak_magnet' as const; }
  /** 离得最近的指标线。只看 K 线那一格、用同一条价格轴的 */
  #near = (index: number, value: number): number | undefined => {
    const k = this.#chart; if (!k || !this.#state.snap) return undefined; const all: number[] = [];
    for (const i of k.getIndicators({ paneId: PANE }) as { visible: boolean; yAxisId?: string; name: string; result: unknown[] }[]) if (i.visible && i.name.startsWith('om_') && !/^(ind|pine)_/.test(i.yAxisId ?? '')) for (const [key, v] of Object.entries((i.result[index] ?? {}) as object)) if (typeof v === 'number' && !key.startsWith('$')) all.push(v);
    if (!all.length) return undefined; const top = k.getDom(PANE, 'main')?.getBoundingClientRect().top, ys = (k.convertToPixel([value, ...all].map(v => ({ value: v })), { paneId: PANE }) as Partial<Coordinate>[]).map(p => p.y ?? Infinity), from = this.#mouse === null || top === undefined ? ys[0]! : this.#mouse - top, gaps = ys.slice(1).map(y => Math.abs(y - from)), least = Math.min(...gaps), bar = k.getDataList()[index];
    // 已经吸到开高低收时，谁离鼠标近就用谁
    return least <= 8 && !(bar && [bar.open, bar.high, bar.low, bar.close].includes(value) && Math.abs(ys[0]! - from) <= least) ? all[gaps.indexOf(least)] : undefined;
  };
  #overlay(d: Omit<Drawing, 'points'>): OverlayCreate {
    // 正在画的时候不选中，免得按 Delete 删掉刚画完的那条
    const select = () => this.#set({ selected: this.#state.tool ? null : this.#items.find(x => x.id === d.id) ?? null });
    const click = () => {
      if (this.#ctrl && !this.#state.tool) return this.#toggle(d.id);
      if (this.#state.tool !== 'eraser') return select();
      this.#erase(d.id);
      // 图表库处理完点击会把圆点记到这条上，擦掉后要清掉
      queueMicrotask(() => this.#highlight());
    };
    return {
      name: overlayName(d.tool), id: d.id, groupId: GROUP, paneId: PANE, extendData: this.#look(d), visible: !this.#state.hidden && !d.hidden && inFrame(d.frames, this.#interval), mode: this.#mode(d.tool),
      // 删除后再撤销，图表库以为它一直选中，不会再触发 onSelected，所以点击也要处理
      onSelected: () => { if (!this.#hold) select(); }, onClick: click,
      onPressedMoveStart: e => { snapping.near = this.#near; snapping.straight = this.#straight; snapping.drag = !this.#whole(e); if (this.#ctrl) return; this.#keepPicked = true; select(); this.#keepPicked = false; },
      onPressedMoving: e => {
        const old = this.#items.find(x => x.id === d.id); if (old && this.#ctrl && !this.#ghost && this.#whole(e)) this.#leave(old); if (!old || !this.#state.picked.has(d.id) || !this.#whole(e)) return; const all = this.#along(e, old);
        for (const x of all) this.#chart?.overrideOverlay({ id: x.id, points: x.points.map(p => ({ timestamp: p.time, value: p.value })) }); this.#ring([...all, ...this.#items.filter(x => !all.some(y => y.id === x.id))]);
      },
      onDeselected: () => { if (!this.#hold && this.#state.selected?.id === d.id) this.#set({ selected: null }); },
      onPressedMoveEnd: e => this.#moved(e),
      onDoubleClick: () => { if (!this.#ctrl) this.setup(this.#items.find(x => x.id === d.id)); },
      // 图表库默认右键直接删除，容易误删。这里只选中，菜单由 Chart.tsx 打开
      onRightClick: e => { (e as unknown as { preventDefault(): void }).preventDefault(); this.#aimed = d.id; if (this.#state.tool) return; this.#keepPicked = true; select(); this.#keepPicked = false; },
    };
  }

  /** 按着 Ctrl 拖的是哪几条 */
  #dragged(old: Drawing) { const { picked } = this.#state; return picked.has(old.id) ? this.#items.filter(d => picked.has(d.id) && !this.fixed(d)) : [old]; }
  #leave(old: Drawing) {
    this.#ghost = true; const k = this.#chart, all = this.#dragged(old);
    k?.createOverlay(all.map(d => ({ name: overlayName(d.tool), id: `ghost-${d.id}`, groupId: GROUP, paneId: PANE, lock: true, extendData: this.#look(d), points: d.points.map(p => ({ timestamp: p.time, value: p.value })) })));
  }

  #points(e: OverlayEvent<unknown>) {
    const ps = e.overlay.points.map(p => ({ time: p.timestamp ?? NaN, value: p.value ?? NaN })), [a, b, c] = ps, tool = e.overlay.name.slice(3);
    if (isLevel(tool) && b && c) c.time = b.time;
    if (tool === 'regress') this.#fit(ps);
    if (isParallel(tool) && a && b && c) {
      const xs = this.#chart!.convertToPixel(ps.map(p => ({ timestamp: p.time, value: p.value })), { paneId: PANE }) as Partial<Coordinate>[];
      const s = straight(this.#chart), at = (i: number) => ({ x: xs[i]?.x ?? NaN, y: s.to(ps[i]!.value) });
      ps[2] = { time: a.time, value: s.from(s.to(a.value) + channelOffset(at(0), at(1), at(2))) };
    }
    return ps.map(p => ({ ...p, value: +p.value.toFixed(this.#precision) }));
  }
  /** 圆点落在回归线的两端 */
  #fit([a, b]: DrawingPoint[]) {
    const r = a && b && regression(this.#chart!.getDataList(), a.time, b.time), flip = a && b && a.time > b.time;
    if (r) { a.value = +(flip ? r.end : r.start).toFixed(this.#precision); b.value = +(flip ? r.start : r.end).toFixed(this.#precision); }
  }
  #moved(e: OverlayEvent<unknown>) {
    const old = this.#items.find(d => d.id === e.overlay.id), points = this.#points(e), copying = this.#ctrl && this.#ghost; snapping.drag = false; this.#ghost = false;
    if (!old) return;
    if (copying) {
      // 原来的留在原地，拖过去的是新的
      const all = [{ ...old, points }, ...(this.#state.picked.has(old.id) ? this.#along(e, old) : [])], room = this.#items.length + all.length <= MAX_DRAWINGS, fine = all.every(d => d.points.every(p => Number.isFinite(p.time) && Number.isFinite(p.value)));
      if (JSON.stringify(old.points) === JSON.stringify(points) || !room || !fine) { this.redraw(); if (!room) this.#set({ error: `每个品种最多 ${MAX_DRAWINGS} 条画线，放不下了` }); return; }
      const made = all.map((d): Drawing => { const { locked: _, hidden: __, name: ___, group: ____, ...rest } = d; return { ...rest, id: crypto.randomUUID() }; }); this.#add(made); return queueMicrotask(() => this.#highlight(this.#state.selected?.id));
    }
    // 重画后的下一帧还没画出来时就开始拖，抓到的是旧对象，图上那条不会跟着动，要再重画一次
    const stale = this.#chart?.getOverlays({ id: old.id })[0] !== e.overlay;
    const group = this.#state.picked.has(old.id) && this.#whole(e) ? this.#along(e, old) : [];
    // 通道的第三个点可能只是沿着线滑动，宽度没变，也要放回原位
    if (JSON.stringify(old.points) === JSON.stringify(points)) { if (isAdjusted(old.tool)) this.redraw(); return; }
    if (points.every(p => Number.isFinite(p.time) && Number.isFinite(p.value))) this.#commit(this.#items.map(d => d === old ? { ...d, points } : group.find(x => x.id === d.id) ?? d), stale || group.length > 0 || isAdjusted(old.tool));
    else this.redraw();
  }

  #start(tool: DrawingTool) {
    snapping.near = this.#near; snapping.straight = this.#straight;
    const id = crypto.randomUUID(), style = { ...this.#store.style[styleKind(tool)], ...this.#store.options[tool] }, clicks = isPosition(tool) ? 1 : DRAWING_POINTS[tool];
    this.#chart?.createOverlay({
      ...this.#overlay({ id, tool, ...style }),
      // 第一下点在成交量区域不算，重新开始。onDrawing 触发时步数还没加上，要等这次点击处理完再看
      onDrawStart: ({ overlay: o }) => {
        if (isFree(tool)) this.#recentre(o.points);
        // 图表库遇到双击就当作画完。点数固定的工具不能这样，否则手快一点，画了一半的头肩就没了
        else if (!isOpen(tool)) (o as unknown as { forceComplete(): void }).forceComplete = () => {};
      },
      onDrawing: ({ overlay: o }) => {
        if (isFree(tool)) this.#recentre(o.points);
        if (o.paneId !== PANE) queueMicrotask(() => { if (o.paneId !== PANE && o.currentStep > 1 && this.#state.tool === tool) { this.#cancel(); this.#start(tool); } });
      },
      onDrawEnd: e => {
        const points = isOpen(tool) ? this.#distinct(this.#points(e)) : this.#points(e), [a, b] = points;
        const usable = e.overlay.paneId === PANE && (isFree(tool) || isOpen(tool) ? points.length >= clicks : points.length === clicks) && points.every(p => Number.isFinite(p.time) && Number.isFinite(p.value)) && !(b && a!.time === b.time && a!.value === b.value)
          // 连续画图时手快双击，会在同一处再放一条
          && !(this.#state.keep && !isFree(tool) && this.#repeats(tool, points))
          && !(tool === 'regress' && !regression(this.#chart!.getDataList(), a!.time, b!.time));
        if (!usable) return queueMicrotask(() => { this.#chart?.removeOverlay({ id }); if (this.#state.tool === tool) this.#start(tool); });
        // 图表库在画第一个点时就触发了 onSelected，画完要自己选中
        const done: Drawing = { id, tool, points: isFree(tool) ? this.#thin(e, points) : isPosition(tool) ? this.#position(points[0]!, tool === 'long' ? 1 : -1) : points, ...style };
        if (isFree(tool)) {
          // 画笔画完一笔接着画下一笔，重画时会重新开始
          this.#commit([...this.#items, done]);
          if (this.#items.length >= MAX_DRAWINGS) this.pick(tool);
          return;
        }
        if (hasText(tool)) {
          this.#resume = this.#state.keep ? tool : null;
          this.#set({ tool: null, editing: { ...done, text: SAMPLE_TEXT[tool] } });
          return queueMicrotask(() => this.#chart?.removeOverlay({ id }));
        }
        if (this.#state.keep) {
          // 重画时会重新开始
          this.#commit([...this.#items, done]);
          if (this.#items.length >= MAX_DRAWINGS) this.pick(tool);
          return queueMicrotask(() => this.#highlight());
        }
        this.#set({ tool: null, selected: done });
        this.#commit([...this.#items, done], this.#state.locked || isAdjusted(tool) || isPosition(tool) || isOpen(tool));
      },
    });
  }
  #repeats(tool: DrawingTool, points: DrawingPoint[]) {
    const last = this.#items.at(-1);
    return last?.tool === tool && points.every((p, i) => last.points[i]?.time === p.time && last.points[i]?.value === p.value);
  }
  /** 图表库记手绘的点时以 K 线左边缘为准，画的时候以中心为准，差半根。每加一个点就纠正最后那个 */
  #recentre(points: Partial<Point>[]) {
    const p = points.at(-1), store = (this.#chart as unknown as { getChartStore?(): { floatIndexToTimestamp(index: number): number | null } } | null)?.getChartStore?.();
    if (!store || p?.dataIndex === undefined) return;
    p.dataIndex -= 0.5;
    p.timestamp = store.floatIndexToTimestamp(p.dataIndex) ?? undefined;
  }
  /** 双击结束时，最后一下会多出一两个几乎重叠的点 */
  #distinct(points: DrawingPoint[]) {
    const at = this.#chart!.convertToPixel(points.map(p => ({ timestamp: p.time, value: p.value })), { paneId: PANE }) as Partial<Coordinate>[];
    return points.filter((_, i) => i === 0 || Math.hypot((at[i]!.x ?? 0) - (at[i - 1]!.x ?? 0), (at[i]!.y ?? 0) - (at[i - 1]!.y ?? 0)) > 5);
  }
  /** 手绘的点很密，先精简再存 */
  #thin(e: OverlayEvent<unknown>, points: DrawingPoint[]) {
    const k = this.#chart!, bar = k.getBarSpace().bar, ys = k.convertToPixel(points.map(p => ({ value: p.value })), { paneId: PANE }) as Partial<Coordinate>[];
    return simplify(e.overlay.points.map((p, i) => ({ x: (p.dataIndex ?? 0) * bar, y: ys[i]?.y ?? 0 }))).map(i => points[i]!);
  }
  /** 目标和止损的初始位置：向右 18 根，止损是最近 60 根平均振幅的 3 倍，盈亏比 2 */
  #position(entry: DrawingPoint, dir: 1 | -1): DrawingPoint[] {
    const k = this.#chart!, bars = k.getDataList().slice(-60), usual = bars.reduce((s, b) => s + b.high - b.low, 0) / (bars.length || 1) * 3;
    // 目标和止损都要落在画面里，不然看不到也拖不到。上面多留一些，给文字和工具条
    const height = k.getSize(PANE)?.height, edges = height ? (k.convertFromPixel([{ y: 110 }, { y: height - 40 }], { paneId: PANE }) as Partial<Point>[]).map(p => p.value!) : [], [top, bottom] = isFlipped(k) ? edges.reverse() : edges;
    const up = (top ?? Infinity) - entry.value, down = entry.value - (bottom ?? -Infinity), room = dir > 0 ? Math.min(up / 2, down) : Math.min(down / 2, up);
    const risk = Math.max(Math.min(usual, Math.max(room, usual / 4)), 10 ** -this.#precision);
    const x = (k.convertToPixel({ timestamp: entry.time }, { paneId: PANE }) as Partial<Coordinate>).x ?? 0;
    const time = (k.convertFromPixel([{ x: x + 18 * k.getBarSpace().bar }], { paneId: PANE }) as Partial<Point>[])[0]?.timestamp ?? entry.time;
    const at = (value: number) => ({ time, value: +value.toFixed(this.#precision) });
    return [entry, at(entry.value + dir * risk * 2), at(entry.value - dir * risk)];
  }
  #measure() {
    const id = crypto.randomUUID(), again = () => queueMicrotask(() => { if (this.#state.tool === 'ruler') { this.#cancel(); this.#measure(); } });
    this.#chart?.createOverlay({
      name: RULER, id, groupId: GROUP, paneId: PANE, mode: this.#mode('trend'),
      extendData: { up: this.#css('--up'), down: this.#css('--down'), precision: this.#shown },
      onDrawing: ({ overlay: o }) => { if (o.paneId !== PANE) queueMicrotask(() => { if (o.paneId !== PANE && o.currentStep > 1) again(); }); },
      onDrawEnd: e => {
        const points = this.#points(e), [a, b] = points;
        if (e.overlay.paneId !== PANE || !a || !b || (a.time === b.time && a.value === b.value)) return again();
        this.#set({ tool: null, measured: true });
      },
      // 量完以后点图上任何地方就消失
      onDeselected: () => { if (this.#state.measured) queueMicrotask(() => { this.#chart?.removeOverlay({ id }); this.#set({ measured: false }); }); },
      onRightClick: e => { (e as unknown as { preventDefault(): void }).preventDefault(); },
    });
  }
  /** 去掉画到一半的 */
  #cancel() {
    const known = new Set(this.#items.map(d => d.id));
    for (const o of this.#chart?.getOverlays({ groupId: GROUP }) ?? []) if (!known.has(o.id)) this.#chart!.removeOverlay({ id: o.id });
  }
}
