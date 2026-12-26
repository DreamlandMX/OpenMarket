import { LAYOUTS, parseGrid, type Grid, type PaneView } from './panes.ts';

const HEAD = '#view=';
/** 把现在的几张图写进网址：品种、周期、图形、坐标、指标和对比。画线存在本机后台，不用写；脚本代码不写 */
export function makeLink(g: Grid, base: string): string {
  const panes = g.panes.slice(0, LAYOUTS[g.layout].count).map(({ scripts: _, lock: __, ...p }) => p);
  return `${base}${HEAD}${encodeURIComponent(JSON.stringify({ layout: g.layout, active: g.active, sync: g.sync, x: g.x, y: g.y, xs: g.xs, ys: g.ys, panes }))}`;
}
/** 网址里没有或者写坏了就是 null。内容和存在浏览器里的一样要逐项检查 */
export function readLink(hash: string, view: PaneView): Grid | null {
  if (!hash.startsWith(HEAD)) return null;
  try { const text = decodeURIComponent(hash.slice(HEAD.length)), v = JSON.parse(text); if (!Array.isArray(v?.panes) || !v.panes.length || typeof v.panes[0]?.symbol !== 'string') return null; return parseGrid(text, view, { items: [], favorites: [], folded: false }); } catch { return null; }
}
/** 换成链接里的图。脚本的开关和收起来的格子留着原来的 */
export const openLink = (now: Grid, link: Grid): Grid => ({ ...link, panes: [...link.panes.map((p, i) => ({ ...p, scripts: now.panes[i]?.scripts ?? {} })), ...now.panes.slice(link.panes.length)] });
