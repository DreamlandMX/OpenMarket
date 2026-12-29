import { useEffect, useSyncExternalStore } from 'react';
import type { SymbolId } from '@om/shared';
import { getSparks } from './api.ts';

const FRESH = 15 * 60_000, SOON = 1500;
/** 几处同时要的合在一起问，十五分钟换一次新的。没人看时不问 */
export class SparkStore {
  readonly #kept = new Map<SymbolId, { at: number; closes: number[] }>(); readonly #seen = new Map<SymbolId, number>(); readonly #subs = new Set<() => void>(); #timer: ReturnType<typeof setTimeout> | undefined; readonly #get: (ids: SymbolId[]) => Promise<Record<SymbolId, number[] | null>>;
  constructor(get: (ids: SymbolId[]) => Promise<Record<SymbolId, number[] | null>> = getSparks) { this.#get = get; }
  of = (id: SymbolId) => this.#kept.get(id)?.closes;
  subscribe = (f: () => void) => { this.#subs.add(f); return () => { this.#subs.delete(f); }; };
  watch(id: SymbolId): () => void {
    this.#seen.set(id, (this.#seen.get(id) ?? 0) + 1); this.#plan(100);
    return () => { const n = this.#seen.get(id)! - 1; if (n) this.#seen.set(id, n); else this.#seen.delete(id); if (!this.#seen.size) { clearTimeout(this.#timer); this.#timer = undefined; } };
  }
  #plan(ms: number) { clearTimeout(this.#timer); this.#timer = setTimeout(() => void this.#ask(), ms); }
  async #ask() {
    const now = Date.now(), want = [...this.#seen.keys()].filter(id => now - (this.#kept.get(id)?.at ?? -Infinity) >= FRESH); let next = FRESH;
    if (want.length && !globalThis.document?.hidden) try {
      const got = await this.#get(want); for (const id of want) if (got[id]) this.#kept.set(id, { at: Date.now(), closes: got[id] }); else next = SOON; this.#subs.forEach(f => f());
    } catch { next = 30_000; } else if (want.length) next = 30_000;
    if (this.#seen.size) this.#plan(next);
  }
}
const store = new SparkStore();
export function useSpark(id: SymbolId, want = true): number[] | undefined {
  useEffect(() => want ? store.watch(id) : undefined, [id, want]);
  return useSyncExternalStore(store.subscribe, () => want ? store.of(id) : undefined);
}
/** 折线的坐标。最后接上现价。不够两个点或没有波动时画不出，给空的 */
export function sparkLine(closes: readonly number[] | undefined, last: number | undefined, w: number, h: number): string {
  const all = [...closes ?? [], ...last === undefined ? [] : [last]].filter(Number.isFinite); if (!closes?.length || all.length < 2) return '';
  const lo = Math.min(...all), span = Math.max(...all) - lo, x = (w - 2) / (all.length - 1);
  return all.map((v, i) => `${(1 + i * x).toFixed(1)},${(span ? h - 2 - (v - lo) / span * (h - 4) : h / 2).toFixed(1)}`).join(' ');
}
