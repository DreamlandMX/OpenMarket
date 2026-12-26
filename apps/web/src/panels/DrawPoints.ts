import type { Drawing, DrawingPoint, DrawingTool } from '@om/shared';
import { parseStamp } from '../lib/dates.ts';

/** 只看价格、只看时间的工具，另一项不用填 */
const PRICE_ONLY = new Set<DrawingTool>(['hline']), TIME_ONLY = new Set<DrawingTool>(['vline', 'fibtime', 'fibttime', 'cyclic', 'tcycle', 'drange']);
/** 每个点叫什么。没写的按第几个点叫 */
const NAMES: Partial<Record<DrawingTool, string[]>> = { long: ['开仓', '目标', '止损'], short: ['开仓', '目标', '止损'], channel: ['起点', '终点', '另一条边'], fibchan: ['起点', '终点', '另一条边'], flat: ['起点', '终点', '平的那条边'], disjoint: ['起点', '终点', '另一条边'] };
export const pointName = (d: Pick<Drawing, 'tool' | 'points'>, i: number) => NAMES[d.tool]?.[i] ?? (d.points.length === 1 ? '位置' : d.points.length === 2 ? ['起点', '终点'][i]! : `第 ${i + 1} 个点`);
/** 这一项能不能填。有的点的时间跟着别的点走 */
export const askTime = (tool: DrawingTool, i: number) => !PRICE_ONLY.has(tool) && !(i === 2 && ['long', 'short', 'channel', 'fibchan', 'flat', 'disjoint'].includes(tool)), askPrice = (tool: DrawingTool) => !TIME_ONLY.has(tool) && tool !== 'regress';
/** 读输入框。没动过的照原来的，不四舍五入 */
export function readPoints(d: Drawing, texts: readonly { price: string; time: string }[], first: typeof texts, whole: boolean): DrawingPoint[] {
  return d.points.map((p, i) => { const t = texts[i]!, f = first[i]!; return { value: t.price === f.price ? p.value : t.price.trim() === '' ? NaN : Number(t.price), time: t.time === f.time ? p.time : whole ? Date.parse(`${t.time}T00:00:00Z`) : parseStamp(t.time, false) }; });
}
