import { EN } from '../lib/words.ts';
import { registerOverlay, type Bounding, type Chart, type Coordinate, type KLineData, type OverlayFigure, type OverlayPerformEventParams, type OverlayTemplate, type Point } from 'klinecharts';
import { DRAWING_POINTS, isOpen, MAX_VERTICES, type Drawing, type DrawingTool } from '@om/shared';
import { signed } from '../lib/labels.ts';
import { fontSize } from './fontSize.ts';

/** 画线时要用到的外观，由 DrawingLayer 按当前主题算好 */
export interface Look { color: string; /** 用户选过颜色 */ custom: boolean; width: number; dash: boolean; precision: number; text?: string; /** 图片的编号 */ image?: string; up: string; down: string; ink: string; raise: string; levels?: Drawing['levels']; size?: Drawing['size']; extend?: Drawing['extend']; stats?: string }
export interface RulerLook { up: string; down: string; precision: number }

/** 和 TradingView 一致：起点是 1，终点是 0 */
export const fibValue = (start: number, end: number, level: number) => end + (start - end) * level;

export const line = (coordinates: Coordinate[], color: string, l: Pick<Look, 'width' | 'dash'>): OverlayFigure =>
  ({ type: 'line', attrs: { coordinates }, styles: { color, size: l.width, style: l.dash ? 'dashed' : 'solid', dashedValue: [6, 4] } });

/** 图表库只认离线 2 像素以内的点击，这里加一条看不见的宽带 */
export function grab(a: Coordinate, b: Coordinate, half = 6): OverlayFigure {
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, nx = -dy / len * half, ny = dx / len * half;
  return { type: 'polygon', attrs: { coordinates: [{ x: a.x + nx, y: a.y + ny }, { x: b.x + nx, y: b.y + ny }, { x: b.x - nx, y: b.y - ny }, { x: a.x - nx, y: a.y - ny }] }, styles: { style: 'fill', color: 'transparent' } };
}
export const label = (x: number, y: number, text: string, color: string, more: object = {}, align = 'left'): OverlayFigure =>
  ({ type: 'text', attrs: { x, y, text, align, baseline: 'middle' }, styles: { color, size: 12, family: '"Segoe UI",sans-serif', backgroundColor: 'transparent', borderSize: 0, paddingLeft: 4, paddingRight: 4, paddingTop: 2, paddingBottom: 2, ...more }, ignoreEvent: true });

/** 价格轴上的标签，四个角圆多少 */
export const TAG_ROUND = 4;
/** 图里面贴着价格轴的名字 */
export const beside = (axis: { position?: string }, width: number, y: number, text: string, color: string, back: string) => { const left = axis.position === 'left'; return label(left ? 0 : width, y, text, color, { backgroundColor: back, borderRadius: 2 }, left ? 'left' : 'right'); };
/** 括号里的百分比。价差的起点可能是零或负数，那时没有意义 */
export const rise = (change: number, start: number) => start > 0 ? `（${signed(change / start * 100)}%）` : '';

/** 曲线用的看不见的宽带 */
export function ribbon(cs: Coordinate[], half = 6): OverlayFigure {
  const side = (s: number) => cs.map((p, i) => {
    const a = cs[Math.max(0, i - 1)]!, b = cs[Math.min(cs.length - 1, i + 1)]!, len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: p.x - (b.y - a.y) / len * half * s, y: p.y + (b.x - a.x) / len * half * s };
  });
  return { type: 'polygon', attrs: { coordinates: [...side(1), ...side(-1).reverse()] }, styles: { style: 'fill', color: 'transparent' } };
}

/** 从 a 经过 b 一直画到图的边缘 */
export function rayEnd(a: Coordinate, b: Coordinate, width: number, height: number): Coordinate {
  const dx = b.x - a.x, dy = b.y - a.y;
  const reach = (from: number, d: number, size: number) => d > 0 ? (size - from) / d : d < 0 ? -from / d : Infinity;
  const t = Math.min(reach(a.x, dx, width), reach(a.y, dy, height)), k = Number.isFinite(t) ? Math.max(1, t) : 1;
  return { x: a.x + dx * k, y: a.y + dy * k };
}
/** c 离 ab 这条线的竖直距离。a、b 在同一根 K 线上时没有斜率，按离 a 的距离算 */
export const channelOffset = (a: Coordinate, b: Coordinate, c: Coordinate) => c.y - (a.x === b.x ? a.y : a.y + (b.y - a.y) * (c.x - a.x) / (b.x - a.x));
export { FONT_SIZES, fontSize } from './fontSize.ts';
export function duration(ms: number) {
  const m = Math.round(Math.abs(ms) / 6e4), parts = [[Math.floor(m / 1440), EN ? 'd' : '天'], [Math.floor(m / 60) % 24, EN ? 'h' : '小时'], [m % 60, EN ? 'm' : '分']] as const;
  return parts.filter(([n]) => n > 0).slice(0, 2).map(([n, u]) => `${n} ${u}`).join(' ') || '0 分';
}

