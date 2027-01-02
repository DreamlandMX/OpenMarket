import { intervalMs, type Candle, type FeedStatus, type Instrument, type Interval, type Quote, type Range } from '@om/shared';
import type { FetchOpts } from './http.ts';
import type { MarketProvider, Unsubscribe } from './provider.ts';
import { barAt } from './feeds.ts';
import { Away, type Keys, type Meter } from './keys.ts';
import { cnName } from './names.ts';
import { plainCode, tradfiKind } from './tradfi.ts';

const DAY = 864e5, SIZE: Partial<Record<Interval, string>> = { '1m': 'M1', '5m': 'M5', '15m': 'M15', '30m': 'M30', '1h': 'H1', '1d': 'D' };
/** 一次最多 5000 根 */
const PAGE = 4900;
const SAME: Record<string, string> = { DE30: 'GER40', HK33: 'HSI', WTICO: 'CL', BCO: 'BZ', SOYBN: 'SOYBEAN' };
const MONEY: Record<string, string> = { USD: '美元', EUR: '欧元', GBP: '英镑', JPY: '日元', AUD: '澳元', CAD: '加元', CHF: '瑞郎', NZD: '纽元', CNH: '人民币', HKD: '港元', SGD: '新加坡元', MXN: '墨西哥比索', ZAR: '南非兰特', TRY: '土耳其里拉', NOK: '挪威克朗', SEK: '瑞典克朗', DKK: '丹麦克朗', PLN: '波兰兹罗提', HUF: '匈牙利福林', CZK: '捷克克朗', THB: '泰铢' };
interface Raw { time: string; volume: number; complete: boolean; mid?: { o: string; h: string; l: string; c: string } }
const bar = (c: Raw): Candle => barAt(Math.round(+c.time * 1000), c.mid?.o, c.mid?.h, c.mid?.l, c.mid?.c, c.volume);

