import { clock } from '../clock.ts';
import { gunzipSync } from 'node:zlib';
import { intervalMs, OrderBook, type Book, type Candle, type Instrument, type Interval, type Quote, type Range, type Trade } from '@om/shared';
import type { MarketProvider } from './provider.ts';
import { fetchJson, WeightLimiter, type FetchOpts } from './http.ts';
import { LazyStream } from './lazy.ts';
import { cnName } from './names.ts';

/** 日线按北京时间零点分，和别家对不上，从 4 小时合成 */
const SIZE: Partial<Record<Interval, string>> = { '1m': '1min', '5m': '5min', '15m': '15min', '30m': '30min', '1h': '60min', '4h': '4hour' };
/** 它只给最近 2000 根 */
const KEPT = 1990;
const bar = (k: any): Candle => ({ time: k.id * 1000, open: k.open, high: k.high, low: k.low, close: k.close, volume: k.amount });
const quote = (t: any): Quote | undefined => t?.close > 0 ? { last: t.close, prev: t.open, turnover: t.vol, high: t.high, low: t.low } : undefined;
const trades = (d: any): Trade[] => (d?.data ?? []).map((t: any): Trade => ({ id: String(t['trade-id'] ?? t.tradeId ?? t.id), time: t.ts, price: t.price, size: t.amount, buy: t.direction === 'buy' })).sort((a: Trade, b: Trade) => a.time - b.time);

/** HTX（原来的火币）的现货，只要 USDT 计价的 */
export class Htx implements MarketProvider {
  id = 'htx'; readonly late = true; missing: readonly Interval[] = ['3m', '2h', '8h', '12h', '1d', '3d', '1w', '1M'];
  readonly #rest: string; readonly #stream: LazyStream; readonly #limit = new WeightLimiter(300, 20);
  constructor(rest = 'https://api.huobi.pro', ws = 'wss://api.huobi.pro/ws') {
    this.#rest = rest; this.#stream = new LazyStream({
      url: ws, unpack: raw => gunzipSync(raw).toString(), /* 它来问，我们照着答 */ answer: raw => raw.startsWith('{"ping"') ? raw.replace('ping', 'pong') : undefined,
      encode: (op, topics) => topics.map(t => JSON.stringify({ [op === 'subscribe' ? 'sub' : 'unsub']: `market.${t}`, id: t })),
      decode: raw => { const m = JSON.parse(raw); if (m.status === 'error') console.warn('HTX 拒绝了请求', m['err-msg']); return m.ch && m.tick ? { topic: m.ch.slice(7), data: m.tick } : null; },
    });
  }
  async #get(path: string, params: Record<string, string> = {}, opts?: FetchOpts): Promise<any> { await this.#limit.acquire(1, opts); const d = await fetchJson(`${this.#rest}${path}?${new URLSearchParams(params)}`, opts?.signal && { signal: opts.signal }); if (d.status !== 'ok') throw new Error(`HTX 返回错误：${d['err-msg'] ?? '格式不对'}`); return d.data; }
  async listInstruments(): Promise<Instrument[]> { return (await this.#get('/v1/common/symbols') as any[]).filter(s => s.state === 'online' && s['quote-currency'] === 'usdt' && !/\d[ls]$/.test(s['base-currency'])).map((s): Instrument => { const a = s['base-currency'].toUpperCase(); return { id: `htx:${s.symbol}`, code: `${a}/USDT`, name: cnName(a, false), kind: 'crypto-spot', underlying: a, priceTick: 10 ** -s['price-precision'], pricePrecision: s['price-precision'], volumePrecision: Math.min(8, s['amount-precision']), session: '24x7' }; }); }
  earliest(interval: Interval, now: number) { return now - KEPT * intervalMs(interval); }
  async getCandles(symbol: string, interval: Interval, [from, to]: Range, opts?: FetchOpts): Promise<Candle[]> { if (!SIZE[interval]) throw new Error(`HTX 没有 ${interval} 周期`); const size = Math.min(2000, Math.max(1, Math.ceil((clock.now() - from) / intervalMs(interval)) + 2)); return (await this.#get('/market/history/kline', { symbol, period: SIZE[interval]!, size: `${size}` }, opts) as any[]).map(bar).filter(c => c.time >= from && c.time < to).reverse(); }
  subscribeCandle(symbol: string, interval: Interval, on: (c: Candle) => void) { return this.#stream.subscribe(`${symbol}.kline.${SIZE[interval]}`, k => on(bar(k))); }
  async allQuotes() { return (await this.#get('/market/tickers') as any[]).flatMap((t): [string, Quote][] => { const q = quote(t); return q ? [[t.symbol, q]] : []; }); }
  subscribeQuote(symbol: string, on: (q: Quote) => void) { return this.#stream.subscribe(`${symbol}.detail`, t => { const q = quote(t); if (q) on(q); }); }
  /** 每次给完整的前 20 档 */
  subscribeBook(symbol: string, _step: number, on: (b: Book | null) => void) { const book = new OrderBook(); return this.#stream.subscribe(`${symbol}.mbp.refresh.20`, d => { book.reset(d.bids ?? [], d.asks ?? []); on(book); }); }
  subscribeTrades(symbol: string, on: (t: Trade[]) => void) { return this.#stream.subscribe(`${symbol}.trade.detail`, d => on(trades(d))); }
  async recentTrades(symbol: string) { return (await this.#get('/market/history/trade', { symbol, size: '200' }) as any[]).flatMap(trades).sort((a, b) => a.time - b.time); }
  get idle() { return this.#stream.idle; }
  status() { return this.#stream.status; }
  onStatus(f: Parameters<LazyStream['onStatus']>[0]) { this.#stream.onStatus(f); }
  onResync(f: () => void) { this.#stream.onResync(f); }
  start() { /* 有人看才连，见 LazyStream */ }
  stop() { this.#stream.stop(); }
}
