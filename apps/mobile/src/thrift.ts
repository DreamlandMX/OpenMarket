/* 省流量：自选开着时，几十个品种的报价一秒来好几次，一小时一百多 MB。打开以后每隔几秒只取一次最新的。
   只管页面上看的报价。提醒和图上的 K 线是另外订的，照样实时 */
import type { Quote, SymbolId } from '@om/shared';

type Off = () => void;
/** 平常那样一直收着 */
export type Live = (id: SymbolId, on: (q: Quote) => void) => Off;
/** 只问一次。返回 undefined 是这家没有合适的接口，改成收到一条就断开 */
export type Once = (id: SymbolId) => Promise<Partial<Quote>> | undefined;
interface One { id: SymbolId; tell: (q: Quote) => void; stop?: Off | undefined; last?: Quote | undefined; asking: boolean; over: boolean }

export class Thrift {
  readonly #live: Live; readonly #once: Once; readonly #gap: number; readonly #all = new Set<One>(); #on = false; #timer: ReturnType<typeof setInterval> | undefined;
  constructor(live: Live, once: Once, gap = 10_000) { this.#live = live; this.#once = once; this.#gap = gap; }
  get on() { return this.#on; }
  set(on: boolean) {
    if (on === this.#on) return; this.#on = on; clearInterval(this.#timer); this.#timer = on ? setInterval(() => { for (const o of this.#all) this.#next(o); }, this.#gap) : undefined;
    for (const o of this.#all) if (on) { if (o.last) this.#rest(o); } else this.#open(o);
  }
  subscribe: Live = (id, on) => {
    const o: One = { id, asking: false, over: false, tell: q => { o.last = q; on(q); if (this.#on) this.#rest(o); } };
    this.#all.add(o); this.#open(o); return () => { o.over = true; this.#all.delete(o); this.#rest(o); };
  };
  #open(o: One) { if (o.stop || o.over) return; let done: Off | undefined, early = false; o.stop = () => { if (done) done(); else early = true; }; done = this.#live(o.id, q => { if (!o.over) o.tell(q); }); /* 还没订完就给了价 */ if (early) done(); }
  #rest(o: One) { const stop = o.stop; o.stop = undefined; stop?.(); }
  #next(o: One) {
    if (o.stop || o.asking) return; const got = o.last && this.#once(o.id); if (!got) return this.#open(o);
    o.asking = true; got.then(q => { if (this.#on && !o.over && !o.stop) o.tell({ ...o.last!, ...q }); }, () => { /* 这次没取到，下一轮再取 */ }).finally(() => { o.asking = false; });
  }
}

const BITGET = 'https://api.bitget.com/api/v2/mix/market/ticker?productType=USDT-FUTURES&symbol=';
/** Bitget 一条连接一小时只许订 240 次，不能反复订，改成一个个问 */
export const askOnce = (get: typeof fetch = fetch): Once => id => {
  if (!id.startsWith('bitget:') || id.includes(' ')) return undefined;
  return get(BITGET + encodeURIComponent(id.slice(7)), { signal: AbortSignal.timeout(8000) }).then(async r => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`); const { data } = await r.json() as { data?: Record<string, string>[] }, t = data?.[0], last = +(t?.lastPr ?? 0); if (!t || !(last > 0)) throw new Error('没有报价');
    return { last, prev: +t.open24h!, turnover: +t.quoteVolume!, high: +t.high24h!, low: +t.low24h!, mark: +t.markPrice!, oracle: +t.indexPrice!, funding: +t.fundingRate!, openInterest: +t.holdingAmount! };
  });
};
