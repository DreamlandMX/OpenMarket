import type { Drawing, DrawingPoint, DrawingTool } from './drawings.ts';

/** 能建提醒的画线。line 是一条线，zone 是有上下两边的一块 */
export const ALERT_TOOLS: Partial<Record<DrawingTool, 'line' | 'zone'>> = { trend: 'line', ray: 'line', extended: 'line', info: 'line', angle: 'line', arrow: 'line', hline: 'line', hray: 'line', cross: 'line', channel: 'zone', flat: 'zone', disjoint: 'zone', rect: 'zone' };
export const canAlert = (tool: string): tool is DrawingTool => Object.hasOwn(ALERT_TOOLS, tool);
export const isZone = (tool: DrawingTool) => ALERT_TOOLS[tool] === 'zone';
/** 每个价位都一样高，和周期没有关系 */
export const isFlat = (tool: DrawingTool) => tool === 'hline' || tool === 'cross' || tool === 'hray';

/** 时间在第几根 K 线上。图上按根数画直线，休市的空档不占地方，所以不能直接用时间算 */
export function placer(bars: readonly { time: number }[], span: number): (time: number) => number {
  const n = bars.length, first = bars[0]?.time ?? 0, last = bars[n - 1]?.time ?? 0;
  return time => {
    if (time < first) return (time - first) / span; if (time > last) return n - 1 + (time - last) / span;
    let a = 0, b = n - 1; while (a < b) { const m = (a + b + 1) >> 1; if (bars[m]!.time <= time) a = m; else b = m - 1; } return a;
  };
}
/** 画线在第 at 根的高度，有两边时 low 是下边。log 是画在对数坐标上。线从起点往右一直延长；起点以前没有，往左延长的除外 */
export function edgesAt(d: Pick<Drawing, 'tool' | 'points' | 'extend'> & { log?: true }, at: number, place: (time: number) => number): { top: number; low: number } | undefined {
  const [a, b, c] = d.points as [DrawingPoint, DrawingPoint?, DrawingPoint?], both = (x: number, y = x) => Number.isFinite(x + y) ? { top: Math.max(x, y), low: Math.min(x, y) } : undefined, started = (...ps: DrawingPoint[]) => at >= Math.min(...ps.map(p => place(p.time)));
  if (d.tool === 'hline' || d.tool === 'cross') return both(a.value); if (d.tool === 'hray') return started(a) ? both(a.value) : undefined;
  const before = d.extend ? d.extend === 'left' || d.extend === 'both' : d.tool === 'extended'; if (!b || !before && !started(a, b)) return undefined; if (d.tool === 'rect') return both(a.value, b.value);
  // 有零或负数的不能取对数，图上也画不出来
  const log = d.log && d.points.every(p => p.value > 0), to = (v: number) => log ? Math.log(v) : v, from = (v: number) => log ? Math.exp(v) : v;
  const xa = place(a.time), xb = place(b.time); if (xa === xb) return undefined;
  const share = (at - xa) / (xb - xa), rise = to(b.value) - to(a.value), y = to(a.value) + rise * share;
  if (ALERT_TOOLS[d.tool] === 'line') return both(from(y)); if (!c) return undefined;
  if (d.tool === 'flat') return both(from(y), c.value);
  // 不相交通道的另一边是上下对称的
  return d.tool === 'disjoint' ? both(from(y), from(to(c.value) + rise * (1 - share))) : both(from(y), from(y + to(c.value) - to(a.value)));
}
