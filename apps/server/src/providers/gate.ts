import { clock } from '../clock.ts';
import { intervalMs, isValidCandle, OrderBook, type Book, type Candle, type Instrument, type InstrumentKind, type Interval, type Level, type Quote, type Range, type Trade } from '@om/shared';
import type { MarketProvider } from './provider.ts';
import { Sizes } from './sizes.ts';
import { fetchJson, WeightLimiter, type FetchOpts } from './http.ts';
import { LazyStream } from './lazy.ts';
import { cnName } from './names.ts';
import { digitsOf, plainCode, tradfiKind } from './tradfi.ts';

const HAVE = new Set<Interval>(['1m', '5m', '15m', '30m', '1h', '4h', '8h', '1d']);
/** 稳定币，和别的平台发的股票代币，不是新的标的 */
const SKIP = new Set('USDC USDEX FUTUON TQQQX QNTX'.split(' '));
const HINT: Record<string, InstrumentKind> = { stocks: 'stock-perp', indices: 'index-perp', commodities: 'commodity-perp', metals: 'commodity-perp', forex: 'fx-perp' };
/** 一次最多 2000 根，只留最近 10000 根 */
const PAGE = 1990, KEPT = 9990, DAY = 864e5, KEEP = 20 * 60_000;
const parse = (k: any): Candle => ({ time: +k.t * 1000, open: +k.o, high: +k.h, low: +k.l, close: +k.c, volume: 0 });

/**
 * Gate 的 USDT 永续合约，只要跟踪股票、指数、商品和外汇的，它们全部都要。
 * 这些品种一天可能只成交几笔，成交价会停在很久以前，所以图和现价都用标记价，它跟着标的走。标记价没有成交量。
 */
export class Gate implements MarketProvider {
  id = 'gate'; readonly late = true;
  missing: readonly Interval[] = ['3m', '2h', '12h', '3d', '1w', '1M'];
  readonly #rest: string; readonly #stream: LazyStream; readonly #now: () => number;
  // 官方上限是 10 秒 200 次
  readonly #limit = new WeightLimiter(720, 60);
  /** 数量按张算，一张是多少 */
  readonly #size = new Sizes('Gate', () => this.listInstruments()); #kept: readonly string[] = [];
  readonly #before = new Map<string, { at: number; price: Promise<number> }>();

