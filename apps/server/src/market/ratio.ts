import { combine, finerOf, isSigned, floorTime, intervalMs, joinInstruments, merge, providersOf, refine, type Candle, type HistoryPage, type Instrument, type Interval, type Legs, type Op, type Pair, type Quote, type SymbolId } from '@om/shared';
import type { FetchOpts } from '../providers/http.ts';
import type { Unsubscribe } from '../providers/provider.ts';

/** 普通品种的行情，由 Market 提供 */
export interface Legwork {
  page(id: SymbolId, interval: Interval, to: number | undefined, limit: number, opts?: FetchOpts): Promise<HistoryPage>;
  range(id: SymbolId, interval: Interval, from: number, to: number, opts?: FetchOpts): Promise<Candle[]>;
  subscribeCandle(id: SymbolId, interval: Interval, on: (c: Candle) => void): Unsubscribe;
  subscribeQuote(id: SymbolId, on: (q: Quote) => void): Unsubscribe;
  /** 这一家的连接正常，价格是新的 */
  fresh(provider: string): boolean;
  onResync(f: (provider: string) => void): Unsubscribe;
  now(): number;
}
/** 小周期最多往回用这么多根，更早的直接相除，不然第一次打开要等很久 */
const DEEP = 4000, TRIES = 5, RETRY = 5000, EMPTY = 2000;

