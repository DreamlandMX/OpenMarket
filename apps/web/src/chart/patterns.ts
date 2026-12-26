import type { Coordinate, OverlayFigure } from 'klinecharts';
import type { DrawingTool } from '@om/shared';
import { arc } from './fib.ts';
import { badge, define, fill, inkOn, line, middle, note, priceY, rayEnd, ribbon, solid, thin, type Kit } from './overlays.ts';

/* 形态 */

/** 实际画出来的比例很少正好等于标准值，差 0.06 以内都算 */
const near = (v: number, a: number, b = a) => v >= a - 0.06 && v <= b + 0.06;
/** 从 a 走到 b 之后，b 到 c 退回了多少。负数说明没有回头 */
export const retrace = (a: number, b: number, c: number) => (c - b) / (a - b);
/** 按 AB、AD 占 XA 的比例判断是哪种谐波形态 */
export function harmonic(X: number, A: number, B: number, D: number) {
  const ab = retrace(X, A, B), ad = retrace(X, A, D);
  return near(ab, 0.618) && near(ad, 0.786) ? '加特利形态'
    : near(ab, 0.786) && near(ad, 1.272, 1.618) ? '蝴蝶形态'
    : near(ab, 0.382, 0.5) && near(ad, 0.886) ? '蝙蝠形态'
    : near(ab, 0.382, 0.618) && near(ad, 1.618) ? '螃蟹形态' : '不符合标准形态';
}
export const isCypher = (X: number, A: number, B: number, C: number, D: number) => near(retrace(X, A, B), 0.382, 0.618) && near((C - X) / (A - X), 1.272, 1.414) && near(retrace(X, C, D), 0.786);

/** 每个转折点的名字，放在尖的外侧 */
const names = (k: Kit, list: string[]) => k.cs.flatMap((p, i) => {
  const before = k.cs[i - 1] ?? k.cs[i + 1] ?? p;
  return list[i] ? [badge({ x: p.x, y: p.y + (p.y <= before.y ? -18 : 18) }, list[i], inkOn(k.color), k.color)] : [];
});
/** 两点之间的虚线和比例。点还没放到时不画 */
const ratio = (k: Kit, i: number, j: number, value: number, more = ''): OverlayFigure[] => {
  const p = k.cs[i], q = k.cs[j];
  return p && q ? [thin(p, q, k.color), badge(middle(p, q), `${Number.isFinite(value) ? value.toFixed(3) : '—'}${more}`, k.look.ink, k.look.raise)] : [];
};
const face = (k: Kit, ...at: number[]) => { const cs = at.map(i => k.cs[i]); return cs.every(p => p) ? [fill(cs as Coordinate[], k.color, '22')] : []; };
const back = (k: Kit, a: number, b: number, c: number) => ratio(k, a, c, retrace(k.v(a), k.v(b), k.v(c)));
/** 放第二个点起就边画边标 */
const pattern = (tool: DrawingTool, draw: (k: Kit) => OverlayFigure[]) => define(tool, draw, { min: 2 });

pattern('xabcd', k => [...face(k, 0, 1, 2), ...face(k, 2, 3, 4), ...solid(k.cs, k.look), ...back(k, 0, 1, 2), ...back(k, 1, 2, 3), ...back(k, 2, 3, 4), ...ratio(k, 0, 4, retrace(k.v(0), k.v(1), k.v(4))),
  ...names(k, ['X', 'A', 'B', 'C', 'D']), ...(k.cs[4] ? [note(k.cs[4], harmonic(k.v(0), k.v(1), k.v(2), k.v(4)), k)] : [])]);
pattern('cypher', k => [...face(k, 0, 1, 2), ...face(k, 2, 3, 4), ...solid(k.cs, k.look), ...back(k, 0, 1, 2), ...ratio(k, 0, 3, (k.v(3) - k.v(0)) / (k.v(1) - k.v(0))), ...ratio(k, 2, 4, retrace(k.v(0), k.v(3), k.v(4))),
  ...names(k, ['X', 'A', 'B', 'C', 'D']), ...(k.cs[4] ? [note(k.cs[4], isCypher(k.v(0), k.v(1), k.v(2), k.v(3), k.v(4)) ? '符合赛福形态' : '不符合赛福形态', k)] : [])]);
