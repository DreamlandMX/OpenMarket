import { aggregate, assetKey, baseOf, CAP_IDS, CAP_START, capInstrument, floorTime, isCap, isPair, legsOf, nativeOf, pairOf, providerOf, type Candle, type DepthView, type FeedStatus, type FlowPage, type HistoryPage, type Instrument, type Interval, type KeyId, type Legs, type Op, type Quote, type QuoteBoard, type SymbolId } from '@om/shared';
import type { MarketProvider, Unsubscribe } from '../providers/provider.ts';
import type { FetchOpts } from '../providers/http.ts';
import { Away } from '../providers/keys.ts';
import type { Store } from '../db/store.ts';
import { Depth, type BookEvent, type TradeEvent } from './depth.ts';
import { Flows } from './flow.ts';
import { History } from './history.ts';
import { Ratio } from './ratio.ts';

/** 短周期在 Hyperliquid 上很快就取不到了，所以自选里的品种要定期存下来 */
const ARCHIVE: Interval[] = ['1m', '5m', '15m', '1h'];

/** 品种列表没取到时隔多久再试。刚开始多半只是网络还没好，先试快一点 */
const RETRY = [3_000, 10_000, 30_000, 60_000];

export class Market {
  readonly #providers: Map<string, MarketProvider>; readonly #store: Store; readonly #history: History; readonly #depth = new Depth(); readonly #flows: Flows; readonly #ratio: Ratio; readonly #resync = new Set<(provider: string) => void>();
  readonly #instruments = new Map<SymbolId, Instrument>(); readonly #timers: NodeJS.Timeout[] = [];
  readonly #now: () => number; #archiving = false; #stopped = false; #ready: Promise<unknown> = Promise.resolve();

