import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { aggregate, assetName, intervalMs, KEY_HOUSES, usOpen, usSession, type Candle, type FeedStatus, type Instrument, type Interval, type KeyBoard, type KeyId, type Quote, type Range } from '@om/shared';
import type { FetchOpts } from './http.ts';
import type { MarketProvider, Unsubscribe } from './provider.ts';
import { dayHours, STOCK_FEEDS, type StockFeed } from './feeds.ts';
import { Away, type Keys } from './keys.ts';
import { cnName } from './names.ts';

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
/** 留在内存里的最近一段，省得每开一次图都再问 */
const TAIL = 400;
/** 收盘后过几分钟，最后一根才算定下来 */
const SETTLE = 3 * MIN;
/** 有每天次数的，剩下不到这么多（按一天的几分之几）时，后台的事都停下，留给打开图用 */
const RESERVE = .1875;
/** 有的家没有这个品种，记住这么久 */
const NONE = DAY;
const EXCHANGES = new Set(['NASDAQ', 'NYSE', 'CBOE']);
const ORDER = KEY_HOUSES.filter(h => h.stock), ROUTE = '@';

interface Listed { c: string; n: string }
interface Tail { at: number; from: number; bars: Candle[] }
interface Sub { interval: Interval; on: (c: Candle) => void; last: number; via: KeyId | undefined }
/** 编号后面带着是哪家的，例如 AAPL@alpaca。Twelve Data 最早就有，不带 */
const split = (s: string): [string, KeyId] => { const at = s.indexOf(ROUTE); return at < 0 ? [s, 'twelve'] : [s.slice(0, at), s.slice(at + 1) as KeyId]; };
const suffix = (id: KeyId) => id === 'twelve' ? '' : ROUTE + id;

/** 美股正股。几家数据源轮着用：前面的用满了、连不上或者没有这只，就自动换到后面的，恢复了再换回来。
 * 每家的 K 线分开存，一张图只用一家的，不拼在一起。都是每人自己的免费密钥，所以能不问就不问：休市时不问，自选里的隔久一点 */
export class Stocks implements MarketProvider {
  id = 'us'; readonly late = true;
  /** 整点的周期从半小时合成，省得各问一次，也和别的品种对得齐 */
  missing: readonly Interval[] = ['3m', '1h', '2h', '4h', '8h', '12h', '3d', '1w', '1M'];
  /** 休市的时候没有 K 线。一天里只有这么大一部分有 */
  readonly sparse = true;
  readonly #keys: Keys; readonly #dir: string | undefined; readonly #now: () => number; readonly #url: string;
  #status: FeedStatus = 'live'; #timer: NodeJS.Timeout | undefined; #busy = false; #keeping: NodeJS.Timeout | undefined; #stopped = false;
  readonly #told: ((s: FeedStatus) => void)[] = []; readonly #moved: (() => void)[] = [];
  readonly #tails = new Map<string, Tail>(); /** 今天的 1 分钟线 */ readonly #days = new Map<string, { at: number; bars: Candle[] }>(); readonly #quotes = new Map<string, { at: number; q: Quote }>(); readonly #asking = new Map<string, Promise<unknown>>();
  /** 问不到的过一会儿再问 */
  readonly #failed = new Map<string, number>(); /** 哪家没有哪个 */ readonly #lacks = new Map<string, number>();
  readonly #charts = new Map<string, Set<Sub>>(); readonly #watch = new Map<string, Set<(q: Quote) => void>>();
  #list: Promise<Listed[]> | undefined; #lastsAt = 0; #boardAt = 0;

