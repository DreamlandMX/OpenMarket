import { intervalMs, isPair, type Candle, type Interval, type SymbolId } from '@om/shared';
import { getStored } from './api.ts';

/** 留多少张图、每张多少根。隔太久的不用，中间缺的太多 */
const MOST = 24, BARS = 1000, NEAR = 120;
type Get = (symbol: SymbolId, interval: Interval) => Promise<Candle[]>;

/** 看过的和准备好的图留在页面里，换回来不用再问后台。最新几根照样由实时那边补 */
export class Recent {
  readonly #kept = new Map<string, Candle[]>(); readonly #asked = new Map<string, Promise<Candle[]>>(); readonly #get: Get; readonly #now: () => number;
  constructor(get: Get = getStored, now: () => number = Date.now) { this.#get = get; this.#now = now; }
  #fresh(key: string, interval: Interval): Candle[] | undefined { const v = this.#kept.get(key); if (!v) return undefined; if (this.#now() - v.at(-1)!.time <= NEAR * intervalMs(interval)) return v; this.#kept.delete(key); return undefined; }
  put(symbol: SymbolId, interval: Interval, candles: readonly Candle[]) {
    if (!candles.length || isPair(symbol)) return; const key = `${symbol} ${interval}`;
    this.#kept.delete(key); this.#kept.set(key, candles.slice(-BARS)); if (this.#kept.size > MOST) this.#kept.delete(this.#kept.keys().next().value!);
  }
  /** 换了一家数据，留着的都不能用了 */
  drop(symbol: SymbolId) { for (const m of [this.#kept, this.#asked]) for (const key of [...m.keys()]) if (key.startsWith(`${symbol} `)) m.delete(key); }
  /** 点下去就先去要，图准备好时多半已经到了 */
  prime(symbol: SymbolId, interval: Interval): Promise<Candle[]> {
    const key = `${symbol} ${interval}`, have = this.#fresh(key, interval); if (have) return Promise.resolve(have.slice());
    const going = this.#asked.get(key); if (going) return going;
    const job = this.#get(symbol, interval).then(c => { this.put(symbol, interval, c); return c; }, () => []).finally(() => { this.#asked.delete(key); }); this.#asked.set(key, job); return job;
  }
}
export const recent = new Recent();
