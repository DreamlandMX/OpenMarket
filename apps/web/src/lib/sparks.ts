import { useEffect, useSyncExternalStore } from 'react';
import type { SymbolId } from '@om/shared';
import { getSparks } from './api.ts';

const FRESH = 15 * 60_000, SOON = 700, AGAIN = 60_000;
/** 上次的图存在本机，再打开时先画出来。只是缓存，不跟着设置同步，所以不用 om. 开头 */
const KEEP = 'cache.sparks', OLD = 6 * 3600_000, MOST = 200, SAVE = 1000;
type Box = Pick<Storage, 'getItem' | 'setItem'>;
/** 几处同时要的合在一起问，十五分钟换一次新的。没人看时不问 */
export class SparkStore {
  readonly #box: Box | undefined; #saving: ReturnType<typeof setTimeout> | undefined;
  readonly #kept = new Map<SymbolId, { at: number; closes: number[] }>(); readonly #seen = new Map<SymbolId, number>(); readonly #subs = new Set<() => void>(); #timer: ReturnType<typeof setTimeout> | undefined; readonly #get: (ids: SymbolId[]) => Promise<Record<SymbolId, number[] | null>>;
  constructor(get: (ids: SymbolId[]) => Promise<Record<SymbolId, number[] | null>> = getSparks, box?: Box) {
    this.#get = get; this.#box = box;
    try { for (const [id, at, closes] of JSON.parse(box?.getItem(KEEP) ?? '[]') as [SymbolId, number, number[]][]) if (Date.now() - at < OLD && Array.isArray(closes)) this.#kept.set(id, { at, closes }); } catch { /* 坏了就当没有 */ }
  }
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
      const got = await this.#get(want); for (const id of want) if (got[id]?.length) this.#kept.set(id, { at: Date.now(), closes: got[id] });
        // 空的可能是行情还没连上，过一会儿再问
        else if (got[id]) { this.#kept.set(id, { at: Date.now() - FRESH + AGAIN, closes: this.#kept.get(id)?.closes ?? [] }); next = Math.min(next, AGAIN); } else next = SOON;
      this.#subs.forEach(f => f()); this.#save();
    } catch { next = 30_000; } else if (want.length) next = 30_000;
    if (this.#seen.size) this.#plan(next);
  }
  #save() {
    if (!this.#box) return;
    this.#saving ??= setTimeout(() => { this.#saving = undefined; try { this.#box!.setItem(KEEP, JSON.stringify([...this.#kept].filter(([, k]) => k.closes.length).sort((a, b) => b[1].at - a[1].at).slice(0, MOST).map(([id, k]) => [id, k.at, k.closes]))); } catch { /* 存不下就只留在内存里 */ } }, SAVE);
  }
}
const store = new SparkStore(getSparks, globalThis.localStorage);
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
