import { clock } from '../clock.ts';
import { intervalMs, OrderBook, type Book, type Candle, type Instrument, type Interval, type Level, type Quote, type Range, type Trade } from '@om/shared';
import type { MarketProvider } from './provider.ts';
import { fetchJson, WeightLimiter, type FetchOpts } from './http.ts';
import { LazyStream } from './lazy.ts';
import { cnName } from './names.ts';
import { tradeBar } from './tradebar.ts';
import { byQuote, digitsOf, pagesOf } from './tradfi.ts';

const HAVE = new Set<Interval>(['1m', '5m', '15m', '1h', '1d']);
const PAGE = 300;
/** 它标的是挂单那一方，反过来才是主动的 */
const trade = (t: any): Trade => ({ id: String(t.trade_id), time: Date.parse(t.time), price: +t.price, size: +t.size, buy: t.side === 'sell' });

/** Coinbase 的现货，多数用美元计价。它不推送 K 线，正在走的一根用成交拼 */
export class Coinbase implements MarketProvider {
  id = 'coinbase'; readonly late = true;
  missing: readonly Interval[] = ['3m', '30m', '2h', '4h', '8h', '12h', '3d', '1w', '1M'];
  readonly #rest: string; readonly #stream: LazyStream; readonly #now: () => number; readonly #bars = new Set<() => void>();
  // 官方上限是一秒 10 次，短时间可以到 15 次
  readonly #limit = new WeightLimiter(480, 12);

