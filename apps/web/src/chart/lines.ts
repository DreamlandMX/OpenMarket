import type { Coordinate, KLineData, OverlayFigure } from 'klinecharts';
import type { Drawing, DrawingTool, Extend } from '@om/shared';
import { signed } from '../lib/labels.ts';
import { arc } from './fib.ts';
import { barAt, define, duration, fill, label, line, middle, note, priceTag, rayEnd, rise, solid, thin, type Kit } from './overlays.ts';

const far = (a: Coordinate, b: Coordinate, k: Kit) => rayEnd(a, b, k.box.width, k.box.height);
const across = (k: Kit): Coordinate[] => [{ x: 0, y: k.a.y }, { x: k.box.width, y: k.a.y }];
const upright = (k: Kit): Coordinate[] => [{ x: k.a.x, y: 0 }, { x: k.a.x, y: k.box.height }];

/* 线条 */

/** 没改过时往哪边延长。射线是从起点穿过终点，终点在左边就往左 */
const usualExtend = (tool: DrawingTool, a: { x: number }, b: { x: number }): Extend => tool === 'extended' ? 'both' : tool === 'ray' ? b.x < a.x ? 'left' : 'right' : 'none';
/** 设置里显示现在往哪边延长 */
export const extendOf = (d: Pick<Drawing, 'tool' | 'points' | 'extend'>): Extend => d.extend ?? usualExtend(d.tool, { x: d.points[0]!.time }, { x: d.points[1]!.time });
export const statsOf = (d: { tool: DrawingTool; stats?: string | undefined }) => d.stats ?? (d.tool === 'info' ? 'pb' : '');
/** 两头各画到哪里。竖直的线，“右”是朝终点那一头 */
export function reach(tool: DrawingTool, a: Coordinate, b: Coordinate, extend: Extend | undefined, width: number, height: number): [Coordinate, Coordinate] {
  if (!extend && tool === 'ray') return [a, rayEnd(a, b, width, height)];
  const way = extend ?? usualExtend(tool, a, b), turned = b.x < a.x, [l, r] = turned ? [b, a] : [a, b];
  const ends = [way === 'left' || way === 'both' ? rayEnd(r, l, width, height) : l, way === 'right' || way === 'both' ? rayEnd(l, r, width, height) : r] as [Coordinate, Coordinate]; return turned ? [ends[1], ends[0]] : ends;
}
/** 写在线上面的字。线很陡时放在右边，不压住线 */
const caption = (k: Kit) => { if (!k.look.text) return []; const m = middle(k.a, k.b), steep = Math.abs(k.b.y - k.a.y) > Math.abs(k.b.x - k.a.x) * 0.6; return [steep ? label(m.x + 8, m.y, k.look.text, k.color) : label(m.x, m.y - 12, k.look.text, k.color, {}, 'center')]; };
function stats(k: Kit, tool: DrawingTool) {
  const what = statsOf({ tool, stats: k.look.stats }); if (!what) return [];
  const change = k.v(1) - k.v(0), bars = Math.round((k.b.x - k.a.x) / k.bar), turn = -Math.atan2(k.b.y - k.a.y, k.b.x - k.a.x) * 180 / Math.PI;
  return [note(k.b, [what.includes('p') && `${signed(change, k.look.precision)}${rise(change, k.v(0))}`, what.includes('b') && `${bars < 0 ? '−' : ''}${Math.abs(bars)} 根，${duration((k.points[1]?.timestamp ?? 0) - (k.points[0]?.timestamp ?? 0))}`, what.includes('a') && `${signed(turn, 1)}°`].filter(Boolean).join('，'), k)];
}
const straight = (tool: DrawingTool, more: (k: Kit) => OverlayFigure[] = () => []) => define(tool, k => [...solid(reach(tool, k.a, k.b, k.look.extend, k.box.width, k.box.height), k.look), ...more(k), ...caption(k), ...stats(k, tool)]);
straight('trend'); straight('ray'); straight('info'); straight('extended');
// 角度是屏幕上看到的角度，缩放图表后会变
straight('angle', k => {
  const t = Math.atan2(k.b.y - k.a.y, k.b.x - k.a.x);
  return [thin(k.a, { x: k.a.x + 90, y: k.a.y }, k.color), line(arc(k.a, 36, 0, t, 20), k.color, { width: 1, dash: false }), label(k.a.x + 94, k.a.y, `${signed(-t * 180 / Math.PI, 1)}°`, k.color)];
});
const said = (k: Kit, x: number, y: number, side = 'left') => k.look.text ? [label(x, y, k.look.text, k.color, {}, side)] : [];
define('hline', k => [...solid(across(k), k.look), ...said(k, k.box.width - 8, k.a.y - 12, 'right')], priceTag);
define('hray', k => [...solid([k.a, { x: Math.max(k.a.x, k.box.width), y: k.a.y }], k.look), ...said(k, Math.max(4, k.a.x), k.a.y - 12)], priceTag);
define('vline', k => [...solid(upright(k), k.look), ...said(k, k.a.x + 4, k.box.height - 14)], { needDefaultYAxisFigure: false });
define('cross', k => [...solid(across(k), k.look), ...solid(upright(k), k.look)], { ...priceTag, needDefaultXAxisFigure: true });

