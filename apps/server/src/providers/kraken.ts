import { clock } from '../clock.ts';
import { intervalMs, OrderBook, type Book, type Candle, type Instrument, type Interval, type Level, type Quote, type Range, type Trade } from '@om/shared';
import type { MarketProvider } from './provider.ts';
import { fetchJson, WeightLimiter, type FetchOpts } from './http.ts';
import { LazyStream } from './lazy.ts';
import { tradeBar } from './tradebar.ts';
import { cnName } from './names.ts';
import { byQuote, digitsOf } from './tradfi.ts';

const HAVE = new Set<Interval>(['1m', '5m', '15m', '30m', '1h', '4h', '1d']);
/** 它只给最近 720 根 */
const KEPT = 719, DEPTH = 100;
const MONEY = new Set('EUR GBP AUD CAD CHF JPY USD'.split(' ')), plain = (c: string) => c === 'XBT' ? 'BTC' : c === 'XDG' ? 'DOGE' : c;
const trade = (t: any): Trade => ({ id: String(t.trade_id), time: Date.parse(t.timestamp), price: +t.price, size: +t.qty, buy: t.side === 'buy' });

/** Kraken 的现货，美元、欧元、英镑这些计价的很多 */
export class Kraken implements MarketProvider {
  id = 'kraken'; readonly late = true; missing: readonly Interval[] = ['3m', '2h', '8h', '12h', '3d', '1w', '1M'];
  readonly #rest: string; readonly #stream: LazyStream; readonly #limit = new WeightLimiter(50, 12); /** 网址里的写法 */ readonly #alt = new Map<string, string>(); readonly #bars = new Set<() => void>();
  constructor(rest = 'https://api.kraken.com/0/public', ws = 'wss://ws.kraken.com/v2') {
    this.#rest = rest; this.#stream = new LazyStream({
      url: ws, ping: '{"method":"ping"}',
      encode: (method, topics) => topics.map(t => { const [channel, symbol] = t.split(' '); return JSON.stringify({ method, params: { channel, symbol: [symbol], ...(channel === 'book' && { depth: DEPTH }), ...(channel === 'trade' && method === 'subscribe' && { snapshot: false }) } }); }),
      decode: raw => { const m = JSON.parse(raw); if (m.success === false) console.warn('Kraken 拒绝了请求', m.error); if (!Array.isArray(m.data)) return null; return (m.data as any[]).filter(d => d.symbol).map(d => ({ topic: `${m.channel} ${d.symbol}`, data: { ...d, whole: m.type === 'snapshot' } })); },
    });
    this.#stream.onResync(() => this.#bars.forEach(f => f()));
  }
  async #get(path: string, params: Record<string, string> = {}, opts?: FetchOpts): Promise<any> { await this.#limit.acquire(1, opts); const d = await fetchJson(`${this.#rest}/${path}?${new URLSearchParams(params)}`, opts?.signal && { signal: opts.signal }); if (d.error?.length) throw new Error(`Kraken 返回错误：${d.error[0]}`); return d.result; }
  async listInstruments(): Promise<Instrument[]> {
    const order = byQuote('USD'), out: Instrument[] = [];
    for (const [key, s] of Object.entries(await this.#get('AssetPairs') as Record<string, any>)) { const [a = '', b = ''] = String(s.wsname ?? '').split('/').map(plain); if (!a || !b || s.status !== 'online' || MONEY.has(a) || /\.[A-Z]$/.test(a)) continue; const id = `${a}/${b}`; this.#alt.set(id, key); out.push({ id: `kraken:${id}`, code: id, name: cnName(a, false), kind: 'crypto-spot', underlying: a, priceTick: +s.tick_size || 10 ** -s.pair_decimals, pricePrecision: digitsOf(+s.tick_size || 10 ** -s.pair_decimals), volumePrecision: Math.min(8, s.lot_decimals), session: '24x7' }); }
    return out.sort((a, b) => order(a.code.split('/')[1]!, b.code.split('/')[1]!));
  }
  async #name(symbol: string) { if (!this.#alt.size) await this.listInstruments(); return this.#alt.get(symbol) ?? symbol.replace('/', ''); }
  earliest(interval: Interval, now: number) { return Math.max(Date.UTC(2013, 9, 6), now - KEPT * intervalMs(interval)); }
  async getCandles(symbol: string, interval: Interval, [from, to]: Range, opts?: FetchOpts): Promise<Candle[]> {
    if (!HAVE.has(interval)) throw new Error(`Kraken 没有 ${interval} 周期`); const got = await this.#get('OHLC', { pair: await this.#name(symbol), interval: `${intervalMs(interval) / 6e4}`, since: `${Math.floor(from / 1000) - 1}` }, opts), rows = Object.entries(got).find(([k]) => k !== 'last')?.[1] as any[][] ?? [];
    return rows.map((k): Candle => ({ time: k[0] * 1000, open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[6] })).filter(c => c.time >= from && c.time < to);
  }
  /** 它的 K 线推送一个品种只能要一种周期，两张图会打架，所以用成交来拼 */
  subscribeCandle(symbol: string, interval: Interval, on: (c: Candle) => void) { const ms = intervalMs(interval), b = tradeBar(interval, { trades: f => this.subscribeTrades(symbol, f), seed: async () => (await this.getCandles(symbol, interval, [Math.floor(clock.now() / ms) * ms - ms, clock.now() + ms])).at(-1) }, on); this.#bars.add(b.again); return () => { this.#bars.delete(b.again); b.stop(); }; }
  async allQuotes() { if (!this.#alt.size) await this.listInstruments(); const by = new Map([...this.#alt].map(([id, key]) => [key, id])); return Object.entries(await this.#get('Ticker') as Record<string, any>).flatMap(([k, t]): [string, Quote][] => { const id = by.get(k), last = +t.c[0]; /* 它只给今天零点的开盘价，不是 24 小时前的，涨跌先空着 */ return id && last > 0 ? [[id, { last, prev: NaN, turnover: +t.v[1] * +t.p[1], high: +t.h[1], low: +t.l[1] }]] : []; }); }
  subscribeQuote(symbol: string, on: (q: Quote) => void) { return this.#stream.subscribe(`ticker ${symbol}`, t => { const last = +t.last; if (last > 0) on({ last, prev: last - +t.change, turnover: +t.volume * +t.vwap, high: +t.high, low: +t.low }); }); }
  /** 先给完整的，后面只给变了的。它只保证前 100 档是准的，多出来的要去掉 */
  subscribeBook(symbol: string, _step: number, on: (b: Book | null) => void) {
    const book = new OrderBook(), topic = `book ${symbol}`, levels = (x: any[]): Level[] => x.map(l => [+l.price, +l.qty]); let ready = false;
    return this.#stream.subscribe(topic, d => {
      if (d.whole) { book.reset(levels(d.bids), levels(d.asks)); ready = true; } else { if (!ready) return; for (const side of ['bids', 'asks'] as const) { for (const [p, q] of levels(d[side] ?? [])) book.set(side, p, q); for (const [p] of book[side].slice(DEPTH)) book.set(side, p, 0); } }
      if (book.crossed) { ready = false; on(null); this.#stream.refresh(topic); return; } on(book);
    });
  }
  subscribeTrades(symbol: string, on: (t: Trade[]) => void) { return this.#stream.subscribe(`trade ${symbol}`, t => on([trade(t)])); }
  async recentTrades(symbol: string): Promise<Trade[]> { const got = await this.#get('Trades', { pair: await this.#name(symbol), count: '500' }), rows = Object.entries(got).find(([k]) => k !== 'last')?.[1] as any[][] ?? []; return rows.map(t => ({ id: String(t[6]), time: Math.round(t[2] * 1000), price: +t[0], size: +t[1], buy: t[3] === 'b' })); }
  get idle() { return this.#stream.idle; }
  status() { return this.#stream.status; }
  onStatus(f: Parameters<LazyStream['onStatus']>[0]) { this.#stream.onStatus(f); }
  onResync(f: () => void) { this.#stream.onResync(f); }
  start() { /* 有人看才连，见 LazyStream */ }
  stop() { this.#stream.stop(); }
}
