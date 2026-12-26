import { intervalMs, scanBars, techOf, type ScanInterval, type ScanResult, type SymbolId, type Tech } from '@om/shared';
import type { Market } from './market.ts';

/** 算好的留这么久；页面这么久没来问就不再往下取；没取到的过一会儿再试 */
const GONE = 15_000, AGAIN = 60_000, EACH = 4, KEEP = 12_000;
/** 短周期的变得快，两分钟就重算；日线这种十分钟 */
export const freshFor = (i: ScanInterval) => Math.min(6e5, Math.max(12e4, intervalMs(i) / 6));
interface Done { at: number; tech: Tech | null; bad?: true }

/** 给筛选器算一批品种的指标。每个数据源各排各的队，慢的不挡快的，也不和正在看的图抢额度 */
export class Scanner {
  readonly #market: Pick<Market, 'page' | 'has'>; readonly #now: () => number;
  readonly #done = new Map<string, Done>(); readonly #busy = new Set<string>(); readonly #running = new Map<string, number>();
  /** 每个周期要哪些品种，什么时候来问的。几个条件用不同的周期时一起算 */
  readonly #want = new Map<ScanInterval, { symbols: readonly SymbolId[]; asked: number }>();
  constructor(market: Pick<Market, 'page' | 'has'>, now: () => number = Date.now) { this.#market = market; this.#now = now; }

  /** 马上返回已经算好的，其余的在后面接着算 */
  ask(symbols: readonly SymbolId[], interval: ScanInterval): ScanResult {
    this.#want.set(interval, { symbols, asked: this.#now() }); this.#fill();
    const rows: ScanResult['rows'] = {}; let left = 0;
    for (const s of symbols) { const key = `${s} ${interval}`, d = this.#done.get(key); if (d) rows[s] = d.tech; if (!this.#fresh(key, interval)) left++; }
    return { rows, left };
  }
  #fresh(key: string, i: ScanInterval) { const d = this.#done.get(key); return !!d && this.#now() - d.at < (d.bad ? AGAIN : freshFor(i)); }
  #fill() {
    for (const [interval, { symbols, asked }] of this.#want) if (this.#now() - asked > GONE) this.#want.delete(interval); else for (const s of symbols) {
      const key = `${s} ${interval}`, from = s.slice(0, s.indexOf(':')), n = this.#running.get(from) ?? 0; if (n >= EACH || this.#busy.has(key) || this.#fresh(key, interval)) continue;
      this.#busy.add(key); this.#running.set(from, n + 1); void this.#one(s, interval, key).finally(() => { this.#busy.delete(key); this.#running.set(from, this.#running.get(from)! - 1); this.#fill(); });
    }
  }
  async #one(s: SymbolId, interval: ScanInterval, key: string) {
    let done: Done; try { const { candles } = await this.#market.page(s, interval, undefined, scanBars(interval), { background: true }); done = { at: this.#now(), tech: techOf(candles) }; } catch { done = { at: this.#now(), tech: this.#done.get(key)?.tech ?? null, bad: true }; }
    this.#done.delete(key); this.#done.set(key, done); if (this.#done.size > KEEP) this.#done.delete(this.#done.keys().next().value!);
  }
}
