import { intervalMs, isValidCandle, OrderBook, perEight, type Book, type Candle, type FeedStatus, type Instrument, type Interval, type Level, type Point, type PointPage, type Quote, type Range, type Trade } from '@om/shared';
import type { MarketProvider } from './provider.ts';
import { fetchJson, WeightLimiter, type FetchOpts } from './http.ts';
import { LazyStream } from './lazy.ts';
import { cnName } from './names.ts';
import { byQuote, digitsOf, plainCode, tradfiKind } from './tradfi.ts';

const BAR: Partial<Record<Interval, string>> = { '1m': '1m', '3m': '3m', '5m': '5m', '15m': '15m', '30m': '30m', '1h': '1H', '2h': '2H', '4h': '4H', '12h': '12Hutc', '1d': '1Dutc', '3d': '3Dutc', '1w': '1Wutc', '1M': '1Mutc' };
/** 新的接口只给最近 1440 根，更早的换一个接口要 */
const PAGE = 300, RECENT = 1400;
const isSwap = (symbol: string) => symbol.endsWith('-SWAP'), familyOf = (symbol: string) => symbol.replace(/-SWAP$/, '');

/** OKX 的 USDT 永续合约和现货。合约包括跟踪股票、指数和商品的；现货里别人发的股票代币不要 */
export class Okx implements MarketProvider {
  id = 'okx'; readonly late = true;
  missing: readonly Interval[] = ['8h'];
  readonly #rest: string; /** K 线走 business，别的走 public */ readonly #public: LazyStream; readonly #business: LazyStream;
  // 官方上限是 K 线 2 秒 40 次、历史 K 线 2 秒 20 次，别的各算各的
  readonly #limit = new WeightLimiter(900, 20);
  /** 合约的数量按张算，一张是多少 */
  readonly #size = new Map<string, number>(); readonly #now: () => number;

  constructor(/* 官方给程序用的地址 */ rest = 'https://openapi.okx.com/api/v5', ws = 'wss://ws.okx.com/ws/v5', now: () => number = Date.now) {
    this.#rest = rest; this.#now = now;
    const open = (path: string) => new LazyStream({
      url: `${ws}/${path}`, ping: 'ping',
      encode: (op, topics) => { const out: string[] = []; for (let i = 0; i < topics.length; i += 50) out.push(JSON.stringify({ op, args: topics.slice(i, i + 50).map(t => { const [channel, instId] = t.split(' '); return { channel, instId }; }) })); return out; },
      decode: raw => { if (raw === 'pong') return null; const m = JSON.parse(raw); if (m.event === 'error') console.warn('OKX 拒绝了请求', m.msg); return m.data && m.arg ? { topic: `${m.arg.channel} ${m.arg.instId}`, data: m } : null; },
    });
    this.#public = open('public'); this.#business = open('business');
  }

