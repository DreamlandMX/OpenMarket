import { clock } from '../clock.ts';
import { aggregate, intervalMs, OrderBook, type Book, type Candle, type Instrument, type Interval, type Quote, type Range, type Trade } from '@om/shared';
import type { MarketProvider } from './provider.ts';
import { fetchJson, WeightLimiter, type FetchOpts } from './http.ts';
import { LazyStream } from './lazy.ts';
import { tradeBar } from './tradebar.ts';
import { cnName } from './names.ts';

const SIZE: Partial<Record<Interval, string>> = { '1m': '1m', '5m': '5m', '15m': '15m', '30m': '30m', '1h': '1hr', '1d': '1day' };
/** 每个周期它给多少根，少算一点 */
const KEPT: Partial<Record<Interval, number>> = { '1m': 1400, '5m': 1950, '15m': 1300, '30m': 1400, '1h': 1400, '1d': 360 };
/** 价格大概多大，留几位小数。一个一个去问小数位要几百次 */
const digits = (p: number) => p >= 1000 ? 2 : p >= 1 ? p >= 100 ? 2 : 4 : Math.min(10, 4 - Math.floor(Math.log10(p)));
const bar = (k: number[]): Candle => ({ time: k[0]!, open: k[1]!, high: k[2]!, low: k[3]!, close: k[4]!, volume: k[5]! });

