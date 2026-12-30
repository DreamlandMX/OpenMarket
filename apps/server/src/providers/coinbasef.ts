import { intervalMs, OrderBook, type Book, type Candle, type Instrument, type InstrumentKind, type Interval, type Quote, type Range, type Trade } from '@om/shared';
import type { MarketProvider } from './provider.ts';
import { fetchJson, WeightLimiter, type FetchOpts } from './http.ts';
import { LazyStream } from './lazy.ts';
import { cnName } from './names.ts';
import { tradeBar } from './tradebar.ts';
import { digitsOf, pagesOf, plainCode, tradfiKind } from './tradfi.ts';

const BAR: Partial<Record<Interval, string>> = { '1m': 'ONE_MINUTE', '5m': 'FIVE_MINUTE', '15m': 'FIFTEEN_MINUTE', '30m': 'THIRTY_MINUTE', '1h': 'ONE_HOUR', '2h': 'TWO_HOUR', '4h': 'FOUR_HOUR', '1d': 'ONE_DAY' };
const PAGE = 300, HINT: Record<string, InstrumentKind> = { STOCKS: 'stock-perp', INDICES: 'index-perp', METALS: 'commodity-perp', ENERGY: 'commodity-perp' };
/** 这两种报的是一千个的价格 */
const THOUSAND = new Set(['SHIB', 'PEPE']);

/**
 * Coinbase 在美国的合约。写着 2030 年或 2089 年到期，按小时收资金费，当永续用；真的会到期的那些不要。
 * 它的接口不让网页读，手机网页版没有这一家。不推送 K 线，正在走的一根用成交拼。
 */
export class CoinbaseFutures implements MarketProvider {
  id = 'coinbasef'; readonly late = true;
  missing: readonly Interval[] = ['3m', '8h', '12h', '3d', '1w', '1M'];
  readonly #rest: string; readonly #stream: LazyStream; readonly #now: () => number; readonly #bars = new Set<() => void>();
  // 官方上限是一秒 10 次
  readonly #limit = new WeightLimiter(400, 8);
  /** 数量按张算，一张是多少 */
  readonly #size = new Map<string, number>(); readonly #since = new Map<string, number>();

