import { autoRange, depthView, mergeLevels, mergeTrades, type Book, type DepthView, type Trade } from '@om/shared';
import type { MarketProvider, Unsubscribe } from '../providers/provider.ts';

export type BookEvent = Book | null;
/** 从旧到新。reset 表示完整的列表 */
export interface TradeEvent { trades: Trade[]; reset?: boolean }

interface BookEntry { listeners: Set<{ on: (b: Book | null) => void }>; book: Book | null | undefined; stop: Unsubscribe; idle?: NodeJS.Timeout }
interface TradeEntry { provider: MarketProvider; symbol: string; listeners: Set<(e: TradeEvent) => void>; list: Trade[]; ready: boolean; pending: Trade[]; flush?: NodeJS.Timeout; stop: Unsubscribe; idle?: NodeJS.Timeout }

/** 换合并价格或刷新页面时，马上又会要同一个，先留着不用重新取 */
const LINGER = 5000, BATCH = 100, DEPTH_EVERY = 200;

/** 盘口和成交：同一个品种只向交易所要一份，分给各个页面。只放在内存里 */
export class Depth {
  readonly #books = new Map<string, BookEntry>(); readonly #trades = new Map<string, TradeEntry>();

  book(p: MarketProvider, symbol: string, step: number, on: (e: BookEvent) => void): Unsubscribe { return this.#raw(p, symbol, step, b => on(view(b, step))); }

  /** 深度图。range 是离中间价多远，0 是自动 */
  depth(p: MarketProvider, symbol: string, range: number, on: (e: DepthView | null) => void): Unsubscribe {
    let book: Book | null = null, auto: number | undefined, timer: NodeJS.Timeout | undefined, last = 0;
    // 用的时候才算，这时 book 里已经是最新的
    const send = () => { timer = undefined; last = Date.now(); if (book) on(depthView(book, range || (auto = autoRange(book, auto)))); };
    const off = this.#raw(p, symbol, p.depthStep?.(symbol, range) ?? 1, b => {
      book = b; if (!b) { clearTimeout(timer); timer = undefined; on(null); } else timer ??= setTimeout(send, Math.max(0, last + DEPTH_EVERY - Date.now()));
    });
    return () => { clearTimeout(timer); off(); };
  }

  #raw(p: MarketProvider, symbol: string, step: number, on: (b: Book | null) => void): Unsubscribe {
    // 交易所帮忙合并的，每种合并是不同的数据
    const key = `${p.id} ${symbol}${p.mergesBook ? ` ${step}` : ''}`;
    let e = this.#books.get(key);
    if (!e) {
      const entry: BookEntry = e = { listeners: new Set(), book: undefined, stop: () => {} }; this.#books.set(key, entry);
      entry.stop = p.subscribeBook(symbol, step, b => { entry.book = b; for (const l of entry.listeners) l.on(b); });
    }
    const entry = e, me = { on };
    clearTimeout(entry.idle); entry.listeners.add(me);
    if (entry.book) on(entry.book);
    return () => {
      if (!entry.listeners.delete(me) || entry.listeners.size) return;
      entry.idle = setTimeout(() => { this.#books.delete(key); entry.stop(); }, p.mergesBook ? 0 : LINGER);
    };
  }

  trades(p: MarketProvider, symbol: string, on: (e: TradeEvent) => void): Unsubscribe {
    const key = `${p.id} ${symbol}`;
    let e = this.#trades.get(key);
    if (!e) {
      const entry: TradeEntry = e = { provider: p, symbol, listeners: new Set(), list: [], ready: false, pending: [], stop: () => {} }; this.#trades.set(key, entry);
      entry.stop = p.subscribeTrades(symbol, t => {
        entry.pending.push(...t);
        entry.flush ??= setTimeout(() => { entry.flush = undefined; this.#add(entry, entry.pending.splice(0)); }, BATCH);
      });
      void this.#load(entry);
    }
    const entry = e, own = (x: TradeEvent) => on(x);
    clearTimeout(entry.idle); entry.listeners.add(own);
    if (entry.ready || entry.list.length) on(whole(entry));
    return () => {
      if (!entry.listeners.delete(own) || entry.listeners.size) return;
      entry.idle = setTimeout(() => { this.#trades.delete(key); clearTimeout(entry.flush); entry.stop(); }, LINGER);
    };
  }

  #add(e: TradeEntry, add: Trade[]) {
    const old = e.list, top = old[0]?.time ?? -Infinity; e.list = mergeTrades(old, add);
    if (e.list === old) return;
    // 补进来的比已有的还旧，就整份换掉
    const known = new Set(old.map(t => t.id)), fresh = e.list.filter(t => !known.has(t.id)).reverse(), out = !old.length || fresh.some(t => t.time < top) ? whole(e) : { trades: fresh };
    e.listeners.forEach(f => f(out));
  }
  async #load(e: TradeEntry) {
    try { this.#add(e, await e.provider.recentTrades(e.symbol)); } catch (x) { console.warn('最近成交获取失败', e.symbol, (x as Error).message); }
    if (e.ready) return;
    e.ready = true; if (!e.list.length) e.listeners.forEach(f => f(whole(e)));
  }
  /** 断线期间漏掉的成交，重连后补上 */
  refill(p: MarketProvider) { for (const e of this.#trades.values()) if (e.provider === p) void this.#load(e); }
  stop() {
    for (const e of [...this.#books.values(), ...this.#trades.values()]) { clearTimeout(e.idle); e.stop(); }
    for (const e of this.#trades.values()) clearTimeout(e.flush);
    this.#books.clear(); this.#trades.clear();
  }
}
const whole = (e: TradeEntry): TradeEvent => ({ trades: [...e.list].reverse(), reset: true });
const view = (b: Book | null, step: number): BookEvent => {
  if (!b) return null;
  const spread = b.spread ?? (b.asks[0] && b.bids[0] ? b.asks[0][0] - b.bids[0][0] : undefined);
  return { bids: mergeLevels(b.bids, step, 'bids'), asks: mergeLevels(b.asks, step, 'asks'), ...(spread !== undefined && { spread }), ...(b.deep !== undefined && { near: b.near ?? 0, deep: b.deep }) };
};