/** Gemini 的现货，只要美元计价的 */
export class Gemini implements MarketProvider {
  id = 'gemini'; readonly late = true; missing: readonly Interval[] = ['3m', '2h', '4h', '8h', '12h', '3d', '1w', '1M'];
  readonly #rest: string; readonly #stream: LazyStream; readonly #limit = new WeightLimiter(100, 10); readonly #bars = new Set<() => void>();
  constructor(rest = 'https://api.gemini.com', ws = 'wss://api.gemini.com/v2/marketdata') {
    this.#rest = rest; this.#stream = new LazyStream({
      url: ws, encode: (type, topics) => topics.map(t => { const [name, symbol] = t.split(' '); return JSON.stringify({ type, subscriptions: [{ name, symbols: [symbol] }] }); }),
      decode: raw => { const m = JSON.parse(raw), t: string = m.type ?? ''; return t === 'l2_updates' || t === 'trade' ? { topic: `l2 ${m.symbol}`, data: m } : null; },
    });
    this.#stream.onResync(() => this.#bars.forEach(f => f()));
  }
  async #get(path: string, opts?: FetchOpts): Promise<any> { await this.#limit.acquire(1, opts); return fetchJson(`${this.#rest}${path}`, opts?.signal && { signal: opts.signal }); }
  async listInstruments(): Promise<Instrument[]> {
    // BTCGUSD 是用 GUSD 计价的，PAXGUSD 是 PAXG 用美元计价的：去掉 G 以后还有同名的美元对，才算前一种
    const all = await this.#get('/v1/pricefeed') as { pair: string; price: string }[], pairs = new Set(all.map(s => s.pair)), odd = (p: string) => /(RL|G)USD$/.test(p) && pairs.has(p.replace(/(RL|G)USD$/, 'USD'));
    return all.filter(s => /^[A-Z0-9]{2,12}USD$/.test(s.pair) && !odd(s.pair) && +s.price > 0).map((s): Instrument => { const a = s.pair.slice(0, -3), n = digits(+s.price); return { id: `gemini:${s.pair}`, code: `${a}/USD`, name: cnName(a, false), kind: 'crypto-spot', underlying: a, priceTick: 10 ** -n, pricePrecision: n, volumePrecision: 6, session: '24x7' }; });
  }
  earliest(interval: Interval, now: number) { return Math.floor(now / intervalMs(interval) - (KEPT[interval] ?? 300)) * intervalMs(interval); }
  async getCandles(symbol: string, interval: Interval, [from, to]: Range, opts?: FetchOpts): Promise<Candle[]> { if (!SIZE[interval]) throw new Error(`Gemini 没有 ${interval} 周期`); const ms = intervalMs(interval), start = Math.floor(clock.now() / ms) * ms, load = async (i: Interval) => (await this.#get(`/v2/candles/${symbol.toLowerCase()}/${SIZE[i]}`, opts) as number[][]).map(bar).sort((a, b) => a.time - b.time), last = to > start && interval !== '1m';
    /* 它只给走完的，正在走的那根用一分钟的拼 */ const [all, now] = await Promise.all([load(interval), last ? load('1m') : []]); return [...all.filter(c => c.time < start || !now.length), ...aggregate(now.filter(c => c.time >= start), interval)].filter(c => c.time >= from && c.time < to); }
  subscribeCandle(symbol: string, interval: Interval, on: (c: Candle) => void) { const ms = intervalMs(interval), b = tradeBar(interval, { trades: f => this.subscribeTrades(symbol, f), seed: async () => (await this.getCandles(symbol, interval, [Math.floor(clock.now() / ms) * ms - ms, clock.now() + ms])).at(-1) }, on); this.#bars.add(b.again); return () => { this.#bars.delete(b.again); b.stop(); }; }
  async allQuotes() { return (await this.#get('/v1/pricefeed') as { pair: string; price: string; percentChange24h: string }[]).flatMap((t): [string, Quote][] => +t.price > 0 ? [[t.pair, { last: +t.price, prev: +t.price / (1 + +t.percentChange24h), turnover: NaN }]] : []); }
  /** 先取一份，之后跟着成交走，一分钟再对一次 */
  subscribeQuote(symbol: string, on: (q: Quote) => void) {
    let q: Quote | undefined, over = false; const load = () => Promise.all([this.#get(`/v2/ticker/${symbol.toLowerCase()}`), this.#get(`/v1/pubticker/${symbol.toLowerCase()}`)]).then(([t, p]) => { const last = +t.close; if (over || !(last > 0)) return; q = { last, prev: +t.open, high: +t.high, low: +t.low, turnover: +(p.volume?.USD ?? NaN) }; on(q); }, e => console.warn('最新价获取失败', symbol, (e as Error).message));
    void load(); const timer = setInterval(() => void load(), 60_000), stop = this.#stream.subscribe(`l2 ${symbol}`, m => { const t = m.type === 'trade' ? m : undefined; if (!t || !q) return; const last = +t.price; on(q = { ...q, last, high: Math.max(q.high!, last), low: Math.min(q.low!, last) }); }); return () => { over = true; clearInterval(timer); stop(); };
  }
  subscribeBook(symbol: string, _step: number, on: (b: Book | null) => void) {
    const book = new OrderBook(), topic = `l2 ${symbol}`; let ready = false;
    const stop = this.#stream.subscribe(topic, m => { if (m.type !== 'l2_updates') return; /* 完整的那份带着最近成交 */ if (m.trades) { book.reset([], []); ready = true; } if (!ready) return; for (const [side, p, n] of m.changes as string[][]) book.set(side === 'buy' ? 'bids' : 'asks', +p!, +n!); if (book.crossed) { ready = false; on(null); this.#stream.refresh(topic); return; } on(book); });
    // 报价和成交早就订着同一个主题时，完整的那份不会再来，要重新订一次
    const timer = setInterval(() => { if (!ready) this.#stream.refresh(topic); }, 4000); return () => { clearInterval(timer); stop(); };
  }
  #trade(t: any): Trade { return { id: String(t.event_id ?? t.tid), time: +(t.timestamp ?? t.timestampms), price: +t.price, size: +(t.quantity ?? t.amount), buy: (t.side ?? t.type) === 'buy' }; }
  subscribeTrades(symbol: string, on: (t: Trade[]) => void) { return this.#stream.subscribe(`l2 ${symbol}`, m => { if (m.type === 'trade') on([this.#trade(m)]); }); }
  async recentTrades(symbol: string): Promise<Trade[]> { return (await this.#get(`/v1/trades/${symbol.toLowerCase()}?limit_trades=200`) as any[]).map(t => ({ ...this.#trade(t), time: +t.timestampms })).reverse(); }
  get idle() { return this.#stream.idle; }
  status() { return this.#stream.status; }
  onStatus(f: Parameters<LazyStream['onStatus']>[0]) { this.#stream.onStatus(f); }
  onResync(f: () => void) { this.#stream.onResync(f); }
  start() { /* 有人看才连，见 LazyStream */ }
  stop() { this.#stream.stop(); }
}