  async #get(path: string, params: Record<string, string> = {}, opts?: FetchOpts, weight = 1): Promise<any[]> {
    await this.#limit.acquire(weight, opts);
    const { code, msg, data } = await fetchJson(`${this.#rest}/${path}?${new URLSearchParams(params)}`, opts?.signal && { signal: opts.signal });
    if (code !== '0' || !Array.isArray(data)) throw new Error(`OKX 返回错误：${msg || code}`);
    return data;
  }

  async listInstruments(): Promise<Instrument[]> {
    const [swaps, spots] = await Promise.all([this.#get('public/instruments', { instType: 'SWAP' }), this.#get('public/instruments', { instType: 'SPOT' })]);
    const perps = swaps.filter(s => s.state === 'live' && s.ctType === 'linear' && s.settleCcy === 'USDT').map((s): Instrument => {
      const base = s.instFamily.split('-')[0], real = s.instCategory !== '1', code = real ? plainCode(base) : base, size = +s.ctVal * (+s.ctMult || 1); this.#size.set(s.instId, size);
      return { id: `okx:${s.instId}`, code, name: cnName(code, real), kind: real ? tradfiKind(code, s.instCategory === '4' ? 'commodity-perp' : 'stock-perp') : 'crypto-perp', underlying: code, priceTick: +s.tickSz, pricePrecision: digitsOf(s.tickSz), volumePrecision: Math.min(8, digitsOf(Number((size * +s.lotSz).toPrecision(9)))), session: '24x7' };
    });
    const order = byQuote('USDT');
    return [...perps, ...spots.filter(s => s.state === 'live' && s.instCategory === '1').sort((a, b) => order(a.quoteCcy, b.quoteCcy)).map((s): Instrument => ({ id: `okx:${s.instId}`, code: `${s.baseCcy}/${s.quoteCcy}`, name: cnName(s.baseCcy, false), kind: 'crypto-spot', underlying: s.baseCcy, priceTick: +s.tickSz, pricePrecision: digitsOf(s.tickSz), volumePrecision: Math.min(8, digitsOf(s.lotSz)), session: '24x7' }))];
  }
  async #ready(symbol: string) { if (isSwap(symbol) && !this.#size.has(symbol)) await this.listInstruments(); }

  earliest() { return Date.UTC(2018, 0, 1); }

  /** 合约的第 6 项是张数，第 7 项才是多少个币 */
  #candle(symbol: string, k: string[]): Candle { return { time: +k[0]!, open: +k[1]!, high: +k[2]!, low: +k[3]!, close: +k[4]!, volume: +k[isSwap(symbol) ? 6 : 5]! }; }
  async getCandles(symbol: string, interval: Interval, [from, to]: Range, opts?: FetchOpts): Promise<Candle[]> {
    const bar = BAR[interval], ms = intervalMs(interval), out = new Map<number, Candle>(); if (!bar) throw new Error(`OKX 没有 ${interval} 周期`);
    // after 是要比它更早的，给的是从新到旧。没有了，说明还没上市
    for (let after = to; after > from;) {
      const recent = after - PAGE * ms > this.#now() - RECENT * ms, want = Math.min(PAGE, Math.ceil((Math.min(after, this.#now() + ms) - from) / ms) + 1);
      const rows = await this.#get(recent ? 'market/candles' : 'market/history-candles', { instId: symbol, bar, after: `${after}`, limit: `${Math.max(1, want)}` }, opts, recent ? 1 : 2); if (!rows.length) break;
      for (const k of rows) { const c = this.#candle(symbol, k); if (c.time >= from && c.time < to) out.set(c.time, c); }
      const oldest = +rows.at(-1)[0]; if (!(oldest < after)) break; after = oldest;
    }
    return [...out.values()].sort((a, b) => a.time - b.time);
  }
  subscribeCandle(symbol: string, interval: Interval, on: (c: Candle) => void) { return this.#business.subscribe(`candle${BAR[interval]} ${symbol}`, ({ data }) => { for (const k of data) { const c = this.#candle(symbol, k); if (isValidCandle(c)) on(c); } }); }

  async funding(symbol: string, to?: number, opts?: FetchOpts): Promise<PointPage> {
    if (!isSwap(symbol)) return { points: [], hasMore: false };
    const rows = await this.#get('public/funding-rate-history', { instId: symbol, limit: '100', ...(to !== undefined && { after: `${to}` }) }, opts);
    const points = rows.map((r): Point => [+r.fundingTime, +(r.realizedRate || r.fundingRate)]).filter(([t, v]) => t > 0 && Number.isFinite(v)).sort((a, b) => a[0] - b[0]); return { points: perEight(points), hasMore: rows.length === 100 };
  }

  /** 24 小时的成交额：现货直接给，合约给的是多少个币 */
  #quote(t: any): Quote | undefined { const last = +(t?.last ?? 0); return last > 0 ? { last, prev: +t.open24h, turnover: isSwap(t.instId) ? +t.volCcy24h * last : +t.volCcy24h, high: +t.high24h, low: +t.low24h } : undefined; }
  #rate(r: any): Partial<Quote> { const hours = Math.round((+r.nextFundingTime - +r.fundingTime) / 36e5); return { funding: +r.fundingRate, ...(hours > 0 && hours <= 24 && { fundingHours: hours }) }; }
  async allQuotes() {
    const [spots, swaps, marks, open, rates, index] = await Promise.all([this.#get('market/tickers', { instType: 'SPOT' }), this.#get('market/tickers', { instType: 'SWAP' }),
      // 这几样取不到时，价格照样给
      ...([['public/mark-price', { instType: 'SWAP' }], ['public/open-interest', { instType: 'SWAP' }], ['public/funding-rate', { instId: 'ANY' }], ['market/index-tickers', { quoteCcy: 'USDT' }]] as [string, Record<string, string>][]).map(([path, q]) => this.#get(path, q).catch((): any[] => []))]);
    const more = new Map<string, Partial<Quote>>(), add = (id: string, v: Partial<Quote>) => { more.set(id, { ...more.get(id), ...v }); };
    for (const m of marks!) add(m.instId, { mark: +m.markPx }); for (const o of open!) add(o.instId, { openInterest: +o.oiCcy }); for (const r of rates!) add(r.instId, this.#rate(r)); for (const x of index!) add(`${x.instId}-SWAP`, { oracle: +x.idxPx });
    return [...spots!, ...swaps!].flatMap((t): [string, Quote][] => { const q = this.#quote(t); return q ? [[t.instId, { ...q, ...(isSwap(t.instId) && more.get(t.instId)) }]] : []; });
  }
  /** 合约的标记价、指数价、资金费率和持仓是分开推送的，价格来的时候一起给；单独变的一秒最多给一次 */
  subscribeQuote(symbol: string, on: (q: Quote) => void) {
    let last: Quote | undefined, more: Partial<Quote> = {}, at = 0; const give = () => { if (last) { at = Date.now(); on({ ...last, ...more }); } }, add = (v: Partial<Quote>) => { more = { ...more, ...v }; if (Date.now() - at > 1000) give(); };
    const stops = [this.#public.subscribe(`tickers ${symbol}`, ({ data }) => { const q = this.#quote(data[0]); if (q) { last = q; give(); } })];
    if (isSwap(symbol)) stops.push(
      this.#public.subscribe(`mark-price ${symbol}`, ({ data }) => add({ mark: +data[0].markPx })), this.#public.subscribe(`index-tickers ${familyOf(symbol)}`, ({ data }) => add({ oracle: +data[0].idxPx })),
      this.#public.subscribe(`funding-rate ${symbol}`, ({ data }) => add(this.#rate(data[0]))), this.#public.subscribe(`open-interest ${symbol}`, ({ data }) => add({ openInterest: +data[0].oiCcy })));
    return () => { last = undefined; stops.forEach(f => f()); };
  }

  /** 前 400 档。每条的 prevSeqId 要等于上一条的 seqId */
  subscribeBook(symbol: string, _step: number, on: (b: Book | null) => void) {
    const book = new OrderBook(), topic = `books ${symbol}`; let last: number | undefined, stop = () => {}, over = false;
    const levels = (x: string[][]): Level[] => { const size = this.#size.get(symbol) ?? 1; return x.map(l => [+l[0]!, Number((+l[1]! * size).toPrecision(12))]); };
    void this.#ready(symbol).catch(e => console.warn('OKX 合约大小没有取到', symbol, (e as Error).message)).then(() => {
      if (over) return; stop = this.#public.subscribe(topic, ({ action, data: [d] }) => {
        if (action === 'snapshot') book.reset(levels(d.bids), levels(d.asks));
        else { if (last === undefined) return; if (d.prevSeqId !== last) { last = undefined; on(null); this.#public.refresh(topic); return; } for (const [p, s] of levels(d.bids)) book.set('bids', p, s); for (const [p, s] of levels(d.asks)) book.set('asks', p, s); }
        last = d.seqId; if (book.crossed) { last = undefined; on(null); this.#public.refresh(topic); return; } on(book);
      });
    });
    const timer = setInterval(() => { if (last === undefined) this.#public.refresh(topic); }, 4000); return () => { over = true; clearInterval(timer); stop(); };
  }
  #trades(symbol: string, rows: any[]): Trade[] { const size = this.#size.get(symbol) ?? 1; return rows.map((t): Trade => ({ id: String(t.tradeId), time: +t.ts, price: +t.px, size: Number((+t.sz * size).toPrecision(12)), buy: t.side === 'buy' })); }
  subscribeTrades(symbol: string, on: (t: Trade[]) => void) { return this.#public.subscribe(`trades ${symbol}`, ({ data }) => { if (!isSwap(symbol) || this.#size.has(symbol)) on(this.#trades(symbol, data)); }); }
  async recentTrades(symbol: string) { await this.#ready(symbol); return this.#trades(symbol, await this.#get('market/trades', { instId: symbol, limit: '500' })).reverse(); }

  get idle() { return this.#public.idle && this.#business.idle; }
  status(): FeedStatus { return this.#public.idle ? this.#business.status : this.#public.status; }
  onStatus(f: (s: FeedStatus) => void) { this.#public.onStatus(f); this.#business.onStatus(s => { if (this.#public.idle) f(s); }); }
  onResync(f: () => void) { this.#public.onResync(f); this.#business.onResync(f); }
  start() { /* 有人看才连，见 LazyStream */ }
  stop() { this.#public.stop(); this.#business.stop(); }
}
