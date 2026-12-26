import { MAX_GROUP_NAME, type Drawing } from '@om/shared';

/** 画线列表的一行：单独一条，或者一组。都是最上层的在前 */
export type Node = { kind: 'one'; d: Drawing } | { kind: 'group'; name: string; all: Drawing[] };

/** 存的时候先画的在前，后面的盖住前面的；列表里反过来。同一组的总放在一起，位置跟着组里最上面那条 */
export function treeOf(items: readonly Drawing[]): Node[] {
  const out: Node[] = [], groups = new Map<string, Drawing[]>();
  for (let i = items.length - 1; i >= 0; i--) {
    const d = items[i]!; if (!d.group) { out.push({ kind: 'one', d }); continue; }
    const have = groups.get(d.group); if (have) have.push(d); else { const all = [d]; groups.set(d.group, all); out.push({ kind: 'group', name: d.group, all }); }
  }
  return out;
}
export const flatten = (nodes: readonly Node[]): Drawing[] => nodes.flatMap(n => n.kind === 'one' ? [n.d] : n.all).reverse();
const bare = ({ group: _, ...d }: Drawing): Drawing => d, put = (d: Drawing, group: string | undefined): Drawing => d.group === group ? d : group ? { ...d, group } : bare(d);

/** 列表里从上到下的顺序，已经把同组的排在一起 */
export const listed = (items: readonly Drawing[]) => flatten(treeOf(items)).reverse();
/**
 * 把几条挪到某一条的上面或下面。target 是一条画线，或 { group } 表示整组。
 * 挪到组里某一条旁边就进了那一组；挪到整组旁边就在组外。整组一起挪时还是一组
 */
export function moveTo(items: readonly Drawing[], ids: ReadonlySet<string>, target: string | { group: string }, below: boolean): Drawing[] {
  const list = listed(items), moving = list.filter(d => ids.has(d.id)), rest = list.filter(d => !ids.has(d.id)); if (!moving.length) return [...items];
  const whole = new Set(treeOf(items).flatMap(n => n.kind === 'group' && n.all.every(d => ids.has(d.id)) ? [n.name] : []));
  let at: number, into: string | undefined;
  if (typeof target === 'string') { at = rest.findIndex(d => d.id === target); into = rest[at]?.group; if (at >= 0 && below) at++; }
  else { const same = rest.map((d, i) => d.group === target.group ? i : -1).filter(i => i >= 0); at = same.length ? below ? same.at(-1)! + 1 : same[0]! : -1; }
  if (at < 0) return [...items];
  // 一整组不能放进另一组里面，放到那一组旁边
  const all = moving.every(d => d.group !== undefined && whole.has(d.group)); if (all && into) { const same = rest.map((d, i) => d.group === into ? i : -1).filter(i => i >= 0); at = below ? same.at(-1)! + 1 : same[0]!; into = undefined; }
  return rest.toSpliced(at, 0, ...moving.map(d => all ? d : put(d, into))).reverse();
}
/** 上移或下移一层，越过旁边的一条或一整组。组里的只在组里动 */
export function step(items: readonly Drawing[], id: string | { group: string }, up: boolean): Drawing[] {
  const nodes = treeOf(items), swap = <T,>(all: T[], i: number) => { const j = up ? i - 1 : i + 1; if (i >= 0 && j >= 0 && j < all.length) [all[i], all[j]] = [all[j]!, all[i]!]; };
  if (typeof id !== 'string') swap(nodes, nodes.findIndex(n => n.kind === 'group' && n.name === id.group));
  else { const g = nodes.find(n => n.kind === 'group' && n.all.some(d => d.id === id)); if (g?.kind === 'group') swap(g.all, g.all.findIndex(d => d.id === id)); else swap(nodes, nodes.findIndex(n => n.kind === 'one' && n.d.id === id)); }
  return flatten(nodes);
}
/** 放到最上层或最下层，会离开原来的组；整组都选了就整组一起动 */
export function toEdge(items: readonly Drawing[], ids: ReadonlySet<string>, top: boolean): Drawing[] {
  const list = listed(items), whole = new Set(treeOf(items).flatMap(n => n.kind === 'group' && n.all.every(d => ids.has(d.id)) ? [n.name] : [])), moving = list.filter(d => ids.has(d.id)).map(d => d.group && !whole.has(d.group) ? bare(d) : d), rest = list.filter(d => !ids.has(d.id));
  return (top ? [...moving, ...rest] : [...rest, ...moving]).reverse();
}
/** 放进一组，位置在选中的里面最上面那条。名字已经有时并进去 */
export function join(items: readonly Drawing[], ids: ReadonlySet<string>, name: string): Drawing[] {
  const list = listed(items), all = list.filter(d => ids.has(d.id) || d.group === name).map(d => put(d, name)), first = list.findIndex(d => ids.has(d.id) || d.group === name); if (first < 0) return [...items];
  // 最上面那条原来在别的组里时，放到那一组外面
  const outer = list[first]!.group, from = outer && outer !== name ? list.findIndex(d => d.group === outer) : first, before = list.slice(0, from).filter(d => !ids.has(d.id) && d.group !== name), after = list.slice(from).filter(d => !ids.has(d.id) && d.group !== name);
  return [...before, ...all, ...after].reverse();
}
/** 拆开一组，或者把几条移出组 */
export const leaveGroup = (items: readonly Drawing[], which: ReadonlySet<string> | string): Drawing[] => {
  if (typeof which === 'string') return items.map(d => d.group === which ? bare(d) : d);
  // 移出来的放在原来那组的上面，不然会夹在组中间
  return flatten(treeOf(items).flatMap((n): Node[] => { if (n.kind === 'one') return [n]; const out = n.all.filter(d => which.has(d.id)), left = n.all.filter(d => !which.has(d.id)); return [...out.map(d => ({ kind: 'one' as const, d: bare(d) })), ...left.length ? [{ ...n, all: left }] : []]; }));
};
export const renameGroup = (items: readonly Drawing[], old: string, name: string): Drawing[] => items.map(d => d.group === old ? { ...d, group: name } : d);
export const groupNames = (items: readonly Drawing[]) => [...new Set(items.flatMap(d => d.group ? [d.group] : []))];
export const newGroup = (items: readonly Drawing[]) => { const have = groupNames(items); for (let n = 1; ; n++) if (!have.includes(`第 ${n} 组`)) return `第 ${n} 组`; };
export const cleanGroup = (text: string) => [...text.trim()].slice(0, MAX_GROUP_NAME).join('').trim();