  constructor(rest = 'https://api.exchange.coinbase.com', ws = 'wss://ws-feed.exchange.coinbase.com', now: () => number = clock.now) {
    this.#rest = rest; this.#now = now;
    this.#stream = new LazyStream({
      url: ws,
      encode: (type, topics) => {
        const by = new Map<string, string[]>(), out: string[] = []; for (const t of topics) { const [name, id] = t.split(' '); by.set(name!, [...by.get(name!) ?? [], id!]); }
        for (const [name, ids] of by) for (let i = 0; i < ids.length; i += 100) out.push(JSON.stringify({ type, channels: [{ name, product_ids: ids.slice(i, i + 100) }] })); return out;
      },
      decode: raw => {
        const m = JSON.parse(raw); if (m.type === 'error') console.warn('Coinbase 拒绝了请求', m.message, m.reason ?? '');
        const name = m.type === 'match' || m.type === 'last_match' ? 'matches' : m.type === 'snapshot' || m.type === 'l2update' ? 'level2_batch' : m.type === 'ticker' ? 'ticker' : ''; return name ? { topic: `${name} ${m.product_id}`, data: m } : null;
      },
    });
    this.#stream.onResync(() => this.#bars.forEach(f => f()));
  }

  async #get(path: string, params: Record<string, string> = {}, opts?: FetchOpts): Promise<any> { await this.#limit.acquire(1, opts); const q = new URLSearchParams(params).toString(); return fetchJson(`${this.#rest}/${path}${q && `?${q}`}`, opts?.signal && { signal: opts.signal }); }

  async listInstruments(): Promise<Instrument[]> {
    const order = byQuote('USD');
    return (await this.#get('products') as any[]).filter(s => s.status === 'online' && !s.trading_disabled).sort((a, b) => order(a.quote_currency, b.quote_currency)).map((s): Instrument => ({
      id: `coinbase:${s.id}`, code: `${s.base_currency}/${s.quote_currency}`, name: cnName(s.base_currency, false), kind: 'crypto-spot', underlying: s.base_currency, priceTick: +s.quote_increment, pricePrecision: digitsOf(s.quote_increment), volumePrecision: Math.min(8, digitsOf(s.base_increment)), session: '24x7',
    }));
  }

  earliest() { return Date.UTC(2015, 6, 20); }

  /** 没有成交的时段不给，所以空的一页不代表没上市。终点写到秒，免得拿到几分钟前缓存的 */
  async getCandles(symbol: string, interval: Interval, [from, to]: Range, opts?: FetchOpts): Promise<Candle[]> {
    if (!HAVE.has(interval)) throw new Error(`Coinbase 没有 ${interval} 周期`); const ms = intervalMs(interval), now = this.#now(), pages: Promise<any[]>[] = [], out: Candle[] = [];
    for (const [a, b] of pagesOf(from, to, ms, PAGE, now)) pages.push(this.#get(`products/${symbol}/candles`, { granularity: `${ms / 1000}`, start: `${a / 1000}`, end: `${Math.floor(Math.min(b + ms - 1, to - 1, now) / 1000)}` }, opts));
    for (const rows of await Promise.all(pages)) for (const k of rows) { const time = k[0] * 1000; if (time >= from && time < to) out.push({ time, open: k[3], high: k[2], low: k[1], close: k[4], volume: k[5] }); }
    return out.sort((a, b) => a.time - b.time);
  }
  subscribeCandle(symbol: string, interval: Interval, on: (c: Candle) => void) {
    const ms = intervalMs(interval), b = tradeBar(interval, { /* last_match 是订阅以前的，取来的那根里已经算过了 */ trades: f => this.#stream.subscribe(`matches ${symbol}`, t => { if (t.type === 'match') f([trade(t)]); }), seed: async () => (await this.getCandles(symbol, interval, [Math.floor(this.#now() / ms) * ms - ms, this.#now() + ms])).at(-1) }, on);
    this.#bars.add(b.again); return () => { this.#bars.delete(b.again); b.stop(); };
  }

  /** 它不给成交额，用数量乘现价估 */
  #stats?: { at: number; all: Promise<Record<string, any>> };
  #all() { if (this.#stats && Date.now() - this.#stats.at < 8000) return this.#stats.all; const all = this.#get('products/stats') as Promise<Record<string, any>>, own = this.#stats = { at: Date.now(), all }; all.catch(() => { if (this.#stats === own) this.#stats = undefined; }); return all; }
  #quote(s: any): Quote | undefined { const last = +(s?.last ?? 0); return last > 0 ? { last, prev: +s.open, turnover: +s.volume * last, high: +s.high, low: +s.low } : undefined; }
  async allQuotes() { return Object.entries(await this.#all()).flatMap(([id, s]): [string, Quote][] => { const q = this.#quote(s.stats_24hour); return q ? [[id, q]] : []; }); }
  subscribeQuote(symbol: string, on: (q: Quote) => void) {
    // 冷门品种很久才成交一次，先取一份
    let live = false; void this.#all().then(all => { const q = this.#quote(all[symbol]?.stats_24hour); if (q && !live) on(q); }).catch(e => console.warn('最新价获取失败', symbol, (e as Error).message));
    const stop = this.#stream.subscribe(`ticker ${symbol}`, t => { const q = this.#quote({ last: t.price, open: t.open_24h, volume: t.volume_24h, high: t.high_24h, low: t.low_24h }); if (q) { live = true; on(q); } }); return () => { live = true; stop(); };
  }

  /** 先给完整的，后面只给变了的 */
  subscribeBook(symbol: string, _step: number, on: (b: Book | null) => void) {
    const book = new OrderBook(), topic = `level2_batch ${symbol}`, levels = (x: string[][]): Level[] => x.map(l => [+l[0]!, +l[1]!]); let ready = false;
    const stop = this.#stream.subscribe(topic, m => {
      if (m.type === 'snapshot') { book.reset(levels(m.bids), levels(m.asks)); ready = true; }
      else { if (!ready) return; for (const [side, p, s] of m.changes) book.set(side === 'buy' ? 'bids' : 'asks', +p, +s); }
      if (book.crossed) { ready = false; on(null); this.#stream.refresh(topic); return; } on(book);
    });
    const timer = setInterval(() => { if (!ready) this.#stream.refresh(topic); }, 6000); return () => { clearInterval(timer); stop(); };
  }
  subscribeTrades(symbol: string, on: (t: Trade[]) => void) { return this.#stream.subscribe(`matches ${symbol}`, t => on([trade(t)])); }
  async recentTrades(symbol: string) { return (await this.#get(`products/${symbol}/trades`, { limit: '500' }) as any[]).map(trade).reverse(); }
  async tradesBefore(symbol: string, before?: string, opts?: FetchOpts): Promise<Trade[]> { return (await this.#get(`products/${symbol}/trades`, { limit: '1000', ...(before !== undefined && { after: before }) }, opts) as any[]).map(trade).reverse().filter(t => before === undefined || +t.id < +before); }

  get idle() { return this.#stream.idle; }
  status() { return this.#stream.status; }
  onStatus(f: Parameters<LazyStream['onStatus']>[0]) { this.#stream.onStatus(f); }
  onResync(f: () => void) { this.#stream.onResync(f); }
  start() { /* 有人看才连，见 LazyStream */ }
  stop() { this.#stream.stop(); }
}
