import { isValidCandle, type Candle, type Instrument, type Interval, type Quote, type Range, type Trade, OrderBook, type Book, type Level } from '@om/shared';
import type { MarketProvider } from './provider.ts';
import { fetchJson, WeightLimiter, type FetchOpts } from './http.ts';
import { Stream } from './stream.ts';
import { cnName } from './names.ts';

const PAGE = 1000, DEPTH = 5000;
/** m 表示买方是挂单的，也就是主动卖出 */
const trade = (t: any): Trade => ({ id: String(t.a), time: t.T, price: +t.p, size: +t.q, buy: !t.m });
const decimals = (step: string) => step.includes('.') ? step.replace(/0+$/, '').split('.')[1]!.length : 0;

/** 主接口在本机所在地区返回 451，这里用官方的公共行情域名，只有现货 */
export class Binance implements MarketProvider {
  id = 'binance';
  /** 他们的 3 日线从另一天数起，和别家对不上，改用日线合成 */
  missing: readonly Interval[] = ['3d'];
  readonly #rest: string; readonly #stream: Stream;
  // 官方上限是每分钟 6000
  readonly #limit = new WeightLimiter(4000, 600);

  constructor(rest = 'https://data-api.binance.vision/api/v3', ws = 'wss://data-stream.binance.vision/stream') {
    this.#rest = rest;
    let id = 0;
    this.#stream = new Stream({
      url: ws,
      encode: (op, params) => [JSON.stringify({ method: op.toUpperCase(), params, id: ++id })],
      decode: raw => {
        const m = JSON.parse(raw);
        if (m.error) console.warn('Binance 拒绝了请求', m.error);
        return m.stream ? { topic: m.stream, data: m.data } : null;
      },
    });
  }

  async listInstruments(): Promise<Instrument[]> {
    await this.#limit.acquire(20);
    const { symbols } = await fetchJson(`${this.#rest}/exchangeInfo?permissions=SPOT&symbolStatus=TRADING`);
    return symbols.map((s: any): Instrument => {
      const f = (type: string) => s.filters.find((x: any) => x.filterType === type);
      const tick: string = f('PRICE_FILTER')?.tickSize ?? '0.01';
      return {
        id: `binance:${s.symbol}`, code: `${s.baseAsset}/${s.quoteAsset}`, name: cnName(s.baseAsset, false), kind: 'crypto-spot', underlying: s.baseAsset,
        priceTick: +tick, pricePrecision: decimals(tick), volumePrecision: Math.min(8, decimals(f('LOT_SIZE')?.stepSize ?? '1')), session: '24x7',
      };
    });
  }

  earliest() { return Date.UTC(2017, 6, 1); }

  async getCandles(symbol: string, interval: Interval, [from, to]: Range, opts?: FetchOpts): Promise<Candle[]> {
    const out: Candle[] = [];
    for (let a = from; a < to;) {
      await this.#limit.acquire(2, opts);
      const rows: any[] = await fetchJson(`${this.#rest}/klines?${new URLSearchParams({ symbol, interval, startTime: `${a}`, endTime: `${to - 1}`, limit: `${PAGE}` })}`, opts?.signal && { signal: opts.signal });
      out.push(...rows.map(k => ({ time: k[0], open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] })));
      if (rows.length < PAGE) break;
      a = rows.at(-1)[0] + 1;
    }
    return out;
  }

  subscribeCandle(symbol: string, interval: Interval, on: (c: Candle) => void) {
    return this.#stream.subscribe(`${symbol.toLowerCase()}@kline_${interval}`, ({ k }) => {
      const c = { time: k.t, open: +k.o, high: +k.h, low: +k.l, close: +k.c, volume: +k.v };
      if (isValidCandle(c)) on(c);
    });
  }

  async allQuotes() {
    await this.#limit.acquire(80); const rows: any[] = await fetchJson(`${this.#rest}/ticker/24hr`);
    return rows.flatMap((t): [string, Quote][] => +t.lastPrice > 0 ? [[t.symbol, { last: +t.lastPrice, prev: +t.openPrice, turnover: +t.quoteVolume, high: +t.highPrice, low: +t.lowPrice }]] : []);
  }

  subscribeQuote(symbol: string, on: (q: Quote) => void) {
    // 冷门品种很久才推送一次，先用 REST 取一份
    let live = false;
    const parse = (last: string, t: any): Quote => ({ last: +last, prev: +(t.o ?? t.openPrice), turnover: +(t.q ?? t.quoteVolume), high: +(t.h ?? t.highPrice), low: +(t.l ?? t.lowPrice) });
    void this.#limit.acquire(2).then(() => fetchJson(`${this.#rest}/ticker/24hr?symbol=${symbol}`))
      .then(t => { if (!live) on(parse(t.lastPrice, t)); }).catch(e => console.warn('最新价获取失败', symbol, e.message));
    const stop = this.#stream.subscribe(`${symbol.toLowerCase()}@ticker`, t => { live = true; on(parse(t.c, t)); });
    return () => { live = true; stop(); };
  }

  subscribeBook(symbol: string, _step: number, on: (b: Book | null) => void) {
    const book = new OrderBook(), levels = (x: string[][]): Level[] => x.map(l => [+l[0]!, +l[1]!]);
    // last 是已经用到的编号，0 表示还没同步。快照之外的价位不知道原来有多少，所以不管
    let last = 0, buffer: any[] = [], loading = false, closed = false, retry: NodeJS.Timeout | undefined, lo = 0, hi = Infinity, room = 0;
    const apply = (e: any): boolean => {
      if (e.u <= last) return true;
      if (e.U > last + 1) return false;
      for (const [p, s] of levels(e.b)) if (p >= lo) book.set('bids', p, s);
      for (const [p, s] of levels(e.a)) if (p <= hi) book.set('asks', p, s);
      last = e.u; return !book.crossed;
    };
    const load = async () => {
      if (loading || closed) return;
      loading = true; buffer = []; clearTimeout(retry); let ok = false;
      try {
        await this.#limit.acquire(250);
        const s = await fetchJson(`${this.#rest}/depth?symbol=${symbol}&limit=${DEPTH}`), bids = levels(s.bids), asks = levels(s.asks);
        if (closed) return;
        book.reset(bids, asks); last = s.lastUpdateId;
        lo = bids.length === DEPTH ? bids.at(-1)![0] : 0; hi = asks.length === DEPTH ? asks.at(-1)![0] : Infinity;
        room = Math.min(lo ? bids[0]![0] - lo : Infinity, hi - (asks[0]?.[0] ?? 0));
        ok = buffer.every(apply);
      } catch (e) { if (!closed) console.warn('Binance 盘口获取失败', symbol, (e as Error).message); }
      loading = false; buffer = [];
      if (ok) on(book); else lose();
    };
    const lose = () => { if (closed) return; last = 0; on(null); clearTimeout(retry); retry = setTimeout(load, 1500); };
    const stop = this.#stream.subscribe(`${symbol.toLowerCase()}@depth@100ms`, e => {
      if (loading) buffer.push(e);
      if (!last) return;
      if (!apply(e)) { if (loading) { last = 0; on(null); } else lose(); return; }
      on(book);
      // 价格走远了，已知的范围快用完，换一份新的
      if (!loading && Math.min(lo ? (book.bids[0]?.[0] ?? lo) - lo : Infinity, hi - (book.asks[0]?.[0] ?? hi)) < room * 0.3) void load();
    });
    void load();
    return () => { closed = true; clearTimeout(retry); stop(); };
  }
  subscribeTrades(symbol: string, on: (t: Trade[]) => void) { return this.#stream.subscribe(`${symbol.toLowerCase()}@aggTrade`, t => on([trade(t)])); }
  async recentTrades(symbol: string): Promise<Trade[]> {
    await this.#limit.acquire(4);
    return (await fetchJson(`${this.#rest}/aggTrades?symbol=${symbol}&limit=500`)).map(trade);
  }

  async tradesBefore(symbol: string, before?: string, opts?: FetchOpts): Promise<Trade[]> {
    const end = before === undefined ? undefined : +before, from = end === undefined ? undefined : Math.max(0, end - PAGE); if (end === 0) return [];
    await this.#limit.acquire(4, opts);
    const rows: any[] = await fetchJson(`${this.#rest}/aggTrades?${new URLSearchParams({ symbol, limit: `${PAGE}`, ...(from !== undefined && { fromId: `${from}` }) })}`); return rows.map(trade).filter(t => end === undefined || +t.id < end);
  }

  status() { return this.#stream.status; }
  onStatus(f: Parameters<Stream['onStatus']>[0]) { this.#stream.onStatus(f); }
  onResync(f: () => void) { this.#stream.onResync(f); }
  start() { this.#stream.start(); }
  stop() { this.#stream.stop(); }
}
