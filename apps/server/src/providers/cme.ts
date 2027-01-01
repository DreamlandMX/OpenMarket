import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { intervalMs, type Candle, type FeedStatus, type Instrument, type Interval, type Quote, type Range } from '@om/shared';
import type { FetchOpts } from './http.ts';
import type { MarketProvider, Unsubscribe } from './provider.ts';
import { barAt } from './feeds.ts';
import { Away, Meter, type Keys } from './keys.ts';

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR, NS = 1e6;
/** 代码、名字、是什么、小数位、大家都在做的月份。月份是交易所的字母，F 是一月 */
const QUARTER = 'HMUZ', EVERY = 'FGHJKMNQUVXZ';
const PRODUCTS: [code: string, name: string, cat: 'index' | 'commodity' | 'fx' | 'crypto' | undefined, of: string, digits: number, months: string, /** 最后交易日前多少天换下一张 */ roll: number][] = [
  ['ES', '标普500期货', 'index', 'SP500', 2, QUARTER, 6], ['NQ', '纳斯达克100期货', 'index', 'NDX100', 2, QUARTER, 6], ['YM', '道琼斯期货', 'index', 'US30', 0, QUARTER, 6], ['RTY', '罗素2000期货', 'index', 'US2000', 1, QUARTER, 6],
  ['CL', '原油期货', 'commodity', 'CL', 2, EVERY, 4], ['NG', '天然气期货', 'commodity', 'NATGAS', 3, EVERY, 4], ['RB', '汽油期货', 'commodity', 'GASOLINE', 4, EVERY, 4], ['HO', '取暖油期货', 'commodity', 'HEATOIL', 4, EVERY, 4],
  ['GC', '黄金期货', 'commodity', 'XAU', 1, 'GJMQZ', 33], ['SI', '白银期货', 'commodity', 'XAG', 3, 'HKNUZ', 33], ['HG', '铜期货', 'commodity', 'COPPER', 4, 'HKNUZ', 33], ['PL', '铂金期货', 'commodity', 'XPT', 1, 'FJNV', 33],
  ['ZN', '10年期美债期货', undefined, 'ZN', 4, QUARTER, 30], ['ZB', '30年期美债期货', undefined, 'ZB', 4, QUARTER, 30], ['ZF', '5年期美债期货', undefined, 'ZF', 4, QUARTER, 33], ['ZT', '2年期美债期货', undefined, 'ZT', 4, QUARTER, 33],
  ['ZC', '玉米期货', 'commodity', 'CORN', 2, 'HKNUZ', 18], ['ZS', '大豆期货', 'commodity', 'SOYBEAN', 2, 'FHKNX', 18], ['ZW', '小麦期货', 'commodity', 'WHEAT', 2, 'HKNUZ', 18], ['LE', '活牛期货', 'commodity', 'CATTLE', 3, 'GJMQVZ', 25],
  ['6E', '欧元期货', 'fx', 'EUR', 5, QUARTER, 6], ['6B', '英镑期货', 'fx', 'GBP', 4, QUARTER, 6], ['6J', '日元期货', 'fx', 'JPY', 7, QUARTER, 6], ['6A', '澳元期货', 'fx', 'AUD', 5, QUARTER, 6], ['6C', '加元期货', 'fx', 'CAD', 5, QUARTER, 6],
  ['BTC', '比特币期货', 'crypto', 'BTC', 0, EVERY, 4], ['ETH', '以太坊期货', 'crypto', 'ETH', 2, EVERY, 4]];
const SIZE: Partial<Record<Interval, string>> = { '1m': '1min', '5m': '5min', '15m': '15min', '30m': '30min', '1h': '1hour', '1d': '1session' };
interface Contract { ticker: string; end: number }
interface Row { window_start: number; session_end_date?: string; open: number; high: number; low: number; close: number; volume: number }

/** 芝加哥的期货，来自 Massive，和它的股票用同一个密钥，次数分开算。免费的晚 8 小时，只有最近两年。
 * 看的是现在最主要的那张合约，快到期时换下一张；每张合约的 K 线分开存，不拼在一起 */
