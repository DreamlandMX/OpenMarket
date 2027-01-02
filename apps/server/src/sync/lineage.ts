import { mergeJournal } from '@om/shared';

/* 日记的来历。每篇送出去时带上它是照着哪些版本改出来的，收到的设备就知道对方看没看过自己写的，不用靠时间猜。
   旧版不带也不认识这一段，和旧版同步时还照原来的办法 */

/** 最多带几代；写进数据库的最多几篇、多久以内的 */
const MOST = 60, KEPT = 20, DAY = 864e5, /** 还没有写过 */ BLANK = '0';
export type Lines = Record<string, { line: string[]; at: number }>;
/** 内容的记号。改的时间也算在内容里，所以改回原来的字也是新的一版 */
export function markOf(s: string): string { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } a = Math.imul(a ^ a >>> 16, 2246822507) ^ Math.imul(b ^ b >>> 13, 3266489909); b = Math.imul(b ^ b >>> 16, 2246822507) ^ Math.imul(a ^ a >>> 13, 3266489909); return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36); }
export const isLine = (v: unknown): v is string[] => Array.isArray(v) && v.length > 0 && v.length <= MOST * 2 && v.every(x => typeof x === 'string' && x.length > 0 && x.length <= 12);

export class Lineage {
  readonly #lines: Map<string, { line: string[]; at: number }>; readonly #texts = new Map<string, Map<string, string>>();
  constructor(saved: Lines = {}) { this.#lines = new Map(Object.entries(saved)); }
  /** 这几版已经包含在这台设备的这一篇里了 */
  add(key: string, value: string | null, more: readonly string[] = []) {
    const had = this.#lines.get(key)?.line ?? [], mark = value === null ? BLANK : markOf(value), line = [...new Set([...had, ...more])].filter(x => x !== mark); line.push(mark); this.#lines.set(key, { line: line.slice(-MOST), at: Date.now() });
    if (value !== null) { const t = this.#texts.get(key) ?? new Map<string, string>(); t.delete(mark); t.set(mark, value); while (t.size > 8) t.delete(t.keys().next().value!); this.#texts.set(key, t); }
  }
  /** 送的时候带上的：照着哪些版本改的 */
  of(key: string): string[] { return this.#lines.get(key)?.line ?? []; }
  /** 收到一份，和这里的怎么合。null 是看不出来，照原来的办法 */
  meet(key: string, mine: string, theirs: string, line: readonly string[] | undefined): { kind: 'theirs' } | { kind: 'mine' } | { kind: 'both'; value: string } | null {
    if (!line) return null; const own = this.of(key), known = new Set(line); if (known.has(markOf(mine))) return { kind: 'theirs' }; if (own.includes(markOf(theirs))) return { kind: 'mine' };
    const common = own.findLast(x => known.has(x)); if (common === undefined) return null;
    // 记得是同一版、却找不到那时的字，就当没有原文来合：宁可把删掉的带回来，也不丢字
    return { kind: 'both', value: mergeJournal(key, this.#texts.get(key)?.get(common) ?? null, mine, theirs, true) };
  }
  clear() { this.#lines.clear(); this.#texts.clear(); }
  saved(): Lines { const now = Date.now(); return Object.fromEntries([...this.#lines].filter(([, v]) => now - v.at < DAY).sort((a, b) => b[1].at - a[1].at).slice(0, KEPT)); }
}
