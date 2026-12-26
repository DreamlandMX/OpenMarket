import { registerOverlay, type Bounding, type Chart, type Coordinate, type OverlayFigure, type Point } from 'klinecharts';
import type { DrawingTool } from '@om/shared';
import { shownLevels, tintOf } from './levels.ts';
import { channelOffset, common, fibValue, priceY, grab, label, line, rayEnd, ribbon, type Look } from './overlays.ts';

const GREY = '#9aa0a2';

interface Args { a: Coordinate; b: Coordinate; /** 只有三个点的工具才有 */ c: Coordinate; points: Partial<Point>[]; chart: Chart; look: Look; box: Bounding; /** 第 i 档的颜色 */ tint(i: number): string; /** 要画的几档 */ levels: { l: number; color: string }[] }

export function fib(tool: DrawingTool, draw: (k: Args) => OverlayFigure[]) {
  const base = common(tool), three = base.totalStep === 4;
  registerOverlay<Look>({
    ...base,
    createPointFigures: ({ chart, overlay, coordinates: [a, b, c], bounding }) => {
      const look = overlay.extendData, tint = (i: number) => look.custom ? look.color : tintOf(i);
      if (!a || !b) return [];
      const guide = c ? [grab(a, b), grab(b, c), dashed([a, b, c], look)] : [grab(a, b), dashed([a, b], look)];
      return three && !c ? guide : [...guide, ...draw({ a, b, c: c ?? b, points: overlay.points, chart, look, box: bounding, tint, levels: shownLevels(tool, look.levels).map(x => ({ l: x.at, color: look.custom ? look.color : x.color })) })];
    },
  });
}
const dashed = (cs: Coordinate[], look: Look) => line(cs, look.custom ? look.color : GREY, { width: 1, dash: true });
export const stroke = (a: Coordinate, b: Coordinate, color: string, look: Look) => [grab(a, b, 4), line([a, b], color, look)];
export const curve = (cs: Coordinate[], color: string, look: Look) => [ribbon(cs, 4), line(cs, color, look)];
const vertical = (x: number, k: Args, color: string) => stroke({ x, y: 0 }, { x, y: k.box.height }, color, k.look);
export const arc = (o: Coordinate, r: number, from = 0, to = Math.PI * 2, n = 60) => Array.from({ length: n + 1 }, (_, i) => { const t = from + (to - from) * i / n; return { x: o.x + Math.cos(t) * r, y: o.y + Math.sin(t) * r }; });
/** 从 o 看，由 p 转到 q 的较小夹角，返回起止角度 */
export function sweep(o: Coordinate, p: Coordinate, q: Coordinate): [number, number] {
  const from = Math.atan2(p.y - o.y, p.x - o.x), raw = Math.atan2(q.y - o.y, q.x - o.x) - from;
  return [from, from + raw - Math.round(raw / (Math.PI * 2)) * Math.PI * 2];
}
export const dist = (a: Coordinate, b: Coordinate) => Math.hypot(a.x - b.x, a.y - b.y);

/** 一档一条横线，两档之间铺淡淡的底色 */
function shelves(k: Args, left: number, right: number, valueAt: (l: number) => number): OverlayFigure[] {
  const ys = priceY(k.chart, k.levels.map(({ l }) => valueAt(l))), bands: OverlayFigure[] = [], lines: OverlayFigure[] = [];
  k.levels.forEach(({ l, color }, i) => {
    const y = ys[i]!, prev = ys[i - 1] ?? y, from = { x: left, y }, to = { x: right, y };
    if (i) bands.push({ type: 'polygon', attrs: { coordinates: [{ x: left, y: prev }, { x: right, y: prev }, to, from] }, styles: { style: 'fill', color: `${color}18` }, ignoreEvent: true });
    lines.push(...stroke(from, to, color, k.look), label(left, y - 9, `${l}（${valueAt(l).toFixed(k.look.precision)}）`, color));
  });
  return [...bands, ...lines];
}
fib('fib', k => {
  const [p, q] = k.points; if (p?.value === undefined || q?.value === undefined) return [];
  const left = Math.min(k.a.x, k.b.x); return shelves(k, left, Math.max(k.a.x, k.b.x, left + 120), l => fibValue(p.value!, q.value!, l));
});

