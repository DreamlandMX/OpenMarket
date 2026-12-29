import type { Interval, SymbolId } from '@om/shared';
import type { Market } from './market.ts';

const BARS = 24, KEEP = 15 * 60_000, AGAIN = 60_000, AT_ONCE = 3, MOST = 600;

/** 自选里的小走势图：最近 24 小时，每小时一个收盘价。马上给手上有的，没有的在后面慢慢取，不和正在看的图抢 */
export class Sparks {
  readonly #market: Pick<Market, 'has' | 'page'>; readonly #now: () => number;
  readonly #kept = new Map<SymbolId, { until: number; closes: number[] | null }>(); readonly #queue = new Set<SymbolId>(); #running = 0;
  constructor(market: Pick<Market, 'has' | 'page'>, now: () => number = Date.now) { this.#market = market; this.#now = now; }

  /** null 是还在取，过几秒再来问；空的是没有 */
  get(ids: readonly SymbolId[]): Record<SymbolId, number[] | null> {
    const out: Record<SymbolId, number[] | null> = {};
    for (const id of new Set(ids)) {
      if (!this.#market.has(id)) { out[id] = []; continue; }
      const had = this.#kept.get(id); if (!had || had.until <= this.#now()) this.#queue.add(id);
      out[id] = had?.closes ?? null;
    }
    while (this.#running < AT_ONCE && this.#queue.size) void this.#run();
    return out;
  }
  async #run() {
    this.#running++;
    for (const id of this.#queue) {
      this.#queue.delete(id); const had = this.#kept.get(id); let closes = had?.closes ?? null, wait = KEEP;
      // 先占住，免得同一个取两遍
      this.#kept.set(id, { until: this.#now() + AGAIN, closes });
      try { const from = this.#now() - (BARS + 1) * 3600_000; closes = (await this.#market.page(id, '1h' as Interval, undefined, BARS, /* 留一半额度给正在看的图 */ { background: true })).candles.filter(c => c.time >= from).map(c => c.close); } catch { wait = AGAIN; }
      this.#kept.delete(id); this.#kept.set(id, { until: this.#now() + wait, closes }); if (this.#kept.size > MOST) this.#kept.delete(this.#kept.keys().next().value!);
    }
    this.#running--;
  }
}
