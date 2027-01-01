import { useSyncExternalStore } from 'react';
import type { HistoryPage, KeyId, SymbolId } from '@om/shared';

interface Now { id: KeyId | undefined; halted: string }
/** 正股的每个周期现在用的是哪家数据。换了一家时，图要整张重新取，不把两家的拼在一起 */
export class Via {
  readonly #now = new Map<string, Now>(); readonly #moved = new Set<(symbol: SymbolId, interval: string) => void>(); readonly #seen = new Set<() => void>();
  /** 每次取到 K 线都记一下 */
  note<T extends Pick<HistoryPage, 'via' | 'halted'>>(symbol: SymbolId, interval: string, page: T): T {
    if (!page.via && !page.halted) return page; const key = `${symbol} ${interval}`, had = this.#now.get(key), now: Now = { id: page.via, halted: page.halted ?? '' }; if (had?.id === now.id && had?.halted === now.halted) return page;
    this.#now.set(key, now); this.#seen.forEach(f => f()); if (had?.id && now.id && had.id !== now.id) this.#moved.forEach(f => f(symbol, interval)); return page;
  }
  get(symbol: SymbolId, interval: string) { return this.#now.get(`${symbol} ${interval}`); }
  onMove(f: (symbol: SymbolId, interval: string) => void) { this.#moved.add(f); return () => { this.#moved.delete(f); }; }
  watch = (f: () => void) => { this.#seen.add(f); return () => { this.#seen.delete(f); }; };
}
export const via = new Via();
export const useVia = (symbol: SymbolId, interval: string) => useSyncExternalStore(via.watch, () => via.get(symbol, interval));