  constructor(rest = 'https://api.gateio.ws/api/v4/futures/usdt', ws = 'wss://fx-ws.gateio.ws/v4/ws/usdt', now: () => number = clock.now) {
    this.#rest = rest; this.#now = now; const time = () => Math.floor(Date.now() / 1000);
    this.#stream = new LazyStream({
      url: ws, ping: '{"channel":"futures.ping"}',
      encode: (event, topics) => topics.map(t => { const [channel, contract, more] = t.split(' '); return JSON.stringify({ time: time(), channel: `futures.${channel}`, event, payload: channel === 'candlesticks' ? [more, contract] : channel === 'order_book' ? [contract, '50', '0'] : [contract] }); }),
      decode: raw => {
        const { channel, event, result, error } = JSON.parse(raw), kind = channel?.slice(8);
        if (error) console.warn('Gate 拒绝了请求', error);
        if (event !== 'update' && event !== 'all' || !result) return null;
        const first = Array.isArray(result) ? result[0] : result; if (!first) return null;
        if (kind === 'candlesticks') { const at = first.n.indexOf('_'); return { topic: `candlesticks ${first.n.slice(at + 1)} ${first.n.slice(0, at)}`, data: result }; }
        return { topic: `${kind} ${first.contract}`, data: result };
      },
    });
  }
  keep(symbols: readonly string[]) { this.#kept = symbols; }

  async #get(path: string, params: Record<string, string> = {}, opts?: FetchOpts): Promise<any[]> {
    await this.#limit.acquire(1, opts);
    const data = await fetchJson(`${this.#rest}/${path}?${new URLSearchParams(params)}`, opts?.signal && { signal: opts.signal }); if (!Array.isArray(data)) throw new Error(`Gate 返回错误：${data?.message ?? data?.label ?? '格式不对'}`);
    return data;
  }

  async listInstruments(): Promise<Instrument[]> {
    return (await this.#get('contracts')).filter(s => HINT[s.contract_type] && !SKIP.has(s.name.replace(/_USDT$/, '')) && !s.in_delisting && (s.status ?? 'trading') === 'trading' && +s.mark_price > 0).map((s): Instrument => {
      const code = plainCode(s.name.replace(/_USDT$/, '')), step = +s.mark_price_round || +s.order_price_round; this.#size.set(s.name, +s.quanto_multiplier);
      return { id: `gate:${s.name}`, code, name: cnName(code, true), kind: tradfiKind(code, HINT[s.contract_type]), underlying: code, priceTick: step, pricePrecision: digitsOf(step), volumePrecision: digitsOf(+s.quanto_multiplier || 1), session: '24x7', marked: true };
    });
  }

  earliest(interval: Interval, now: number) { return Math.max(Date.UTC(2025, 0, 1), now - KEPT * intervalMs(interval)); }

  async getCandles(symbol: string, interval: Interval, [from, to]: Range, opts?: FetchOpts): Promise<Candle[]> {
    if (!HAVE.has(interval)) throw new Error(`Gate 没有 ${interval} 周期`); const ms = intervalMs(interval), out = new Map<number, Candle>(), first = Math.max(from, this.#now() - KEPT * ms), end = Math.min(to, this.#now() + ms);
    for (let hi = end; hi > first; hi -= PAGE * ms) {
      const rows = await this.#get('candlesticks', { contract: `mark_${symbol}`, interval, from: `${Math.ceil(Math.max(first, hi - PAGE * ms) / 1000)}`, to: `${Math.floor(hi / 1000)}` }, opts); if (!rows.length) break;
      for (const c of rows.map(parse)) if (c.time >= from && c.time < to) out.set(c.time, c);
    }
    return [...out.values()].sort((a, b) => a.time - b.time);
  }
  subscribeCandle(symbol: string, interval: Interval, on: (c: Candle) => void) { return this.#stream.subscribe(`candlesticks mark_${symbol} ${interval}`, (rows: any[]) => { for (const c of rows.map(parse)) if (isValidCandle(c)) on(c); }); }

  /** 24 小时前的标记价。它自己给的涨跌是按成交价算的，对不上 */
  #prev(symbol: string): Promise<number> {
    const had = this.#before.get(symbol), now = this.#now(); if (had && now - had.at < KEEP) return had.price;
    const at = Math.floor((now - DAY) / 1000), price = this.#get('candlesticks', { contract: `mark_${symbol}`, interval: '5m', from: `${at - 900}`, to: `${at}` }).then(r => r.length ? +r.at(-1).c : NaN);
    this.#before.set(symbol, { at: now, price }); price.catch(() => { if (this.#before.get(symbol)?.price === price) this.#before.delete(symbol); }); return price;
  }
  async #quote(t: any) { return this.#read(t, await this.#prev(t.contract).catch(() => NaN)); }
  #read(t: any, prev: number): Quote | undefined {
    const last = +(t?.mark_price ?? 0); if (!(last > 0)) return; const size = this.#size.get(t.contract);
    return { last, prev, turnover: +t.volume_24h_quote, mark: last, oracle: +t.index_price, funding: +t.funding_rate, ...(size !== undefined && { openInterest: +t.total_size * size }) };
  }
  /** 几百个品种的 24 小时前价格要一个一个取。在后台慢慢取，一次只排几个，不耽误开图；取到以前涨跌是空的 */
  readonly #known = new Map<string, { at: number; price: number }>(); #filling = false;
  async #fill(names: string[]) {
    if (this.#filling) return; this.#filling = true; const queue = names.filter(n => { const had = this.#before.get(n); return !had || this.#now() - had.at >= KEEP; });
    await Promise.all(Array.from({ length: 4 }, async () => { for (let n = queue.shift(); n && !this.#over; n = queue.shift()) { const name = n; await this.#prev(name).then(price => this.#known.set(name, { at: this.#before.get(name)?.at ?? this.#now(), price }), () => {}); } })); this.#filling = false;
  }
  #over = false;
  async allQuotes() {
    await this.#size.some(); const want = new Set(this.#kept), rows = (await this.#get('tickers')).filter(t => want.has(t.contract));
    void this.#fill(rows.map(t => t.contract)); return rows.flatMap((t): [string, Quote][] => { /* 放久了的不能再用，宁可先空着 */ const k = this.#known.get(t.contract), q = this.#read(t, k && this.#now() - k.at < KEEP + 5 * 60_000 ? k.price : NaN); return q ? [[t.contract, q]] : []; });
  }
  subscribeQuote(symbol: string, on: (q: Quote) => void) {
    let live = true, turn = 0; const give = (rows: any[]) => { const mine = ++turn; void this.#quote(rows[0]).then(q => { if (live && q && mine === turn) on(q); }); };
    // 没有变化时很久才推一次，先取一份
    void this.#size.some().then(() => this.#get('tickers', { contract: symbol })).then(rows => { if (!turn) give(rows); }).catch(e => console.warn('最新价获取失败', symbol, e.message));
    const stop = this.#stream.subscribe(`tickers ${symbol}`, give); return () => { live = false; stop(); };
  }

  /** 每次给完整的前 50 档 */
  subscribeBook(symbol: string, _step: number, on: (b: Book | null) => void) {
    return this.#size.when(symbol, size => {
      const book = new OrderBook(), levels = (x: any[]): Level[] => x.map(l => [+l.p, +l.s * size]);
      return this.#stream.subscribe(`order_book ${symbol}`, d => { book.reset(levels(d.bids ?? []), levels(d.asks ?? [])); on(book); });
    });
  }
  /** 数量是正的为主动买入 */
  #trades(size: number, rows: any[]): Trade[] { return rows.map(t => ({ id: String(t.id), time: t.create_time_ms > 1e11 ? Math.floor(t.create_time_ms) : Math.floor(t.create_time * 1000), price: +t.price, size: Math.abs(+t.size) * size, buy: +t.size > 0 })).sort((a, b) => a.time - b.time || +a.id - +b.id); }
  subscribeTrades(symbol: string, on: (t: Trade[]) => void) { return this.#size.when(symbol, size => this.#stream.subscribe(`trades ${symbol}`, (rows: any[]) => on(this.#trades(size, rows)))); }
  async recentTrades(symbol: string) { return this.#trades(await this.#size.need(symbol), await this.#get('trades', { contract: symbol, limit: '100' })); }

  get idle() { return this.#stream.idle; }
  status() { return this.#stream.status; }
  onStatus(f: Parameters<LazyStream['onStatus']>[0]) { this.#stream.onStatus(f); }
  onResync(f: () => void) { this.#stream.onResync(f); }
  start() { /* 有人看才连，见 LazyStream */ }
  stop() { this.#over = true; this.#stream.stop(); }
}