pattern('butterfly', k => {
  const [, , B, C] = k.cs, ab = retrace(k.v(0), k.v(1), k.v(2)), own = [...face(k, 0, 1, 2), ...solid(k.cs, k.look), ...ratio(k, 0, 2, ab, near(ab, 0.786) ? ' 符合' : '，标准 0.786'), ...names(k, ['X', 'A', 'B', 'C'])];
  if (!B || !C) return own;
  // D 点应该到的两个价位
  const x = C.x + Math.max(30, Math.abs(C.x - B.x)), prices = [1.272, 1.618].map(r => k.v(1) - (k.v(1) - k.v(0)) * r);
  const [p, q] = priceY(k.chart, prices).map(y => ({ x, y })) as [Coordinate, Coordinate];
  return [fill([B, C, p], k.color, '22'), ...own, thin(C, p, k.color), fill([{ x: x - 24, y: p.y }, { x: x + 70, y: p.y }, { x: x + 70, y: q.y }, { x: x - 24, y: q.y }], k.color, '30'),
    ...[p, q].map((c, i) => note(c, `D ${[1.272, 1.618][i]}（${prices[i]!.toFixed(k.look.precision)}）`, k))];
});
const beyond = (k: Kit, a: Coordinate | undefined, b: Coordinate | undefined) => a && b ? [thin(a, rayEnd(a, b, k.box.width, k.box.height), k.color)] : [];
pattern('hs', k => [...face(k, 0, 1, 2), ...face(k, 2, 3, 4), ...face(k, 4, 5, 6), ...solid(k.cs, k.look), ...beyond(k, k.cs[2], k.cs[4]), ...beyond(k, k.cs[4], k.cs[2]), ...names(k, ['', '左肩', '', '头', '', '右肩', ''])]);
pattern('abcd', k => [...solid(k.cs, k.look), ...back(k, 0, 1, 2), ...back(k, 1, 2, 3), ...names(k, ['A', 'B', 'C', 'D'])]);
pattern('tri', k => [...face(k, 0, 1, 3, 2), ...solid(k.cs, k.look), ...beyond(k, k.cs[0], k.cs[2]), ...beyond(k, k.cs[1], k.cs[3]), ...names(k, ['A', 'B', 'C', 'D'])]);
pattern('drives', k => [...solid(k.cs, k.look), ...back(k, 1, 2, 3), ...back(k, 3, 4, 5), ...names(k, ['', '1', '', '2', '', '3', ''])]);

/* 艾略特波浪 */

for (const [tool, list] of [['ew5', '012345'], ['ew3', '0ABC'], ['ewt', '0ABCDE'], ['ewx', '0WXY'], ['ewz', '0WXYXZ']] as [DrawingTool, string][]) pattern(tool, k => [...solid(k.cs, k.look), ...names(k, [...list])]);

/* 周期 */

/** 从第一个点开始每隔一段的位置，只算图上看得见的。换到大周期后两点可能挤在一起，就只剩起点 */
export function steps(from: number, width: number, limit: number) {
  if (width < 3) return [from];
  const first = Math.max(0, Math.floor(-from / width)), xs: number[] = [];
  for (let i = first; from + i * width < limit; i++) xs.push(from + i * width);
  return xs;
}
const upright = (x: number, k: Kit) => solid([{ x, y: 0 }, { x, y: k.box.height }], k.look);
define('cyclic', k => steps(k.a.x, Math.abs(k.b.x - k.a.x), k.box.width).flatMap(x => upright(x, k)));
define('tcycle', k => {
  const w = Math.abs(k.b.x - k.a.x);
  if (w < 3) return upright(k.a.x, k);
  return steps(k.a.x, w, k.box.width).flatMap(x => { const cs = arc({ x: x + w / 2, y: k.a.y }, w / 2, Math.PI, Math.PI * 2, 24); return [fill(cs, k.color, '12'), ribbon(cs), line(cs, k.color, k.look)]; });
});
// 两个点是相邻的波峰和波谷
define('sine', k => {
  const w = Math.abs(k.b.x - k.a.x), m = (k.a.y + k.b.y) / 2, h = (k.a.y - k.b.y) / 2;
  if (w < 3) return upright(k.a.x, k);
  const cs = Array.from({ length: Math.ceil(k.box.width / 3) + 1 }, (_, i) => ({ x: i * 3, y: m + h * Math.cos((i * 3 - k.a.x) / w * Math.PI) }));
  return [ribbon(cs), line(cs, k.color, k.look)];
});
