import { registerOverlay, type Chart, type OverlayFigure, type YAxis } from 'klinecharts';
import { fixed } from '../lib/labels.ts';
import { arrange } from './arrange.ts';
import { guestAxes, quietAxes } from './axis.ts';
import { subPanes } from './indicators.ts';
import { beside, inkOn, label, line, TAGGED, TAG_ROUND, type Look } from './overlays.ts';

/** 价格轴上的一个标签。name 写在图里，线从左画到右 */
export interface Tag { from: 'own' | 'compare'; y: number; text: string; color: string; ink?: string; name?: string; line?: 'dash' | 'dot'; /** 放不下时最后才去掉 */ keep?: boolean; /** 价格轴上不写价格 */ bare?: boolean; /** 只有线，没有标签 */ only?: boolean; /** 挤在同一个像素时按它排 */ value?: number }
export type Kind = 'prev' | 'usClose' | 'edge' | 'bid' | 'ask';
export interface Mark { pane: string; /** 写在标签旁边的名称 */ name?: string; /** 不写数值 */ bare?: boolean; value: number | undefined; text: string; color: string }
/** 画之前现取，这样每次都是最新的 */
export interface Wants {
  css: (name: string) => string; /** 一样东西的线和标签各自开没开，什么颜色 */ show: (kind: Kind) => { line: boolean; tag: boolean; color: string; ink: string }; prev: () => number | undefined; /** 美股收盘那一刻的合约价 */ usClose: () => number | undefined; /** 标签挤在一起时错开 */ spread: () => boolean; marks: () => Mark[]; digits: () => number;
  /** 现价标签：没有价格或不显示时是 null */ price: () => { value: number; left: boolean } | null; compared: (axis: YAxis) => Tag[];
  /** 买一价和卖一价，不显示时没有 */ quote?: () => { bid?: number | undefined; ask?: number | undefined } | null;
}
/** 画面里超过这么多条提醒，就不一条条写名字 */
const MANY = 4;
const NAME = 'om_tags', GROUP = 'om-tags', MAIN = 'candle_pane', SIZE = 18, owners = new WeakMap<Chart, Tags>();
/** pane 是谁的标签，home 是画在哪一格。并进别处又有自己坐标轴的，这两个不一样 */
registerOverlay<{ pane: string; home: string; version: number }>({
  name: NAME, totalStep: 2, needDefaultPointFigure: false, needDefaultXAxisFigure: false, needDefaultYAxisFigure: false, lock: true,
  createPointFigures: ({ chart, overlay, bounding, yAxis }) => yAxis ? owners.get(chart)?.lines(overlay.extendData.pane, yAxis, bounding, overlay.extendData.home) ?? [] : [],
  createYAxisFigures: ({ chart, overlay, bounding, yAxis }) => yAxis ? owners.get(chart)?.boxes(overlay.extendData.pane, yAxis, bounding, overlay.extendData.home) ?? [] : [],
});

