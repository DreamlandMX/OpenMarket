import { usOpen, usSession, type Candle, type Interval, type KeyId, type Quote } from '@om/shared';
import type { FetchOpts } from './http.ts';
import type { Meter } from './keys.ts';

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
/** Alpaca 免费的全市场数据要晚 15 分钟，多留一分钟 */
const LATE = 16 * MIN;
type Opts = FetchOpts & { keep?: number };
export interface FeedPage { bars: Candle[]; /** 前面没有更早的了 */ whole: boolean }
/** 一家股票数据源怎么取。只管取，次数和换哪家在别处管 */
export interface StockFeed {
  /** 直接给的周期，别的由它们合成 */
  has: ReadonlySet<Interval>; /** 一次开图最多翻几页 */ pages: number; first(interval: Interval, now: number): number;
  /** end 以前的一页，升序。end 空着是最新的 */
  page(m: Meter, symbol: string, interval: Interval, end: number | undefined, now: number, opts?: Opts): Promise<FeedPage>;
  /** 今天开盘到现在的 1 分钟线。收盘后才更新的没有 */
  today?(m: Meter, symbol: string, now: number, opts?: Opts): Promise<Candle[]>;
  /** page 给不了最近的十几分钟，要用 today 补上 */
  behind?: true;
  /** 一次问很多个的报价 */
  quotes?(m: Meter, symbols: string[], now: number, opts?: Opts): Promise<Map<string, Quote>>;
  /** 一次问很多个的最新成交价 */
  lasts?(m: Meter, symbols: string[], opts?: Opts): Promise<Map<string, { at: number; price: number }>>;
  /** 一次只能问一个的报价 */
  quote?(m: Meter, symbol: string, opts?: Opts): Promise<Quote | undefined>;
}
const ALL: ReadonlySet<Interval> = new Set(['1m', '5m', '15m', '30m', '1d']), DAILY: ReadonlySet<Interval> = new Set(['1d']);
const num = (v: unknown) => Number(v), day = (t: number) => Math.floor(t / DAY) * DAY, iso = (t: number) => new Date(t).toISOString(), date = (t: number) => iso(t).slice(0, 10);
/** 高低价包得住开收价 */
export const barAt = (time: number, o: unknown, h: unknown, l: unknown, c: unknown, v: unknown): Candle => { const open = num(o), close = num(c); return { time, open, high: Math.max(num(h), open, close), low: Math.min(num(l), open, close), close, volume: num(v) || 0 }; };
const tidy = (bars: Candle[], end: number | undefined) => bars.filter(c => Number.isFinite(c.time) && (end === undefined || c.time < end)).sort((a, b) => a.time - b.time);

/** 那一天几点开盘、几点收盘。假日照平常算：别家在那天给了数据，就是以前那天开市 */
const hours = new Map<number, [number, number]>();
export function dayHours(t: number): [number, number] { const d = day(t); let h = hours.get(d); if (!h) { if (hours.size > 5000) hours.clear(); const open = usOpen(d + 17 * HOUR), { close } = usSession(d + 23 * HOUR); hours.set(d, h = [open, close > open ? close : open + 6.5 * HOUR]); } return h; }
/** 只留盘中的。有的家会带上盘前盘后，换来换去形状就不一样了 */
export const inHours = (c: Candle) => { const [open, close] = dayHours(c.time); return c.time >= open && c.time < close; };
const keepDay = (bars: Candle[], interval: Interval) => interval === '1d' ? bars.map(c => ({ ...c, time: day(c.time) })) : bars.filter(inHours);

interface Row { datetime: string; open: string; high: string; low: string; close: string; volume?: string }
/** 日线只有日期，分钟线是 UTC 的时刻 */
export const barOf = (r: Row) => barAt(Date.parse(r.datetime.length > 10 ? `${r.datetime.replace(' ', 'T')}Z` : `${r.datetime}T00:00:00Z`), r.open, r.high, r.low, r.close, r.volume);
const TWELVE: Partial<Record<Interval, string>> = { '1m': '1min', '5m': '5min', '15m': '15min', '30m': '30min', '1d': '1day' }, stamp = (t: number) => iso(t).slice(0, 19).replace('T', ' ');
async function twelve(m: Meter, symbol: string, interval: Interval, end: number | undefined, size: number, opts?: Opts): Promise<FeedPage> {
  const daily = interval === '1d', q = new URLSearchParams({ symbol, interval: TWELVE[interval]!, outputsize: String(size), order: 'asc', ...(!daily && { timezone: 'UTC' }), ...(end !== undefined && { end_date: daily ? date(end - 1) : stamp(end - 1000) }) });
  const got = await m.ask(`/time_series?${q}`, opts) as { values?: Row[] }, rows = got.values ?? []; return { bars: tidy(rows.map(barOf), end), whole: rows.length < size };
}

