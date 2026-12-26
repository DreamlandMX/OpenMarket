import type { SymbolId } from './types.ts';

/** 自选品种的颜色标记 */
export const FLAG_COLORS = ['red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'pink'] as const;
export type FlagColor = typeof FLAG_COLORS[number];
export type Flags = Record<SymbolId, FlagColor>;
export const isFlags = (v: unknown): v is Flags => typeof v === 'object' && v !== null && !Array.isArray(v) && Object.values(v).every(c => FLAG_COLORS.includes(c as FlagColor));
/** 只留下还在自选里的品种，分组标题没有颜色 */
export const keepFlags = (flags: Flags, list: readonly SymbolId[]): Flags => { const has = new Set(list); return Object.fromEntries(Object.entries(flags).filter(([id]) => has.has(id) && !id.startsWith('#'))); };