/** 几个品种相除或相减。开盘和收盘是准的，最高和最低用小周期找 */
export class Ratio {
  readonly #work: Legwork; readonly #known = new Map<SymbolId, Instrument>();
  constructor(work: Legwork) { this.#work = work; }

  /** 小数位按现在的比值定，第一次问的时候取 */
  async instrument(op: Op, ...legs: Legs<Instrument>): Promise<Instrument> {
    const plain = joinInstruments(op, legs), old = this.#known.get(plain.id); if (op === 'spread') return plain; if (old && legs.every((l, k) => old.legs![k] === l)) return old;
    try {
      const last = (await Promise.all(legs.map(i => this.#work.page(i.id, '1d', undefined, 1)))).map(p => p.candles.at(-1)?.close);
      if (!last.every(v => v)) return plain; const made = joinInstruments(op, legs, combine(op, ...last as number[])); this.#known.set(plain.id, made); return made;
    } catch { return this.guess(op, ...legs); }
  }
  /** 马上要用、不能等的时候 */
  guess(op: Op, ...legs: Legs<Instrument>): Instrument { const i = joinInstruments(op, legs); return this.#known.get(i.id) ?? i; }

  async #refined({ op, legs }: Pair, interval: Interval, whole: Candle[], opts?: FetchOpts): Promise<Candle[]> {
    const finer = finerOf(interval), now = this.#work.now(); if (!finer || !whole.length) return whole;
    const from = Math.max(whole[0]!.time, floorTime(interval, now - DEEP * intervalMs(finer)) + intervalMs(interval)), to = Math.min(now + 1, whole.at(-1)!.time + intervalMs(interval)); if (from >= to) return whole;
    try {
      const got = await Promise.all(legs.map(id => this.#work.range(id, finer, from, to, opts)));
      return refine(whole, merge(op, ...got), interval, finer, now);
    } catch (e) {
      // 只影响影线长短，不值得让整张图打不开
      if (opts?.signal?.aborted) throw e; console.warn('比值或价差的高低价只能估算', op, legs.join('，'), interval, (e as Error).message); return whole;
    }
  }

  async page(pair: Pair, interval: Interval, to: number | undefined, limit: number, opts?: FetchOpts): Promise<HistoryPage> {
    const { op, legs } = pair;
    // 几边的时间可能完全错开，往前多找几次
    for (let i = 0; i < TRIES; i++) {
      const got = await Promise.all(legs.map(id => this.#work.page(id, interval, to, limit, opts)));
      if (got.some(p => !p.candles.length)) break;
      const from = Math.max(...got.map(p => p.candles[0]!.time)), whole = merge(op, ...got.map(p => p.candles));
      if (whole.length) return { candles: await this.#refined(pair, interval, whole, opts), hasMore: got.every(p => p.hasMore) };
      to = from;
    }
    return { candles: [], hasMore: false };
  }
  async range(pair: Pair, interval: Interval, from: number, to: number, opts?: FetchOpts): Promise<Candle[]> {
    const got = await Promise.all(pair.legs.map(id => this.#work.range(id, interval, from, to, opts)));
    return this.#refined(pair, interval, merge(pair.op, ...got), opts);
  }

  subscribeQuote({ op, legs }: Pair, on: (q: Quote) => void): Unsubscribe {
    const last: (Quote | undefined)[] = legs.map(() => undefined), sources = legs.map(id => providersOf(id)[0]!);
    // 断开的那边价格是旧的，不拿来算
    const lost = this.#work.onResync(p => sources.forEach((s, k) => { if (s === p) last[k] = undefined; }));
    const stops = legs.map((id, k) => this.#work.subscribeQuote(id, q => {
      last[k] = q; if (!last.every(x => x !== undefined && x.last > 0) || !sources.every(s => this.#work.fresh(s))) return;
      // 不知道昨天的价时：比值给 0；价差本来就可能是 0，所以给空的
      on({ last: combine(op, ...last.map(x => x!.last)), prev: last.every(x => x!.prev > 0) ? combine(op, ...last.map(x => x!.prev)) : isSigned(op) ? NaN : 0, turnover: 0 });
    }));
    return () => { lost(); stops.forEach(f => f()); };
  }

  /** 每一边都有了同一根才推。中途开始看或重连后，先从历史里补上这一根已经走过的高低 */
  subscribeCandle(pair: Pair, interval: Interval, on: (c: Candle) => void): Unsubscribe {
    const { op, legs } = pair;
    const last: (Candle | undefined)[] = legs.map(() => undefined), sources = legs.map(id => providersOf(id)[0]!);
    let bar: { time: number; high: number; low: number } | undefined, loading = false, closed = false, wait = 0, round = 0;
    const emit = () => {
      if (closed || !bar || !last.every(c => c !== undefined && c.time === bar!.time) || !sources.every(s => this.#work.fresh(s))) return;
      const open = combine(op, ...last.map(c => c!.open)), close = combine(op, ...last.map(c => c!.close)); bar.high = Math.max(bar.high, open, close); bar.low = Math.min(bar.low, open, close);
      on({ time: bar.time, open, high: bar.high, low: bar.low, close, volume: 0 });
    };
    const load = async (time: number) => {
      if (loading || this.#work.now() < wait) return; loading = true; const mine = round;
      try {
        const got = await Promise.all(legs.map(id => this.#work.range(id, interval, time, this.#work.now() + 1))), whole = merge(op, ...got), [past] = await this.#refined(pair, interval, whole.filter(c => c.time === time));
        if (closed || mine !== round) return;
        // 取的时候来的更新比历史新
        got.forEach((g, k) => { const c = g.at(-1); if (c && (last[k]?.time ?? -1) < c.time) last[k] = c; });
        const both = Math.min(...last.map(c => c?.time ?? -1)); if (past && both === time) { bar = { time, high: past.high, low: past.low }; emit(); } else wait = this.#work.now() + EMPTY;
      } catch (e) { wait = this.#work.now() + RETRY; console.warn('比值或价差没有接上，稍后重试', op, legs.join('，'), interval, (e as Error).message); }
      finally { loading = false; }
    };
    const step = () => {
      const times = last.map(c => c?.time ?? -1), time = Math.max(...times);
      if (bar?.time === time) return emit();
      // 从头看着开始的新一根，不用去取历史
      if (bar && times.every(t => t === time)) { bar = { time, high: -Infinity, low: Infinity }; return emit(); }
      // 一边还没走到这一根时等它
      if (!bar && (times.includes(-1) || times.every(t => t === time))) void load(time);
    };
    const stops = legs.map((id, k) => this.#work.subscribeCandle(id, interval, c => { if (c.time < (last[k]?.time ?? -1)) return; last[k] = c; step(); }));
    const lost = this.#work.onResync(p => { if (!sources.includes(p)) return; sources.forEach((s, k) => { if (s === p) last[k] = undefined; }); bar = undefined; round++; });
    return () => { closed = true; lost(); stops.forEach(f => f()); };
  }
}
