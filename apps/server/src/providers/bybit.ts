import { intervalMs, isValidCandle, OrderBook, perEight, type Book, type Candle, type Instrument, type InstrumentKind, type Interval, type Level, type Point, type PointPage, type Quote, type Range, type Trade } from '@om/shared';
import type { MarketProvider } from './provider.ts';
import { fetchJson, WeightLimiter, type FetchOpts } from './http.ts';
import { LazyStream } from './lazy.ts';
import { cnName } from './names.ts';
import { digitsOf, plainCode, tradfiKind } from './tradfi.ts';

const STEP: Partial<Record<Interval, string>> = { '1m': '1', '3m': '3', '5m': '5', '15m': '15', '30m': '30', '1h': '60', '2h': '120', '4h': '240', '12h': '720', '1d': 'D' };
const HINT: Record<string, InstrumentKind> = { stock: 'stock-perp', ETF: 'stock-perp', commodity: 'commodity-perp', forex: 'fx-perp' };
const PAGE = 1000;

/** Bybit 的 USDT 永续合约。有的国家和地区不开放，那里连不上，也就不显示 */
export class Bybit implements MarketProvider {
  id = 'bybit'; readonly regional = true;
  missing: readonly Interval[] = ['8h', '3d', '1w', '1M'];
  readonly #rest: string; readonly #stream: LazyStream;
  // 官方上限是每 5 秒 600 次
  readonly #limit = new WeightLimiter(1200, 40);

