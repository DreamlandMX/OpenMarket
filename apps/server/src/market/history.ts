import { aggregate, baseOf, floorTime, intervalMs, isValidCandle, missingRanges, nativeOf, type Candle, type HistoryPage, type Interval, type Range, type SymbolId } from '@om/shared';
import type { MarketProvider } from '../providers/provider.ts';
import type { FetchOpts } from '../providers/http.ts';
import type { Series, Store } from '../db/store.ts';

/** 收盘后再等 1 分钟才当作定稿，避免本机时钟偏差或交易所延迟写入把没走完的 K 线存下来 */
const SETTLE = 60_000;

/** 存着的离现在最多差这么多根。再多就要补很久，不如整页重新取 */
const NEAR = 120;

/** K 线历史：先查本地，只向交易所要缺的部分。没走完的 K 线不落库。 */
export class History {
  readonly #store: Store; readonly #now: () => number; readonly #locks = new Map<string, Promise<unknown>>();
  /** 清过几批。取数途中清过的要重新取，不然中间会缺一段 */
  #cleared = 0;
  constructor(store: Store, now: () => number = Date.now) { this.#store = store; this.#now = now; }

  /** 清掉这些 K 线。一批一批来，中间让正在看的图先取 */
  async clear(list: Series[]): Promise<void> {
    const now = this.#now(); for (const s of list) for (let more = true; more;) { more = this.#store.dropBars(s, now); this.#cleared++; await new Promise(r => setImmediate(r)); }
    if (list.length) this.#store.shrink();
  }

  /** to 之前的最多 limit 根，to 省略时取最新 */
  async page(p: MarketProvider, id: SymbolId, interval: Interval, to: number | undefined, limit: number, opts?: FetchOpts): Promise<HistoryPage> {
    const ms = intervalMs(interval), end = Math.min(to ?? Infinity, this.#now() + ms);
    let candles = await this.range(p, id, interval, [end - (limit + 1) * ms, end], opts);
    // 停牌或停机会留下整段空白，放大范围再找一次，免得误以为历史到头了
    if (!candles.length) candles = await this.range(p, id, interval, [end - limit * 8 * ms, end], opts);
    candles = candles.slice(-limit);
    return { candles, hasMore: candles.length > 0 };
  }

  /** 只看本机存着的，不联网，图能马上画出来。存的不够一整页，或离现在太远，就不给 */
  stored(p: MarketProvider, id: SymbolId, interval: Interval, limit: number): Candle[] {
    const base = baseOf(interval, p.missing) ?? interval, now = this.#now(), ms = intervalMs(interval), last = this.#store.coverage(id, base).at(-1); if (!last || now - last[1] > NEAR * ms) return [];
    // 太早的交易所本来就没有，不算缺
    const from = floorTime(interval, now - limit * ms), need = Math.max(from, p.earliest(base, now, nativeOf(id))); if (last[0] > need + intervalMs(base)) return [];
    const list = this.#store.candles(id, base, [from, last[1]]); return (base === interval ? list : aggregate(list, interval)).slice(-limit);
  }

  async range(p: MarketProvider, id: SymbolId, interval: Interval, [from, to]: Range, opts?: FetchOpts): Promise<Candle[]> {
    // 后台存档和回测的长历史要等限流额度，不能占着锁挡住正在看图的人。重复下载只是覆盖同样的数据。
    const base = baseOf(interval, p.missing);
    if (!base && (opts?.background || opts?.quiet)) return this.#native(p, id, interval, [from, to], opts);
    if (!base) return this.#locked(`${id} ${interval}`, async () => { opts?.signal?.throwIfAborted(); return this.#native(p, id, interval, [from, to], opts); });
    // 从完整的大周期开始，否则第一根会少一段
    return aggregate(await this.range(p, id, base, [floorTime(interval, from), to], opts), interval).filter(c => c.time < to);
  }

  /** 同一品种同一周期排队执行，避免重复请求 */
  #locked<T>(key: string, f: () => Promise<T>): Promise<T> {
    const run = (this.#locks.get(key) ?? Promise.resolve()).then(f, f);
    this.#locks.set(key, run);
    const done = () => { if (this.#locks.get(key) === run) this.#locks.delete(key); };
    run.then(done, done);
    return run;
  }

  async #native(p: MarketProvider, id: SymbolId, interval: Interval, [from, to]: Range, opts?: FetchOpts): Promise<Candle[]> {
    const cleared = this.#cleared, now = this.#now(), settled = now - intervalMs(interval) - SETTLE, start = Math.max(from, p.earliest(interval, now, nativeOf(id)));
    const want: Range[] = start < Math.min(to, settled) ? missingRanges([start, Math.min(to, settled)], this.#store.coverage(id, interval)) : [];
    const tail: Range = [Math.max(start, settled), to];
    if (tail[0] < tail[1]) { const last = want.at(-1); if (last?.[1] === tail[0]) last[1] = to; else want.push(tail); }

    const fresh: Candle[] = [];
    for (const [a, b] of want) {
      // Hyperliquid 会多返回一根包含起始时间的 K 线
      const got = (await p.getCandles(nativeOf(id), interval, [a, b], opts)).filter(c => c.time >= a && c.time < b);
      const good = got.filter(isValidCandle);
      if (good.length < got.length) console.warn(`丢弃 ${got.length - good.length} 根异常 K 线`, id, interval);
      const end = Math.min(b, settled);
      if (a < end) this.#store.saveCandles(id, interval, good.filter(c => c.time < end), [a, end]);
      fresh.push(...good.filter(c => c.time >= settled));
    }
    if (cleared !== this.#cleared) { opts?.signal?.throwIfAborted(); return this.#native(p, id, interval, [from, to], opts); }
    return [...this.#store.candles(id, interval, [from, Math.min(to, settled)]), ...fresh];
  }
}