  constructor(store: Store, providers: MarketProvider[], now?: () => number) {
    this.#store = store; this.#now = now ?? Date.now; this.#flows = new Flows(store, now); this.#history = new History(store, now);
    this.#providers = new Map(providers.map(p => [p.id, p]));
    for (const p of providers) p.onResync(() => { this.#depth.refill(p); this.#resync.forEach(f => f(p.id)); });
    this.#ratio = new Ratio({
      page: (...a) => this.page(...a), range: async (id, interval, from, to, opts) => (await this.#routed(id, interval, (p, key) => this.#history.range(p, key, interval, [from, to], opts))).got,
      subscribeCandle: (...a) => this.subscribeCandle(...a), subscribeQuote: (...a) => this.subscribeQuote(...a),
      fresh: p => this.#providers.get(p)?.status() === 'live', onResync: f => { this.#resync.add(f); return () => { this.#resync.delete(f); }; }, now: now ?? Date.now,
    });
    for (const p of providers) for (const i of store.instruments(p.id)) this.#instruments.set(i.id, i);
  }

  readonly #listed = new Set<() => void>();
  /** 品种有增减。补缺的那几家要等别家都取完才知道缺什么，比页面打开晚几秒 */
  onInstruments(f: () => void) { this.#listed.add(f); }
  /** 每家刚取到的全部品种，还没去掉重复的 */
  readonly #lists = new Map<string, Instrument[]>(); /** 取过一次的，不管成没成 */ readonly #tried = new Set<string>(); readonly #saved = new Map<string, string>();
  start() {
    for (const p of this.#providers.values()) p.start();
    // 没有缓存过品种列表的数据源要等它取完；有缓存的先用缓存，后台刷新
    const cached = new Set([...this.#instruments.keys()].map(providerOf)), jobs = [...this.#providers.values()].map(p => ({ p, done: this.#refresh(p) }));
    const ready = Promise.all(jobs.map(j => j.done));
    // 连不上的地区和补缺的不用等，好了会通知页面
    this.#ready = Promise.all(jobs.filter(j => !cached.has(j.p.id) && !j.p.regional && !j.p.late).map(j => j.done));
    void ready.then(() => this.archive());
    this.#timers.push(setInterval(() => { for (const p of this.#providers.values()) void this.#refresh(p); }, 3600_000));
    this.#timers.push(setInterval(() => void this.archive(), 6 * 3600_000));
    void ready.then(() => this.record()); this.#timers.push(setInterval(() => void this.record(), 5 * 60_000));
  }
  stop() { this.#stopped = true; this.#depth.stop(); this.#timers.forEach(clearInterval); this.#again.forEach(t => clearTimeout(t)); for (const p of this.#providers.values()) p.stop(); }

  /** 这一家的名单变了，马上换上。空的也算 */
  async relist(id: string) { const p = this.#providers.get(id); if (p) { this.#lists.set(id, await p.listInstruments()); this.#settle(); } }
  /** 用户点了重试，或者换了代理：还没有名单的几家马上再要一次 */
  async retry() { await Promise.all([...this.#providers.values()].filter(p => !this.#lists.get(p.id)?.length).map(p => this.#refresh(p, 0, true))); }
  /** 每家最多排一个重试，新的换掉旧的 */ readonly #again = new Map<string, NodeJS.Timeout>();
  async #refresh(p: MarketProvider, /** 连着失败几次了 */ failed = 0, /** 只试这一次，原来排着的重试照旧 */ once = false) {
    try {
      const list = await p.listInstruments();
      this.#tried.add(p.id); if (!list.length || this.#stopped) return;
      this.#lists.set(p.id, list); this.#settle();
    } catch (e) {
      this.#tried.add(p.id); if (this.#stopped) return;
      const why = (e as Error).message, shut = p.regional && / (403|451)$/.test(why);
      // 明确说不开放的，以前存的也不能用了
      if (shut) this.#lists.set(p.id, []);
      if (p.regional) { this.#settle(); console.info(shut ? '所在的地区不开放' : '暂时连不上', p.id); return; }
      const wait = RETRY[Math.min(failed, RETRY.length - 1)]!; console.warn(`品种列表更新失败，${wait / 1000} 秒后重试`, p.id, why);
      if (!this.#stopped && !once) { clearTimeout(this.#again.get(p.id)); this.#again.set(p.id, setTimeout(() => void this.#refresh(p, failed + 1), wait).unref()); }
    }
  }

  /** 把各家的品种合起来。补缺的品种，别家有同一个标的就不要；已经显示过的一直留着，免得自选里的突然没了 */
  #settle() {
    const all = [...this.#providers.values()], had = this.#instruments, next = new Map<SymbolId, Instrument>(), seen = new Set<string>(), before = JSON.stringify([...had.keys()]);
    const listOf = (p: MarketProvider) => this.#lists.get(p.id) ?? [...had.values()].filter(i => providerOf(i.id) === p.id), extra = (p: MarketProvider, i: Instrument) => p.fills?.(i) ?? false;
    for (const p of all) for (const i of listOf(p)) if (!extra(p, i)) { next.set(i.id, i); if (!isCap(i.id) && /* 正股和合约是两回事，有了正股也照样补合约 */ i.kind !== 'stock') seen.add(assetKey(i)); }
    // 主要的几家还没取到过，不知道缺什么，先不补
    const known = all.every(p => p.late || (p.regional ? this.#tried.has(p.id) : listOf(p).length > 0));
    for (const p of all) for (const i of listOf(p)) if (extra(p, i) && (had.has(i.id) || known && !seen.has(assetKey(i)))) { next.set(i.id, i); seen.add(assetKey(i)); }
    had.clear(); for (const [id, i] of next) had.set(id, i);
    for (const p of all) { const mine = [...next.values()].filter(i => providerOf(i.id) === p.id); const text = JSON.stringify(mine); if (this.#lists.has(p.id) && this.#saved.get(p.id) !== text) { this.#store.setInstruments(p.id, mine); this.#saved.set(p.id, text); } p.keep?.(mine.map(i => nativeOf(i.id))); }
    if (before !== JSON.stringify([...had.keys()])) this.#listed.forEach(f => f());
  }

  /** 看过足迹图的品种，关掉图以后接着存成交 */
  record() { return this.#flows.record(id => { const p = this.#providers.get(providerOf(id)), i = this.#instruments.get(id); return p && i && { p, i, symbol: nativeOf(id) }; }, () => this.#stopped).catch(e => console.warn('逐笔成交没有存上', (e as Error).message)); }
  async archive() {
    if (this.#archiving) return;
    this.#archiving = true;
    try {
      for (const interval of ARCHIVE) for (const id of new Set(this.#store.watched().flatMap(id => legsOf(id) ?? [id]))) {
        const p = this.#providers.get(providerOf(id));
        if (this.#stopped) return;
        if (p?.id !== 'hl' || !this.#instruments.has(id)) continue;
        const now = this.#now();
        await this.#history.range(p, id, interval, [p.earliest(interval, now, nativeOf(id)), now], { background: true }).catch(e => console.warn('存档失败', id, interval, e.message));
      }
    } finally { this.#archiving = false; }
  }

  /** 清掉以后还能完整下载回来的。Hyperliquid、MEXC 和 Gate 只给最近的一段，下架的品种也取不到了，都留着 */
  canRefetch(series: SymbolId) { const id = /^(us|cme):/.test(series) ? series.replace(/@.*/, '') : series, p = providerOf(id); return ['bitget', 'binance', 'binancef', 'bybit', 'okx', 'coinbase', 'coinbasef', 'cboe', 'us', 'cme', 'oanda', 'deribit'].includes(p) && this.#providers.has(p) && this.#instruments.has(id); }
  clearBars() { return this.#history.clear(this.#store.series().filter(s => this.canRefetch(s.symbol))); }

  async instruments() { await this.#ready; return [...this.#instruments.values(), ...CAP_IDS.flatMap(id => this.instrument(id) ?? [])]; }
  /** 比值和价差的两边都在才算有 */
  has(id: SymbolId): boolean { const legs = legsOf(id); return legs ? legs.every(x => this.#instruments.has(x)) : this.#instruments.has(id); }
  /** 比值和价差不在品种列表里，要单独问。不等行情时小数位可能不准 */
  instrument(id: SymbolId): Instrument | undefined { const p = this.#parts(id); return p ? isCap(id) ? capInstrument(id, p.slice(1) as Legs<Instrument>) : this.#ratio.guess(...p) : this.#instruments.get(id); }
  async ratio(id: SymbolId): Promise<Instrument | undefined> { await this.#ready; if (isCap(id)) return this.instrument(id); const p = this.#parts(id); return p && this.#ratio.instrument(...p); }
  #parts(id: SymbolId): [Op, ...Legs<Instrument>] | undefined { const p = pairOf(id), legs = p?.legs.map(x => this.#instruments.get(x)); return p && legs!.every(i => i !== undefined) ? [p.op, ...legs as Legs<Instrument>] : undefined; }
  readonly #boards = new Map<string, { at: number; quotes: [SymbolId, Quote][]; busy?: Promise<boolean> | undefined }>();
  /** 全部品种的行情。10 秒内再问给同一份；有一家取不到时用它上次的，别家照给 */
  async quotes(now = Date.now()): Promise<QuoteBoard> {
    await this.#ready; const list = [...this.#providers.values()].filter(p => p.allQuotes && [...this.#instruments.keys()].some(id => providerOf(id) === p.id)), ok = await Promise.all(list.map(p => {
      const b = this.#boards.get(p.id) ?? { at: 0, quotes: [] }; this.#boards.set(p.id, b); if (now - b.at < 10_000) return true;
      return b.busy ??= p.allQuotes!().then(all => { b.quotes = all.map(([s, q]): [SymbolId, Quote] => { const id = `${p.id}:${s}`, ago = this.#ago.get(id); return [id, ago?.price && this.#now() - ago.at < 15 * 6e4 ? { ...q, prev: ago.price } : q]; }).filter(([id]) => this.#instruments.has(id)); b.at = Date.now(); return true; }, e => { console.warn('全部行情没有取到', p.id, (e as Error).message); return false; }).finally(() => { b.busy = undefined; });
    }));
    return { quotes: Object.fromEntries(list.flatMap(p => this.#boards.get(p.id)!.quotes)), failed: list.filter((_, i) => !ok[i]).map(p => p.id), at: Date.now() };
  }
  provider(id: string) { return this.#providers.get(id); }
  statuses(): [string, FeedStatus][] { return [...this.#providers.values()].filter(p => !p.idle).map(p => [p.id, p.status()]); }
  onStatus(f: (provider: string, s: FeedStatus) => void) { for (const p of this.#providers.values()) p.onStatus(s => f(p.id, s)); }
  onResync(f: (provider: string) => void) { this.#resync.add(f); }

  #provider(id: SymbolId) {
    if (isPair(id)) throw new Error('比值和价差没有这项数据');
    const p = this.#providers.get(providerOf(id));
    if (!p || !this.has(id)) throw new Error(`没有这个品种：${id}`);
    return p;
  }

  #pair(id: SymbolId) { const p = pairOf(id); if (p && !this.has(id)) throw new Error(`没有这个品种：${id}`); return p; }

  async #share(id: SymbolId, interval: Interval, to: number | undefined, limit: number, opts?: FetchOpts): Promise<HistoryPage> {
    if (to !== undefined && to <= CAP_START) return { candles: [], hasMore: false };
    const { candles, hasMore } = await this.#ratio.page(this.#pair(id)!, interval, to, limit, opts), kept = candles.filter(c => c.time >= CAP_START); return { candles: kept, hasMore: hasMore && kept.length === candles.length };
  }
  page(id: SymbolId, interval: Interval, to: number | undefined, limit: number, opts?: FetchOpts): Promise<HistoryPage> { if (isCap(id)) return this.#share(id, interval, to, limit, opts); const l = this.#pair(id); return l ? this.#ratio.page(l, interval, to, limit, /* 两边合成的根数可能不一样，少给会对不上 */ { ...opts, short: false }) : this.#page(id, interval, to, limit, opts); }
  /** 有好几家的，前一家用不了就换下一家再问。同一次里的都来自一家，不会拼在一起 */
  async #routed<T>(id: SymbolId, interval: Interval, job: (p: MarketProvider, key: SymbolId) => Promise<T>): Promise<{ got: T; via?: KeyId }> {
    const p = this.#provider(id); if (!p.via) return { got: await job(p, id) }; const base = baseOf(interval, p.missing) ?? interval, symbol = nativeOf(id);
    for (let n = 0; n < 8; n++) { const v = p.via(symbol, base); if (!v) break; try { return { got: await job(p, id + v.key), via: v.id }; } catch (e) { if (!(e instanceof Away)) throw e; } } throw new Error(p.why!(symbol, base));
  }
  async #page(id: SymbolId, interval: Interval, to: number | undefined, limit: number, opts?: FetchOpts): Promise<HistoryPage> {
    try { const { got, via } = await this.#routed(id, interval, (p, key) => this.#history.page(p, key, interval, to, limit, opts)); return via ? { ...got, via } : got; }
    catch (e) { const p = this.#provider(id); if (!p.vias || to !== undefined || opts?.signal?.aborted) throw e; /* 都用不了，先看存着的 */ for (const v of p.vias()) { const candles = this.#history.kept(p, id + v.key, interval, limit); if (candles.length) return { candles, hasMore: false, via: v.id, halted: (e as Error).message }; } throw e; }
  }
  /** 本机存着的最近一页，不联网。合成的品种要两边一起算，没有存 */
  stored(id: SymbolId, interval: Interval, limit: number): Candle[] { if (isCap(id) || this.#pair(id)) return []; const p = this.#provider(id), v = p.via?.(nativeOf(id), baseOf(interval, p.missing) ?? interval); return p.via && !v ? [] : this.#history.stored(p, id + (v?.key ?? ''), interval, limit); }
  /** 这个周期现在用的是哪家 */
  viaOf(id: SymbolId, interval: Interval): KeyId | undefined { const p = isPair(id) ? undefined : this.#providers.get(providerOf(id)); return p?.via?.(nativeOf(id), baseOf(interval, p.missing) ?? interval)?.id; }
  since(id: SymbolId, interval: Interval, from: number): Promise<Candle[]> { if (isCap(id)) from = Math.max(from, CAP_START); const l = this.#pair(id); return l ? this.#ratio.range(l, interval, floorTime(interval, from), this.#now() + 1).then(all => all.filter(c => c.time >= from)) : this.#routed(id, interval, (p, key) => this.#history.range(p, key, interval, [from, this.#now() + 1])).then(r => r.got); }

  /** Hyperliquid 给的“24 小时前价格”和真实的差百分之零点几，自己从 K 线里找。十分钟换一次，后面慢慢取，不耽误开图 */
  readonly #ago = new Map<SymbolId, { at: number; price?: number }>();
  #before(id: SymbolId): number | undefined {
    const now = this.#now(), had = this.#ago.get(id); if (!had || now - had.at > 6e5) {
      this.#ago.set(id, { ...had, at: now }); const from = floorTime('5m', now - 864e5);
      this.#history.range(this.#provider(id), id, '5m', [from, from + 3e5], { background: true }).then(all => { const price = all[0]?.open; if (price) this.#ago.set(id, { at: now, price }); }, () => { /* 没取到就先用它给的 */ });
    }
    return had && now - had.at < 15 * 6e4 ? had.price : undefined;
  }
  subscribeQuote(id: SymbolId, on: (q: Quote) => void): Unsubscribe { const l = this.#pair(id); if (l) return this.#ratio.subscribeQuote(l, on); const p = this.#provider(id); return p.subscribeQuote(nativeOf(id), p.id === 'hl' ? q => { const prev = this.#before(id); on(prev ? { ...q, prev } : q); } : on); }

  subscribeBook(id: SymbolId, step: number, on: (e: BookEvent) => void): Unsubscribe { return this.#depth.book(this.#provider(id), nativeOf(id), step, on); }
  subscribeDepth(id: SymbolId, range: number, on: (e: DepthView | null) => void): Unsubscribe { return this.#depth.depth(this.#provider(id), nativeOf(id), range, on); }
  subscribeTrades(id: SymbolId, on: (e: TradeEvent) => void): Unsubscribe { return this.#depth.trades(this.#provider(id), nativeOf(id), on); }

  /** 每个价位的真实买卖量，足迹图用 */
  flow(id: SymbolId, from: number, have?: number, after?: number): Promise<FlowPage> { return this.#flows.page(this.#provider(id), this.#instruments.get(id)!, nativeOf(id), from, have, after); }

  subscribeCandle(id: SymbolId, interval: Interval, on: (c: Candle) => void): Unsubscribe {
    const l = this.#pair(id); if (l) return this.#ratio.subscribeCandle(l, interval, on);
    const p = this.#provider(id);
    const base = baseOf(interval, p.missing);
    if (!base) return p.subscribeCandle(nativeOf(id), interval, on);

    // 例如周线：保留本周内的日线，每次有新日线就重新合成
    let parts = new Map<number, Candle>(), bucket = NaN, loading = false, closed = false;
    const load = async (time: number) => {
      loading = true;
      try {
        const past = (await this.#routed(id, base, (p, key) => this.#history.range(p, key, base, [time, this.#now() + 1]))).got;
        parts = new Map([...past.map(c => [c.time, c] as const), ...parts]);
        bucket = time;
      } catch (e) { console.warn('K 线合成失败', id, interval, (e as Error).message); }
      loading = false;
    };
    const stop = p.subscribeCandle(nativeOf(id), base, async part => {
      const time = floorTime(interval, part.time);
      for (const t of parts.keys()) if (t < time) parts.delete(t);
      parts.set(part.time, part);
      if (bucket !== time) { if (loading) return; await load(time); }
      if (closed || bucket !== time) return;
      const [c] = aggregate([...parts.values()].sort((a, b) => a.time - b.time), interval);
      if (c) on(c);
    });
    // 断线期间可能漏掉几根小周期 K 线，重连后重新取
    const fresh = (id: string) => { if (id === p.id) { bucket = NaN; parts.clear(); } }; this.#resync.add(fresh);
    return () => { closed = true; stop(); this.#resync.delete(fresh); };
  }
}