/** 价格画在哪个高度。对数坐标下不能用两点的位置按比例推，要逐个换算 */
export const priceY = (chart: Chart, values: number[]) => (chart.convertToPixel(values.map(value => ({ value })), { paneId: 'candle_pane' }) as Partial<Coordinate>[]).map(p => p.y ?? 0);

export const overlayName = (tool: DrawingTool) => `om_${tool}`;
/** 正在画或拖的那张图怎么找附近的指标线，由 DrawingLayer 换上 */
export const snapping: {
  near: ((index: number, value: number) => number | undefined) | null;
  /** 按着 Shift */ shift: boolean; /** 正在拖一个点。图表库重画时也会走到下面的 snap，那时不能动点 */ drag: boolean;
  /** 把点挪到和旁边那个点水平、竖直或 45 度的位置，不适用时返回 false */ straight: ((tool: DrawingTool, points: Partial<Point>[], index: number, p: Partial<Point>) => boolean) | null;
} = { near: null, shift: false, drag: false, straight: null };
/** 两点相差 dx、dy 像素，按最接近的方向摆正。box 是框，只摆成正方形 */
export function align(dx: number, dy: number, box = false): [dx: number, dy: number] {
  const a = Math.abs(dx), b = Math.abs(dy), near = Math.tan(Math.PI / 8); if (box && !a) return [dx, dy];
  if (!box && b <= a * near) return [dx, 0]; if (!box && a < b * near) return [0, dy]; return [dx, dy < 0 ? -a : a];
}
const snap = (tool: DrawingTool, pressed: boolean) => ({ mode, points, performPointIndex: i, performPoint: p }: OverlayPerformEventParams) => { if (snapping.shift && (!pressed || snapping.drag) && snapping.straight?.(tool, points, i, p)) return; if (mode === 'normal' || p.dataIndex === undefined || p.value === undefined) return; const v = snapping.near?.(p.dataIndex, p.value); if (v !== undefined) p.value = v; };
/** 点多的工具不在时间轴上标时间，标签会叠在一起 */
export const common = (tool: DrawingTool) => ({ name: overlayName(tool), totalStep: (isOpen(tool) ? MAX_VERTICES : DRAWING_POINTS[tool]) + 1, needDefaultPointFigure: true, needDefaultXAxisFigure: DRAWING_POINTS[tool] < 3 && !isOpen(tool), needDefaultYAxisFigure: true, performEventMoveForDrawing: snap(tool, false), performEventPressedMove: snap(tool, true) });