/** OANDA 的外汇、贵金属、指数和商品报价。只连它的模拟账户那一边，只读行情，不下单 */
export class Oanda implements MarketProvider {
  id = 'oanda'; readonly late = true; readonly sparse = true; missing: readonly Interval[] = ['3m', '2h', '4h', '8h', '12h', '3d', '1w', '1M'];
  readonly #keys: Keys; readonly #meter: Meter; #account: string | undefined; #timer: NodeJS.Timeout | undefined; #busy = false; #barsAt = 0; #status: FeedStatus = 'live';
  readonly #watch = new Map<string, Set<(q: Quote) => void>>(); readonly #charts = new Set<{ symbol: string; interval: Interval; on: (c: Candle) => void }>(); readonly #before = new Map<string, { at: number; price: number }>(); readonly #quotes = new Map<string, Quote>(); readonly #told: ((s: FeedStatus) => void)[] = []; readonly #back: (() => void)[] = [];
  constructor(keys: Keys) { this.#keys = keys; this.#meter = keys.meter('oanda'); let key = keys.kept('oanda')?.key; keys.onChange(() => { const own = keys.kept('oanda')?.key; if (own !== key) { key = own; this.#account = undefined; } const s: FeedStatus = this.#meter.stuck === 'down' ? 'offline' : 'live'; if (s === this.#status) return; this.#status = s; this.#told.forEach(f => f(s)); }); }
  get on() { return this.#meter.on; }
  async #ask(path: string, opts?: FetchOpts) { try { return await this.#meter.ask(path, opts); } catch (e) { throw e instanceof Away ? new Error(e.fault === 'down' ? '连不上 OANDA，会自动再试' : e.message) : e; } }
  async #mine() { return this.#account ??= (await this.#ask('/v3/accounts') as { accounts?: { id: string }[] }).accounts?.[0]?.id ?? (() => { throw new Error('OANDA 没有给出模拟账户'); })(); }
  async listInstruments(): Promise<Instrument[]> {
    if (!this.on) return []; const { instruments = [] } = await this.#ask(`/v3/accounts/${await this.#mine()}/instruments`) as { instruments?: { name: string; type: string; displayName: string; displayPrecision: number }[] };
    return instruments.map((x): Instrument => {
      const [a = '', b = ''] = x.name.split('_'), fx = x.type === 'CURRENCY', code = SAME[a] ?? plainCode(a), usd = b === 'USD', kind = tradfiKind(code, 'index-perp'), cat = fx ? 'fx' : x.type === 'METAL' || kind === 'commodity-perp' ? 'commodity' : 'index';
      return { id: `oanda:${x.name}`, code: `${a}/${b}`, name: fx ? `${MONEY[a] ?? a}兑${MONEY[b] ?? b}` : cnName(code, true) === code ? x.displayName : `${cnName(code, true)}${usd ? '' : `（${MONEY[b] ?? b}）`}`, kind: 'otc', cat, underlying: fx ? usd ? a : a === 'USD' ? b : a + b : usd ? code : `${code}${b}`, priceTick: 10 ** -x.displayPrecision, pricePrecision: x.displayPrecision, volumePrecision: 0, session: '24x7' };
    });
  }
  earliest(interval: Interval) { return interval === '1d' ? Date.UTC(2002, 0, 1) : Date.UTC(2005, 0, 1); }
  async getCandles(symbol: string, interval: Interval, [from, to]: Range, opts?: FetchOpts): Promise<Candle[]> {
    const ms = intervalMs(interval), now = this.#keys.now(), end = Math.min(to, now), out: Candle[] = []; if (!SIZE[interval]) throw new Error(`OANDA 没有 ${interval} 周期`);
    for (let a = from; a < end; a += PAGE * ms) { const got = await this.#ask(`/v3/instruments/${symbol}/candles?${new URLSearchParams({ granularity: SIZE[interval]!, price: 'M', from: `${a / 1000}`, to: `${Math.min(end, a + PAGE * ms) / 1000}`, dailyAlignment: '0', alignmentTimezone: 'UTC' })}`, opts) as { candles?: Raw[] }; out.push(...(got.candles ?? []).map(bar)); }
    return [...new Map(out.map(c => [c.time, c])).values()].filter(c => c.time >= from && c.time < to).sort((a, b) => a.time - b.time);
  }
  /** 周末没有 K 线，空着是正常的 */
  async deep(symbol: string, interval: Interval, range: Range, opts?: FetchOpts) { return { bars: await this.getCandles(symbol, interval, range, opts), from: range[0] }; }
  subscribeCandle(symbol: string, interval: Interval, on: (c: Candle) => void): Unsubscribe { const one = { symbol, interval, on }; this.#charts.add(one); return () => { this.#charts.delete(one); }; }
  subscribeQuote(symbol: string, on: (q: Quote) => void): Unsubscribe { const all = this.#watch.get(symbol) ?? new Set(), had = this.#quotes.get(symbol); this.#watch.set(symbol, all.add(on)); if (had) queueMicrotask(() => { if (all.has(on)) on(had); }); return () => { all.delete(on); if (!all.size && this.#watch.get(symbol) === all) this.#watch.delete(symbol); }; }
  /** 24 小时前的价格，十分钟换一次 */
  async #ago(symbol: string) { const now = this.#keys.now(), had = this.#before.get(symbol); if (had && now - had.at < 6e5) return had.price; const got = await this.#ask(`/v3/instruments/${symbol}/candles?${new URLSearchParams({ granularity: 'M5', price: 'M', count: '1', to: `${(now - DAY) / 1000}` })}`) as { candles?: Raw[] }, price = got.candles?.[0] ? bar(got.candles[0]).close : had?.price ?? NaN; this.#before.set(symbol, { at: now, price }); return price; }
  /** 每两秒问一次正在看的，图上正在走的那根五秒一次 */
  async tick() {
    if (this.#busy || !this.#meter.free || !this.#watch.size && !this.#charts.size) return; this.#busy = true; const now = this.#keys.now();
    try {
      const want = [...this.#watch.keys()], id = await this.#mine();
      for (let i = 0; i < want.length; i += 50) for (const p of (await this.#ask(`/v3/accounts/${id}/pricing?${new URLSearchParams({ instruments: want.slice(i, i + 50).join() })}`) as { prices?: { instrument: string; bids?: { price: string }[]; asks?: { price: string }[] }[] }).prices ?? []) {
        const a = +(p.bids?.[0]?.price ?? NaN), b = +(p.asks?.[0]?.price ?? NaN), last = (a + b) / 2; if (!(last > 0)) continue; const q: Quote = { last: Number(last.toPrecision(10)), prev: await this.#ago(p.instrument), turnover: NaN }; this.#quotes.set(p.instrument, q); this.#watch.get(p.instrument)?.forEach(f => f(q));
      }
      if (now - this.#barsAt >= 5000) { this.#barsAt = now; for (const c of [...this.#charts]) { const got = await this.#ask(`/v3/instruments/${c.symbol}/candles?${new URLSearchParams({ granularity: SIZE[c.interval]!, price: 'M', count: '2', dailyAlignment: '0', alignmentTimezone: 'UTC' })}`) as { candles?: Raw[] }; if (this.#charts.has(c)) for (const k of got.candles ?? []) c.on(bar(k)); } }
    } catch (e) { console.warn('OANDA 没有取到', (e as Error).message); } finally { this.#busy = false; }
  }
  async allQuotes(): Promise<[string, Quote][]> { return [...this.#quotes]; }
  subscribeBook() { return () => {}; }
  subscribeTrades() { return () => {}; }
  async recentTrades() { return []; }
  get idle() { return !this.on || this.#status === 'live'; }
  status() { return this.#status; }
  onStatus(f: (s: FeedStatus) => void) { this.#told.push(f); }
  onResync(f: () => void) { this.#back.push(f); }
  start() { this.#timer ??= setInterval(() => void this.tick(), 2000).unref(); }
  stop() { clearInterval(this.#timer); }
}
