import type { Coordinate, OverlayFigure } from 'klinecharts';
import { arc, curve, fib, stroke } from './fib.ts';
import { fill, label, rayEnd } from './overlays.ts';

type Args = Parameters<Parameters<typeof fib>[1]>[0];
const LEVELS = [0, 0.25, 0.382, 0.5, 0.618, 0.75, 1];

/** 从 a 到 b 的方框，按比例横竖分格。格子太密时不标数字，会叠在一起 */
const grid = (k: Args, b: Coordinate): OverlayFigure[] => [fill([k.a, { x: b.x, y: k.a.y }, b, { x: k.a.x, y: b.y }], k.look.color, '0c'), ...LEVELS.flatMap((l, i) => {
  const x = k.a.x + (b.x - k.a.x) * l, y = k.a.y + (b.y - k.a.y) * l, color = k.tint(i);
  return [...stroke({ x, y: k.a.y }, { x, y: b.y }, color, k.look), ...stroke({ x: k.a.x, y }, { x: b.x, y }, color, k.look),
    ...(Math.abs(b.y - k.a.y) > 120 || i % 3 === 0 ? [label(Math.max(k.a.x, b.x) + 2, y, `${l}`, color)] : []), ...(Math.abs(b.x - k.a.x) > 290 || i % 3 === 0 ? [label(x, Math.max(k.a.y, b.y) + 10, `${l}`, color, {}, 'center')] : [])];
})];
/** 方框加上从起点出发的斜线和弧线 */
const square = (k: Args, b: Coordinate): OverlayFigure[] => {
  const w = b.x - k.a.x, h = b.y - k.a.y, { color } = k.look;
  return [...grid(k, b),
    ...[0.25, 0.5, 1].flatMap(l => [{ x: b.x, y: k.a.y + h * l }, ...(l === 1 ? [] : [{ x: k.a.x + w * l, y: b.y }])]).flatMap(p => stroke(k.a, p, color, k.look)),
    ...[0.5, 1].flatMap(l => curve(arc({ x: 0, y: 0 }, l, 0, Math.PI / 2, 30).map(p => ({ x: k.a.x + p.x * w, y: k.a.y + p.y * h })), color, k.look))];
};
/** 边长取两个方向里较大的，在屏幕上总是正方形 */
export function equal(a: Coordinate, b: Coordinate): Coordinate {
  const s = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
  return { x: a.x + (b.x < a.x ? -s : s), y: a.y + (b.y < a.y ? -s : s) };
}
fib('gannbox', k => grid(k, k.b));
fib('gannsq', k => square(k, k.b));
fib('gannsqf', k => square(k, equal(k.a, k.b)));

// 第二个点定 1×1 线，前面的数越大越陡
fib('gannfan', k => ([[1, 8], [1, 4], [1, 3], [1, 2], [1, 1], [2, 1], [3, 1], [4, 1], [8, 1]] as const).flatMap(([price, time], i) => {
  const r = price / time, w = k.b.x - k.a.x, h = k.b.y - k.a.y, p = r <= 1 ? { x: k.b.x, y: k.a.y + h * r } : { x: k.a.x + w / r, y: k.b.y };
  // 标签离起点一条比一条远，互相错开
  const far = 80 + i * 24, len = Math.hypot(p.x - k.a.x, p.y - k.a.y) || 1, tag = { x: k.a.x + (p.x - k.a.x) / len * far, y: k.a.y + (p.y - k.a.y) / len * far };
  return [...stroke(k.a, rayEnd(k.a, p, k.box.width, k.box.height), k.tint(i), k.look), label(tag.x, tag.y, `${price}×${time}`, k.tint(i))];
}));
