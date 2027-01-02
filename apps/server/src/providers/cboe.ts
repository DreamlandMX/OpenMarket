import { clock } from '../clock.ts';
import type { Candle, FeedStatus, Instrument, Interval, Quote, Range } from '@om/shared';
import type { MarketProvider } from './provider.ts';

const DAY = 864e5, AGAIN = 30 * 60_000;
/** 每行是 月/日/年,开,高,低,收 */
export function parseDaily(text: string): Candle[] {
  return text.split(/\r?\n/).flatMap((line): Candle[] => {
    const m = /^(\d\d)\/(\d\d)\/(\d{4}),([\d.]+),([\d.]+),([\d.]+),([\d.]+)\s*$/.exec(line); if (!m) return [];
    const open = +m[4]!, close = +m[7]!, high = Math.max(+m[5]!, open, close), low = Math.min(+m[6]!, open, close); return low > 0 ? [{ time: Date.UTC(+m[3]!, +m[1]! - 1, +m[2]!), open, high, low, close, volume: 0 }] : [];
  }).sort((a, b) => a.time - b.time);
}

/** VIX 恐慌指数，芝加哥期权交易所每天收盘后公布的官方数据，从 1990 年开始。只有日线，没有盘中 */
export class Cboe implements MarketProvider {
  id = 'cboe'; readonly late = true;
  missing: readonly Interval[] = ['3d', '1w', '1M'];
  readonly #url: string; readonly #now: () => number; readonly #given: (() => Candle[]) | undefined; #status: FeedStatus = 'live'; readonly #told: ((s: FeedStatus) => void)[] = [];
  #got?: { at: number; bars: Promise<Candle[]> } | undefined;
  constructor(url = 'https://cdn.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv', now: () => number = clock.now, /** 不自己去取，用别处给的 */ given?: () => Candle[]) { this.#given = given; this.#url = url; this.#now = now; }

  #set(s: FeedStatus) { if (s !== this.#status) { this.#status = s; this.#told.forEach(f => f(s)); } }
  #bars(): Promise<Candle[]> {
    if (this.#given) return Promise.resolve(this.#given());
    const now = this.#now(); if (this.#got && now - this.#got.at < AGAIN) return this.#got.bars;
    const bars = fetch(this.#url, { signal: AbortSignal.timeout(15_000) }).then(async r => { if (!r.ok) throw new Error(`${new URL(this.#url).host} 返回 ${r.status}`); const all = parseDaily(await r.text()); if (!all.length) throw new Error('VIX 数据的格式不对'); this.#set('live'); return all; });
    const mine = this.#got = { at: now, bars }; bars.catch(() => { if (this.#got === mine) this.#got = undefined; this.#set('offline'); }); return bars;
  }

  async listInstruments(): Promise<Instrument[]> { return [{ id: 'cboe:VIX', code: 'VIX', name: '恐慌指数', kind: 'index', underlying: 'VIX', priceTick: 0.01, pricePrecision: 2, volumePrecision: 0, session: 'us-equity' }]; }
  /** 盘中周期一根都没有 */
  earliest(interval: Interval, now: number) { return interval === '1d' ? Date.UTC(1990, 0, 1) : now + 400 * DAY; }
  async getCandles(_symbol: string, interval: Interval, [from, to]: Range) { return interval === '1d' ? (await this.#bars()).filter(c => c.time >= from && c.time < to) : []; }

  async #quote(): Promise<Quote | undefined> { const [a, b] = (await this.#bars()).slice(-2); return b && a && { last: b.close, prev: a.close, turnover: 0, high: b.high, low: b.low }; }
  async allQuotes(): Promise<[string, Quote][]> { const q = await this.#quote(); return q ? [['VIX', q]] : []; }
  #every(give: () => Promise<void>) { let on = true; const run = () => { if (on) void give().catch(e => console.warn('VIX 没有取到', (e as Error).message)); }, timer = setInterval(run, AGAIN + 1000); run(); return () => { on = false; clearInterval(timer); }; }
  subscribeCandle(_symbol: string, interval: Interval, on: (c: Candle) => void) { let stopped = false; const stop = this.#every(async () => { const last = (await this.#bars()).at(-1); if (last && interval === '1d' && !stopped) on(last); }); return () => { stopped = true; stop(); }; }
  subscribeQuote(_symbol: string, on: (q: Quote) => void) { let stopped = false; const stop = this.#every(async () => { const q = await this.#quote(); if (q && !stopped) on(q); }); return () => { stopped = true; stop(); }; }
  subscribeBook() { return () => {}; }
  subscribeTrades() { return () => {}; }
  async recentTrades() { return []; }

  /** 不是实时连接，只有取不到时才在底栏显示 */
  get idle() { return this.#status === 'live'; }
  status() { return this.#status; }
  onStatus(f: (s: FeedStatus) => void) { this.#told.push(f); }
  onResync() {}
  start() {}
  stop() {}
}
