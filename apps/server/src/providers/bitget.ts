import { clock } from '../clock.ts';
import { floorTime, intervalMs, isValidCandle, perEight, type Point, type PointPage, type Candle, type Instrument, type InstrumentKind, type Interval, type Quote, type Range, type Trade, OrderBook, type Book, type Level } from '@om/shared';
import type { MarketProvider } from './provider.ts';
import { fetchJson, WeightLimiter, type FetchOpts } from './http.ts';
import { Stream } from './stream.ts';
import { cnName } from './names.ts';

const DAY = 864e5, PRODUCT = 'USDT-FUTURES';
// 带 utc 的才按 UTC 零点对齐，不带的按新加坡时间
const GRANULARITY: Partial<Record<Interval, string>> = { '1m': '1m', '3m': '3m', '5m': '5m', '15m': '15m', '30m': '30m', '1h': '1H', '2h': '2H', '4h': '4H', '12h': '12Hutc', '1d': '1Dutc' };
const COMMODITY = new Set('XAU XAG XPT XPD PAXG XAUT COPPER CL BZ NATGAS H100 B200'.split(' '));
const INDEX = new Set('NDX100 SP500 KR200 HSI JP225 DXY'.split(' '));
const FX = new Set('EURUSD USDJPY GBPUSD USDBRL'.split(' '));
const kindOf = (code: string): InstrumentKind => COMMODITY.has(code) ? 'commodity-perp' : INDEX.has(code) ? 'index-perp' : FX.has(code) ? 'fx-perp' : 'stock-perp';

/** candles 接口每次能给 1000 根，但超过约 30 天就会悄悄少给，所以只用来取最近 25 天 */
const RECENT = 25 * DAY, RECENT_BARS = 990;
/** history-candles 接口每次 200 根，时间跨度不能超过 90 天，而且不含当前这根 */
const OLD_BARS = 200, MAX_SPAN = 90 * DAY;

const parse = (k: any): Candle => ({ time: +k[0], open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] });

/** Bitget 给的是从新到旧 */
const trades = (rows: any[]): Trade[] => rows.map(t => ({ id: t.tradeId, time: +t.ts, price: +t.price, size: +t.size, buy: /^buy$/i.test(t.side) })).reverse();

/** Bitget 的 USDT 永续合约：加密货币，还有跟踪美股、指数、商品和外汇的 */
export class Bitget implements MarketProvider {
  id = 'bitget';
  missing: readonly Interval[] = ['8h', '3d', '1w', '1M'];
  readonly #rest: string; readonly #stream: Stream; readonly #now: () => number;
  // 官方上限是每秒 20 次
  readonly #limit = new WeightLimiter(540, 10);
  readonly #fundingHours = new Map<string, number>();
  /** 跟踪股票、指数、商品和外汇的，2025 年才有 */
  readonly #late = new Set<string>();

