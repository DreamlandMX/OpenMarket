import { isInterval, isPair, scriptName, type Script, type Template } from '@om/shared';
import { parse, pineOf } from '../chart/indicators.ts';
import type { Uses } from '../pine/engine.ts';
import { LAYOUTS, parseGrid, type Grid, type PaneView } from './panes.ts';
import { codeOf, shortInterval } from './labels.ts';
import type { Pane } from './panes.ts';

type Body = Template['body'];
/** 整套图：排法、大小、每张图的品种周期、指标、对比和开着的脚本。画线按品种存，不在这里。脚本只记编号和名字 */
export const layoutBody = (g: Grid, uses: (n: number) => Uses | null, scripts: readonly Script[]): Body => JSON.parse(JSON.stringify({
  layout: g.layout, active: g.active, sync: g.sync, x: g.x, y: g.y, xs: g.xs, ys: g.ys,
  panes: g.panes.slice(0, LAYOUTS[g.layout].count).map((p, n) => { const own = uses(n) ?? {}; return { ...p, lock: null, scripts: own, names: Object.fromEntries(Object.keys(own).flatMap(id => { const s = scripts.find(x => x.id === id); return s ? [[id, scriptName(s.source)]] : []; })) }; }),
}));
const read = (b: Body, view: PaneView): Grid | null => Array.isArray(b.panes) && b.panes.length && b.panes.every(p => typeof p?.symbol === 'string') ? parseGrid(JSON.stringify(b), view, { items: [], favorites: [], folded: false }) : null;
/** 打开一套图。已经删掉的脚本和套在它上面的指标跳过，名字放在 gone 里 */
export function takeLayout(b: Body, have: readonly Script[], view: PaneView): { grid: Grid; gone: string[] } | null {
  const grid = read(b, view); if (!grid) return null; const gone = new Set<string>(), raw = b.panes as { names?: Record<string, unknown> }[];
  const panes = grid.panes.map((p, n) => {
    const uses = Object.fromEntries(Object.entries(p.scripts ?? {}).filter(([id]) => { if (have.some(s => s.id === id)) return true; const name = raw[n]?.names?.[id]; gone.add(typeof name === 'string' && name ? name : '没有名字的脚本'); return false; }));
    return { ...p, scripts: uses, items: p.items.filter(a => { const f = pineOf(a, p.items); return !f || f.pine in uses; }) };
  });
  return { grid: { ...grid, panes }, gone: [...gone] };
}
/** 内容一样不一样。点了哪一格不算改动 */
export function sameLayout(a: Body, b: Body, view: PaneView) {
  const plain = (x: Body) => { const g = read(x, view); return g && { ...g, active: 0, panes: g.panes.slice(0, LAYOUTS[g.layout].count).map(p => ({ ...p, lock: null })) }; }; return JSON.stringify(plain(a)) === JSON.stringify(plain(b));
}
/** 名字下面的说明：选中那张图的品种和周期 */
export function aboutLayout(b: Body, nameOf: (id: string) => string | undefined): string {
  const all = Array.isArray(b.panes) ? (b.panes as Partial<Pane>[]).filter(p => typeof p?.symbol === 'string') : [], p = all[typeof b.active === 'number' ? b.active : 0] ?? all[0]; if (!p) return '';
  return [nameOf(p.symbol!) ?? (isPair(p.symbol!) ? '比值' : codeOf(p.symbol!)), isInterval(p.interval) && shortInterval(p.interval), all.length > 1 && `${all.length} 张图`].filter(Boolean).join('，');
}
/** 最近打开过的在前，没打开过的按新建的先后倒着排 */
export function recentLayouts(all: readonly Template[], recent: readonly string[], most = 5): Template[] {
  const at = (t: Template) => { const i = recent.indexOf(t.id); return i < 0 ? Infinity : i; }; return all.map((t, n) => ({ t, n })).sort((a, b) => at(a.t) === at(b.t) ? b.n - a.n : at(a.t) - at(b.t)).slice(0, most).map(x => x.t);
}
/** 新建的布局：一张图，品种和周期照着现在的，只带成交量 */
export const freshLayout = (view: PaneView): Body => layoutBody(parseGrid(null, { ...view, type: 'candle_solid', scale: 'normal', flip: false, only: false, lock: null }, parse(null)), () => ({}), []);
