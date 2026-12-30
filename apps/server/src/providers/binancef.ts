import { isValidCandle, OrderBook, perEight, type Book, type Candle, type FeedStatus, type Instrument, type InstrumentKind, type Interval, type Level, type Point, type PointPage, type Quote, type Range, type Trade } from '@om/shared';
import type { MarketProvider } from './provider.ts';
import { fetchJson, WeightLimiter, type FetchOpts } from './http.ts';
import { LazyStream } from './lazy.ts';
import { cnName } from './names.ts';
import { digitsOf, plainCode, tradfiKind } from './tradfi.ts';

const PAGE = 1000, DEPTH = 1000;
const HINT: Record<string, InstrumentKind> = { COMMODITY: 'commodity-perp', INDEX: 'index-perp', FOREX: 'fx-perp', FX: 'fx-perp' };
const trade = (t: any): Trade => ({ id: String(t.a), time: t.T, price: +t.p, size: +t.q, buy: !t.m });

/** 币安的 USDT 永续合约。有的国家和地区不开放，那里连不上，也就不显示。现货在 binance.ts，用的是另一个公共域名 */
export class BinanceFutures implements MarketProvider {
  id = 'binancef';
  /** 他们的 3 日线从另一天数起，和别家对不上，改用日线合成 */
  missing: readonly Interval[] = ['3d']; readonly regional = true;
  readonly #rest: string; /** 盘口走 public，别的走 market，不能混 */ readonly #market: LazyStream; readonly #public: LazyStream;
  // 官方上限是每分钟 2400
  readonly #limit = new WeightLimiter(1500, 300);

  constructor(rest = 'https://fapi.binance.com/fapi/v1', ws = 'wss://fstream.binance.com') {
    this.#rest = rest; let id = 0;
    const open = (path: string) => new LazyStream({
      url: `${ws}/${path}/stream`, encode: (op, params) => { const out: string[] = []; for (let i = 0; i < params.length; i += 100) out.push(JSON.stringify({ method: op.toUpperCase(), params: params.slice(i, i + 100), id: ++id })); return out; },
      decode: raw => { const m = JSON.parse(raw); if (m.error) console.warn('币安合约拒绝了请求', m.error); return m.stream ? { topic: m.stream, data: m.data } : null; },
    });
    this.#market = open('market'); this.#public = open('public');
  }

  async #get(path: string, weight: number, params: Record<string, string> = {}, opts?: FetchOpts): Promise<any> { await this.#limit.acquire(weight, opts); return fetchJson(`${this.#rest}/${path}?${new URLSearchParams(params)}`, opts?.signal && { signal: opts.signal }); }

  async listInstruments(): Promise<Instrument[]> {
    const { symbols } = await this.#get('exchangeInfo', 1);
    return symbols.filter((s: any) => s.status === 'TRADING' && /^(TRADIFI_)?PERPETUAL$/.test(s.contractType) && s.quoteAsset === 'USDT').map((s: any): Instrument => {
      const f = (type: string, key: string) => s.filters.find((x: any) => x.filterType === type)?.[key], tick = f('PRICE_FILTER', 'tickSize') ?? '0.01', real = s.contractType === 'TRADIFI_PERPETUAL', code = real ? plainCode(s.baseAsset) : s.baseAsset;
      return { id: `binancef:${s.symbol}`, code, name: cnName(code, real), kind: real ? tradfiKind(code, HINT[s.underlyingType]) : 'crypto-perp', underlying: code, priceTick: +tick, pricePrecision: digitsOf(tick), volumePrecision: digitsOf(f('LOT_SIZE', 'stepSize') ?? '1'), session: '24x7' };
    });
  }

  async funding(symbol: string, to?: number, opts?: FetchOpts): Promise<PointPage> {
    const span = PAGE * 8 * 36e5 / 2, end = to ?? Date.now(), rows: any[] = await this.#get('fundingRate', 1, { symbol, startTime: `${Math.floor(end - span)}`, endTime: `${end - 1}`, limit: `${PAGE}` }, opts);
    const points = rows.map((r): Point => [+r.fundingTime, +r.fundingRate]).filter(([t, v]) => t > 0 && Number.isFinite(v)).sort((a, b) => a[0] - b[0]); return { points: perEight(points), hasMore: points.length > 0 };
  }

  earliest() { return Date.UTC(2019, 8, 1); }