fib('fibext', k => {
  const [p, q, r] = k.points.map(x => x.value ?? NaN) as [number, number, number], left = k.c.x, right = Math.max(k.c.x + 140, k.b.x);
  return shelves(k, left, right, l => r + (q - p) * l);
});

fib('fibchan', k => {
  const d = channelOffset(k.a, k.b, k.c);
  return k.levels.flatMap(({ l, color }) => {
    const from = { x: k.a.x, y: k.a.y + d * l };
    return [...stroke(from, { x: k.b.x, y: k.b.y + d * l }, color, k.look), label(from.x - 4, from.y, `${l}`, color, {}, 'right')];
  });
});

fib('fibtime', k => k.levels.flatMap(({ l: n, color }) => {
  const x = k.a.x + (k.b.x - k.a.x) * n;
  return [...vertical(x, k, color), label(x, k.box.height - 10, `${n}`, color)];
}));

fib('fibttime', k => k.levels.flatMap(({ l, color }) => {
  const x = k.c.x + (k.b.x - k.a.x) * l;
  return [...vertical(x, k, color), label(x, k.box.height - 10, `${l}`, color)];
}));

fib('fibfan', k => [
  line([k.a, { x: k.b.x, y: k.a.y }, k.b, { x: k.a.x, y: k.b.y }, k.a], GREY, { width: 1, dash: true }),
  ...k.levels.flatMap(({ l, color }) => {
    const price = { x: k.b.x, y: k.a.y + (k.b.y - k.a.y) * l }, time = { x: k.a.x + (k.b.x - k.a.x) * l, y: k.b.y };
    return [price, ...(l === 1 ? [] : [time])].flatMap(p => stroke(k.a, rayEnd(k.a, p, k.box.width, k.box.height), color, k.look)).concat(label(price.x, price.y, `${l}`, color));
  }),
]);

fib('fibcirc', k => k.levels.flatMap(({ l, color }) => {
  const r = dist(k.a, k.b) * l;
  return [...curve(arc(k.a, r), color, k.look), label(k.a.x, k.a.y + r - 7, `${l}`, color, {}, 'center')];
}));

fib('fibarcs', k => {
  // 弧朝起点那一侧张开
  const up = k.a.y <= k.b.y, from = up ? Math.PI : 0;
  return k.levels.flatMap(({ l, color }) => {
    const r = dist(k.a, k.b) * l;
    return [...curve(arc(k.b, r, from, from + Math.PI), color, k.look), label(k.b.x, k.b.y + (up ? -r : r), `${l}`, color, {}, 'center')];
  });
});

/** 黄金螺旋：每转四分之一圈，半径乘 1.618 */
fib('fibspiral', k => {
  const r0 = dist(k.a, k.b), start = Math.atan2(k.b.y - k.a.y, k.b.x - k.a.x), growth = Math.log(1.618034) / (Math.PI / 2);
  return curve(Array.from({ length: 260 }, (_, i) => { const t = -14 + i * 0.08, r = r0 * Math.exp(growth * t); return { x: k.a.x + r * Math.cos(start + t), y: k.a.y + r * Math.sin(start + t) }; }), k.look.color, k.look);
});

fib('fibwedge', k => {
  const r = dist(k.a, k.b), [from, to] = sweep(k.a, k.b, k.c), end = { x: k.a.x + r * Math.cos(to), y: k.a.y + r * Math.sin(to) };
  return [...stroke(k.a, k.b, k.look.color, k.look), ...stroke(k.a, end, k.look.color, k.look), ...k.levels.flatMap(({ l, color }) => {
    const cs = arc(k.a, r * l, from, to, 30), mid = cs[15]!;
    return [...curve(cs, color, k.look), label(mid.x, mid.y, `${l}`, color, {}, 'center')];
  })];
});

fib('pitchfan', k => k.levels.flatMap(({ l, color }) => {
  const p = { x: k.b.x + (k.c.x - k.b.x) * l, y: k.b.y + (k.c.y - k.b.y) * l };
  return [...stroke(k.a, rayEnd(k.a, p, k.box.width, k.box.height), color, k.look), label(p.x, p.y, `${l}`, color)];
}));
