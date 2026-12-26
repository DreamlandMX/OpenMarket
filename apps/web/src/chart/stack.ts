import type { Chart } from 'klinecharts';
export * from './frames.ts';
import { isSub, MAIN, paneOf, resizePanes, subPanes, type Added } from './indicators.ts';

/** 格子的排法。order 是从上到下的格子，没列出来的排在后面，没写 K 线那一格就是它在最上面；shut 是收起来的；merged 是并进 K 线图的；into 是并进别的指标格子的，写着并进了哪一格 */
export interface Stacking { order: readonly string[]; shut: readonly string[]; merged?: readonly string[]; /** 自己移出去单独占一格的 */ apart?: readonly string[]; into?: Readonly<Record<string, string>>; /** 同一格里谁盖住谁，从下到上。没列出来的在最上面 */ layers?: readonly string[]; /** 固定了坐标轴的格子，轴在哪一边。并进别处的平时没有自己的轴，写了才有 */ axes?: Readonly<Record<string, Side>>; /** 哪些脚本的表格放到图下面的面板里，写的是格子的编号 */ tables?: readonly string[] }
const tuckedOf = new WeakMap<readonly Added[], { from: Stacking | undefined; to: Stacking }>(), LOOSE: Stacking = { order: [], shut: [] };
/** 成交量没有单独挪过时，就画在 K 线图下面那一截。同样的设置每次给同一个，免得图重画 */
export function tucked(from: Stacking | undefined, items: readonly Added[]): Stacking {
  const had = tuckedOf.get(items); if (had && had.from === from) return had.to; const s = from ?? LOOSE, held = [...s.merged ?? [], ...s.apart ?? [], ...Object.keys(s.into ?? {}), ...Object.values(s.into ?? {})];
  const more = items.filter(a => a.code === 'VOL' && isSub(a)).map(a => paneOf(a, items)).filter(id => !held.includes(id)), to = more.length ? { ...s, shut: s.shut.filter(id => !more.includes(id)), merged: [...s.merged ?? [], ...more] } : s;
  tuckedOf.set(items, { from, to }); return to;
}
export type Side = 'left' | 'right';
export const isSide = (v: unknown): v is Side => v === 'left' || v === 'right';
/** 换一边，不给就是不固定 */
export function pinAxis({ axes = {}, ...s }: Stacking, pane: string, to: Side | undefined): Stacking { const { [pane]: _, ...rest } = axes, next = to ? { ...rest, [pane]: to } : rest; return { ...s, ...(Object.keys(next).length && { axes: next }) }; }
/** 把脚本的表格放到下面的面板，或者放回图上 */
export function dockTables({ tables = [], ...s }: Stacking, pane: string, on: boolean): Stacking { const next = [...tables.filter(x => x !== pane), ...on ? [pane] : []]; return { ...s, ...(next.length && { tables: next }) }; }
/** 并进别处的格子现在画在哪一格。那一格不在了就回自己的格子，以后回来了再并进去 */
export function homesOf({ merged = [], into = {} }: Pick<Stacking, 'merged' | 'into'>, has: (pane: string) => boolean): Map<string, string> {
  const out = new Map(merged.map(id => [id, MAIN])), free = (id: string) => !merged.includes(id) && !Object.hasOwn(into, id);
  for (const [id, to] of Object.entries(into)) if (!merged.includes(id) && free(to) && has(to)) out.set(id, to);
  return out;
}
export const sorted = (ids: readonly string[], order: readonly string[]) => { const at = (id: string) => { const n = order.indexOf(id); return n < 0 ? order.length : n; }; return [...ids].sort((a, b) => at(a) - at(b)); };
/** 上移或下移一格。已经到头就不变 */
export function shiftPane(ids: readonly string[], id: string, d: -1 | 1): string[] { const all = [...ids], i = all.indexOf(id), j = i + d; if (i < 0 || j < 0 || j >= all.length) return all; [all[i], all[j]] = [all[j]!, all[i]!]; return all; }

/** 按设置的次序排，K 线那一格也算 */
export const arranged = (ids: readonly string[], order: readonly string[]) => sorted(ids, order.includes(MAIN) ? order : [MAIN, ...order]);
/** 图表库里的编号换成记录用的编号。脚本画在 K 线上和自己格子里的两份算一个 */
const layerOf = (id: string) => id.startsWith('pine_') ? id.replace(/_main$/, '') : `ind_${id}`;
/** 和它画在同一格里的，从下到上，它自己也在里面 */
export function layersWith(k: Chart, key: string): string[] {
  const all = k.getIndicators(), near = all.filter(i => layerOf(i.id) === key).map(i => [...new Set(all.filter(x => x.paneId === i.paneId).map(x => layerOf(x.id)))]);
  return near.sort((a, b) => b.length - a.length)[0] ?? [key];
}
/** 换上下层次。别的格子里的次序不动 */
export function relayer({ layers = [], ...s }: Stacking, near: readonly string[], key: string, to: 'top' | 'up' | 'down' | 'bottom'): Stacking {
  const rest = near.filter(x => x !== key), i = near.indexOf(key), at = to === 'top' ? rest.length : to === 'bottom' ? 0 : Math.min(rest.length, Math.max(0, i + (to === 'up' ? 1 : -1)));
  return { ...s, layers: [...layers.filter(x => !near.includes(x)), ...rest.slice(0, at), key, ...rest.slice(at)] };
}
/** 让图上谁盖住谁和设置一致，已经对的不动 */
export function applyLayers(k: Chart, layers: readonly string[] = []) {
  for (const i of k.getIndicators()) { const n = layers.indexOf(layerOf(i.id)), zLevel = n < 0 ? layers.length : n; if (i.zLevel !== zLevel) k.overrideIndicator({ id: i.id, name: i.name, zLevel }); }
}
/** 除了 K 线那一格，从上到下有哪些格子 */
export const stacked = (k: Chart) => lineup(k).filter(id => id !== MAIN);
/** 从上到下的全部格子。K 线那一格的次序总是 0，上面的是负数。刚加的还没排过，也是 0，放在最后 */
export const lineup = (k: Chart) => [MAIN, ...subPanes(k)].map(id => ({ id, top: k.getSize(id)?.top ?? 0, order: id === MAIN ? 0 : optionsOf(k, id)?.order || Infinity })).sort((a, b) => a.order === b.order ? a.top - b.top : a.order - b.order).map(p => p.id);
type Options = { order: number; state: 'normal' | 'maximize' | 'minimize' };
const optionsOf = (k: Chart, id: string) => k.getPaneOptions(id) as Options | null;
/** 让格子的次序、收起和放大和设置一致，已经对的不动。big 是占满整张图的那一格 */
export function applyStack(k: Chart, { order, shut }: Stacking, big: string | null) {
  const ids = arranged(lineup(k), order), main = ids.indexOf(MAIN); let changed = false;
  ids.forEach((id, i) => {
    if (id === MAIN) return;
    const now = optionsOf(k, id), state = id === big ? 'maximize' : shut.includes(id) ? 'minimize' : 'normal'; if (!now) return;
    if (now.order !== i - main) { k.setPaneOptions({ id, order: i - main }); changed = true; }
    if (now.state !== state) { k.setPaneOptions({ id, state }); changed = true; }
  });
  if (changed) resizePanes(k); return changed;
}
