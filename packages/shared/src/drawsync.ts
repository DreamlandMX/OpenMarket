import { isDrawing, MAX_DRAWINGS, type Drawing } from './drawings.ts';

/** 画线改了哪几条。只送这些，别的窗口刚画的才不会被盖掉。order 是全部的次序，只有调过次序时才有 */
export interface DrawingPatch { put: Drawing[]; drop: string[]; order?: string[] }
const isIds = (v: unknown): v is string[] => Array.isArray(v) && v.length <= MAX_DRAWINGS * 2 && v.every(x => typeof x === 'string' && x.length <= 64);
export const isDrawingPatch = (v: unknown): v is DrawingPatch => { const p = v as DrawingPatch; return !!p && typeof p === 'object' && Array.isArray(p.put) && p.put.length <= MAX_DRAWINGS && p.put.every(isDrawing) && new Set(p.put.map(d => d.id)).size === p.put.length && isIds(p.drop) && (p.order === undefined || isIds(p.order)); };

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
/** 换掉和删掉的在原位，新的放最后。order 里没有的是别处新画的，也放最后 */
export function patchDrawings(items: readonly Drawing[], { put, drop, order }: DrawingPatch): Drawing[] {
  const news = new Map(put.map(d => [d.id, d])), gone = new Set(drop), kept = items.filter(d => !gone.has(d.id)).map(d => { const n = news.get(d.id); news.delete(d.id); return n ?? d; }), all = [...kept, ...news.values()]; if (!order) return all;
  const at = new Map(order.map((id, i) => [id, i])), rank = (d: Drawing) => at.get(d.id) ?? Infinity; return all.map((d, i) => ({ d, i })).sort((a, b) => { const x = rank(a.d), y = rank(b.d); return x === y ? a.i - b.i : x - y; }).map(x => x.d);
}
/** 从 was 到 now 改了什么，没改是 null */
export function diffDrawings(was: readonly Drawing[], now: readonly Drawing[]): DrawingPatch | null {
  const old = new Map(was.map(d => [d.id, d])), ids = new Set(now.map(d => d.id)), put = now.filter(d => !old.has(d.id) || !same(old.get(d.id), d)), drop = was.filter(d => !ids.has(d.id)).map(d => d.id);
  const moved = patchDrawings(was, { put, drop }).some((d, i) => d.id !== now[i]!.id); return put.length || drop.length || moved ? { put, drop, ...(moved && { order: now.map(d => d.id) }) } : null;
}
/** 这里从 was 改成了 mine，别处从 was 改成了 theirs，合在一起。两边改了同一条时用这里的 */
export function mergeDrawings(was: readonly Drawing[], mine: readonly Drawing[], theirs: readonly Drawing[]): Drawing[] { const p = diffDrawings(was, mine); return p ? patchDrawings(theirs, p) : [...theirs]; }