  constructor(rest = 'https://api.bitget.com/api/v2/mix/market', ws = 'wss://ws.bitget.com/v2/ws/public', now: () => number = clock.now) {
    this.#rest = rest; this.#now = now;
    this.#stream = new Stream({
      url: ws, ping: 'ping',
      encode: (op, topics) => {
        const args = topics.map(t => { const [channel, instId] = t.split(' '); return { instType: PRODUCT, channel, instId }; }), out: string[] = [];
        // 一条消息不能超过 4096 字节
        for (let i = 0; i < args.length; i += 40) out.push(JSON.stringify({ op, args: args.slice(i, i + 40) }));
        return out;
      },
      decode: raw => {
        if (raw === 'pong') return null;
        const m = JSON.parse(raw);
        if (m.event === 'error') console.warn('Bitget 拒绝了请求', m);
        return m.data ? { topic: `${m.arg.channel} ${m.arg.instId}`, data: m.arg.channel === 'books' ? { ...m.data[0], whole: m.action === 'snapshot' } : m.data } : null;
      },
    });
  }

  async #get(path: string, params: Record<string, string>, opts?: FetchOpts): Promise<any[]> {
    await this.#limit.acquire(1, opts);
    const { code, msg, data } = await fetchJson(`${this.#rest}/${path}?${new URLSearchParams({ productType: PRODUCT, ...params })}`, opts?.signal && { signal: opts.signal });
    if (code !== '00000' || !Array.isArray(data)) throw new Error(`Bitget 返回错误：${msg ?? code}`);
    return data;
  }

  async listInstruments(): Promise<Instrument[]> {
    const rows = (await this.#get('contracts', {})).filter(s => s.symbolStatus === 'normal');
    return rows.map((s): Instrument => {
      this.#fundingHours.set(s.symbol, +s.fundInterval);
      // 和加密货币重名的股票带 STOCK 后缀，例如 STXSTOCK
      const real = s.isRwa === 'YES', code = real ? s.baseCoin.replace(/(?<=.)STOCK$/, '') : s.baseCoin, precision = +s.pricePlace; if (real) this.#late.add(s.symbol);
      return {
        id: `bitget:${s.symbol}`, code, name: cnName(code, real), kind: real ? kindOf(code) : 'crypto-perp', underlying: code,
        priceTick: +s.priceEndStep * 10 ** -precision, pricePrecision: precision, volumePrecision: +s.volumePlace, session: '24x7',
      };
    });
  }

  /** 只给最近大约 90 天，最多三页，一次取完 */
  async funding(symbol: string, to?: number, opts?: FetchOpts): Promise<PointPage> {
    if (to !== undefined) return { points: [], hasMore: false }; const all = new Map<number, number>();
    for (let page = 1; page <= 5; page++) { const rows = await this.#get('history-fund-rate', { symbol, pageSize: '100', pageNo: String(page) }, opts); for (const r of rows) if (+r.fundingTime > 0 && Number.isFinite(+r.fundingRate)) all.set(+r.fundingTime, +r.fundingRate); if (rows.length < 100) break; }
    return { points: perEight([...all].sort((a, b) => a[0] - b[0]) as Point[]), hasMore: false };
  }

  earliest(_interval: Interval, _now: number, symbol: string) { return this.#late.has(symbol) ? Date.UTC(2025, 0, 1) : Date.UTC(2019, 6, 1); }

  async getCandles(symbol: string, interval: Interval, [from, to]: Range, opts?: FetchOpts): Promise<Candle[]> {
    const granularity = GRANULARITY[interval], ms = intervalMs(interval);
    if (!granularity) throw new Error(`Bitget 没有 ${interval} 周期`);
    const up = (t: number) => { const f = floorTime(interval, t); return f < t ? f + ms : f; };
    const start = up(from), end = up(to), split = Math.max(start, Math.min(end, floorTime(interval, this.#now() - RECENT)));
    const ask = async (path: string, params: Record<string, string>) => (await this.#get(path, { symbol, granularity, ...params }, opts)).map(parse);
    const cut = (a: number, b: number, bars: number) => {
      const step = Math.min(bars, Math.floor(MAX_SPAN / ms) - 1) * ms, out: Range[] = [];
      for (let hi = b; hi > a; hi -= step) out.push([Math.max(a, hi - step), hi]);
      return out;
    };

    // 这个接口不含开头、含结尾，所以往前多要一根
    const recent = Promise.all(cut(split, end, RECENT_BARS).map(([a, b]) => ask('candles', { startTime: `${a - ms}`, endTime: `${b}`, limit: '1000' })));
    const older = (async () => {
      const [first, ...rest] = cut(start, split, OLD_BARS);
      if (!first) return [];
      // 不给起点时返回 90 天内最近的 200 根。一根都没有，说明还没上市，不用再往前找。
      const newest = await ask('history-candles', { endTime: `${first[1]}`, limit: `${OLD_BARS}` });
      if (!newest.length) return [];
      return [newest, ...await Promise.all(rest.map(([a, b]) => ask('history-candles', { startTime: `${a}`, endTime: `${b}`, limit: `${OLD_BARS}` })))];
    })();
    // 两段一起等：分开等的话，后一段先失败时没人接住，整个服务会退出
    const [old, late] = await Promise.all([older, recent]), all = new Map([...old, ...late].flat().map(c => [c.time, c]));
    return [...all.values()].filter(c => c.time >= from && c.time < to).sort((a, b) => a.time - b.time);
  }

  subscribeCandle(symbol: string, interval: Interval, on: (c: Candle) => void) {
    return this.#stream.subscribe(`candle${GRANULARITY[interval]} ${symbol}`, (rows: any[]) => { for (const c of rows.map(parse)) if (isValidCandle(c)) on(c); });
  }

  #quote(symbol: string, t: any): Quote | undefined {
    const last = +(t?.lastPr ?? 0), hours = this.#fundingHours.get(symbol); return last > 0 ? {
      last, prev: +t.open24h, turnover: +t.quoteVolume, high: +t.high24h, low: +t.low24h,
      mark: +t.markPrice, oracle: +t.indexPrice, funding: +t.fundingRate, ...(hours !== undefined && { fundingHours: hours }), openInterest: +t.holdingAmount,
    } : undefined;
  }
  async allQuotes() { return (await this.#get('tickers', {})).flatMap((t): [string, Quote][] => { const q = this.#quote(t.symbol, t); return q ? [[t.symbol, q]] : []; }); }
  subscribeQuote(symbol: string, on: (q: Quote) => void) { return this.#stream.subscribe(`ticker ${symbol}`, ([t]) => { const q = this.#quote(symbol, t); if (q) on(q); }); }

  subscribeBook(symbol: string, _step: number, on: (b: Book | null) => void) {
    const book = new OrderBook(), topic = `books ${symbol}`, levels = (x: string[][]): Level[] => x.map(l => [+l[0]!, +l[1]!]);
    let seq: number | undefined;
    const stop = this.#stream.subscribe(topic, d => {
      if (d.whole) book.reset(levels(d.bids), levels(d.asks));
      else {
        if (seq === undefined) return;
        if (d.pseq === seq) for (const side of ['bids', 'asks'] as const) for (const [p, s] of levels(d[side])) book.set(side, p, s);
      }
      if ((!d.whole && d.pseq !== seq) || book.crossed) { seq = undefined; on(null); this.#stream.refresh(topic); return; }
      seq = d.seq; on(book);
    });
    // 重新订阅的回应也可能丢
    const timer = setInterval(() => { if (seq === undefined) this.#stream.refresh(topic); }, 4000);
    return () => { clearInterval(timer); stop(); };
  }
  subscribeTrades(symbol: string, on: (t: Trade[]) => void) { return this.#stream.subscribe(`trade ${symbol}`, (rows: any[]) => on(trades(rows))); }
  async recentTrades(symbol: string) { return trades(await this.#get('fills', { symbol, limit: '100' })); }

  async tradesBefore(symbol: string, before?: string, opts?: FetchOpts) { return trades(await this.#get('fills-history', { symbol, limit: '1000', ...(before !== undefined && { idLessThan: before }) }, opts)); }

  status() { return this.#stream.status; }
  onStatus(f: Parameters<Stream['onStatus']>[0]) { this.#stream.onStatus(f); }
  onResync(f: () => void) { this.#stream.onResync(f); }
  start() { this.#stream.start(); }
  stop() { this.#stream.stop(); }
}
