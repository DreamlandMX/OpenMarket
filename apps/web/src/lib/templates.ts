import type { Script, Template } from '@om/shared';
import { isSub, MAIN, paneOf, parse, pineOf, type Added } from '../chart/indicators.ts';
import { arranged, isSide, tucked, type Side, type Stacking } from '../chart/stack.ts';
import { parseChartLook, type ChartLook } from '../chart/look.ts';
import { scriptName } from '@om/shared';
import type { Style } from '../chart/drawingStore.ts';
import type { Uses } from '../pine/engine.ts';

type Body = Template['body'];
export const lookBody = (l: ChartLook): Body => ({ ...parseChartLook(l) });
export const lookOf = (b: Body): ChartLook => parseChartLook(b);
/** 画线样式。坏的内容换成默认 */
export const styleOf = (b: Body): Required<Style> => ({ color: typeof b.color === 'string' && /^#[0-9a-f]{6}$/i.test(b.color) ? b.color : null, width: [1, 2, 3, 4].includes(b.width as number) ? b.width as number : 1, dash: b.dash === true });
/** 名字也存着，脚本删掉以后才说得出跳过了哪个 */
interface Used { id: string; name: string; hidden: boolean }
export const indicatorBody = (items: readonly Added[], uses: Uses, scripts: readonly Script[], stack?: Stacking): Body => ({
  ...(stack && { stack: { order: [...stack.order], shut: [...stack.shut], merged: [...stack.merged ?? []], ...(stack.apart?.length && { apart: [...stack.apart] }), ...(stack.into && { into: { ...stack.into } }), ...(stack.layers?.length && { layers: [...stack.layers] }), ...(stack.axes && { axes: { ...stack.axes } }), ...(stack.tables?.length && { tables: [...stack.tables] }) } }),
  items: structuredClone(items), scripts: Object.entries(uses).flatMap(([id, hidden]) => { const s = scripts.find(x => x.id === id); return s ? [{ id, name: scriptName(s.source), hidden }] : []; }),
});
export function indicatorsOf(b: Body): { items: Added[]; scripts: Used[] } {
  const scripts = Array.isArray(b.scripts) ? (b.scripts as Partial<Used>[]).filter(s => typeof s?.id === 'string').map(s => ({ id: s.id!, name: typeof s.name === 'string' ? s.name : '', hidden: s.hidden === true })) : [];
  return { items: Array.isArray(b.items) ? parse(JSON.stringify({ items: b.items })).items : [], scripts };
}
const names = (v: unknown) => Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
/** 格子的排法，只留还在的格子。以前存的模板没有这一项 */
function stackOf(b: Body, items: readonly Added[], uses: readonly string[]): Stacking | undefined {
  const s = b.stack as Record<'order' | 'shut' | 'merged' | 'into', unknown> | undefined; if (!s || typeof s !== 'object') return undefined;
  const all = [MAIN, ...new Set(items.filter(a => isSub(a)).map(a => paneOf(a, items))), ...uses.map(id => `pine_${id}`)], keep = (v: unknown) => names(v).filter(id => all.includes(id)), into = Object.entries(s.into && typeof s.into === 'object' ? s.into : {}).filter((e): e is [string, string] => e.every(id => all.includes(id as string)));
  const layers = names((s as { layers?: unknown }).layers).filter(id => all.includes(id) || items.some(a => `ind_${a.id}` === id));
  const { axes: sides, tables } = s as { axes?: unknown; tables?: unknown }, axes = Object.entries(sides && typeof sides === 'object' ? sides : {}).filter((e): e is [string, Side] => all.includes(e[0]) && isSide(e[1])), low = keep(tables);
  const apart = keep((s as { apart?: unknown }).apart);
  return tucked({ order: arranged(all, keep(s.order)), shut: keep(s.shut), merged: keep(s.merged), ...(apart.length && { apart }), ...(into.length && { into: Object.fromEntries(into) }), ...(layers.length && { layers }), ...(axes.length && { axes: Object.fromEntries(axes) }), ...(low.length && { tables: low }) }, items);
}
/** 内容一样不一样。指标的编号每次套用都会换，脚本改了名也还是那个，都不比 */
/** 一组指标写成一段文字，编号不算 */
export const markText = (b: Body) => plainOf('indicators', b, true);
export const same = (kind: Template['kind'], a: Body, b: Body) => {
  if (kind === 'drawstyle') return JSON.stringify(styleOf(a)) === JSON.stringify(styleOf(b));
  return plainOf(kind, a, !!(a.stack && b.stack)) === plainOf(kind, b, !!(a.stack && b.stack));
};
function plainOf(kind: Template['kind'], b: Body, stacked: boolean) {
  const place = (x: Body, items: readonly Added[], scripts: readonly Used[]) => { const s = stackOf(x, items, scripts.map(u => u.id))!, plain = (id: string) => id.startsWith('ind_') ? items.findIndex(i => `ind_${i.id}` === id) : id; return [s.order.map(plain), s.shut.map(plain), s.merged!.map(plain), Object.entries(s.into ?? {}).map(e => e.map(plain).join(' ')).sort(), ...(s.layers ? [s.layers.map(plain)] : []), ...(s.axes || s.tables ? [Object.entries(s.axes ?? {}).map(([id, to]) => `${plain(id)} ${to}`).sort(), s.tables ?? []] : [])]; };
  const plain = (x: Body) => { if (kind === 'look') return lookOf(x); const { items, scripts } = indicatorsOf(x), staying = stacked && x.stack; return [items.map(({ id: _, from, ...rest }) => ({ ...rest, from: typeof from !== 'object' ? from : 'pine' in from ? [from.pine, from.line] : [items.findIndex(x => x.id === from.id), from.line] })), scripts.map(s => [s.id, s.hidden]), ...(staying ? [[place(x, items, scripts)]] : [])]; };
  return JSON.stringify(plain(b));
}
/** 套用一组指标。已经删掉的脚本跳过，名字放在 gone 里 */
export function takeIndicators(b: Body, have: readonly Script[], /** 编号不换，几张图用同一套时改起来才不会整个重画 */ keep = false): { items: Added[]; uses: Uses; gone: string[]; stack?: Stacking | undefined } {
  const { items: all, scripts } = indicatorsOf(b), kept = scripts.filter(s => have.some(x => x.id === s.id));
  // 脚本没了，套在它上面的也跳过
  const items = all.filter(a => { const f = pineOf(a, all); return !f || kept.some(s => s.id === f.pine); }), was = stackOf(b, items, kept.map(s => s.id)), ids = new Map(items.map(a => [a.id, keep ? a.id : crypto.randomUUID() as string]));
  const moved = (list: readonly string[] = []) => list.map(id => id.startsWith('ind_') ? `ind_${ids.get(id.slice(4))}` : id);
  return { stack: was && { order: moved(was.order), shut: moved(was.shut), merged: moved(was.merged), ...(was.apart && { apart: moved(was.apart) }), ...(was.into && { into: Object.fromEntries(Object.entries(was.into).map(e => moved(e) as [string, string])) }), ...(was.layers && { layers: moved(was.layers) }), ...(was.axes && { axes: Object.fromEntries(Object.entries(was.axes).map(([id, to]) => [moved([id])[0]!, to])) }), ...(was.tables && { tables: was.tables }) }, items: items.map(a => ({ ...a, id: ids.get(a.id)!, ...(typeof a.from === 'object' && 'id' in a.from && { from: { ...a.from, id: ids.get(a.from.id)! } }) })), uses: Object.fromEntries(kept.map(s => [s.id, s.hidden])), gone: scripts.filter(s => !kept.includes(s)).map(s => s.name || '没有名字的脚本') };
}
/** 列表里名字旁边的说明 */
export function countOf(b: Body) { const { items, scripts } = indicatorsOf(b); return [items.length && `${items.length} 个指标`, scripts.length && `${scripts.length} 个脚本`].filter(Boolean).join('，') || '没有指标'; }
