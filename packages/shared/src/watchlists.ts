import type { SymbolId } from './types.ts';

/** 一张自选表。items 里以 # 开头的是分组标题 */
export interface WatchList { id: string; name: string; items: SymbolId[] }
export const MAX_LISTS = 30, MAX_LIST_ITEMS = 2000, MAX_LIST_NAME = 20;
export const isListId = (v: string) => /^[\w-]{1,40}$/.test(v);
export const isListName = (v: unknown): v is string => typeof v === 'string' && v === v.trim() && v !== '' && [...v].length <= MAX_LIST_NAME;
/** 没人用过的名字：先试原样，再依次加序号，太长就截短 */
export function freeName(want: string, taken: readonly string[]): string {
  for (let n = 1; ; n++) { const tail = n > 1 ? ` ${n}` : '', name = [...want].slice(0, MAX_LIST_NAME - tail.length).join('').trimEnd() + tail; if (!taken.includes(name)) return name; }
}
/** 复制出来的名字，“副本”两个字始终留着 */
export const copyName = (name: string, taken: readonly string[]) => freeName(`${[...name].slice(0, MAX_LIST_NAME - 6).join('').trimEnd()} 副本`, taken);
/** 所有表里的品种，不含分组标题，不重复 */
export const allSymbols = (lists: readonly WatchList[]): SymbolId[] => [...new Set(lists.flatMap(l => l.items))].filter(s => !s.startsWith('#'));

export interface SharedList { name: string; symbols: string[] }
/** Reserved, non-tradable rows retain the exact external symbol and position. */
export const isExternalRow = (id: string) => /^tv-row:\d{1,6}:[^\p{Cc}]{1,512}$/u.test(id);
export const externalCode = (id: string) => id.replace(/^tv-row:\d{1,6}:/, '');
export const sectionTitle = (id: string) => id.slice(1).replace(/^\u2063/, '').replace(/\u2063\d+$/, '');
export const validSection = (id: string) => /^#[^#\p{Cc}][^\p{Cc}]{0,519}$/u.test(id);
