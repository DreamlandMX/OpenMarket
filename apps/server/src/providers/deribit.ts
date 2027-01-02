import { clock } from '../clock.ts';
import { intervalMs, OrderBook, type Book, type Candle, type Instrument, type Interval, type Quote, type Range, type Trade } from '@om/shared';
import type { MarketProvider } from './provider.ts';
import { fetchJson, WeightLimiter, type FetchOpts } from './http.ts';
import { LazyStream } from './lazy.ts';
import { cnName } from './names.ts';
import { digitsOf, pagesOf } from './tradfi.ts';

const SIZE: Partial<Record<Interval, string>> = { '1m': '1', '3m': '3', '5m': '5', '15m': '15', '30m': '30', '1h': '60', '2h': '120' }, PAGE = 4900;
/** Deribit 的永续合约。日线从世界时间早上八点分，和别家对不上，从小时合成。比特币和以太坊有一种按美元算张数的，数量要换成多少个币 */
export class Deribit implements MarketProvider {
  id = 'deribit'; readonly late = true; missing: readonly Interval[] = ['4h', '8h', '12h', '1d', '3d', '1w', '1M'];
  readonly #rest: string; readonly #stream: LazyStream; readonly #limit = new WeightLimiter(600, 20); readonly #dollars = new Set<string>();
  constructor(rest = 'https://www.deribit.com/api/v2/public', ws = 'wss://www.deribit.com/ws/api/v2') {
    let n = 0; this.#rest = rest; this.#stream = new LazyStream({
      url: ws, ping: '{"jsonrpc":"2.0","id":0,"method":"public/test"}', encode: (op, topics) => [JSON.stringify({ jsonrpc: '2.0', id: ++n, method: `public/${op}`, params: { channels: topics } })],
      decode: raw => { const m = JSON.parse(raw); if (m.error) console.warn('Deribit 拒绝了请求', m.error.message); return m.method === 'subscription' ? { topic: m.params.channel, data: m.params.data } : null; },
    });
  }
  async #get(path: string, params: Record<string, string>, opts?: FetchOpts): Promise<any> { await this.#limit.acquire(1, opts); return (await fetchJson(`${this.#rest}/${path}?${new URLSearchParams(params)}`, opts?.signal && { signal: opts.signal })).result; }
  async listInstruments(): Promise<Instrument[]> {
    return (await this.#get('get_instruments', { currency: 'any', kind: 'future' }) as any[]).filter(s => s.is_active && s.settlement_period === 'perpetual' && s.underlying_type === 'crypto').map((s): Instrument => { const a = s.base_currency, usd = s.future_type === 'reversed' || s.instrument_type === 'reversed'; if (usd) this.#dollars.add(s.instrument_name); return { id: `deribit:${s.instrument_name}`, code: a, name: `${cnName(a, false)}${usd ? '' : ` ${s.quote_currency}`}`, kind: 'crypto-perp', underlying: a, priceTick: s.tick_size, pricePrecision: digitsOf(s.tick_size), volumePrecision: 4, session: '24x7' }; }).sort((a, b) => +this.#dollars.has(b.id.slice(8)) - +this.#dollars.has(a.id.slice(8)));
  }
  #usd(symbol: string) { return this.#dollars.has(symbol) || /^(BTC|ETH)-PERPETUAL$/.test(symbol); }
  #size(symbol: string, amount: number, price: number) { return this.#usd(symbol) ? amount / price : amount; }
  earliest() { return Date.UTC(2018, 7, 14); }
  async getCandles(symbol: string, interval: Interval, [from, to]: Range, opts?: FetchOpts): Promise<Candle[]> {
    if (!SIZE[interval]) throw new Error(`Deribit 没有 ${interval} 周期`); const out: Candle[] = [];
    for (const [a, b] of pagesOf(from, to, intervalMs(interval), PAGE, clock.now())) { const d = await this.#get('get_tradingview_chart_data', { instrument_name: symbol, start_timestamp: `${a}`, end_timestamp: `${b}`, resolution: SIZE[interval]! }, opts); if (d?.status === 'ok') (d.ticks as number[]).forEach((time, i) => { if (time >= from && time < to) out.push({ time, open: d.open[i], high: d.high[i], low: d.low[i], close: d.close[i], volume: d.volume[i] }); }); } return out;
  }
  subscribeCandle(symbol: string, interval: Interval, on: (c: Candle) => void) { return this.#stream.subscribe(`chart.trades.${symbol}.${SIZE[interval]}`, k => on({ time: k.tick, open: k.open, high: k.high, low: k.low, close: k.close, volume: k.volume })); }
  #quote(symbol: string, t: any): Quote | undefined { const last = t.last_price ?? t.last, s = t.stats ?? t, move = s.price_change; if (!(last > 0)) return; return { last, prev: move === null || move === undefined ? NaN : last / (1 + move / 100), turnover: s.volume_usd ?? s.volume_notional ?? NaN, high: s.high ?? last, low: s.low ?? last, mark: t.mark_price, ...(t.index_price && { oracle: t.index_price }), ...(t.funding_8h !== undefined && { funding: t.funding_8h, fundingHours: 8 }), openInterest: this.#size(symbol, t.open_interest, t.mark_price) }; }
  async allQuotes() { const all = await Promise.all(['BTC', 'ETH', 'USDC', 'USDT'].map(currency => this.#get('get_book_summary_by_currency', { currency, kind: 'future' }).catch(() => []))); return all.flat().flatMap((t: any): [string, Quote][] => { const q = /PERPETUAL$/.test(t.instrument_name) && this.#quote(t.instrument_name, t); return q ? [[t.instrument_name, q]] : []; }); }
  subscribeQuote(symbol: string, on: (q: Quote) => void) { return this.#stream.subscribe(`ticker.${symbol}.100ms`, t => { const q = this.#quote(symbol, t); if (q) on(q); }); }
  /** 每次给完整的前 20 档 */
  subscribeBook(symbol: string, _step: number, on: (b: Book | null) => void) { const book = new OrderBook(), fix = (x: [number, number][]): [number, number][] => x.map(([p, n]) => [p, this.#size(symbol, n, p)]); return this.#stream.subscribe(`book.${symbol}.none.20.100ms`, d => { book.reset(fix(d.bids), fix(d.asks)); on(book); }); }
  #trades(symbol: string, rows: any[]): Trade[] { return rows.map(t => ({ id: String(t.trade_id), time: t.timestamp, price: t.price, size: this.#size(symbol, t.amount, t.price), buy: t.direction === 'buy' })).sort((a, b) => a.time - b.time); }
  subscribeTrades(symbol: string, on: (t: Trade[]) => void) { return this.#stream.subscribe(`trades.${symbol}.100ms`, rows => on(this.#trades(symbol, rows))); }
  async recentTrades(symbol: string) { return this.#trades(symbol, (await this.#get('get_last_trades_by_instrument', { instrument_name: symbol, count: '200' })).trades); }
  get idle() { return this.#stream.idle; }
  status() { return this.#stream.status; }
  onStatus(f: Parameters<LazyStream['onStatus']>[0]) { this.#stream.onStatus(f); }
  onResync(f: () => void) { this.#stream.onResync(f); }
  start() { /* 有人看才连，见 LazyStream */ }
  stop() { this.#stream.stop(); }
}
