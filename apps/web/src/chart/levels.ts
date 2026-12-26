import { LEVEL_TOOLS, MAX_LEVELS, type DrawingTool, type DrawLevel } from '@om/shared';

const COLORS = ['#9aa0a2', '#d06a62', '#d9923f', '#7fae5a', '#3fae8a', '#4f9fc0', '#9aa0a2', '#6f8fd0', '#c07f9a'];
/** 第 i 档平时的颜色 */
export const tintOf = (i: number) => COLORS[i % COLORS.length]!;
const RADII = [0.236, 0.382, 0.5, 0.618, 0.786, 1], WIDE = [1.272, 1.414, 2, 2.618, 4.236];
/** 平时画哪几档。from 是颜色从第几个开始；more 是列在设置里、平时不画的 */
const USUAL: Partial<Record<DrawingTool, { on: readonly number[]; from?: number; more?: readonly number[] }>> = {
  fib: { on: [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618], more: WIDE }, fibext: { on: [0, 0.382, 0.618, 1, 1.272, 1.618], more: [0.5, 0.786, 2, 2.618, 4.236] },
  fibchan: { on: [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618] }, fibtime: { on: [0, 1, 2, 3, 5, 8, 13, 21, 34, 55] }, fibttime: { on: [0, 0.382, 0.618, 1, 1.618, 2.618] },
  fibfan: { on: [0.25, 0.382, 0.5, 0.618, 0.75, 1], from: 1 }, fibcirc: { on: [...RADII, 1.618], from: 1 }, fibarcs: { on: RADII, from: 1 }, fibwedge: { on: RADII, from: 1 }, pitchfan: { on: [0, 0.25, 0.382, 0.5, 0.618, 0.75, 1] },
};
const made = new Map<DrawingTool, readonly DrawLevel[]>();
export function usualLevels(tool: DrawingTool): readonly DrawLevel[] {
  let all = made.get(tool); if (all) return all; const u = USUAL[tool]; if (!u) return [];
  all = [...u.on.map((at, i) => ({ at, on: true, color: tintOf(i + (u.from ?? 0)) })), ...(u.more ?? []).map((at, i) => ({ at, on: false, color: tintOf(i + 1) }))].sort((a, b) => a.at - b.at); made.set(tool, all); return all;
}
/** 要画的几档，从小到大 */
export const shownLevels = (tool: DrawingTool, own: readonly DrawLevel[] | undefined) => (own ?? usualLevels(tool)).filter(l => l.on).sort((a, b) => a.at - b.at);
/** 从圆心或起点往外画的，比例要大于 0；时间不能往回 */
const ABOVE = new Set<DrawingTool>(['fibfan', 'fibcirc', 'fibarcs', 'fibwedge']), FORWARD = new Set<DrawingTool>(['fibtime', 'fibttime', 'pitchfan']);
export const levelOk = (tool: DrawingTool, at: number) => Number.isFinite(at) && Math.abs(at) <= 1000 && (ABOVE.has(tool) ? at > 0 : !FORWARD.has(tool) || at >= 0);
export const levelRange = (tool: DrawingTool) => ABOVE.has(tool) ? '要填大于 0、不超过 1000 的数' : FORWARD.has(tool) ? '要填 0 到 1000 的数' : '要填 −1000 到 1000 的数';
export { LEVEL_TOOLS, MAX_LEVELS };
