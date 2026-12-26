import type { Coordinate } from 'klinecharts';
import { arc, dist } from './fib.ts';
import { along, shape } from './marks.ts';
import { define, fill, line, middle, ribbon, solid, type Kit } from './overlays.ts';

/** 有底色的封闭图形，只有边能点中 */
const closed = (cs: Coordinate[], k: Kit) => [fill(cs, k.color, '22'), ...solid([...cs, cs[0]!], k.look)];
const smooth = (cs: Coordinate[], k: Kit) => [ribbon(cs), line(cs, k.color, k.look)];

define('triangle', k => closed(k.cs, k));
define('poly', k => closed(k.cs, k));
define('path', k => {
  const tip = k.cs.at(-1)!, from = k.cs.at(-2)!, { len, at } = along(from, tip), head = Math.min(len, 8 + k.look.width * 3), half = head * 0.45;
  return [...solid([...k.cs.slice(0, -1), at(len - head * 0.8, 0)], k.look), shape([tip, at(len - head, half), at(len - head, -half)], k.color)];
});
// 第三个点定宽度，只算垂直于第一条边的距离
define('rrect', k => {
  const { at, len } = along(k.a, k.b), ux = (k.b.x - k.a.x) / len, uy = (k.b.y - k.a.y) / len, w = (k.c.y - k.a.y) * ux - (k.c.x - k.a.x) * uy;
  return closed([k.a, k.b, at(len, w), at(0, w)], k);
});
const round = (cs: Coordinate[], k: Kit) => [fill(cs, k.color, '22'), ...smooth(cs, k)];
define('circle', k => round(arc(k.a, dist(k.a, k.b)), k));
define('ellipse', k => {
  const m = middle(k.a, k.b), rx = Math.abs(k.a.x - m.x), ry = Math.abs(k.a.y - m.y);
  return round(arc({ x: 0, y: 0 }, 1).map(p => ({ x: m.x + p.x * rx, y: m.y + p.y * ry })), k);
});

/** 从 a 到 b、中途经过 m 的曲线 */
export function bend(a: Coordinate, m: Coordinate, b: Coordinate, n = 30): Coordinate[] {
  const c = { x: 2 * m.x - (a.x + b.x) / 2, y: 2 * m.y - (a.y + b.y) / 2 };
  return Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t, f = (k: 'x' | 'y') => u * u * a[k] + 2 * u * t * c[k] + t * t * b[k]; return { x: f('x'), y: f('y') }; });
}
/** 从 a 到 b、依次经过 p 和 q 的曲线。p、q 点反了会自动换过来 */
export function bendTwice(a: Coordinate, p: Coordinate, q: Coordinate, b: Coordinate, n = 36): Coordinate[] {
  const ahead = (m: Coordinate) => (m.x - a.x) * (b.x - a.x) + (m.y - a.y) * (b.y - a.y);
  if (ahead(p) > ahead(q)) [p, q] = [q, p];
  const mix = (k: 'x' | 'y') => { const c = (-5 * a[k] + 18 * p[k] - 9 * q[k] + 2 * b[k]) / 6, d = (2 * a[k] - 9 * p[k] + 18 * q[k] - 5 * b[k]) / 6; return (t: number, u = 1 - t) => u ** 3 * a[k] + 3 * u * u * t * c + 3 * u * t * t * d + t ** 3 * b[k]; };
  const x = mix('x'), y = mix('y');
  return Array.from({ length: n + 1 }, (_, i) => ({ x: x(i / n), y: y(i / n) }));
}
define('curve', k => smooth(bend(k.a, k.c, k.b), k));
define('arc', k => { const cs = bend(k.a, k.c, k.b); return [fill(cs, k.color, '22'), ...smooth(cs, k)]; });
define('dcurve', k => smooth(k.cs[3] ? bendTwice(k.a, k.c, k.cs[3], k.b) : bend(k.a, k.c, k.b), k), { min: 3 });