/** 画一种工具时要用到的东西。a、b、c 是前三个点，点还没放够时 c 会等于最后一个点 */
export interface Kit { cs: Coordinate[]; a: Coordinate; b: Coordinate; c: Coordinate; points: Partial<Point>[]; /** 第 i 个点的价格 */ v(i: number): number; look: Look; color: string; box: Bounding; chart: Chart; /** 当前每根 K 线占的宽度 */ bar: number }
/** 登记一种工具。min 是放了几个点以后才开始用 draw 画，之前只连线 */
export function define(tool: DrawingTool, draw: (k: Kit) => OverlayFigure[], { min = DRAWING_POINTS[tool] as number, ...more }: { min?: number } & Partial<OverlayTemplate<Look>> = {}) {
  registerOverlay<Look>({
    ...common(tool), ...more,
    createPointFigures: ({ chart, overlay, coordinates: cs, bounding }) => {
      const look = overlay.extendData, points = overlay.points, a = cs[0];
      if (!a) return [];
      if (cs.length < min) return cs.length > 1 ? solid(cs, look) : [];
      return draw({ cs, a, b: cs[1] ?? a, c: cs[2] ?? cs.at(-1)!, points, v: i => points[i]?.value ?? NaN, look, color: look.color, box: bounding, chart, bar: chart.getBarSpace().bar });
    },
  });
}
/** 按用户选的样式画、可以点中的折线 */
export const solid = (cs: Coordinate[], look: Look): OverlayFigure[] => [...cs.slice(1).map((p, i) => grab(cs[i]!, p)), line(cs, look.color, look)];
export const thin = (a: Coordinate, b: Coordinate, color: string) => line([a, b], color, { width: 1, dash: true });
/** 只是底色，点不中：能点中的话，会挡住里面的其他画线，也没法拖动图表 */
export const fill = (cs: Coordinate[], color: string, alpha = '18'): OverlayFigure => ({ type: 'polygon', attrs: { coordinates: cs }, styles: { style: 'fill', color: `${color}${alpha}` }, ignoreEvent: true });
export const middle = (a: Coordinate, b: Coordinate): Coordinate => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
/** 压在这个颜色上看得清的文字颜色 */
export function inkOn(color: string) {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 150 ? '#16181a' : '#ffffff';
}
const PAD = { style: 'fill', borderRadius: 3, paddingLeft: 6, paddingRight: 6, paddingTop: 4, paddingBottom: 4 };
export const badge = (p: Coordinate, text: string, color: string, background: string) => label(p.x, p.y, text, color, { ...PAD, backgroundColor: background }, 'center');
let ruler: CanvasRenderingContext2D | null | undefined;
/** 12 像素的文字有多宽 */
export function textWidth(text: string) {
  ruler ??= typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  if (!ruler) return [...text].reduce((w, ch) => w + (ch.charCodeAt(0) > 255 ? 12.5 : 7), 0);
  ruler.font = '600 12px "Segoe UI",sans-serif';
  return ruler.measureText(text).width;
}
/** 放在点右边的说明，超出图的右边缘时往里收 */
export function note(p: Coordinate, text: string, k: Pick<Kit, 'look' | 'box'>) {
  const width = textWidth(text) + 12, x = p.x + 12;
  // 往里收的时候同时往上挪，不压住点。整条画线都滚出去了，说明也跟着出去
  const tight = x < k.box.width && x + width > k.box.width;
  return label(tight ? Math.max(0, k.box.width - width) : x, tight ? p.y + (p.y < 40 ? 22 : -22) : p.y, text, k.look.ink, { ...PAD, backgroundColor: k.look.raise });
}
/** 时间 t 落在第几根 K 线上，超出范围就取两头 */
export function barAt(data: readonly Pick<KLineData, 'timestamp'>[], t: number) {
  let lo = 0, hi = data.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (data[m]!.timestamp <= t) lo = m; else hi = m - 1; }
  return lo;
}

/** 要在价格轴上标出价格的画线和提醒。标签由 tags.ts 统一画，才能互相让开 */
export const TAGGED = new Set(['om_hline', 'om_hray', 'om_cross', 'om_alert']);
export const priceTag: Partial<OverlayTemplate<Look>> = { needDefaultYAxisFigure: false, needDefaultXAxisFigure: false };
registerOverlay<Look>({
  ...common('channel'),
  createPointFigures: ({ overlay, coordinates: [a, b, c] }) => {
    if (!a || !b) return [];
    const { color } = overlay.extendData, own = [grab(a, b), line([a, b], color, overlay.extendData)];
    if (!c) return own;
    const d = channelOffset(a, b, c), p = { x: a.x, y: a.y + d }, q = { x: b.x, y: b.y + d };
    return [{ type: 'polygon', attrs: { coordinates: [a, b, q, p] }, styles: { style: 'fill', color: `${color}18` }, ignoreEvent: true },
      line([{ x: a.x, y: a.y + d / 2 }, { x: b.x, y: b.y + d / 2 }], color, { width: 1, dash: true }), ...own, grab(p, q), line([p, q], color, overlay.extendData)];
  },
});

registerOverlay<Look>({
  ...common('rect'),
  // 只有边框能点中：里面也能点的话，会挡住框里的其他画线，也没法拖动图表
  createPointFigures: ({ overlay, coordinates: [a, b] }) => {
    if (!a || !b) return [];
    const { color } = overlay.extendData, corners = [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }];
    return [{ type: 'polygon', attrs: { coordinates: corners }, styles: { style: 'fill', color: `${color}22` }, ignoreEvent: true },
      ...corners.map((p, i) => grab(p, corners[(i + 1) % 4]!)), line([...corners, a], color, overlay.extendData)];
  },
});

