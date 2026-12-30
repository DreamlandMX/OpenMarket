import { intervalOf, isCap, nativeOf, nextTime, pairOf, providerOf, providersOf, written, type Candle, type HistoryPage, type Instrument, type Interval } from '@om/shared';
import type { Info, Packed } from './result.ts';

/** Pine 的周期写法：分钟用数字，日周月用字母 */
export const toTimeframe = (i: Interval) => { const n = parseInt(i), u = i.at(-1); return u === 'm' ? String(n) : u === 'h' ? String(n * 60) : `${n === 1 ? '' : n}${u!.toUpperCase()}`; };
export function fromTimeframe(t: string): Interval | undefined {
  const m = /^(\d*)([DWM]?)$/.exec(t.toUpperCase()); if (!m || !t) return;
  return intervalOf(Number(m[1] || 1), m[2] === 'M' ? 'M' : m[2] === 'D' ? 'd' : m[2] === 'W' ? 'w' : 'm');
}
const plain = (id: string) => { if (isCap(id)) return nativeOf(id); const p = pairOf(id), codes = (p?.legs ?? [id]).map(x => nativeOf(x).split(':').at(-1)!); return p ? written(p.op, codes) : codes[0]!; };
export const tickerOf = (i: Instrument) => `${{ bitget: 'BITGET', hl: 'HYPERLIQUID', binance: 'BINANCE', ratio: 'RATIO', spread: 'SPREAD', calc: 'CALC', cap: 'CRYPTOCAP', binancef: 'BINANCE', coinbasef: 'COINBASE', cboe: 'TVC' }[providerOf(i.id)] ?? providerOf(i.id).toUpperCase()}:${plain(i.id)}`;
export const infoOf = (i: Instrument): Info => ({ ticker: tickerOf(i), name: i.name, tick: i.priceTick, digits: i.pricePrecision, currency: !i.legs && /USDT$/.test(plain(i.id)) ? 'USDT' : 'USD', stock: i.kind === 'stock' });
export const pack = (bars: Candle[], interval: Interval): Packed => { const p = new Float64Array(bars.length * 7); bars.forEach((b, i) => p.set([b.time, nextTime(interval, b.time) - 1, b.open, b.high, b.low, b.close, b.volume], i * 7)); return p; };

/** 脚本里写的代码对应我们的哪个品种。优先当前品种，其次同一家交易所 */
export function findInstrument(ticker: string, all: Instrument[], active: Instrument): Instrument | undefined {
  const want = ticker.slice(ticker.lastIndexOf(':') + 1).toUpperCase().replace(/\.P$/, '').replaceAll('/', '');
  const rank = (i: Instrument) => { const code = i.code.toUpperCase().replaceAll('/', ''); return plain(i.id).toUpperCase().replaceAll('/', '') === want ? 0 : code === want ? 1 : i.underlying.toUpperCase() === want ? 2 : i.underlying.toUpperCase() === want.replace(/USDT?$/, '') ? 3 : 9; };
  // 写明了交易所就用那一家的，例如 BINANCE:BTCUSDT。.P 是合约，那家没有合约就不算
  const house = ticker.includes(':') ? ticker.slice(0, ticker.lastIndexOf(':') + 1).toUpperCase() : '', own = (i: Instrument) => !!house && tickerOf(i).startsWith(house) && (!/\.P$/i.test(ticker) || i.kind.endsWith('-perp'));
  if (rank(active) < 9 && (!house || own(active) || !all.some(i => own(i) && rank(i) < 9))) return active;
  const near = (i: Instrument) => (own(i) ? -9 : 0) + (providersOf(active.id).includes(providerOf(i.id)) ? 0 : 1.5);
  return all.filter(i => rank(i) < 9).sort((a, b) => rank(a) + near(a) - rank(b) - near(b))[0];
}

