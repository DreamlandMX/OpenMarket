import { clock } from '../clock.ts';
import { intervalMs, isValidCandle, OrderBook, type Book, type Candle, type Instrument, type Interval, type Level, type Quote, type Range, type Trade } from '@om/shared';
import type { MarketProvider } from './provider.ts';
import { Sizes } from './sizes.ts';
import { fetchJson, WeightLimiter, type FetchOpts } from './http.ts';
import { LazyStream } from './lazy.ts';
import { cnName } from './names.ts';
import { digitsOf, plainCode, tradfiKind } from './tradfi.ts';

const STEP: Partial<Record<Interval, string>> = { '1m': 'Min1', '5m': 'Min5', '15m': 'Min15', '30m': 'Min30', '1h': 'Min60', '4h': 'Hour4', '8h': 'Hour8', '1d': 'Day1' };
const BACK = new Map(Object.entries(STEP).map(([a, b]) => [b, a]));
/** 一次最多 2000 根 */
const PAGE = 1990;
/** 分类里没写在哪上市，其实是美股的 */
const HERE = new Set('CLX CVNA NTRA XYZ FRHC'.split(' '));

/** MEXC 的 USDT 永续合约，只要跟踪股票、指数、商品和外汇的。它们全部都要；加密货币别家已经够全了 */
export class Mexc implements MarketProvider {
  id = 'mexc'; readonly late = true;
  missing: readonly Interval[] = ['3m', '2h', '12h', '3d', '1w', '1M'];
  readonly #rest: string; readonly #stream: LazyStream;
  // 官方上限是 2 秒 20 次
  readonly #limit = new WeightLimiter(480, 15);
  /** 数量按张算，一张是多少 */
  readonly #size = new Sizes('MEXC', () => this.listInstruments()); readonly #now: () => number;

