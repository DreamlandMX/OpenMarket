import type { SymbolId } from './types.ts';

/** 自选品种的备注，各张表共用 */
export type Notes = Record<SymbolId, string>;
export const MAX_NOTE = 200;
export const isNote = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '' && v.length <= MAX_NOTE;
export const isNotes = (v: unknown): v is Notes => typeof v === 'object' && v !== null && !Array.isArray(v) && Object.values(v).every(isNote);
/** 只留下还在自选里的品种 */
export const keepNotes = (notes: Notes, list: readonly SymbolId[]): Notes => { const has = new Set(list); return Object.fromEntries(Object.entries(notes).filter(([id]) => has.has(id) && !id.startsWith('#'))); };