/** 回放到的时刻。bars 是图上已经放出来的，都是当前品种 */
export interface Moment { until: number; bars: Candle[] }
/** 只留到这个时刻已经走完的。正在走的那根要留着位置，不然脚本取到的是空值；内容只用已经放出来的拼 */
function before(p: Packed, { until, bars }: Moment, own: boolean): Packed {
  let n = p.length; while (n && p[n - 6]! >= until) n -= 7;
  const open = p[n], out = p.slice(0, n); if (open === undefined || open >= until) return out;
  const seen = own ? bars.filter(b => b.time >= open && b.time < until) : [], last = n ? p[n - 2]! : seen[0]?.open; if (last === undefined) return out;
  // 图上没有这么早的 K 线时，开盘价用上一根的收盘价
  const first = seen[0] && (seen[0].time === open || bars[0]!.time < open) ? seen[0].open : last, prices = [first, ...seen.flatMap(b => [b.high, b.low])];
  const full = new Float64Array(n + 7); full.set(out); full.set([open, p[n + 1]!, first, Math.max(...prices), Math.min(...prices), seen.at(-1)?.close ?? last, seen.reduce((a, b) => a + b.volume, 0)], n); return full;
}

type Shares = (symbol: string) => Promise<number | undefined>;
type GetPage = (symbol: string, interval: string, to?: number, signal?: AbortSignal, limit?: number) => Promise<HistoryPage>;
const MAX_BARS = 20_000, FRESH = 15_000;
/** 脚本要别的周期或品种时，从本机服务取。15 秒内重复要的直接用上次的 */
export class ScriptMarket {
  readonly #get: GetPage;
  readonly #cache = new Map<string, { at: number; value: Promise<Packed> }>();
  readonly #shares: Shares | undefined; readonly #known = new Map<string, { at: number; value: Promise<number | undefined> }>();
  constructor(get: GetPage, shares?: Shares) { this.#get = get; this.#shares = shares; }
  /** 总股数来自财报，几个月才变一次。取不到就当没有，一分钟后再试 */
  async #count(i: Instrument) {
    let hit = this.#known.get(i.id); if (!this.#shares || i.kind !== 'stock-perp') return;
    if (!hit || Date.now() - hit.at > 3_600_000) this.#known.set(i.id, hit = { at: Date.now(), value: this.#shares(i.id).catch(() => { this.#known.set(i.id, { at: Date.now() - 3_540_000, value: Promise.resolve(undefined) }); return undefined; }) });
    return Promise.race([hit.value, new Promise<undefined>(done => setTimeout(() => done(undefined), 10_000))]);
  }
  async bars(ticker: string, timeframe: string, from: number | undefined, to: number | undefined, all: Instrument[], active: Instrument, /** 正在回放时才有 */ moment?: Moment): Promise<{ bars: Packed; info: Info }> {
    const i = findInstrument(ticker, all, active), interval = fromTimeframe(timeframe);
    if (!i) throw new Error(`没有 ${ticker} 的行情，相关内容是空的`);
    // 没写周期是只要品种资料
    if (!timeframe) { const shares = await this.#count(i); return { bars: new Float64Array(0), info: { ...infoOf(i), ...(shares && { shares }) } }; }
    if (!interval) throw new Error(`不支持 ${timeframe} 周期，相关内容是空的`);
    const until = moment?.until;
    // 回放时每走一根，这个时刻就变一次。按段取，不用每次都重新取
    const now = Date.now(), start = from ?? 0, part = (nextTime(interval, 0) || 1) * 500, end = until === undefined ? to !== undefined && to < now ? to + 1 : undefined : Math.ceil(until / part) * part, key = `${i.id} ${interval} ${start}${until === undefined ? '' : ` ${end}`}`;
    for (const [k, v] of this.#cache) if (now - v.at > FRESH) this.#cache.delete(k);
    let hit = this.#cache.get(key);
    if (!hit) {
      hit = { at: now, value: this.#load(i.id, interval, start, end !== undefined && end <= now ? end : undefined) };
      this.#cache.set(key, hit); hit.value.catch(() => { /* 失败也记 15 秒，不连续重试 */ });
    }
    try { return { bars: moment ? before(await hit.value, moment, i.id === active.id) : await hit.value, info: infoOf(i) }; } catch (e) { throw new Error(`${ticker} 的行情没有取到：${(e as Error).message}`); }
  }
  async #load(id: string, interval: Interval, from: number, to: number | undefined) {
    let out: Candle[] = [], end = to;
    for (;;) {
      const page = await this.#get(id, interval, end, undefined, 2000);
      out = [...page.candles, ...out]; end = page.candles[0]?.time;
      if (!page.hasMore || end === undefined || end <= from || out.length >= MAX_BARS) break;
    }
    return pack(out.filter(c => c.time >= from), interval);
  }
}
