import { eventIn } from './api.ts';
import { WINDOW } from './elsewhere.ts';
import { useCallback, useRef, useSyncExternalStore } from 'react';
import { Burst, LastBar } from './burst.ts';
import type { AlertEvent, Book, Candle, ClientMessage, DepthView, FeedStatus, Quote, ServerMessage, Shared, SymbolId, Trade } from '@om/shared';

type Topic = { channel: 'quote'; symbol: SymbolId } | { channel: 'candle'; symbol: SymbolId; interval: string } | { channel: 'book'; symbol: SymbolId; step: number } | { channel: 'depth'; symbol: SymbolId; range: number } | { channel: 'trades'; symbol: SymbolId };
const keyOf = (t: Topic) => `${t.channel} ${t.symbol} ${t.channel === 'candle' ? t.interval : t.channel === 'book' ? t.step : t.channel === 'depth' ? t.range : ''}`;

class Emitter<T> {
  #set = new Set<(v: T) => void>();
  on = (f: (v: T) => void) => { this.#set.add(f); return () => { this.#set.delete(f); }; };
  emit(v: T) { this.#set.forEach(f => f(v)); }
}

/** 到本机后台的唯一连接。断开后自动重连，恢复订阅，并通知图表补数据。 */
class Feed {
  #ws: WebSocket | null = null; #opened = false; #delay = 500;
  readonly #topics = new Map<string, { topic: Topic; handlers: Set<(v: any) => void> }>();
  readonly quotes = new Map<SymbolId, Quote>();
  /** 一瞬间来的很多价格合在一起通知，页面只画一次 */
  readonly #burst = new Burst(); readonly #bars = new LastBar<Candle>(this.#burst, (key, c) => this.#topics.get(key)?.handlers.forEach(f => f(c)));
  readonly alertsChanged = new Emitter<void>();
  /** 别的窗口存了东西。重新连上时不知道错过了什么，算 all */
  readonly changed = new Emitter<{ what: Shared; symbol?: SymbolId }>();
  readonly fired = new Emitter<AlertEvent>();
  readonly statusChanged = new Emitter<void>();
  /** 参数是数据源名称，"*" 表示全部 */
  readonly resync = new Emitter<string>();
  /** 每次变化都换新对象，React 靠引用判断更新 */
  state: { connected: boolean; providers: Record<string, FeedStatus>; /** 真实时间比这台电脑多多少毫秒 */ off: number } = { connected: false, providers: {}, off: 0 };

  // 测试里没有网页地址，不连
  constructor() { if (typeof location !== 'undefined') this.#connect(); }

  #setState(s: Partial<Feed['state']>) { this.state = { ...this.state, ...s }; this.statusChanged.emit(); }
  #send(op: 'sub' | 'unsub', topic: Topic) { if (this.#ws?.readyState === WebSocket.OPEN) this.#ws.send(JSON.stringify({ op, ...topic } satisfies ClientMessage)); }

  /** 品种名单变了。刚才没有名单时订不上的再订一次，订着的后台会略过 */
  renew() { for (const { topic } of this.#topics.values()) this.#send('sub', topic); }

  #connect() {
    const ws = this.#ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?window=${WINDOW}`);
    ws.onopen = () => {
      this.#delay = 500;
      this.#setState({ connected: true, off: 0 });
      for (const { topic } of this.#topics.values()) this.#send('sub', topic);
      if (this.#opened) { this.resync.emit('*'); this.changed.emit({ what: 'all' }); }
      this.#opened = true;
    };
    ws.onmessage = e => {
      const m = JSON.parse(e.data) as ServerMessage;
      if (m.type === 'candle') this.#bars.put(keyOf({ channel: 'candle', symbol: m.symbol, interval: m.interval }), m.candle);
      else if (m.type === 'book') this.#dispatch({ channel: 'book', symbol: m.symbol, step: m.step }, m.book);
      else if (m.type === 'depth') this.#dispatch({ channel: 'depth', symbol: m.symbol, range: m.range }, m.depth);
      else if (m.type === 'trades') this.#dispatch({ channel: 'trades', symbol: m.symbol }, m);
      else if (m.type === 'quote') { this.quotes.set(m.symbol, m.quote); this.#burst.hit(m.symbol); }
      else if (m.type === 'status') this.#setState({ providers: { ...this.state.providers, [m.provider]: m.status } });
      else if (m.type === 'clock') this.#setState({ off: m.off });
      else if (m.type === 'resync') { this.#bars.flush(); this.resync.emit(m.provider); }
      else if (m.type === 'changed') this.changed.emit(m);
      else if (m.type === 'alerts') this.alertsChanged.emit();
      else if (m.type === 'alert') { this.fired.emit(eventIn(m.event)); this.alertsChanged.emit(); }
      else console.warn(m.message);
    };
    ws.onclose = () => {
      this.#bars.flush();
      this.#setState({ connected: false });
      setTimeout(() => this.#connect(), this.#delay);
      this.#delay = Math.min(5000, this.#delay * 2);
    };
  }
  #dispatch(t: Topic, v: unknown) { this.#topics.get(keyOf(t))?.handlers.forEach(f => f(v)); }

  #subscribe(topic: Topic, handler: (v: any) => void) {
    const key = keyOf(topic);
    let entry = this.#topics.get(key);
    if (!entry) { this.#topics.set(key, entry = { topic, handlers: new Set() }); this.#send('sub', topic); }
    entry.handlers.add(handler);
    return () => {
      entry.handlers.delete(handler);
      if (!entry.handlers.size && this.#topics.get(key) === entry) { this.#topics.delete(key); this.#send('unsub', topic); }
    };
  }
  onCandle(symbol: SymbolId, interval: string, f: (c: Candle) => void) { const t: Topic = { channel: 'candle', symbol, interval }, off = this.#subscribe(t, f), key = keyOf(t); if (this.#topics.get(key)!.handlers.size === 1) this.#barOff.set(key, this.#bars.on(key)); return () => { off(); if (!this.#topics.has(key)) { this.#barOff.get(key)?.(); this.#barOff.delete(key); } }; }
  readonly #barOff = new Map<string, () => void>();
  onBook(symbol: SymbolId, step: number, f: (b: Book | null) => void) { return this.#subscribe({ channel: 'book', symbol, step }, f); }
  onDepth(symbol: SymbolId, range: number, f: (d: DepthView | null) => void) { return this.#subscribe({ channel: 'depth', symbol, range }, f); }
  onTrades(symbol: SymbolId, f: (m: { trades: Trade[]; reset?: boolean }) => void) { return this.#subscribe({ channel: 'trades', symbol }, f); }
  watchQuote(symbol: SymbolId, f: () => void) {
    if (symbol.startsWith('tv-row:')) return () => {};
    const off = this.#burst.on(symbol, f), stop = this.#subscribe({ channel: 'quote', symbol }, () => {});
    return () => { off(); stop(); };
  }
}

export const feed = new Feed();

const subscribers = new Map<SymbolId, (f: () => void) => () => void>();
const subscriberOf = (s: SymbolId) => { let f = subscribers.get(s); if (!f) subscribers.set(s, f = cb => feed.watchQuote(s, cb)); return f; };
/** live 是假的时停在上一次的价，屏幕外的行不用跟着重画。行情照样订着，排序要用 */
export function useQuote(symbol: SymbolId, live = true): Quote | undefined {
  const last = useRef<{ symbol: SymbolId; q: Quote | undefined }>(undefined);
  return useSyncExternalStore(subscriberOf(symbol), useCallback(() => { const had = last.current; if (!live && had?.symbol === symbol && had.q) return had.q; const q = feed.quotes.get(symbol); last.current = { symbol, q }; return q; }, [symbol, live]));
}
export const useFeedState = () => useSyncExternalStore(feed.statusChanged.on, () => feed.state);
