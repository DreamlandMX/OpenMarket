import { aggregate, baseOf, floorTime, intervalMs, isValidCandle, missingRanges, nativeOf, nextTime, type Candle, type HistoryPage, type Interval, type Range, type SymbolId } from '@om/shared';
import type { MarketProvider } from '../providers/provider.ts';
import type { FetchOpts } from '../providers/http.ts';
import type { Series, Store } from '../db/store.ts';

/** 收盘后再等 1 分钟才当作定稿，避免本机时钟偏差或交易所延迟写入把没走完的 K 线存下来 */
const SETTLE = 60_000;

/** 存着的离现在最多差这么多根。再多就要补很久，不如整页重新取 */
const NEAR = 120;

/** 777 分钟这样的周期要用几十万根 1 分钟合出来。给图看时一页最多用这么多根，往前翻再接着取 */
const MOST_BASE = 12_000;

/** 空着的一段，隔这么久再问还是空的，才算那时真的没有成交 */
const AGAIN = 60_000;
/** 缺的几段离得这么近时，一次取回来 */
const JOIN = 200;
/** 判断空得正不正常时，往前多看这么多根 */
const LOOK = 300;

/** 空着的几段里，哪些像是没给全。本来就经常没有成交的品种，偶尔空几根很正常；一直连着的突然空出一段就不正常。times 要升序 */
export function holes(times: readonly number[], interval: Interval, [from, to]: Range): Range[] {
  const ms = intervalMs(interval), at = floorTime(interval, from), all: { span: Range; n: number }[] = []; let next = at < from ? nextTime(interval, at) : at, missing = 0;
  for (const t of [...times, to]) { if (t > next) { const n = Math.max(1, Math.ceil((t - next) / ms)); all.push({ span: [next, t], n }); missing += n; } next = Math.max(next, t < to ? nextTime(interval, t) : t); }
  // 从最长的看起，按剩下那些更短的算平时空着的比例。比例很低却空着，或者照这个比例不该连着空这么多根，就是没给全。先拿掉长的，免得它把短的衬得正常
  const odd: Range[] = []; for (const h of [...all].sort((a, b) => b.n - a.n)) {
    missing -= h.n; const rate = missing / Math.max(1, times.length + missing); if (times.length && rate >= .01 && rate ** h.n * (times.length + missing) >= 1e-3) break; odd.push(h.span);
  }
  return odd.sort((a, b) => a[0] - b[0]);
}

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

  /** 一根要用多少根更小的合出来 */
  #parts(p: MarketProvider, interval: Interval) { const base = baseOf(interval, p.missing); return base ? intervalMs(interval) / intervalMs(base) : 1; }
  /** to 之前的最多 limit 根，to 省略时取最新 */
  async page(p: MarketProvider, id: SymbolId, interval: Interval, to: number | undefined, limit: number, opts?: FetchOpts): Promise<HistoryPage> {
    // 要取很多的排在普通的图后面，不然别的图都得等它
    const parts = this.#parts(p, interval); if (p.sparse) return this.#sparse(p, id, interval, to, limit, parts, opts); if (limit * parts > MOST_BASE) { if (opts?.short) limit = Math.max(1, Math.floor(MOST_BASE / parts)); opts = { ...opts, quiet: true }; }
    const ms = intervalMs(interval), end = Math.min(to ?? Infinity, this.#now() + ms);
    let candles = await this.range(p, id, interval, [end - (limit + 1) * ms, end], opts);
    // 停牌或停机会留下整段空白，放大范围再找一次，免得误以为历史到头了
    if (!candles.length) candles = await this.range(p, id, interval, [end - limit * 8 * ms, end], opts);
    candles = candles.slice(-limit);
    return { candles, hasMore: candles.length > 0 };
  }

  /** 一天只开市几个小时的，要往前看得远一些才够一页。一页用到的小周期不超过一次能取回来的 */
  async #sparse(p: MarketProvider, id: SymbolId, interval: Interval, to: number | undefined, limit: number, parts: number, opts?: FetchOpts): Promise<HistoryPage> {
    const ms = intervalMs(interval), small = ms / parts, now = this.#now(), end = Math.min(to ?? Infinity, now + ms), /* 大约几根里有一根 */ thin = small < 864e5 ? 5.2 : 1.45, span = Math.max(Math.min(limit * ms * thin * 1.2, 4500 * small * thin), /* 长周末 */ 5 * 864e5, 2 * ms), first = p.earliest(baseOf(interval, p.missing) ?? interval, now, nativeOf(id));
    const candles = end > first ? await this.range(p, id, interval, [Math.max(first, end - span), end], opts) : []; return { candles: candles.slice(-limit), hasMore: candles.length > 0 };
  }

  /** 存着多少给多少，旧一点也给。数据源都用不了时看这个 */
  kept(p: MarketProvider, id: SymbolId, interval: Interval, limit: number): Candle[] { const base = baseOf(interval, p.missing) ?? interval, last = this.#store.checked(id, base).at(-1); if (!last) return []; const list = this.#store.candles(id, base, [Math.max(last[0], last[1] - limit * intervalMs(interval) * 6), last[1]]); return (base === interval ? list : aggregate(list, interval)).slice(-limit); }
  /** 只看本机存着的，不联网，图能马上画出来。存的不够一整页，或离现在太远，就不给 */
  stored(p: MarketProvider, id: SymbolId, interval: Interval, limit: number): Candle[] {
    limit = Math.min(limit, Math.max(1, Math.floor(MOST_BASE / this.#parts(p, interval))));
    const base = baseOf(interval, p.missing) ?? interval, now = this.#now(), ms = intervalMs(interval), last = this.#store.checked(id, base).at(-1); if (!last || now - last[1] > NEAR * ms) return [];
    // 太早的交易所本来就没有，不算缺
    const from = floorTime(interval, now - limit * ms), need = Math.max(from, p.earliest(base, now, nativeOf(id))), edge = need + intervalMs(base);
    // 前面问过、一根都没有的，多半是还没上市。先画出来，往前翻时会再问一次
    if (last[0] > edge && !(this.#store.coverage(id, base).some(r => r[0] <= edge && r[1] >= last[0]) && !this.#store.candles(id, base, [need, last[0]]).length)) return [];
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
    const want: Range[] = start < Math.min(to, settled) ? missingRanges([start, Math.min(to, settled)], this.#store.checked(id, interval)).reduce<Range[]>((all, r) => { const last = all.at(-1); if (last && r[0] - last[1] <= JOIN * intervalMs(interval)) last[1] = r[1]; else all.push(r); return all; }, []) : [];
    const tail: Range = [Math.max(start, settled), to];
    if (tail[0] < tail[1]) { const last = want.at(-1); if (last?.[1] === tail[0]) last[1] = to; else want.push(tail); }

    const fresh = new Map<number, Candle>();
    for (const [a, b] of want) {
      if (p.deep) { for (const c of await this.#deep(p, id, interval, [a, b], settled, opts)) if (c.time < to) fresh.set(c.time, c); continue; }
      // Hyperliquid 会多返回一根包含起始时间的 K 线
      const got = (await p.getCandles(nativeOf(id), interval, [a, b], opts)).filter(c => c.time >= a && c.time < b);
      const good = got.filter(isValidCandle);
      if (good.length < got.length) console.warn(`丢弃 ${got.length - good.length} 根异常 K 线`, id, interval);
      // 一直取到现在时，最后一根可能还没走完。本机时钟快了会以为它走完了，所以最后一根永远不当作定稿
      const newest = good.reduce((t, c) => Math.max(t, c.time), a), end = b > settled ? Math.min(settled, newest) : b;
      if (a < end) this.#store.saveCandles(id, interval, good.filter(c => c.time < end), [a, end], this.#sure(id, interval, good, [a, end]));
      for (const c of good) if (c.time >= end) fresh.set(c.time, c);
    }
    if (cleared !== this.#cleared) { opts?.signal?.throwIfAborted(); return this.#native(p, id, interval, [from, to], opts); }
    return [...this.#store.candles(id, interval, [from, Math.min(to, settled)]).filter(c => !fresh.has(c.time)), ...[...fresh.values()].filter(c => c.time >= from)].sort((x, y) => x.time - y.time);
  }

  /** 多拿到的也存下。返回还没定稿的几根。休市时空着很正常，不用再核对 */
  async #deep(p: MarketProvider, id: SymbolId, interval: Interval, [a, b]: Range, settled: number, opts?: FetchOpts): Promise<Candle[]> {
    const got = await p.deep!(nativeOf(id), interval, [a, b], opts), good = got.bars.filter(c => isValidCandle(c) && c.time < b), last = good.at(-1)?.time ?? a, end = b > settled ? Math.min(settled, last) : b, from = Math.min(got.from, good[0]?.time ?? got.from);
    // 拆股以后，以前的价格全换了。和存着的对不上就都不要了
    const old = new Map(this.#store.candles(id, interval, [from, end]).map(c => [c.time, c.close])), odd = good.filter(c => { const was = old.get(c.time); return was !== undefined && Math.abs(was / c.close - 1) > 0.2; }).length;
    if (odd > 3) { console.info('价格调整过，重新取历史', id, interval); while (this.#store.dropBars({ symbol: id, interval }, this.#now())) await new Promise(r => setImmediate(r)); }
    if (from < end) this.#store.saveCandles(id, interval, good.filter(c => c.time < end), [from, end]); return good.filter(c => c.time >= end);
  }

  /** 这一段里哪些确定没有缺。突然空出一段多半是交易所没给全，先不算，下次再问；隔一会儿还是空的才算 */
  #sure(id: SymbolId, interval: Interval, good: Candle[], [a, end]: Range): Range[] {
    const now = this.#now(), done = this.#store.checked(id, interval), before = done.find(r => r[0] < a && r[1] >= a), from = before ? Math.max(before[0], a - LOOK * intervalMs(interval)) : a;
    const times = [...new Set([...this.#store.candles(id, interval, [from, end]), ...good].map(c => c.time))].filter(t => t >= from && t < end).sort((x, y) => x - y), known = this.#store.doubts(id, interval);
    const bad = holes(times, interval, [from, end]).filter(h => h[1] > a).map((h): Range => [Math.max(h[0], a), h[1]]).filter(h => !known.some(k => k.span[0] <= h[0] && k.span[1] >= h[1] && now - k.at >= AGAIN));
    const fresh = bad.filter(h => !known.some(k => k.span[0] <= h[0] && k.span[1] >= h[1])), left = [...known.filter(k => k.span[0] < a || k.span[1] > end || bad.some(h => k.span[0] <= h[0] && k.span[1] >= h[1])), ...fresh.map(span => ({ span, at: now }))].slice(-200);
    if (left.length || known.length) this.#store.setDoubts(id, interval, left);
    if (fresh.length) console.warn(`K 线空着 ${fresh.length} 段，下次再核对`, id, interval, new Date(fresh[0]![0]).toISOString(), '到', new Date(fresh[0]![1]).toISOString());
    return missingRanges([a, end], bad);
  }
}