  constructor(keys: Keys, dir?: string, /** 品种名单从哪里取，不用密钥 */ url = 'https://api.twelvedata.com') {
    this.#keys = keys; this.#dir = dir; this.#now = keys.now; this.#url = url; keys.onChange(() => queueMicrotask(() => this.#reroute()));
    if (dir) try { for (const [s, at, q] of JSON.parse(readFileSync(join(dir, 'quotes.json'), 'utf8')) as [string, number, Quote][]) this.#quotes.set(s, { at, q }); } catch { /* 没有就重新问 */ }
  }

  // ---- 用哪一家 ----
  get #order() { const { first } = this.#keys; return first ? [...ORDER].sort((a, b) => +(b.id === first) - +(a.id === first)) : ORDER; }
  get on() { return ORDER.some(h => this.#keys.meter(h.id).on); }
  #lack(id: KeyId, symbol: string, interval: Interval | 'quote') { return this.#now() - (this.#lacks.get(`${id} ${symbol} ${interval}`) ?? -Infinity) < NONE; }
  #pick(symbol: string, want: Interval | 'quote', able: (f: StockFeed) => boolean = () => true): KeyId | undefined {
    const can = this.#order.filter(h => { const f = STOCK_FEEDS[h.id]!; return this.#keys.meter(h.id).free && (want === 'quote' ? !!(f.quote || f.quotes) : f.has.has(want)) && able(f) && !this.#lack(h.id, symbol, want); }); return (can.find(h => !this.#keys.meter(h.id).doubt) ?? can[0])?.id;
  }
  /** 现在这个周期该用哪家。key 接在编号后面，用来分开存 */
  via(symbol: string, interval: Interval) { const id = this.#pick(symbol, interval); return id && { id, key: suffix(id) }; }
  vias() { return this.#order.map(h => ({ id: h.id, key: suffix(h.id) })); }
  /** 都用不了时，写清楚为什么、什么时候再试 */
  why(symbol: string, interval: Interval): string {
    const on = ORDER.filter(h => this.#keys.meter(h.id).on); if (!on.length) return '还没有填美股正股的密钥'; const can = on.filter(h => STOCK_FEEDS[h.id]!.has.has(interval)); if (!can.length) return `填好的${on.map(h => h.name).join('、')}只有日线、周线和月线，看更短的周期要再填一家`;
    const wait = can.filter(h => !this.#lack(h.id, symbol, interval)).map(h => this.#keys.meter(h.id)); if (!wait.length) return '填好的几家都没有这个品种或周期';
    if (wait.every(m => m.stuck === 'key')) return wait[0]!.why('key'); const at = Math.min(...wait.map(m => m.cool)), left = Math.ceil((at - this.#now()) / 1000);
    return left > 3600 || wait.every(m => m.stuck === 'day') ? `填好的几家今天都用满了，${Math.ceil(left / 3600)} 小时后自动恢复` : left > 90 ? `填好的几家现在都用不了，${Math.ceil(left / 60)} 分钟后自动再试` : `填好的几家现在都用不了，${Math.max(1, left)} 秒后自动再试`;
  }
  board(): KeyBoard { const using = this.#pick('', '1d'), { first } = this.#keys; return { keys: this.#keys.states(), ...(first && { first }), ...(using && { using }), share: this.#keys.share }; }
  /** 正在看的换了一家，页面要整张图重新取 */
  #reroute() {
    let moved = false; for (const [symbol, all] of this.#charts) for (const one of all) { const now = this.#pick(symbol, one.interval); if (now !== one.via) { one.via = now; one.last = 0; if (now) moved = true; } }
    if (moved) this.#moved.forEach(f => f()); const on = ORDER.map(h => this.#keys.meter(h.id)).filter(m => m.on); this.#set(on.length && on.every(m => m.stuck === 'down') ? 'offline' : 'live');
  }
  #set(s: FeedStatus) { if (s !== this.#status) { this.#status = s; this.#told.forEach(f => f(s)); } }
  /** 没有这个品种的记下来，下次直接问别家 */
  async #try<T>(id: KeyId, symbol: string, want: Interval | 'quote', job: () => Promise<T>): Promise<T> { try { return await job(); } catch (e) { if (e instanceof Away && e.fault === 'none') { this.#lacks.set(`${id} ${symbol} ${want}`, this.#now()); } throw e; } }

  // ---- K 线 ----
  /** 存着的那一段还算不算新 */
  #good(key: string, id: KeyId, t: Tail, opts?: FetchOpts): boolean {
    const now = this.#now(), { phase, close } = usSession(now), done = close + SETTLE; if (opts?.background || opts?.quiet) { if (now - t.at < HOUR) return true; }
    if (!STOCK_FEEDS[id]!.today) return now - t.at < HOUR; if (now < done) return now - t.at < MIN; if (phase !== 'regular') return t.at > done;
    const d = this.#days.get(key); return now - t.at < MIN || t.at > done && !!d && now - d.at < 1.5 * MIN;
  }
  /** 当天的用每分钟问回来的那份补上 */
  #fill(key: string, interval: Interval, bars: Candle[], at: number): Candle[] {
    const d = this.#days.get(key); if (!d?.bars.length || d.at < at) return bars; const today = aggregate(d.bars, interval), from = today[0]!.time; return from < (bars.at(-1)?.time ?? 0) - DAY ? bars : [...bars.filter(c => c.time < from), ...today];
  }
  async getCandles(symbol: string, interval: Interval, range: Range, opts?: FetchOpts) { return (await this.deep(symbol, interval, range, opts)).bars.filter(c => c.time >= range[0] && c.time < range[1]); }
  /** 多给的也给出来，反正只算一次。from 是从哪里开始是完整的 */
  async deep(routed: string, interval: Interval, [from, to]: Range, opts?: FetchOpts): Promise<{ bars: Candle[]; from: number }> {
    const [symbol, id] = split(routed), feed = STOCK_FEEDS[id]!, m = this.#keys.meter(id), now = this.#now(), newest = to > now - intervalMs(interval), key = `${routed} ${interval}`, t = this.#tails.get(key);
    if (newest && t && t.from <= from && this.#good(routed, id, t, opts)) return { bars: this.#fill(routed, interval, t.bars, t.at), from: t.from };
    let bars: Candle[] = [], end = newest ? undefined : to, whole = false; const at = now, { phase, close } = usSession(now);
    // 它不给最近十几分钟的，先把今天的取来
    if (newest && feed.behind && (phase === 'regular' || now < close + 20 * MIN) && now - (this.#days.get(routed)?.at ?? 0) >= MIN) await this.#day(symbol, id, opts);
    for (let n = 0; n < feed.pages; n++) {
      const ask = `${key} ${end}`, got = await (this.#asking.get(ask) as ReturnType<StockFeed['page']> | undefined ?? (() => { const job = this.#try(id, symbol, interval, () => feed.page(m, symbol, interval, end, this.#now(), opts)).finally(() => this.#asking.delete(ask)); if (!opts?.signal) this.#asking.set(ask, job); return job; })());
      const older = got.bars.filter(c => !bars.length || c.time < bars[0]!.time); bars = [...older, ...bars]; if (got.whole) { whole = true; break; } if (!older.length || older[0]!.time <= from) break; end = older[0]!.time;
    }
    const start = whole ? Math.min(from, bars[0]?.time ?? from) : bars[0]?.time ?? from;
    if (newest && bars.length) { const last = bars.slice(-TAIL); this.#tails.delete(key); this.#tails.set(key, { at, from: last.length < bars.length ? last[0]!.time : start, bars: last }); if (this.#tails.size > 60) this.#tails.delete(this.#tails.keys().next().value!); if (interval === '1d') this.#close(symbol, id, bars); }
    return { bars: newest ? this.#fill(routed, interval, bars, at) : bars, from: start };
  }
  /** 只有收盘数据的几家，日线里就有报价，不用再问 */
  #close(symbol: string, id: KeyId, bars: Candle[]) { const a = bars.at(-1)!, b = bars.at(-2); if (!STOCK_FEEDS[id]!.today && b && this.#pick(symbol, 'quote') === undefined) this.#give(symbol, { last: a.close, prev: b.close, high: a.high, low: a.low, turnover: a.close * a.volume, via: id }); }
  earliest(interval: Interval, now: number, routed = '') { return STOCK_FEEDS[split(routed)[1]]!.first(interval, now); }

  // ---- 实时 ----
  subscribeCandle(symbol: string, interval: Interval, on: (c: Candle) => void): Unsubscribe {
    const all = this.#charts.get(symbol) ?? new Set<Sub>(), one: Sub = { interval, on, last: 0, via: this.#pick(symbol, interval) }; this.#charts.set(symbol, all.add(one)); this.#wake();
    return () => { all.delete(one); if (!all.size && this.#charts.get(symbol) === all) this.#charts.delete(symbol); };
  }
  subscribeQuote(symbol: string, on: (q: Quote) => void): Unsubscribe {
    const all = this.#watch.get(symbol) ?? new Set(); this.#watch.set(symbol, all.add(on)); const had = this.#quotes.get(symbol); if (had) queueMicrotask(() => { if (all.has(on)) on(had.q); }); this.#wake();
    return () => { all.delete(on); if (!all.size && this.#watch.get(symbol) === all) this.#watch.delete(symbol); };
  }
  #give(symbol: string, q: Quote) { this.#quotes.delete(symbol); this.#quotes.set(symbol, { at: this.#now(), q }); this.#soon(); this.#watch.get(symbol)?.forEach(f => f(q)); }
  #soon() { this.#keeping ??= setTimeout(() => this.#keepQuotes(), 3000).unref(); }
  #keepQuotes() { clearTimeout(this.#keeping); this.#keeping = undefined; if (this.#dir) try { mkdirSync(this.#dir, { recursive: true }); writeFileSync(join(this.#dir, 'quotes.json'), JSON.stringify([...this.#quotes].slice(-600).map(([s, { at, q }]) => [s, at, q]))); } catch { /* 存不下就下次重新问 */ } }
  #wake() { if (this.#timer && !this.#busy && this.on) queueMicrotask(() => void this.tick()); }

  /** 一次只能问一个的几家，现在最该问的是哪一个 */
  #next(id: KeyId, charts: string[], rest: string[]): { symbol: string; what: 'day' | 'quote' } | undefined {
    const m = this.#keys.meter(id), live = !!STOCK_FEEDS[id]!.today, now = this.#now(), { phase, close } = usSession(now), open = live && phase === 'regular', done = close + (live ? SETTLE : 2 * HOUR), age = (s: string) => now - (this.#days.get(s + suffix(id))?.at ?? 0);
    // 昨收换了没有：开盘以后要有一份今天的，收盘以后要有一份收盘后的
    const since = open ? usOpen(now) + MIN : now < done ? live ? close - HOUR : usSession(close - 1).close : done, stale = (s: string) => (this.#quotes.get(s)?.at ?? -1) < since && (!open || now >= since), missing = [...charts, ...rest].find(s => !this.#quotes.has(s)) ?? charts.find(stale); if (missing) return { symbol: missing, what: 'quote' };
    const left = Math.max(1, m.left - RESERVE * m.daily), minutes = open ? Math.max(1, (close + DAY - now) % DAY / MIN) : 1, pace = m.daily ? charts.length * minutes * MIN / left : 0;
    const due = live && charts.filter(s => open ? now >= usOpen(now) + MIN && age(s) >= Math.max(MIN, pace) : /* 收盘后补最后一次 */ this.#days.has(s + suffix(id)) && this.#days.get(s + suffix(id))!.at < done && now >= done).sort((a, b) => age(b) - age(a))[0]; if (due) return { symbol: due, what: 'day' };
    const spare = Math.max(1, left - charts.length * minutes), old = (s: string) => now - (this.#quotes.get(s)?.at ?? 0), gap = Math.max(10 * MIN, m.daily ? rest.length * minutes * MIN / spare : 0);
    const late = rest.filter(s => open ? now >= since && old(s) >= gap : now >= done && stale(s)).sort((a, b) => old(b) - old(a))[0]; return late ? { symbol: late, what: 'quote' } : undefined;
  }
  /** 每隔几秒看一次有没有该问的。没什么要问的就什么都不做 */
  async tick(): Promise<void> {
    if (this.#busy || this.#stopped || !this.on) return; this.#busy = true;
    try {
      for (const h of ORDER) void this.#keys.meter(h.id).probe(); this.#reroute(); const now = this.#now(), all = [...new Set([...this.#charts.keys(), ...this.#watch.keys()])], by = new Map<KeyId, string[]>(); for (const s of all) { const id = this.#pick(s, 'quote'); if (id) by.set(id, [...by.get(id) ?? [], s]); }
      for (const [id, symbols] of by) {
        const f = STOCK_FEEDS[id]!, m = this.#keys.meter(id); if (m.room <= Math.min(2, Math.floor(m.most / 4)) || m.daily && m.left <= RESERVE * m.daily) continue;
        if (f.quotes) { await this.#many(id, f, symbols, now); continue; }
        const ok = symbols.filter(s => now - (this.#failed.get(s) ?? -Infinity) > 2 * MIN), next = this.#next(id, ok.filter(s => this.#charts.has(s)), ok.filter(s => !this.#charts.has(s))); if (!next) continue;
        try { if (next.what === 'day') await this.#day(next.symbol, id, { keep: RESERVE }); else { const q = await this.#try(id, next.symbol, 'quote', () => f.quote!(m, next.symbol, { keep: RESERVE })); if (!q) throw new Error('美股没有给出报价'); this.#give(next.symbol, { ...q, via: id }); } this.#failed.delete(next.symbol); }
        catch (e) { this.#failed.set(next.symbol, this.#now()); console.warn('美股没有取到', next.symbol, (e as Error).message); }
      }
    } catch (e) { console.warn('美股没有取到', (e as Error).message); } finally { this.#busy = false; }
  }
  /** 一次能问很多个的：先要有昨收和今天的高低，开盘时再每隔几秒问一次最新价 */
  async #many(id: KeyId, f: StockFeed, symbols: string[], now: number) {
    const m = this.#keys.meter(id), { phase, close } = usSession(now), open = phase === 'regular' && !!f.today, done = close + (f.today ? 20 * MIN : 4 * HOUR), since = open ? now - 2 * MIN : now >= done ? done : f.today && now >= close ? now - 2 * MIN : usSession(close - 1).close;
    const fit = (s: string) => { const had = this.#quotes.get(s); return !!had && had.at >= since && had.q.via === id; }, stale = symbols.filter(s => !fit(s) && now - (this.#failed.get(s) ?? -Infinity) > (f.today ? 2 * MIN : HOUR));
    if (stale.length && (f.today || now - this.#boardAt > 10 * MIN)) {
      if (!f.today) this.#boardAt = now;
      for (let i = 0; i < stale.length; i += 100) { const part = stale.slice(i, i + 100), got = await f.quotes!(m, part, now, { keep: RESERVE }); for (const s of part) { const q = got.get(s), fresh = open && this.#days.get(s + suffix(id))?.bars.at(-1)?.close; if (q) { this.#failed.delete(s); const last = fresh || q.last; this.#give(s, { ...q, last, high: Math.max(q.high!, last), low: Math.min(q.low!, last), via: id }); } else this.#failed.set(s, now); } }
    }
    if (!f.today) return; const charts = symbols.filter(s => this.#charts.has(s));
    for (const s of charts) { const at = this.#full.get(s + suffix(id)) ?? 0; if (open ? now >= usOpen(now) + MIN && now - at >= MIN : at > 0 && at < done && now >= done) await this.#day(s, id, { keep: RESERVE }); }
    if (!open || !f.lasts || now - this.#lastsAt < 2500) return; this.#lastsAt = now; const [start, stop] = dayHours(now);
    for (let i = 0; i < symbols.length; i += 100) for (const [s, { at, price }] of await f.lasts(m, symbols.slice(i, i + 100), { keep: RESERVE })) {
      if (at < start || at >= stop) continue; const had = this.#quotes.get(s)?.q; if (had && had.last !== price) this.#give(s, { ...had, last: price, high: Math.max(had.high ?? price, price), low: Math.min(had.low || price, price) });
      const d = this.#days.get(s + suffix(id)), last = d?.bars.at(-1), time = Math.floor(at / MIN) * MIN; if (!d || !last || time < last.time || last.close === price && time === last.time) continue;
      this.#today(s, id, time === last.time ? [...d.bars.slice(0, -1), { ...last, close: price, high: Math.max(last.high, price), low: Math.min(last.low, price) }] : [...d.bars, { time, open: price, high: price, low: price, close: price, volume: 0 }]);
    }
  }
  /** 什么时候整个取过一次今天的 */
  readonly #full = new Map<string, number>();
  #day(symbol: string, id: KeyId, opts?: FetchOpts & { keep?: number }): Promise<void> {
    const key = `day ${symbol}${suffix(id)}`; return this.#asking.get(key) as Promise<void> | undefined ?? (() => { const job = this.#try(id, symbol, '1m', () => STOCK_FEEDS[id]!.today!(this.#keys.meter(id), symbol, this.#now(), opts)).then(all => { this.#full.set(symbol + suffix(id), this.#now()); this.#today(symbol, id, all); }).finally(() => this.#asking.delete(key)); this.#asking.set(key, job); return job; })();
  }
  #today(symbol: string, id: KeyId, all: Candle[]) {
    const last = all.at(-1); if (!last) return; const day = Math.floor(last.time / DAY), bars = all.filter(c => Math.floor(c.time / DAY) === day); this.#days.set(symbol + suffix(id), { at: this.#now(), bars });
    for (const one of this.#charts.get(symbol) ?? []) { if (one.via !== id) continue; const list = aggregate(bars, one.interval), from = one.last || (list.at(-2) ?? list.at(-1)!).time; for (const c of list) if (c.time >= from) one.on(c); one.last = list.at(-1)!.time; }
    const had = this.#quotes.get(symbol)?.q, [d] = aggregate(bars, '1d'); if (had && d && this.#pick(symbol, 'quote') === id) this.#give(symbol, { ...had, last: d.close, high: Math.max(d.high, had.high ?? 0), low: Math.min(d.low, had.low || Infinity), turnover: Math.max(had.turnover, d.close * d.volume), via: id });
  }
  async allQuotes(): Promise<[string, Quote][]> { return this.#keys.picked.flatMap(({ c }) => { const q = this.#quotes.get(c); return q ? [[c, q.q] as [string, Quote]] : []; }); }

  // ---- 名单 ----
  #instrument({ c, n }: Listed): Instrument { const small = (this.#quotes.get(c)?.q.last ?? 1) < 1; return { id: `us:${c}`, code: c, name: n, kind: 'stock', underlying: c.replace('.', ''), priceTick: small ? 1e-4 : .01, pricePrecision: small ? 4 : 2, volumePrecision: 0, session: 'us-equity' }; }
  /** 只列看过的。全部有一万多个，都列出来别的地方会很慢，要看别的去搜 */
  async listInstruments() { return this.on ? this.#keys.picked.map(p => this.#instrument(p)) : []; }
  /** 全部美股和 ETF，一周取一次，不用密钥，也不算次数 */
  #all(): Promise<Listed[]> {
    return this.#list ??= (async () => {
      const file = this.#dir && join(this.#dir, 'list.json'), kept = (() => { try { return file ? JSON.parse(readFileSync(file, 'utf8')) as { at: number; all: Listed[] } : undefined; } catch { return undefined; } })(); if (kept?.all.length && this.#now() - kept.at < 7 * DAY) return kept.all;
      try {
        const all = new Map<string, Listed>(); for (const kind of ['stocks', 'etf']) {
          const r = await this.#keys.fetch(`${this.#url}/${kind}?country=United%20States`, { ...(!this.#keys.web && { headers: { 'user-agent': 'OpenMarket/1.0' } }), signal: AbortSignal.timeout(60_000) }); if (!r.ok) throw new Error(`名单返回 ${r.status}`);
          for (const x of (await r.json() as { data?: { symbol: string; name: string; exchange: string; type?: string }[] }).data ?? []) if (EXCHANGES.has(x.exchange) && /^[A-Z]{1,5}(\.[A-Z])?$/.test(x.symbol) && !/Warrant|Preferred|Right|Unit/i.test(x.type ?? '') && !all.has(x.symbol)) { const code = x.symbol.replace('.', ''), cn = cnName(code, true); all.set(x.symbol, { c: x.symbol, n: cn === code ? x.name : cn }); }
        }
        if (!all.size) throw new Error('名单是空的'); const list = [...all.values()]; if (file) { mkdirSync(this.#dir!, { recursive: true }); writeFileSync(file, JSON.stringify({ at: this.#now(), all: list })); } return list;
      } catch (e) { this.#list = undefined; if (kept?.all.length) return kept.all; console.warn('美股名单没有取到', (e as Error).message); throw new Error('美股名单暂时取不到，过一会儿再试'); }
    })();
  }
  /** 按代码和名字找，最像的在前 */
  async find(text: string, limit = 20): Promise<Instrument[]> {
    const q = text.trim().toLowerCase(), flat = q.replace(/[.\s]/g, ''); if (!this.on || !flat) return []; const hits: { p: Listed; s: number }[] = [];
    for (const p of await this.#all()) {
      const code = p.c.toLowerCase().replace('.', ''), name = p.n.toLowerCase(), known = assetName(p.c.replace('.', ''), false), also = known ? [known.zh, known.en, ...known.also].map(s => s.toLowerCase()) : [];
      const s = code === flat ? 0 : also.includes(q) || name === q ? 1 : code.startsWith(flat) ? 2 + code.length / 100 : name.startsWith(q) || also.some(a => a.startsWith(q)) ? 3 : q.length > 1 && (name.includes(q) || also.some(a => a.includes(q))) ? 4 : -1; if (s >= 0) hits.push({ p, s });
    }
    return hits.sort((a, b) => a.s - b.s || a.p.c.length - b.p.c.length).slice(0, limit).map(h => this.#instrument(h.p));
  }
  /** 开始看这一只。没有这个代码时返回 undefined */
  async pick(code: string): Promise<Instrument | undefined> {
    if (!this.on) return; const had = this.#keys.picked.find(p => p.c === code), p = had ?? (await this.#all()).find(x => x.c === code); if (!p) return; if (!had) this.#keys.pick(p); return this.#instrument(p);
  }

  subscribeBook() { return () => {}; }
  subscribeTrades() { return () => {}; }
  async recentTrades() { return []; }
  /** 不是一直连着的，只有连不上时才在底栏显示 */
  get idle() { return !this.on || this.#status === 'live'; }
  status() { return this.#status; }
  onStatus(f: (s: FeedStatus) => void) { this.#told.push(f); }
  onResync(f: () => void) { this.#moved.push(f); }
  start() { this.#timer ??= setInterval(() => void this.tick(), 3000).unref(); }
  stop() { this.#stopped = true; clearInterval(this.#timer); if (this.#keeping) this.#keepQuotes(); this.#keys.stop(); }
}