  constructor(rest = 'https://contract.mexc.com/api/v1/contract', ws = 'wss://contract.mexc.com/edge', now: () => number = clock.now) {
    this.#rest = rest; this.#now = now;
    this.#stream = new LazyStream({
      url: ws, ping: '{"method":"ping"}',
      encode: (op, topics) => topics.map(t => { const [channel, symbol, interval] = t.split(' '); return JSON.stringify({ method: `${op === 'subscribe' ? 'sub' : 'unsub'}.${channel}`, param: { symbol, ...(interval && { interval }), ...(channel === 'depth.full' && { limit: 20 }) } }); }),
      decode: raw => {
        const { channel, symbol, data } = JSON.parse(raw);
        if (channel === 'rs.error') console.warn('MEXC 拒绝了请求', data);
        return channel?.startsWith('push.') && symbol ? { topic: [channel.slice(5), symbol, ...(channel === 'push.kline' ? [data.interval] : [])].join(' '), data } : null;
      },
    });
  }

  async #get(path: string, params: Record<string, string> = {}, opts?: FetchOpts): Promise<any> {
    await this.#limit.acquire(1, opts);
    const { success, code, message, data } = await fetchJson(`${this.#rest}/${path}?${new URLSearchParams(params)}`, opts?.signal && { signal: opts.signal });
    if (!success || data === undefined) throw new Error(`MEXC 返回错误：${message ?? code}`);
    return data;
  }

  async listInstruments(): Promise<Instrument[]> {
    const rows: any[] = await this.#get('detail'), out = new Map<string, Instrument>();
    for (const s of rows) {
      const plates: string[] = (s.conceptPlate ?? []).map((p: string) => p.replace('mc-trade-zone-', '')), on = (...p: string[]) => p.some(x => plates.includes(x));
      if (s.state !== 0 || s.quoteCoin !== 'USDT' || !on('tradfi')) continue;
      const code = plainCode(s.baseCoin), kind = tradfiKind(code, on('Commodities', 'metals') && !on('ETF') ? 'commodity-perp' : on('Forex') ? 'fx-perp' : 'stock-perp');
      this.#size.set(s.symbol, +s.contractSize);
      const i: Instrument = {
        id: `mexc:${s.symbol}`, code, name: cnName(code, true), kind, underlying: code, priceTick: +s.priceUnit, pricePrecision: s.priceScale, volumePrecision: digitsOf(s.contractSize), session: '24x7',
        ...(kind === 'stock-perp' && !on('usstocks', 'ETF', 'stockindex', 'TechGiants', 'CryptoConcepts') && !HERE.has(code) && { abroad: true }),
      };
      out.set(s.symbol, i);
    }
    return [...out.values()];
  }

  /** 1 分钟只有大约一个月，别的到上市那天。更早的它给空的 */
  earliest(interval: Interval, now: number) { return Math.max(Date.UTC(2025, 0, 1), interval === '1m' ? now - 31 * 864e5 : 0); }

  async getCandles(symbol: string, interval: Interval, [from, to]: Range, opts?: FetchOpts): Promise<Candle[]> {
    const step = STEP[interval], ms = intervalMs(interval), size = await this.#size.need(symbol), out = new Map<number, Candle>(); if (!step) throw new Error(`MEXC 没有 ${interval} 周期`);
    // 要的时间超过现在时，它会补出还没开始的 K 线。从新往旧取，一页都是空的就是到头了
    to = Math.min(to, this.#now());
    for (let hi = to; hi > from; hi -= PAGE * ms) {
      const lo = Math.max(from, hi - PAGE * ms), d = await this.#get(`kline/${symbol}`, { interval: step, start: `${Math.floor(lo / 1000)}`, end: `${Math.ceil(hi / 1000)}` }, opts);
      if (!d.time?.length) break;
      d.time.forEach((t: number, i: number) => { const time = t * 1000; if (time >= from && time < to) out.set(time, { time, open: +d.open[i], high: +d.high[i], low: +d.low[i], close: +d.close[i], volume: +d.vol[i] * size }); });
    }
    return [...out.values()].sort((a, b) => a.time - b.time);
  }

  subscribeCandle(symbol: string, interval: Interval, on: (c: Candle) => void) {
    // 品种列表用的是上次存的时，还不知道一张是多少
    return this.#size.when(symbol, size => this.#stream.subscribe(`kline ${symbol} ${STEP[interval]}`, k => { if (BACK.get(k.interval) !== interval) return; const c = { time: k.t * 1000, open: +k.o, high: +k.h, low: +k.l, close: +k.c, volume: +k.q * size }; if (isValidCandle(c)) on(c); }));
  }

  #quote(t: any): Quote | undefined {
    // riseFallRate 是从北京时间零点算的，数组里第一个才是 24 小时的
    const last = +(t?.lastPrice ?? 0), rate = +(t?.riseFallRatesOfTimezone?.[0] ?? NaN), size = this.#size.get(t?.symbol); return last > 0 ? {
      last, prev: rate > -1 ? last / (1 + rate) : NaN, turnover: +t.amount24, high: +t.high24Price, low: +t.lower24Price, mark: +t.fairPrice, oracle: +t.indexPrice, funding: +t.fundingRate, ...(size !== undefined && { openInterest: +t.holdVol * size }),
    } : undefined;
  }
  async allQuotes() { await this.#size.some(); return (await this.#get('ticker') as any[]).flatMap((t): [string, Quote][] => { const q = this.#quote(t); return q ? [[t.symbol, q]] : []; }); }
  subscribeQuote(symbol: string, on: (q: Quote) => void) { return this.#stream.subscribe(`ticker ${symbol}`, t => { const q = this.#quote(t); if (q) on(q); }); }

  /** 每次给完整的前 20 档 */
  subscribeBook(symbol: string, _step: number, on: (b: Book | null) => void) {
    return this.#size.when(symbol, size => {
      const book = new OrderBook(), levels = (x: number[][]): Level[] => x.map(l => [+l[0]!, +l[1]! * size]);
      return this.#stream.subscribe(`depth.full ${symbol}`, d => { book.reset(levels(d.bids ?? []), levels(d.asks ?? [])); on(book); });
    });
  }
  #trades(size: number, rows: any[]): Trade[] { return rows.map(t => ({ id: String(t.i), time: +t.t, price: +t.p, size: +t.v * size, buy: t.T === 1 })).sort((a, b) => a.time - b.time); }
  subscribeTrades(symbol: string, on: (t: Trade[]) => void) { return this.#size.when(symbol, size => this.#stream.subscribe(`deal ${symbol}`, d => on(this.#trades(size, Array.isArray(d) ? d : [d])))); }
  async recentTrades(symbol: string) { return this.#trades(await this.#size.need(symbol), await this.#get(`deals/${symbol}`, { limit: '100' })); }

  get idle() { return this.#stream.idle; }
  status() { return this.#stream.status; }
  onStatus(f: Parameters<LazyStream['onStatus']>[0]) { this.#stream.onStatus(f); }
  onResync(f: () => void) { this.#stream.onResync(f); }
  start() { /* 有人看才连，见 LazyStream */ }
  stop() { this.#stream.stop(); }
}