/* 通道 */

const between = (a: Coordinate, b: Coordinate, q: Coordinate, p: Coordinate, k: Kit) => [fill([a, b, q, p], k.color), ...solid([a, b], k.look), ...solid([p, q], k.look)];
define('flat', k => between(k.a, k.b, { x: k.b.x, y: k.c.y }, { x: k.a.x, y: k.c.y }, k));
define('disjoint', k => between(k.a, k.b, { x: k.b.x, y: k.c.y }, { x: k.a.x, y: k.c.y + k.b.y - k.a.y }, k));

export interface Regression { from: number; to: number; /** 两端在中线上的价格 */ start: number; end: number; /** 上下边离中线的距离，两倍标准差 */ width: number }
/** 两个时间之间收盘价的线性回归，少于 3 根 K 线时算不了 */
export function regression(data: readonly Pick<KLineData, 'timestamp' | 'close'>[], t1: number, t2: number): Regression | null {
  // 开头那段还没加载时不能拿现有的凑数
  if (!data.length || Math.min(t1, t2) < data[0]!.timestamp) return null;
  const from = barAt(data, Math.min(t1, t2)), to = barAt(data, Math.max(t1, t2)), n = to - from + 1;
  if (n < 3) return null;
  const mx = (n - 1) / 2;
  let my = 0, xy = 0, xx = 0, error = 0;
  for (let i = 0; i < n; i++) my += data[from + i]!.close / n;
  for (let i = 0; i < n; i++) { xy += (i - mx) * (data[from + i]!.close - my); xx += (i - mx) ** 2; }
  const slope = xy / xx, start = my - slope * mx;
  for (let i = 0; i < n; i++) error += (data[from + i]!.close - start - slope * i) ** 2;
  return { from, to, start, end: start + slope * (n - 1), width: Math.sqrt(error / n) * 2 };
}
define('regress', k => {
  const r = regression(k.chart.getDataList(), k.points[0]?.timestamp ?? 0, k.points[1]?.timestamp ?? 0);
  // 换到大周期后可能不够 3 根，刷新后那段 K 线也可能还没加载。留一条虚线，不然就找不到、也删不掉了
  if (!r) return solid([k.a, k.b], { ...k.look, width: 1, dash: true });
  const edge = (d: number) => k.chart.convertToPixel([{ dataIndex: r.from, value: r.start + d }, { dataIndex: r.to, value: r.end + d }], { paneId: 'candle_pane' }) as Coordinate[];
  const [a, b] = edge(r.width) as [Coordinate, Coordinate], [p, q] = edge(-r.width) as [Coordinate, Coordinate], [m, n] = edge(0) as [Coordinate, Coordinate];
  return [...between(a, b, q, p, k), ...solid([m, n], { ...k.look, width: 1, dash: true })];
});

/* 音叉：从起点穿过另外两点的中点，两侧各有平行线。三种的区别只在起点 */

function fork(tool: DrawingTool, origin: (a: Coordinate, b: Coordinate) => Coordinate) {
  define(tool, k => {
    const s = origin(k.a, k.b), m = middle(k.b, k.c), end = (p: Coordinate) => far(p, { x: p.x + m.x - s.x, y: p.y + m.y - s.y }, k), up = end(k.b), low = end(k.c);
    const inner = [middle(k.b, m), middle(k.c, m)].map(p => thin(p, end(p), k.color));
    return [fill([k.b, up, low, k.c], k.color, '10'), ...(s === k.a ? [] : [thin(k.a, s, k.color)]), ...inner, ...[[s, far(s, m, k)], [k.b, k.c], [k.b, up], [k.c, low]].flatMap(cs => solid(cs, k.look))];
  });
}
fork('pitchfork', a => a);
fork('schiff', (a, b) => ({ x: a.x, y: (a.y + b.y) / 2 }));
fork('mschiff', middle);
