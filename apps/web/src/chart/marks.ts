import { registerOverlay, type Coordinate, type OverlayFigure, type Point } from 'klinecharts';
import { MAX_STROKE, type DrawingTool } from '@om/shared';
import { amount, sizeOf } from './sizing.ts';
import { common, grab, label, line, ribbon, rise, type Look } from './overlays.ts';

/* 做多和做空 */

/** 开仓价必须在目标和止损之间，目标和止损的右边界要一致。直接改 points */
export function constrainPosition(points: Partial<Point>[], moved: number, dir: 1 | -1) {
  const [entry, target, stop] = points, p = points[moved];
  if (!entry || !target || !stop || !p) return;
  const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, Math.min(a, b)), Math.max(a, b)), v = (x: Partial<Point>) => x.value ?? 0;
  if (moved === 0) {
    entry.value = clamp(v(entry), v(target), v(stop));
    if ((entry.timestamp ?? 0) > (target.timestamp ?? 0)) { entry.timestamp = target.timestamp; entry.dataIndex = target.dataIndex; }
    return;
  }
  const side = moved === 1 ? dir : -dir;
  p.value = side > 0 ? Math.max(v(p), v(entry)) : Math.min(v(p), v(entry));
  if ((p.timestamp ?? 0) < (entry.timestamp ?? 0)) { p.timestamp = entry.timestamp; p.dataIndex = entry.dataIndex; }
  const other = moved === 1 ? stop : target;
  other.timestamp = p.timestamp; other.dataIndex = p.dataIndex;
}
/** 盈亏比。止损等于开仓价时没有意义 */
export const riskReward = (entry: number, target: number, stop: number) => entry === stop ? null : Math.abs(target - entry) / Math.abs(entry - stop);

for (const [tool, dir] of [['long', 1], ['short', -1]] as const) registerOverlay<Look>({
  // 只要点一下，目标和止损自动给出，画完再拖
  ...common(tool), totalStep: 2,
  performEventPressedMove: ({ points, performPointIndex }) => constrainPosition(points, performPointIndex, dir),
  createPointFigures: ({ overlay, coordinates: [a, b, c] }) => {
    const [entry, target, stop] = overlay.points.map(p => p.value ?? NaN), look = overlay.extendData;
    if (!a || !b || !c || entry === undefined || target === undefined || stop === undefined) return [];
    const left = a.x, right = Math.max(b.x, left + 40), mid = (left + right) / 2, at = (x: number, y: number) => ({ x, y });
    const area = (y: number, color: string): OverlayFigure => ({ type: 'polygon', attrs: { coordinates: [at(left, a.y), at(right, a.y), at(right, y), at(left, y)] }, styles: { style: 'fill', color: `${color}2a` }, ignoreEvent: true });
    const edges = [[at(left, a.y), at(right, a.y), look.ink], [at(left, b.y), at(right, b.y), look.up], [at(left, c.y), at(right, c.y), look.down]] as const;
    const tag = (y: number, text: string, color: string, background: string) => label(mid, y, text, color, { style: 'fill', backgroundColor: background, borderRadius: 3, paddingLeft: 6, paddingRight: 6, paddingTop: 4, paddingBottom: 4 }, 'center');
    const ratio = riskReward(entry, target, stop), sized = look.size && sizeOf(entry, target, stop, look.size);
    // 目标或止损贴着开仓价时，标签往外让，不压住中间那个
    const outside = (y: number, own: number, side = Math.sign(y - a.y) || own) => side > 0 ? Math.max(y + 14, a.y + 24) : Math.min(y - 14, a.y - 24);
    return [area(b.y, look.up), area(c.y, look.down), grab(at(left, b.y), at(left, c.y)), grab(at(right, b.y), at(right, c.y)),
      ...edges.flatMap(([p, q, color]) => [grab(p, q), line([p, q], color, { width: 1, dash: false })]),
      tag(outside(b.y, -dir), `目标 ${target.toFixed(look.precision)}${rise(target - entry, entry)}${sized ? `，赚 ${amount(sized.gain)}` : ''}`, '#fff', look.up),
      tag(a.y, `开仓 ${entry.toFixed(look.precision)}${ratio === null ? '' : `，盈亏比 ${ratio.toFixed(2)}`}${sized ? `，${dir > 0 ? '买' : '卖'} ${amount(sized.count)}` : ''}`, look.ink, look.raise),
      tag(outside(c.y, dir), `止损 ${stop.toFixed(look.precision)}${rise(stop - entry, entry)}${sized ? `，亏 ${amount(sized.loss)}` : ''}`, '#fff', look.down)];
  },
});