const ALPACA: Partial<Record<Interval, string>> = { '1m': '1Min', '5m': '5Min', '15m': '15Min', '30m': '30Min', '1d': '1Day' };
interface ABar { t: string; o: number; h: number; l: number; c: number; v: number; vw?: number }
const aBar = (b: ABar) => barAt(Date.parse(b.t), b.o, b.h, b.l, b.c, b.v);
const aBars = async (m: Meter, symbols: string, q: Record<string, string>, opts?: Opts) => await m.ask(`/v2/stocks/bars?${new URLSearchParams({ symbols, limit: '10000', adjustment: 'split', feed: 'sip', ...q })}`, opts) as { bars?: Record<string, ABar[]> | null; next_page_token?: string | null };

const MASSIVE: Partial<Record<Interval, string>> = { '1m': '1/minute', '5m': '5/minute', '15m': '15/minute', '30m': '30/minute', '1d': '1/day' };
interface MBar { T?: string; t: number; o: number; h: number; l: number; c: number; v: number }
/** 有的家把 BRK.B 写成 BRK-B */
const dashed = (s: string) => s.replace('.', '-');

export const STOCK_FEEDS: Partial<Record<KeyId, StockFeed>> = {
  alpaca: {
    has: ALL, pages: 4, behind: true, first: () => Date.UTC(2016, 0, 4),
    async page(m, symbol, interval, end, now, opts) {
      const stop = Math.min(end === undefined ? Infinity : end - 1000, now - LATE), got = await aBars(m, symbol, { timeframe: ALPACA[interval]!, start: '2016-01-01', end: iso(stop), sort: 'desc' }, opts), rows = got.bars?.[symbol] ?? [];
      return { bars: tidy(keepDay(rows.map(aBar), interval), end), whole: !got.next_page_token };
    },
    async today(m, symbol, now, opts) {
      const [open] = dayHours(now), cut = Math.floor((now - LATE) / MIN) * MIN, old = cut > open ? await aBars(m, symbol, { timeframe: '1Min', start: iso(open), end: iso(cut), sort: 'asc' }, opts) : undefined, past = (old?.bars?.[symbol] ?? []).map(aBar), from = Math.max(open, (past.at(-1)?.time ?? open - MIN) + MIN);
      const near = now - from < 7 * HOUR ? await aBars(m, symbol, { timeframe: '1Min', start: iso(from), sort: 'asc', feed: 'iex' }, opts) : undefined; return tidy([...past, ...(near?.bars?.[symbol] ?? []).map(aBar).filter(c => c.time >= from)].filter(inHours), undefined);
    },
    async quotes(m, symbols, now, opts) {
      const got = await aBars(m, symbols.join(), { timeframe: '1Day', start: date(now - 12 * DAY), end: iso(now - LATE), sort: 'asc' }, opts), out = new Map<string, Quote>();
      for (const s of symbols) { const list = got.bars?.[s] ?? [], a = list.at(-1), b = list.at(-2); if (a) out.set(s, { last: a.c, prev: b?.c ?? a.o, high: a.h, low: a.l, turnover: a.v * (a.vw ?? a.c) }); } return out;
    },
    async lasts(m, symbols, opts) { const got = await m.ask(`/v2/stocks/snapshots?${new URLSearchParams({ symbols: symbols.join(), feed: 'iex' })}`, opts) as Record<string, { latestTrade?: { t: string; p: number } } | null>; return new Map(Object.entries(got).flatMap(([s, x]) => x?.latestTrade && x.latestTrade.p > 0 ? [[s, { at: Date.parse(x.latestTrade.t), price: x.latestTrade.p }] as const] : [])); },
  },
  twelve: {
    has: ALL, pages: 8, first: i => i === '1d' ? Date.UTC(1980, 0, 1) : Date.UTC(2020, 1, 10),
    page: (m, symbol, interval, end, _now, opts) => twelve(m, symbol, interval, end, 5000, opts), today: async (m, symbol, _now, opts) => (await twelve(m, symbol, '1m', undefined, 390, opts)).bars,
    async quote(m, symbol, opts) { const q = await m.ask(`/quote?${new URLSearchParams({ symbol })}`, opts) as Record<'close' | 'previous_close' | 'high' | 'low' | 'volume', string>, last = +q.close, prev = +q.previous_close; return last > 0 ? { last, prev: prev > 0 ? prev : last, turnover: last * (Number(q.volume) || 0), high: +q.high, low: +q.low } : undefined; },
  },
  massive: {
    has: ALL, pages: 2, first: (_, now) => day(now - 729 * DAY),
    async page(m, symbol, interval, end, now, opts) {
      const from = day(now - 729 * DAY), to = end === undefined ? now : end - 1; if (to <= from) return { bars: [], whole: true }; const got = await m.ask(`/v2/aggs/ticker/${encodeURIComponent(symbol)}/range/${MASSIVE[interval]}/${from}/${to}?adjusted=true&sort=desc&limit=50000`, opts) as { results?: MBar[]; next_url?: string };
      return { bars: tidy(keepDay((got.results ?? []).map(b => barAt(b.t, b.o, b.h, b.l, b.c, b.v)), interval), end), whole: !got.next_url };
    },
    /** 一次就是全部美股一天的收盘价 */
    async quotes(m, symbols, now, opts) {
      let close = usSession(now).close; const days: Map<string, MBar>[] = [];
      for (let n = 0; n < 4 && days.length < 2; n++) { const got = await m.ask(`/v2/aggs/grouped/locale/us/market/stocks/${date(close)}?adjusted=true`, opts).catch(e => { if (n) throw e; return {}; }) as { results?: MBar[] }; if (got.results?.length) days.push(new Map(got.results.map(b => [b.T!, b]))); close = usSession(close - 1).close; }
      const [a, b] = days; return new Map(symbols.flatMap(s => { const x = a?.get(s); return x ? [[s, { last: x.c, prev: b?.get(s)?.c ?? x.o, high: x.h, low: x.l, turnover: x.v * x.c }] as const] : []; }));
    },
  },
  fmp: {
    has: DAILY, pages: 1, first: (_, now) => day(now - 5 * 365 * DAY),
    async page(m, symbol, _i, end, now, opts) {
      const got = await m.ask(`/stable/historical-price-eod/full?${new URLSearchParams({ symbol: dashed(symbol), from: date(now - 5 * 365 * DAY), to: date(now) })}`, opts) as { date: string; open: number; high: number; low: number; close: number; volume: number }[]; if (!Array.isArray(got)) return { bars: [], whole: true };
      return { bars: tidy(got.map(b => barAt(Date.parse(`${b.date.slice(0, 10)}T00:00:00Z`), b.open, b.high, b.low, b.close, b.volume)), end), whole: true };
    },
    async quote(m, symbol, opts) { const [q] = await m.ask(`/stable/quote?${new URLSearchParams({ symbol: dashed(symbol) })}`, opts) as { price: number; previousClose: number; dayHigh: number; dayLow: number; volume: number }[]; return q && q.price > 0 ? { last: q.price, prev: q.previousClose || q.price, high: q.dayHigh, low: q.dayLow, turnover: q.price * (q.volume || 0) } : undefined; },
  },
  alpha: {
    has: DAILY, pages: 1, /* 免费的只给最近 100 天，没有按拆股调整 */ first: (_, now) => day(now - 150 * DAY),
    async page(m, symbol, _i, end, _now, opts) { const got = await m.ask(`/query?${new URLSearchParams({ function: 'TIME_SERIES_DAILY', symbol: dashed(symbol), outputsize: 'compact' })}`, opts) as Record<string, Record<string, Record<string, string>>>, all = got['Time Series (Daily)'] ?? {}; return { bars: tidy(Object.entries(all).map(([d, b]) => barAt(Date.parse(`${d}T00:00:00Z`), b['1. open'], b['2. high'], b['3. low'], b['4. close'], b['5. volume'])), end), whole: true }; },
  },
};
