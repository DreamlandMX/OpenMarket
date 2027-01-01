import type { Agent } from 'node:https';
import { WebSocket } from 'ws';
import type { FeedStatus } from '@om/shared';
import type { Unsubscribe } from './provider.ts';

export interface StreamOptions {
  url: string;
  /** 把一批主题变成要发送的消息 */
  encode(op: 'subscribe' | 'unsubscribe', topics: string[]): string[];
  /** 解析一条消息，与行情无关的返回 null。一条里有几个品种时给几份 */
  decode(raw: string): Message | Message[] | null;
  /** 压缩过的先解开 */
  unpack?(raw: Buffer): string;
  /** 对方来问在不在时，要回什么 */
  answer?(raw: string): string | undefined;
  /** 应用层心跳。没有就用 WebSocket 自带的 ping */
  ping?: string;
  pingEvery?: number;
}

interface Message { topic: string; data: unknown }
type Handler = (data: any) => void;

const all = new Set<Stream>(); let agent: Agent | undefined;
/** 代理换了：都断开，按新的重新连 */
export function redial(by: Agent | undefined) { agent = by; for (const s of all) s.redial(); }

/** 自动重连的行情连接：同一主题只向上游订阅一次，重连后恢复全部订阅。 */
export class Stream {
  readonly #o: StreamOptions; readonly #topics = new Map<string, Set<Handler>>();
  #ws: WebSocket | null = null; #status: FeedStatus = 'offline'; #opened = false; #stopped = true;
  #attempt = 0; #lastSeen = 0; #retry?: NodeJS.Timeout; #beat?: NodeJS.Timeout; #flush?: NodeJS.Timeout;
  readonly #pending = new Map<string, 'subscribe' | 'unsubscribe'>();
  readonly #onStatus: ((s: FeedStatus) => void)[] = []; readonly #onResync: (() => void)[] = [];
  constructor(o: StreamOptions) { this.#o = o; }

  get status() { return this.#status; }
  onStatus(f: (s: FeedStatus) => void) { this.#onStatus.push(f); }
  onResync(f: () => void) { this.#onResync.push(f); }
  start() { if (this.#stopped) { this.#stopped = false; all.add(this); this.#connect(); } }
  redial() { if (this.#stopped) return; this.#attempt = 0; if (this.#ws && this.#ws.readyState !== WebSocket.CLOSED) this.#ws.terminate(); else { clearTimeout(this.#retry); this.#connect(); } }
  stop() {
    this.#stopped = true; all.delete(this);
    clearTimeout(this.#retry); clearTimeout(this.#flush); clearInterval(this.#beat);
    this.#ws?.terminate(); this.#ws = null;
  }

  subscribe(topic: string, on: Handler): Unsubscribe {
    let set = this.#topics.get(topic);
    if (!set) { this.#topics.set(topic, set = new Set()); this.#queue(topic, 'subscribe'); }
    // 每次订阅用独立的函数，同一个回调订阅两次也能分别取消
    const own: Handler = d => on(d);
    set.add(own);
    return () => {
      if (!set.delete(own) || set.size || this.#topics.get(topic) !== set) return;
      this.#topics.delete(topic); this.#queue(topic, 'unsubscribe');
    };
  }

  /** 重新订阅，让上游再给一次完整数据。还没连上时不用管，连上后会整体订阅 */
  refresh(topic: string) {
    if (this.#ws?.readyState !== WebSocket.OPEN || !this.#topics.has(topic) || this.#pending.has(topic)) return;
    this.#send('unsubscribe', [topic]); this.#send('subscribe', [topic]);
  }

  #queue(topic: string, op: 'subscribe' | 'unsubscribe') {
    // 还没发出去的一对订阅和取消可以互相抵消
    if (this.#pending.has(topic) && this.#pending.get(topic) !== op) this.#pending.delete(topic); else this.#pending.set(topic, op);
    // 合并发送：Binance 每秒最多接收 5 条消息
    this.#flush ??= setTimeout(() => {
      this.#flush = undefined;
      if (this.#ws?.readyState !== WebSocket.OPEN) return; // 连接后会整体重新订阅
      for (const op of ['unsubscribe', 'subscribe'] as const) this.#send(op, [...this.#pending].filter(p => p[1] === op).map(p => p[0]));
      this.#pending.clear();
    }, 250);
  }
  #send(op: 'subscribe' | 'unsubscribe', topics: string[]) {
    if (topics.length) for (const m of this.#o.encode(op, topics)) this.#ws!.send(m);
  }
  #set(s: FeedStatus) { if (s !== this.#status) { this.#status = s; this.#onStatus.forEach(f => f(s)); } }

  #connect() {
    const ws = this.#ws = new WebSocket(this.#o.url, { handshakeTimeout: 8000, /* ws 自己不认代理，要把带代理的那个给它 */ ...(agent && this.#o.url.startsWith('wss:') && { agent }) }), every = this.#o.pingEvery ?? 8000; let opened = Infinity;
    const seen = () => { this.#lastSeen = Date.now(); /* 连稳了才算好，免得一连上就断时一秒重连一次 */ if (this.#lastSeen - opened > 10_000) this.#attempt = 0; if (ws.readyState === WebSocket.OPEN) this.#set('live'); };
    const ping = () => { if (this.#o.ping) ws.send(this.#o.ping); else ws.ping(); };
    ws.on('open', () => {
      opened = Date.now();
      // 连上不等于有数据：收到第一条回应才算正常，所以立刻发一次心跳
      this.#pending.clear(); this.#send('subscribe', [...this.#topics.keys()]); this.#lastSeen = Date.now(); ping();
      if (this.#opened) this.#onResync.forEach(f => f());
      this.#opened = true;
      this.#beat = setInterval(() => {
        const idle = Date.now() - this.#lastSeen;
        if (idle > every * 2.5) return ws.terminate();
        if (idle > every * 1.5 && this.#status === 'live') this.#set('stale');
        ping();
      }, every);
    });
    ws.on('message', raw => {
      seen();
      let m: ReturnType<StreamOptions['decode']>;
      try { const text = this.#o.unpack ? this.#o.unpack(raw as Buffer) : raw.toString(), back = this.#o.answer?.(text); if (back !== undefined) { if (ws.readyState === WebSocket.OPEN) ws.send(back); return; } m = this.#o.decode(text); } catch (e) { console.warn('无法解析行情消息', this.#o.url, e); return; }
      if (m) for (const one of Array.isArray(m) ? m : [m]) for (const f of this.#topics.get(one.topic) ?? []) f(one.data);
    });
    ws.on('pong', seen);
    ws.on('error', e => { if (!this.#stopped) console.warn('行情连接出错', this.#o.url, e.message || (e as NodeJS.ErrnoException).code); });
    ws.on('close', () => {
      clearInterval(this.#beat);
      if (this.#stopped || this.#ws !== ws) return;
      this.#set('offline');
      this.#retry = setTimeout(() => this.#connect(), Math.min(15_000, 1000 * 2 ** this.#attempt++) * (0.7 + Math.random() * 0.3));
    });
  }
}
