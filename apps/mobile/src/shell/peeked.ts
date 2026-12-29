import type { Interval, SymbolId } from '@om/shared';

/** 小图里能选的周期 */
export const SPANS: readonly Interval[] = ['5m', '15m', '1h', '4h', '1d', '1w'];
/** 小图自己记着品种和周期。大图换了品种以后，品种又跟着大图 */
export interface Peeked { symbol: SymbolId; base: SymbolId; interval: Interval }
export function readPeek(raw: string | null, base: SymbolId): Peeked {
  let v: Partial<Peeked> | null = null; try { v = JSON.parse(raw ?? 'null') as Partial<Peeked> | null; } catch { /* 坏了就当没存过 */ }
  return { base, symbol: v?.base === base && typeof v.symbol === 'string' ? v.symbol : base, interval: SPANS.find(s => s === v?.interval) ?? '15m' };
}