/** 昨收、美股收盘、画面最高最低、指标数值、水平画线和提醒的标签。和对比品种的标签一起排开，不互相盖住 */
export class Tags {
  readonly #wants: Wants; #chart: Chart | null = null; #version = 0;
  constructor(wants: Wants) { this.#wants = wants; }
  attach(k: Chart) { this.#chart = k; owners.set(k, this); return () => { owners.delete(k); this.#chart = null; }; }
  /** 内容变了就重画。下方的格子会增减，每格各放一个 */
  draw() {
    const k = this.#chart; if (!k) return; const spots: { pane: string; home: string }[] = [...[MAIN, ...subPanes(k)].map(p => ({ pane: p, home: p })), ...guestAxes(k).map(a => ({ pane: a.id, home: a.paneId }))], idOf = (s: { pane: string; home: string }) => `${GROUP}-${s.home}${s.pane === s.home ? '' : ` ${s.pane}`}`, have = k.getOverlays({ groupId: GROUP });
    for (const o of have) if (!spots.some(s => idOf(s) === o.id)) k.removeOverlay({ id: o.id });
    for (const s of spots) { const id = idOf(s), next = { id, points: [{ value: 0 }], extendData: { ...s, version: ++this.#version } }; if (have.some(o => o.id === id)) k.overrideOverlay(next); else k.createOverlay({ name: NAME, paneId: s.home, ...(s.pane !== s.home && { yAxisId: s.pane }), groupId: GROUP, zLevel: -2, ...next }); }
  }
  #own(pane: string, axis: YAxis): Tag[] {
    const w = this.#wants, tag = (value: number, color: string, more: Partial<Tag> = {}): Tag => ({ from: 'own', y: axis.convertToPixel(value), text: this.#text(axis, value), color, value, ...more });
    const marks = w.marks(), more = (m: Mark) => ({ ...(m.name && { name: m.name }), ...(m.bare && { bare: true }) }), out = marks.flatMap(m => m.pane === pane && m.value !== undefined && Number.isFinite(m.value) ? [{ ...tag(m.value, hex(m.color, w.css), more(m)), ...(pane !== MAIN || plain(axis) ? { text: m.text } : {}) }] : []);
    // 并进来的指标没有自己的轴，标签写在这一格的轴上，高低按它自己的刻度
    for (const a of quietAxes(this.#chart!, pane)) for (const m of marks) if (m.pane === a.id && m.value !== undefined && Number.isFinite(m.value)) out.push({ from: 'own', y: a.convertToPixel(m.value), text: m.text, color: hex(m.color, w.css), ...more(m) });
    if (pane !== MAIN) return out;
    // 直接从图上读，拖动时也是最新的。提醒多了只写价格，名字会盖住最新的 K 线，合成一条
    const bells: Tag[] = [];
    for (const o of this.#chart!.getOverlays()) {
      const value = o.points[0]?.value; if (!TAGGED.has(o.name) || !o.visible || value === undefined) continue; const { color, text } = o.extendData as Look;
      const made: Tag = { ...tag(value, color, { keep: true, ...(o.name === 'om_alert' ? { name: text } : {}) }), text: this.#text(axis, value) }; if (o.name === 'om_alert') bells.push(made); else out.push(made);
    }
    const height = this.#chart!.getSize(pane)?.height ?? Infinity, shown = bells.filter(b => b.y >= 0 && b.y <= height);
    if (shown.length > MANY) { const now = w.price(), at = now ? axis.convertToPixel(now.value) : height / 2, far = shown.reduce((m, b) => Math.abs(b.y - at) > Math.abs(m.y - at) ? b : m); for (const b of shown) { if (b === far) b.name = `${shown.length} 条提醒`; else delete b.name; } }
    out.push(...bells);
    const add = (kind: Kind, name: string, value: number | undefined, line: 'dash' | 'dot') => { const s = w.show(kind); if (value !== undefined && (s.line || s.tag)) out.push(tag(value, s.color, { name, ink: s.ink, ...(s.line && { line }), ...(!s.tag && { only: true }) })); };
    add('prev', '昨收', w.prev(), 'dash'); add('usClose', '美股收盘', w.usClose(), 'dash');
    const e = w.show('edge'), ends = e.line || e.tag ? edges(this.#chart!) : null; add('edge', '最高', ends?.high, 'dot'); add('edge', '最低', ends?.low, 'dot');
    const q = w.quote?.(); add('ask', '卖一', q?.ask, 'dot'); add('bid', '买一', q?.bid, 'dot');
    return out;
  }
  #price(value: number) { return fixed(value, this.#wants.digits()); }
  /** 百分比和指数坐标的轴上写的不是价格，标签跟着轴走 */
  #text(axis: YAxis, value: number) {
    if (plain(axis)) return this.#price(value);
    const range = axis.getRange(); return axis.displayValueToText(axis.realValueToDisplayValue(axis.valueToRealValue(value, { range }), { range }), 2);
  }
  /** 排好位置的标签。at 是真正的位置，y 是错开以后的 */
  placed(pane: string, axis: YAxis, home = pane): (Tag & { at: number })[] {
    const w = this.#wants, height = this.#chart?.getSize(home)?.height ?? 0, all = [...this.#own(pane, axis), ...(pane === MAIN ? w.compared(axis) : [])].filter(t => !t.only && t.y >= 0 && t.y <= height).sort((a, b) => a.y - b.y || ((b.value ?? 0) - (a.value ?? 0)) * (a.value === undefined || b.value === undefined ? 0 : axis.reverse ? -1 : 1));
    if (!w.spread()) return all.map(t => ({ ...t, at: t.y }));
    const p = pane === MAIN ? w.price() : null, now = p ? axis.convertToPixel(p.value) : NaN;
    const ys = arrange(all.map(t => t.y), SIZE + 1, now >= 0 && now <= height ? [now - 11, now + (p!.left ? 30 : 11), now] : null, height, all.map(t => !!t.keep));
    return all.flatMap((t, i) => ys[i] === null ? [] : [{ ...t, at: t.y, y: ys[i]! }]);
  }
  lines(pane: string, axis: YAxis, { width }: { width: number }, home = pane): OverlayFigure[] {
    const placed = this.placed(pane, axis, home).filter(t => t.from === 'own'); return [
      ...this.#own(pane, axis).filter(t => t.line).map(t => { const l = line([{ x: 0, y: t.y }, { x: width, y: t.y }], t.color, { width: 1, dash: true }); return { ...l, styles: { ...l.styles as object, dashedValue: t.line === 'dot' ? [1, 3] : [6, 4] }, ignoreEvent: true }; }),
      ...placed.filter(t => t.name).map(t => beside(axis, width, t.y, t.name!, t.ink ?? inkOn(t.color), t.color))];
  }
  boxes(pane: string, axis: YAxis, { width }: { width: number }, home = pane): OverlayFigure[] {
    return this.placed(pane, axis, home).filter(t => t.from === 'own' && !t.bare).flatMap(t => [{ type: 'rect', attrs: { x: 0, y: t.y - SIZE / 2, width, height: SIZE }, styles: { style: 'fill', color: t.color, borderRadius: TAG_ROUND }, ignoreEvent: true }, label(0, t.y, t.text, t.ink ?? inkOn(t.color))]);
  }
}
const plain = (a: YAxis) => a.name !== 'om_percent' && a.name !== 'om_index';
/** 半透明的底色看不清字，去掉透明度 */
const hex = (c: string, css: (name: string) => string) => { const v = c.replace(/^var\((.+)\)$/, (_, n: string) => css(n)); return /^#[0-9a-f]{6}/i.test(v) ? v.slice(0, 7) : v; };
/** 画面里的最高价和最低价。from 会多算左边看不见的几根，要用 realFrom */
function edges(k: Chart) {
  const r = k.getVisibleRange(), bars = k.getDataList().slice(Math.max(0, r.realFrom), r.to), closes = k.getStyles().candle.type === 'area'; if (!bars.length) return null;
  return { high: Math.max(...bars.map(b => closes ? b.close : b.high)), low: Math.min(...bars.map(b => closes ? b.close : b.low)) };
}