  constructor(rest = 'https://api.coinbase.com/api/v3/brokerage/market', ws = 'wss://advanced-trade-ws.coinbase.com', now: () => number = Date.now) {
    this.#rest = rest; this.#now = now;
    this.#stream = new LazyStream({
      url: ws,
      encode: (type, topics) => {
        const by = new Map<string, string[]>(), out: string[] = []; for (const t of topics) { const [channel, id] = t.split(' '); by.set(channel!, [...by.get(channel!) ?? [], id!]); }
        for (const [channel, ids] of by) for (let i = 0; i < ids.length; i += 50) out.push(JSON.stringify({ type, channel, product_ids: ids.slice(i, i + 50) })); return out;
      },
      decode: raw => {
        const m = JSON.parse(raw); if (m.type === 'error') console.warn('Coinbase 合约拒绝了请求', m.message);
        // 一条里可能有好几个品种
        const out = new Map<string, any[]>(), put = (topic: string, v: any) => { out.set(topic, [...out.get(topic) ?? [], v]); };
        for (const e of m.events ?? []) {
          if (m.channel === 'l2_data') put(`level2 ${e.product_id}`, e);
          else if (m.channel === 'ticker') for (const t of e.tickers ?? []) put(`ticker ${t.product_id}`, t);
          // 刚订阅时先给一批以前的，正在走的 K 线里已经算过了
          else if (m.channel === 'market_trades' && e.type !== 'snapshot') for (const t of e.trades ?? []) put(`market_trades ${t.product_id}`, t);
        }
        return [...out].map(([topic, data]) => ({ topic, data }));
      },
    });
    this.#stream.onResync(() => this.#bars.forEach(f => f()));
  }

  async #get(path: string, params: Record<string, string>, opts?: FetchOpts): Promise<any> { await this.#limit.acquire(1, opts); return fetchJson(`${this.#rest}/${path}?${new URLSearchParams(params)}`, opts?.signal && { signal: opts.signal }); }
  /** 全部合约连行情一起给。几个地方同时要时只取一次 */
  #list?: { at: number; all: Promise<any[]> };
  #all(): Promise<any[]> {
    if (this.#list && Date.now() - this.#list.at < 8000) return this.#list.all;
    const all = this.#get('products', { product_type: 'FUTURE', limit: '1000' }).then(r => { if (!Array.isArray(r?.products)) throw new Error('Coinbase 合约返回的格式不对'); const rows = r.products.filter((p: any) => p.future_product_details?.funding_rate); for (const p of rows) this.#size.set(p.product_id, +p.future_product_details.contract_size || 1); return rows as any[]; });
    const own = this.#list = { at: Date.now(), all }; all.catch(() => { if (this.#list === own) this.#list = undefined; }); return all;
  }
  async #ready(symbol: string) { if (!this.#size.has(symbol)) await this.#all(); }

  async listInstruments(): Promise<Instrument[]> {
    return (await this.#all()).filter(p => !p.is_disabled && !p.view_only && +p.price > 0).map((p): Instrument => {
      const d = p.future_product_details, type = d.futures_asset_type?.replace('FUTURES_ASSET_TYPE_', ''), hint = HINT[type], root = d.contract_root_unit.replace(/^CDE/, '').replace(/\W/g, ''), code = hint ? plainCode(root) : THOUSAND.has(root) ? `k${root}` : root;
      const size = +d.contract_size || 1, born = Date.parse(p.new_at); if (born > 0) this.#since.set(p.product_id, born);
      // 它自己编的指数没有大家熟悉的代码，用它给的名字
      const name = cnName(code, !!hint), kind = hint ? tradfiKind(code, hint) : 'crypto-perp';
      return { id: `coinbasef:${p.product_id}`, code, name: name === code && kind === 'index-perp' ? d.display_name || code : name, kind, underlying: code, priceTick: +p.price_increment, pricePrecision: digitsOf(p.price_increment), volumePrecision: digitsOf(size), session: '24x7' };
    });
  }

  earliest(_i: Interval, _now: number, symbol: string) { return Math.floor((this.#since.get(symbol) ?? Date.UTC(2025, 6, 18)) / 864e5) * 864e5; }

  /** 没有成交的时段不给。终点写到秒，免得拿到缓存的 */
  async getCandles(symbol: string, interval: Interval, [from, to]: Range, opts?: FetchOpts): Promise<Candle[]> {
    const granularity = BAR[interval], ms = intervalMs(interval), now = this.#now(), pages: Promise<any>[] = [], out: Candle[] = []; if (!granularity) throw new Error(`Coinbase 合约没有 ${interval} 周期`); await this.#ready(symbol); const size = this.#size.get(symbol) ?? 1;
    for (const [a, b] of pagesOf(from, to, ms, PAGE, now)) pages.push(this.#get(`products/${symbol}/candles`, { granularity, start: `${a / 1000}`, end: `${Math.floor(Math.min(b + ms - 1, to - 1, now) / 1000)}`, limit: '350' }, opts));
    for (const { candles } of await Promise.all(pages)) for (const k of candles ?? []) { const time = +k.start * 1000; if (time >= from && time < to) out.push({ time, open: +k.open, high: +k.high, low: +k.low, close: +k.close, volume: Number((+k.volume * size).toPrecision(12)) }); }
    return out.sort((a, b) => a.time - b.time);
  }
  subscribeCandle(symbol: string, interval: Interval, on: (c: Candle) => void) {
    const ms = intervalMs(interval), b = tradeBar(interval, { trades: f => this.subscribeTrades(symbol, f), seed: async () => (await this.getCandles(symbol, interval, [Math.floor(this.#now() / ms) * ms - ms, this.#now() + ms])).at(-1) }, on);
    this.#bars.add(b.again); return () => { this.#bars.delete(b.again); b.stop(); };
  }

  #quote(symbol: string, price: string, change: string, volume: string, high: string, low: string): Quote | undefined { const last = +price; return last > 0 ? { last, prev: Number((last / (1 + +change / 100)).toPrecision(9)), turnover: +volume * (this.#size.get(symbol) ?? 1) * last, high: +high, low: +low } : undefined; }
  /** 资金费率是每小时的 */
  #more(p: any): Partial<Quote> { const d = p.future_product_details; return { funding: +d.funding_rate, fundingHours: 1, ...(+d.index_price > 0 && { oracle: +d.index_price }), openInterest: +d.open_interest * (this.#size.get(p.product_id) ?? 1) }; }
  #whole(p: any) { const q = this.#quote(p.product_id, p.price, p.price_percentage_change_24h, p.volume_24h, p.high_24h, p.low_24h); return q && { ...q, ...this.#more(p) }; }
  async allQuotes() { return (await this.#all()).flatMap((p): [string, Quote][] => { const q = this.#whole(p); return q ? [[p.product_id, q]] : []; }); }
  /** 价格是推送的；资金费率、指数和持仓只能隔一会儿取一次 */
  subscribeQuote(symbol: string, on: (q: Quote) => void) {
    let last: Quote | undefined, more: Partial<Quote> = {}, live = false, over = false; const give = () => { if (last && !over) on({ ...last, ...more }); };
    const load = () => void this.#all().then(all => { const p = all.find(x => x.product_id === symbol); if (!p) return; more = this.#more(p); if (!live) last = this.#whole(p); give(); }).catch(e => { if (!live) console.warn('最新价获取失败', symbol, (e as Error).message); });
    load(); const timer = setInterval(load, 60_000), stop = this.#stream.subscribe(`ticker ${symbol}`, (rows: any[]) => { const t = rows.at(-1), q = this.#quote(symbol, t.price, t.price_percent_chg_24_h, t.volume_24_h, t.high_24_h, t.low_24_h); if (q && this.#size.has(symbol)) { live = true; last = q; give(); } });
    return () => { over = true; clearInterval(timer); stop(); };
  }

  subscribeBook(symbol: string, _step: number, on: (b: Book | null) => void) {
    const book = new OrderBook(), topic = `level2 ${symbol}`; let ready = false, stop = () => {}, over = false;
    void this.#ready(symbol).catch(e => console.warn('Coinbase 合约大小没有取到', symbol, (e as Error).message)).then(() => {
      if (over) return; const size = this.#size.get(symbol) ?? 1;
      stop = this.#stream.subscribe(topic, (events: any[]) => {
        for (const e of events) {
          if (e.type === 'snapshot') { book.reset([], []); ready = true; } else if (!ready) continue;
          for (const u of e.updates) book.set(u.side === 'bid' ? 'bids' : 'asks', +u.price_level, Number((+u.new_quantity * size).toPrecision(12)));
        }
        if (!ready) return; if (book.crossed) { ready = false; on(null); this.#stream.refresh(topic); return; } on(book);
      });
    });
    const timer = setInterval(() => { if (!ready) this.#stream.refresh(topic); }, 6000); return () => { over = true; clearInterval(timer); stop(); };
  }
  /** 它标的是挂单那一方，反过来才是主动的。推送里新的在前 */
  #trades(symbol: string, rows: any[]): Trade[] { const size = this.#size.get(symbol) ?? 1; return rows.map((t): Trade => ({ id: String(t.trade_id), time: Date.parse(t.time), price: +t.price, size: Number((+t.size * size).toPrecision(12)), buy: t.side === 'SELL' })).sort((a, b) => a.time - b.time || +a.id - +b.id); }
  subscribeTrades(symbol: string, on: (t: Trade[]) => void) { return this.#stream.subscribe(`market_trades ${symbol}`, (rows: any[]) => { if (this.#size.has(symbol)) on(this.#trades(symbol, rows)); }); }
  async recentTrades(symbol: string) { await this.#ready(symbol); return this.#trades(symbol, (await this.#get(`products/${symbol}/ticker`, { limit: '100' })).trades ?? []); }

  get idle() { return this.#stream.idle; }
  status() { return this.#stream.status; }
  onStatus(f: Parameters<LazyStream['onStatus']>[0]) { this.#stream.onStatus(f); }
  onResync(f: () => void) { this.#stream.onResync(f); }
  start() { /* 有人看才连，见 LazyStream */ }
  stop() { this.#stream.stop(); }
}