export class Cme implements MarketProvider {
  id = 'cme'; readonly late = true; readonly sparse = true; missing: readonly Interval[] = ['3m', '2h', '4h', '8h', '12h', '3d', '1w', '1M'];
  readonly #keys: Keys; readonly #meter: Meter; readonly #file: string | undefined; readonly #fronts = new Map<string, { at: number; list: Contract[] }>(); readonly #none = new Map<string, number>();
  readonly #watch = new Map<string, Set<(q: Quote) => void>>(); readonly #quotes = new Map<string, { at: number; q: Quote }>(); #timer: NodeJS.Timeout | undefined; #busy = false; #told: ((s: FeedStatus) => void)[] = [];
  constructor(keys: Keys, dir?: string) { this.#keys = keys; this.#meter = new Meter('massive', keys, true); let key = keys.kept('massive')?.key; keys.onChange(() => { const now = keys.kept('massive')?.key; if (now === key) return; key = now; this.#meter.reset(); this.#none.clear(); }); this.#file = dir && join(dir, 'contracts.json'); if (this.#file) try { for (const [k, v] of JSON.parse(readFileSync(this.#file, 'utf8')) as [string, { at: number; list: Contract[] }][]) this.#fronts.set(k, v); } catch { /* 第一次用 */ } }
  get on() { return this.#meter.on; }
  async listInstruments(): Promise<Instrument[]> { return this.on ? PRODUCTS.map(([code, name, cat, of, digits]) => ({ id: `cme:${code}`, code, name, kind: 'future', ...(cat && { cat }), underlying: cat === 'crypto' ? `${of}FUT` : of, priceTick: 10 ** -digits, pricePrecision: digits, volumePrecision: 0, session: '24x7' as const })) : []; }
  /** 现在最主要的那张 */
  #front(code: string): Contract | undefined { const p = PRODUCTS.find(x => x[0] === code)!, now = this.#keys.now(); return this.#fronts.get(code)?.list.find(c => p[5].includes(c.ticker.slice(code.length, code.length + 1)) && c.end - now > p[6] * DAY); }
  async #contracts(code: string, opts?: FetchOpts) {
    const now = this.#keys.now(), had = this.#fronts.get(code); if (had && now - had.at < 3 * DAY) return; const got = await this.#meter.ask(`/futures/v1/contracts?${new URLSearchParams({ product_code: code, active: 'true', type: 'single', limit: '200' })}`, opts) as { results?: { ticker: string; last_trade_date: string; type?: string }[] };
    const list = [...new Map((got.results ?? []).filter(c => c.ticker.startsWith(code) && /^[FGHJKMNQUVXZ]\d{1,2}$/.test(c.ticker.slice(code.length))).map(c => [c.ticker, { ticker: c.ticker, end: Date.parse(`${c.last_trade_date}T21:00:00Z`) }])).values()].filter(c => c.end > now).sort((a, b) => a.end - b.end); if (!list.length) throw new Away('none', '');
    this.#fronts.set(code, { at: now, list }); if (this.#file) try { mkdirSync(join(this.#file, '..'), { recursive: true }); writeFileSync(this.#file, JSON.stringify([...this.#fronts])); } catch { /* 存不下就下次再问 */ }
  }
  via(symbol: string) { if (!this.#meter.free || this.#keys.now() - (this.#none.get(symbol) ?? -Infinity) < HOUR) return undefined; return { id: 'massive' as const, key: `@${this.#front(symbol)?.ticker ?? ''}` }; }
  vias() { return PRODUCTS.flatMap(([code]) => { const c = this.#front(code); return c ? [{ id: 'massive' as const, key: `@${c.ticker}` }] : []; }); }
  why(symbol: string) { const { stuck, cool } = this.#meter; return !this.on ? '还没有填 Massive 的密钥' : stuck === 'key' ? this.#meter.why('key') : stuck === 'minute' || stuck === 'down' ? `${this.#meter.why(stuck)}，${Math.max(1, Math.ceil((cool - this.#keys.now()) / 1000))} 秒后自动再试` : this.#none.has(symbol) ? '你的 Massive 账号还没有加期货。到它的网站上加 Futures Basic，每月 0 美元' : '暂时取不到'; }
  async getCandles(symbol: string, interval: Interval, range: Range, opts?: FetchOpts) { return (await this.deep(symbol, interval, range, opts)).bars.filter(c => c.time >= range[0] && c.time < range[1]); }
  async deep(routed: string, interval: Interval, [from, to]: Range, opts?: FetchOpts): Promise<{ bars: Candle[]; from: number }> {
    const [symbol = '', ticker] = routed.split('@'), now = this.#keys.now();
    try {
      const known = this.#front(symbol)?.ticker; await this.#contracts(symbol, opts); const front = this.#front(symbol)?.ticker; if (!front) throw new Away('none', ''); // 刚知道是哪一张，按新的重新来
      if (!ticker || known !== front) throw new Away('down', '');
      const ms = intervalMs(interval), start = Math.max(this.earliest(), Math.min(from, to - 4000 * ms * 1.5)), got = await this.#meter.ask(`/futures/v1/aggs/${ticker}?${new URLSearchParams({ resolution: SIZE[interval]!, 'window_start.gte': interval === '1d' ? new Date(start - 2 * DAY).toISOString().slice(0, 10) : `${Math.floor(start) * NS}`, 'window_start.lt': interval === '1d' ? new Date(Math.min(to, now + DAY)).toISOString().slice(0, 10) : `${Math.ceil(Math.min(to, now))}000000`, limit: '50000' })}`, opts) as { results?: Row[] };
      const bars = (got.results ?? []).map(r => barAt(interval === '1d' && r.session_end_date ? Date.parse(`${r.session_end_date}T00:00:00Z`) : Math.round(r.window_start / NS), r.open, r.high, r.low, r.close, r.volume)).filter(c => c.time >= start && c.time < to).sort((a, b) => a.time - b.time);
      if (interval === '1d') this.#give(symbol, bars); this.#none.delete(symbol); return { bars, from: start };
    } catch (e) { if (e instanceof Away && e.fault === 'none') this.#none.set(symbol, now); throw e; }
  }
  #give(symbol: string, bars: Candle[]) { const a = bars.at(-1), b = bars.at(-2); if (!a) return; const q: Quote = { last: a.close, prev: b?.close ?? a.open, high: a.high, low: a.low, turnover: NaN, via: 'massive' }; this.#quotes.set(symbol, { at: this.#keys.now(), q }); this.#watch.get(symbol)?.forEach(f => f(q)); }
  earliest() { return Math.floor(this.#keys.now() / DAY - 729) * DAY; }
  /** 晚 8 小时的，没有正在走的这一根 */
  subscribeCandle() { return () => {}; }
  subscribeQuote(symbol: string, on: (q: Quote) => void): Unsubscribe { const all = this.#watch.get(symbol) ?? new Set(), had = this.#quotes.get(symbol); this.#watch.set(symbol, all.add(on)); if (had) queueMicrotask(() => { if (all.has(on)) on(had.q); }); return () => { all.delete(on); if (!all.size && this.#watch.get(symbol) === all) this.#watch.delete(symbol); }; }
  async tick() {
    if (this.#busy || !this.#meter.free || this.#meter.room < 3) return; const now = this.#keys.now(), symbol = [...this.#watch.keys()].find(s => now - (this.#quotes.get(s)?.at ?? 0) > 30 * MIN && now - (this.#none.get(s) ?? -Infinity) > HOUR); if (!symbol) return; this.#busy = true;
    try { for (let n = 0; n < 2; n++) { const v = this.via(symbol); if (!v) break; try { await this.deep(symbol + v.key, '1d', [now - 12 * DAY, now + DAY], { quiet: true }); break; } catch (e) { if (!(e instanceof Away)) throw e; } } } catch (e) { console.warn('期货没有取到', symbol, (e as Error).message); } finally { this.#busy = false; }
  }
  async allQuotes(): Promise<[string, Quote][]> { return [...this.#quotes].map(([s, { q }]) => [s, q]); }
  subscribeBook() { return () => {}; }
  subscribeTrades() { return () => {}; }
  async recentTrades() { return []; }
  get idle() { return !this.on || this.status() === 'live'; }
  status(): FeedStatus { return this.#meter.stuck === 'down' ? 'offline' : 'live'; }
  onStatus(f: (s: FeedStatus) => void) { this.#told.push(f); }
  onResync() {}
  start() { this.#timer ??= setInterval(() => void this.tick(), 5000).unref(); }
  stop() { clearInterval(this.#timer); }
}
