import { freeName, MAX_LISTS, type WatchList } from '@om/shared';

/** 自选表自己排的先后，只记编号。跟着同步走 */
export const LIST_ORDER = 'om.listorder';
export function readOrder(raw: string | null): string[] { try { const v: unknown = JSON.parse(raw ?? '[]'); return Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string'))] : []; } catch { return []; } }
/** 排过的在前，没排过的（刚新建、别处加的）按原来的先后放最后 */
export function orderLists(lists: readonly WatchList[], order: readonly string[]): WatchList[] {
  const at = new Map(order.map((id, n) => [id, n])); return lists.map((l, n) => ({ l, n: at.get(l.id) ?? order.length + n })).sort((a, b) => a.n - b.n).map(x => x.l);
}
/** 把第 from 个挪到第 to 个的位置 */
export const shift = <T,>(all: readonly T[], from: number, to: number): T[] => { const next = [...all]; next.splice(to, 0, ...next.splice(from, 1)); return next; };
/** 找回删掉的几张：已经在的不动，名字被别的表用了就加序号。放不下是 null */
export function comeBack(now: readonly WatchList[], gone: readonly WatchList[]): WatchList[] | null {
  const missing = gone.filter(l => !now.some(x => x.id === l.id)), names = now.map(l => l.name); if (now.length + missing.length > MAX_LISTS) return null;
  return missing.map(l => { const name = freeName(l.name, names); names.push(name); return { ...l, name }; });
}
/** 这几张表里的品种，有几个在剩下的表里也有 */
export function alsoElsewhere(ids: readonly string[], lists: readonly WatchList[]): number {
  const rest = new Set(lists.filter(l => !ids.includes(l.id)).flatMap(l => l.items)); return new Set(lists.filter(l => ids.includes(l.id)).flatMap(l => l.items).filter(x => !x.startsWith('#') && rest.has(x))).size;
}
