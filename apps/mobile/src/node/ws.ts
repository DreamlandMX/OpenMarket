/* 手机上代替 ws 这个库。只做行情连接用到的那几样 */
/** Binance 问订阅了什么；Coinbase 两家取消一个没订阅过的，它会回答现在订阅了什么 */
export const askOf = (url: string) => url.includes('.exchange.coinbase.com') ? '{"type":"unsubscribe","channels":[{"name":"heartbeat","product_ids":["BTC-USD"]}]}' : url.includes('//advanced-trade-ws.coinbase.com') ? '{"type":"unsubscribe","channel":"heartbeats"}' : '{"method":"LIST_SUBSCRIPTIONS","id":0}';
type Listener = (v?: any) => void;
const all = new Set<Socket>();

class Socket {
  static readonly OPEN = 1;
  readonly #ws: globalThis.WebSocket; readonly #on = new Map<string, Listener[]>(); #over = false; #late: ReturnType<typeof setTimeout> | undefined;
  /** 最后一次收到东西的时间 */
  seen = Date.now();
  constructor(url: string, o: { handshakeTimeout?: number } = {}) {
    const ws = this.#ws = new globalThis.WebSocket(url); all.add(this);
    if (o.handshakeTimeout) this.#late = setTimeout(() => { this.#emit('error', new Error('连接超时')); this.terminate(); }, o.handshakeTimeout);
    ws.onopen = () => { if (this.#over) return; clearTimeout(this.#late); this.seen = Date.now(); this.#emit('open'); };
    ws.onmessage = e => { if (this.#over) return; this.seen = Date.now(); this.#emit('message', e.data); };
    ws.onerror = () => { if (!this.#over) this.#emit('error', new Error('连接出错')); };
    ws.onclose = () => this.#end();
  }
  get readyState() { return this.#over ? 3 : this.#ws.readyState; }
  on(what: string, f: Listener) { const l = this.#on.get(what); if (l) l.push(f); else this.#on.set(what, [f]); return this; }
  #emit(what: string, v?: unknown) { for (const f of this.#on.get(what) ?? []) f(v); }
  #end() { if (this.#over) return; this.#over = true; clearTimeout(this.#late); all.delete(this); this.#emit('close'); }
  send(v: string) { if (this.readyState === 1) this.#ws.send(v); }
  /** 浏览器发不了协议自带的 ping，改成问一句对方一定会回答的话，有回答就说明还连着 */
  ping() { this.send(askOf(this.#ws.url)); }
  /** 断网时浏览器要等很久才说关掉了，所以自己马上算关掉 */
  terminate() { try { this.#ws.close(); } catch { /* 还没连上 */ } this.#end(); }
}
export { Socket as WebSocket };

/** 最后一次从任何一家收到东西的时间 */
export const lastHeard = () => Math.max(0, ...[...all].map(s => s.seen));

/** 从后台回来时，把冻住的连接断开重连，不等它自己发现。返回断了几条 */
export function wake(quiet = 3000) { const old = [...all].filter(s => Date.now() - s.seen > quiet); for (const s of old) s.terminate(); return old.length; }