/* 画笔和荧光笔 */

/** 去掉多余的点，返回留下的下标。误差从 0.7 像素开始放宽，直到点数够少 */
export function simplify(cs: Coordinate[], max = MAX_STROKE): number[] {
  if (cs.length < 3) return cs.map((_, i) => i);
  for (let error = 0.7; ; error *= 1.6) {
    const keep = new Set([0, cs.length - 1]), todo: [number, number][] = [[0, cs.length - 1]];
    for (let part; (part = todo.pop());) {
      const [i, j] = part, a = cs[i]!, b = cs[j]!, dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
      let far = -1, most = error;
      for (let n = i + 1; n < j; n++) {
        const p = cs[n]!, t = len2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0, d = Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
        if (d > most) { most = d; far = n; }
      }
      if (far > 0) { keep.add(far); todo.push([i, far], [far, j]); }
    }
    if (keep.size <= max) return [...keep].sort((a, b) => a - b);
  }
}
for (const tool of ['brush', 'marker'] as const) registerOverlay<Look>({
  ...common(tool), totalStep: 2, drawingMode: 'continuous', needDefaultPointFigure: false, needDefaultXAxisFigure: false, needDefaultYAxisFigure: false,
  createPointFigures: ({ overlay, coordinates: cs }) => {
    if (cs.length < 2) return [];
    const { color, width } = overlay.extendData, size = tool === 'marker' ? 6 + width * 6 : width, own = line(cs, tool === 'marker' ? `${color}55` : color, { width: size, dash: false });
    return [ribbon(cs, Math.max(6, size / 2)), { ...own, styles: { ...own.styles as object, lineCap: 'round', lineJoin: 'round' }, ignoreEvent: true }];
  },
});

/* 箭头 */

export const shape = (coordinates: Coordinate[], color: string): OverlayFigure => ({ type: 'polygon', attrs: { coordinates }, styles: { style: 'fill', color } });
/** 以 a 为原点、朝 b 的方向，把 (前进, 横向) 换成图上的坐标 */
export function along(a: Coordinate, b: Coordinate) {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1, ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
  return { len, at: (u: number, v: number) => ({ x: a.x + u * ux - v * uy, y: a.y + u * uy + v * ux }) };
}
registerOverlay<Look>({
  ...common('arrow'),
  createPointFigures: ({ overlay, coordinates: [a, b] }) => {
    if (!a || !b) return [];
    const look = overlay.extendData, { len, at } = along(a, b), head = Math.min(len, 8 + look.width * 3), half = head * 0.45;
    // 线只画到箭头底部，粗线不会从尖端露出来
    return [grab(a, b), line([a, at(len - head * 0.8, 0)], look.color, look), shape([b, at(len - head, half), at(len - head, -half)], look.color)];
  },
});
registerOverlay<Look>({
  ...common('arrowm'),
  createPointFigures: ({ overlay, coordinates: [a, b] }) => {
    if (!a || !b) return [];
    const { len, at } = along(a, b), neck = len - Math.min(26, len / 2);
    return [shape([at(0, -2), at(neck, -6), at(neck, -14), b, at(neck, 14), at(neck, 6), at(0, 2)], `${overlay.extendData.color}cc`)];
  },
});
for (const [tool, s] of [['aup', 1], ['adown', -1]] as [DrawingTool, number][]) registerOverlay<Look>({
  ...common(tool), needDefaultXAxisFigure: false, needDefaultYAxisFigure: false,
  createPointFigures: ({ overlay, coordinates: [p] }) => p ? [shape([[0, 0], [11, 12], [5, 12], [5, 26], [-5, 26], [-5, 12], [-11, 12]].map(([x, y]) => ({ x: p.x + x!, y: p.y + s * (y! + 3) })), overlay.extendData.color)] : [],
});