  async getCandles(symbol: string, interval: Interval, [from, to]: Range, opts?: FetchOpts): Promise<Candle[]> {
    const out: Candle[] = [];
    for (let a = from; a < to;) {
      const rows: any[] = await this.#get('klines', 5, { symbol, interval, startTime: `${a}`, endTime: `${to - 1}`, limit: `${PAGE}` }, opts);
      out.push(...rows.map(k => ({ time: k[0], open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }))); if (rows.length < PAGE) break; a = rows.at(-1)[0] + 1;
    }
    return out;
  }
  subscribeCandle(symbol: string, interval: Interval, on: (c: Candle) => void) { return this.#market.subscribe(`${symbol.toLowerCase()}@kline_${interval}`, ({ k }) => { const c = { time: k.t, open: +k.o, high: +k.h, low: +k.l, close: +k.c, volume: +k.v }; if (isValidCandle(c)) on(c); }); }

  async allQuotes() {
    const [rows, marks]: any[][] = await Promise.all([this.#get('ticker/24hr', 40), this.#get('premiumIndex', 10)]), mark = new Map(marks!.map(m => [m.symbol, m]));
    return rows!.flatMap((t): [string, Quote][] => { const m = mark.get(t.symbol); return +t.lastPrice > 0 ? [[t.symbol, { last: +t.lastPrice, prev: +t.openPrice, turnover: +t.quoteVolume, high: +t.highPrice, low: +t.lowPrice, ...(m && { mark: +m.markPrice, oracle: +m.indexPrice, funding: +m.lastFundingRate }) }]] : []; });
  }
  subscribeQuote(symbol: string, on: (q: Quote) => void) {
    let last: Quote | undefined, mark: Partial<Quote> = {}, live = false; const name = symbol.toLowerCase(), give = () => { if (last) on({ ...last, ...mark }); };
    const parse = (price: string, t: any): Quote => ({ last: +price, prev: +(t.o ?? t.openPrice), turnover: +(t.q ?? t.quoteVolume), high: +(t.h ?? t.highPrice), low: +(t.l ?? t.lowPrice) });
    void this.#get('ticker/24hr', 1, { symbol }).then(t => { if (!live) { last = parse(t.lastPrice, t); give(); } }).catch(e => console.warn('最新价获取失败', symbol, e.message));
    const stops = [this.#market.subscribe(`${name}@ticker`, t => { live = true; last = parse(t.c, t); give(); }), this.#market.subscribe(`${name}@markPrice`, m => { mark = { mark: +m.p, oracle: +m.i, funding: +m.r }; if (live) give(); })];
    return () => { live = true; last = undefined; stops.forEach(f => f()); };
  }

  /** 先收着推送，再取快照接上。每条的 pu 要等于上一条的 u */
  subscribeBook(symbol: string, _step: number, on: (b: Book | null) => void) {
    const book = new OrderBook(), levels = (x: string[][]): Level[] => x.map(l => [+l[0]!, +l[1]!]);
    let last = 0, fresh = false, buffer: any[] = [], loading = false, closed = false, retry: NodeJS.Timeout | undefined;
    const apply = (e: any): boolean => {
      if (fresh) { if (e.u < last) return true; if (e.U > last) return false; fresh = false; } else if (e.pu !== last) return false;
      for (const [p, s] of levels(e.b)) book.set('bids', p, s); for (const [p, s] of levels(e.a)) book.set('asks', p, s); last = e.u; return !book.crossed;
    };
    const lose = () => { if (closed) return; last = 0; on(null); clearTimeout(retry); retry = setTimeout(load, 1500); };
    const load = async () => {
      if (loading || closed) return; loading = true; buffer = []; clearTimeout(retry); let ok = false;
      try { const s = await this.#get('depth', 20, { symbol, limit: `${DEPTH}` }); if (closed) return; book.reset(levels(s.bids), levels(s.asks)); last = s.lastUpdateId; fresh = true; ok = buffer.every(apply); }
      catch (e) { if (!closed) console.warn('币安合约盘口获取失败', symbol, (e as Error).message); }
      loading = false; buffer = []; if (ok) on(book); else lose();
    };
    const stop = this.#public.subscribe(`${symbol.toLowerCase()}@depth@100ms`, e => { if (loading) { buffer.push(e); return; } if (!last) return; if (apply(e)) on(book); else lose(); });
    void load(); return () => { closed = true; clearTimeout(retry); stop(); };
  }
  subscribeTrades(symbol: string, on: (t: Trade[]) => void) { return this.#market.subscribe(`${symbol.toLowerCase()}@aggTrade`, t => on([trade(t)])); }
  async recentTrades(symbol: string): Promise<Trade[]> { return (await this.#get('aggTrades', 20, { symbol, limit: '500' })).map(trade); }

  get idle() { return this.#market.idle && this.#public.idle; }
  status(): FeedStatus { return this.#market.idle ? this.#public.status : this.#market.status; }
  onStatus(f: (s: FeedStatus) => void) { this.#market.onStatus(f); }
  onResync(f: () => void) { this.#market.onResync(f); }
  start() { /* 有人看才连，见 LazyStream */ }
  stop() { this.#market.stop(); this.#public.stop(); }
}