  constructor(rest = 'https://api.bybit.com/v5/market', ws = 'wss://stream.bybit.com/v5/public/linear') {
    this.#rest = rest;
    this.#stream = new LazyStream({
      url: ws, ping: '{"op":"ping"}',
      encode: (op, topics) => { const out: string[] = []; for (let i = 0; i < topics.length; i += 50) out.push(JSON.stringify({ op, args: topics.slice(i, i + 50) })); return out; },
      decode: raw => { const m = JSON.parse(raw); if (m.success === false) console.warn('Bybit 拒绝了请求', m.ret_msg); return m.topic ? { topic: m.topic, data: m } : null; },
    });
  }

  async #get(path: string, params: Record<string, string>, opts?: FetchOpts): Promise<any> {
    await this.#limit.acquire(1, opts);
    const { retCode, retMsg, result } = await fetchJson(`${this.#rest}/${path}?${new URLSearchParams({ category: 'linear', ...params })}`, opts?.signal && { signal: opts.signal });
    if (retCode !== 0 || !Array.isArray(result?.list)) throw new Error(`Bybit 返回错误：${retMsg ?? retCode}`);
    return result;
  }

  async listInstruments(): Promise<Instrument[]> {
    const rows: any[] = []; let cursor = '';
    for (let n = 0; n < 10; n++) { const r = await this.#get('instruments-info', { limit: '1000', ...(cursor && { cursor }) }); rows.push(...r.list); cursor = r.nextPageCursor; if (!cursor) break; }
    return rows.filter(s => s.status === 'Trading' && s.contractType === 'LinearPerpetual' && s.quoteCoin === 'USDT').map((s): Instrument => {
      const hint = HINT[s.symbolType], code = hint ? plainCode(s.baseCoin) : s.baseCoin;
      return { id: `bybit:${s.symbol}`, code, name: cnName(code, !!hint), kind: hint ? tradfiKind(code, hint) : 'crypto-perp', underlying: code, priceTick: +s.priceFilter.tickSize, pricePrecision: digitsOf(s.priceFilter.tickSize), volumePrecision: digitsOf(s.lotSizeFilter.qtyStep), session: '24x7' };
    });
  }

  async funding(symbol: string, to?: number, opts?: FetchOpts): Promise<PointPage> {
    const { list } = await this.#get('funding/history', { symbol, limit: '200', ...(to !== undefined && { endTime: `${to - 1}` }) }, opts);
    const points = list.map((r: any): Point => [+r.fundingRateTimestamp, +r.fundingRate]).filter(([t, v]: Point) => t > 0 && Number.isFinite(v)).sort((a: Point, b: Point) => a[0] - b[0]); return { points: perEight(points), hasMore: list.length === 200 };
  }

  earliest() { return Date.UTC(2020, 2, 1); }

  async getCandles(symbol: string, interval: Interval, [from, to]: Range, opts?: FetchOpts): Promise<Candle[]> {
    const step = STEP[interval], ms = intervalMs(interval), out = new Map<number, Candle>(); if (!step) throw new Error(`Bybit 没有 ${interval} 周期`);
    // 给的是从新到旧。一页都是空的，说明还没上市
    for (let hi = to; hi > from; hi -= (PAGE - 1) * ms) {
      const { list } = await this.#get('kline', { symbol, interval: step, start: `${Math.max(from, hi - (PAGE - 1) * ms)}`, end: `${hi}`, limit: `${PAGE}` }, opts); if (!list.length) break;
      for (const k of list) { const time = +k[0]; if (time >= from && time < to) out.set(time, { time, open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }); }
    }
    return [...out.values()].sort((a, b) => a.time - b.time);
  }
  subscribeCandle(symbol: string, interval: Interval, on: (c: Candle) => void) {
    return this.#stream.subscribe(`kline.${STEP[interval]}.${symbol}`, ({ data }) => { for (const k of data) { const c = { time: +k.start, open: +k.open, high: +k.high, low: +k.low, close: +k.close, volume: +k.volume }; if (isValidCandle(c)) on(c); } });
  }

  #quote(t: any): Quote | undefined {
    const last = +(t?.lastPrice ?? 0); return last > 0 ? { last, prev: +t.prevPrice24h, turnover: +t.turnover24h, high: +t.highPrice24h, low: +t.lowPrice24h, mark: +t.markPrice, oracle: +t.indexPrice, funding: +t.fundingRate, ...(+t.fundingIntervalHour > 0 && { fundingHours: +t.fundingIntervalHour }), openInterest: +t.openInterest } : undefined;
  }
  async allQuotes() { return (await this.#get('tickers', {})).list.flatMap((t: any): [string, Quote][] => { const q = this.#quote(t); return q ? [[t.symbol, q]] : []; }); }
  /** 第一条是完整的，后面只给变了的几项 */
  subscribeQuote(symbol: string, on: (q: Quote) => void) {
    // 几个地方一起看时合用一份，后来的马上就有
    const mine = this.#tickers.get(symbol) ?? { now: undefined, heard: undefined, users: 0 }; this.#tickers.set(symbol, mine); mine.users++; let over = false; const give = () => { const q = over || !mine.now ? undefined : this.#quote(mine.now); if (q) on(q); };
    if (mine.now) queueMicrotask(give); const stop = this.#stream.subscribe(`tickers.${symbol}`, m => { if (mine.heard !== m.data) { mine.heard = m.data; if (m.type === 'snapshot') mine.now = m.data; else if (mine.now) mine.now = { ...mine.now, ...m.data }; } give(); });
    return () => { if (over) return; over = true; stop(); if (!--mine.users) this.#tickers.delete(symbol); };
  }
  readonly #tickers = new Map<string, { now: any; heard: unknown; users: number }>();

  subscribeBook(symbol: string, _step: number, on: (b: Book | null) => void) {
    const book = new OrderBook(), topic = `orderbook.200.${symbol}`, levels = (x: string[][]): Level[] => x.map(l => [+l[0]!, +l[1]!]); let ready = false;
    const stop = this.#stream.subscribe(topic, ({ type, data }) => {
      if (type === 'snapshot') { book.reset(levels(data.b), levels(data.a)); ready = true; }
      else { if (!ready) return; for (const [p, s] of levels(data.b)) book.set('bids', p, s); for (const [p, s] of levels(data.a)) book.set('asks', p, s); }
      if (book.crossed) { ready = false; on(null); this.#stream.refresh(topic); return; } on(book);
    });
    const timer = setInterval(() => { if (!ready) this.#stream.refresh(topic); }, 4000); return () => { clearInterval(timer); stop(); };
  }
  subscribeTrades(symbol: string, on: (t: Trade[]) => void) { return this.#stream.subscribe(`publicTrade.${symbol}`, ({ data }) => on(data.map((t: any): Trade => ({ id: String(t.i), time: +t.T, price: +t.p, size: +t.v, buy: t.S === 'Buy' })))); }
  async recentTrades(symbol: string) { return (await this.#get('recent-trade', { symbol, limit: '500' })).list.map((t: any): Trade => ({ id: String(t.execId), time: +t.time, price: +t.price, size: +t.size, buy: t.side === 'Buy' })).reverse(); }

  get idle() { return this.#stream.idle; }
  status() { return this.#stream.status; }
  onStatus(f: Parameters<LazyStream['onStatus']>[0]) { this.#stream.onStatus(f); }
  onResync(f: () => void) { this.#stream.onResync(f); }
  start() { /* 有人看才连，见 LazyStream */ }
  stop() { this.#stream.stop(); }
}