registerOverlay<Look>({
  ...common('text'), needDefaultXAxisFigure: false, needDefaultYAxisFigure: false,
  createPointFigures: ({ overlay, coordinates: [p] }) => {
    const { text = '文字', color, width } = overlay.extendData, size = fontSize(width);
    return p ? text.split('\n').map((t, i) => ({ ...label(p.x + 6, p.y + i * size * 1.4, t || ' ', color, { size, weight: 600 }), ignoreEvent: false })) : [];
  },
});

export interface Measured { a: Coordinate; b: Coordinate; from: Partial<Point>; to: Partial<Point>; precision: number; color: string; box: Bounding; bar: number }
/** 尺子和三种区间共用：量两点之间的涨跌、根数和时间。都点不中，需要点中的自己加边 */
export function measure({ a, b, from, to, precision, color, box, bar }: Measured, price = true, time = true): OverlayFigure[] {
  const start = from.value ?? 0, change = (to.value ?? 0) - start, mid = middle(a, b), bars = Math.round((b.x - a.x) / bar);
  const rows = [...(price ? [signed(change, precision) + rise(change, start)] : []), ...(time ? [`${bars < 0 ? '−' : ''}${Math.abs(bars)} 根，${duration((to.timestamp ?? 0) - (from.timestamp ?? 0))}`] : [])];
  const arrow = (from: Coordinate, to: Coordinate) => {
    const len = Math.hypot(to.x - from.x, to.y - from.y);
    if (len < 12) return [line([from, to], color, { width: 1, dash: false })];
    const ux = (to.x - from.x) / len * 6, uy = (to.y - from.y) / len * 6;
    return [line([from, to], color, { width: 1, dash: false }), line([{ x: to.x - ux - uy, y: to.y - uy + ux }, to, { x: to.x - ux + uy, y: to.y - uy - ux }], color, { width: 1, dash: false })];
  };
  // 说明放在终点外侧，超出图的边缘时往里收，也不盖住左上角的品种信息
  const w = Math.max(...rows.map(textWidth)) + 24, h = rows.length * 18 + 8, x = Math.max(w / 2, Math.min(box.width - w / 2, mid.x));
  const top = Math.max(64, Math.min(box.height - h - 4, !price ? mid.y - h - 8 : b.y > a.y ? b.y + 8 : b.y - h - 8)), y1 = price ? a.y : 0, y2 = price ? b.y : box.height;
  // 整个区间都滚到图外时，说明也不留在图上
  const seen = Math.max(a.x, b.x) >= 0 && Math.min(a.x, b.x) <= box.width;
  const figures: OverlayFigure[] = [fill([{ x: a.x, y: y1 }, { x: b.x, y: y1 }, { x: b.x, y: y2 }, { x: a.x, y: y2 }], color, '22'),
    ...(price ? arrow({ x: mid.x, y: a.y }, { x: mid.x, y: b.y }) : []), ...(time ? arrow({ x: a.x, y: mid.y }, { x: b.x, y: mid.y }) : []),
    ...(seen ? [{ type: 'rect', attrs: { x: x - w / 2, y: top, width: w, height: h }, styles: { style: 'fill', color, borderRadius: 4 } }, ...rows.map((t, i) => label(x, top + 13 + i * 18, t, inkOn(color), {}, 'center'))] : [])];
  return figures.map(f => ({ ...f, ignoreEvent: true }));
}

/** 点选了几条时，另外几条的圆点。只是标记，点不中 */
registerOverlay<{ color: string; back: string }>({
  name: 'om_picked', totalStep: 2, needDefaultPointFigure: false, needDefaultXAxisFigure: false, needDefaultYAxisFigure: false,
  createPointFigures: ({ overlay, coordinates }) => coordinates.map(p => ({ type: 'circle', attrs: { x: p.x, y: p.y, r: 5 }, styles: { style: 'stroke_fill', color: overlay.extendData.back, borderColor: overlay.extendData.color, borderSize: 2 }, ignoreEvent: true })),
});

/** 尺子只用来量，不保存 */
export const RULER = 'om_ruler';
registerOverlay<RulerLook>({
  name: RULER, totalStep: 3, needDefaultPointFigure: false, needDefaultXAxisFigure: true, needDefaultYAxisFigure: true,
  createPointFigures: ({ chart, overlay, coordinates: [a, b], bounding }) => {
    const [from, to] = overlay.points, look = overlay.extendData;
    return a && b && from?.value !== undefined && to?.value !== undefined
      ? measure({ a, b, from, to, precision: look.precision, color: to.value < from.value ? look.down : look.up, box: bounding, bar: chart.getBarSpace().bar }) : [];
  },
});
