import { cellOf, flowStep, type FlowPage, type Instrument, type SymbolId, type Trade } from '@om/shared';
import type { Store } from '../db/store.ts';
import type { FetchOpts } from '../providers/http.ts';
import type { MarketProvider } from '../providers/provider.ts';

const MINUTE = 60_000, DAY = 864e5, /** 一次请求最多往前取几页，先给页面看一部分 */ BACK = 10, /** 服务开着的时候，一个品种一共最多往前取几页 */ MOST = 240, /** 停了一阵再接上，最多补几页，再多就先空着，以后往回补 */ CATCH = 30, /** 往前最多向交易所要几天 */ OLDEST = 3 * DAY, /** 多久接一次新的 */ REST = 1500, /** 一次最多给页面多长一段 */ CHUNK = 14 * DAY, /** 没人看的时候，最近几天看过的几个品种接着存 */ RECENT = 7 * DAY, RECENTLY = 12, /** 存多久 */ HOLD = 366 * DAY;
interface End { id: string; time: number }
/** 连着的一段，里面每一笔成交都在 */
export interface Span { oldest: End; newest: End }
/** 每分钟每个价位新增的买和卖 */
export type Minutes = Map<number, Map<number, [buy: number, sell: number]>>;
/** spans 从早到晚。中间可能有服务没开时空着的 */
interface Tape { step: number; spans: Span[]; pages: number; end: boolean; at: number }
interface Own { tape: Tape | undefined; busy: Promise<unknown>; /** 上一次记下有人看是什么时候 */ used: number }
const later = (a: string, b: string) => BigInt(a) > BigInt(b), short = (v: number) => Number(v.toPrecision(9)), endOf = (t: Trade): End => ({ id: t.id, time: t.time });

/** 足迹图的数据：把真实的逐笔成交按分钟和价位加起来，存进数据库。交易所只给得出最近的，存下来就会越来越长 */
export class Flows {
  readonly #own = new Map<SymbolId, Own>(); readonly #store: Store; readonly #now: () => number; #recording = false;
  constructor(store: Store, now: () => number = Date.now) { this.#store = store; this.#now = now; }

  /** from 是要看到多早；have 是页面已经有了多早的；after 是新的从哪一分钟开始要 */
  async page(p: MarketProvider, i: Instrument, symbol: string, from: number, have?: number, after?: number): Promise<FlowPage> {
    const none: FlowPage = { step: i.priceTick, since: null, more: false, spans: [], minutes: [] }; if (!p.tradesBefore) return none;
    const now = this.#now(); let down = false;
    const own = await this.#turn(i.id, async own => {
      if (now - own.used > MINUTE) { own.used = now; if (own.tape) this.#store.useFlow(i.id, now); }
      // 交易所连不上时，存过的照样能看
      try { await this.#forward(p, i, symbol, own); } catch (e) { if (!own.tape) throw e; down = true; return; }
      if (own.tape) down = !await this.#back(p, i.id, symbol, own.tape, Math.max(from, now - OLDEST));
    });
    const t = own.tape; if (!t) return none;
    // 还补得动的时候，只给最后连着的一段；补不动了，更早存过的也给，中间空着
    const top = t.spans.at(-1)!, can = !down && !t.end && t.pages < MOST && top.oldest.time > now - OLDEST, first = startOf(can ? top : t.spans[0]!);
    const since = Math.max(first, Math.min(have ?? Infinity, Math.max(Math.floor(from / MINUTE) * MINUTE, (have ?? now) - CHUNK))), whole = have === undefined || after === undefined || have < since;
    const spans = t.spans.map((s): [number, number] => [startOf(s), Math.floor(s.newest.time / MINUTE) * MINUTE]).filter(([a, b], n) => n === t.spans.length - 1 || b > a && b > since);
    const minutes = whole ? this.#store.flowMinutes(i.id, since) : [...since < have! ? this.#store.flowMinutes(i.id, since, Math.min(have!, after!)) : [], ...this.#store.flowMinutes(i.id, after!)];
    return { step: t.step, since, more: can || since > first, spans, minutes: minutes.map(([m, cells]) => [m, cells.map((v, n) => n % 3 ? short(v) : v)]) };
  }

  /** 没人在看的时候也接着存，最近看过的品种才存 */
  async record(find: (id: SymbolId) => { p: MarketProvider; i: Instrument; symbol: string } | undefined, stopped: () => boolean = () => false): Promise<void> {
    if (this.#recording) return; this.#recording = true; const now = this.#now();
    try {
      this.#store.trimFlow(now - HOLD);
      for (const id of this.#store.flowSymbols(now - RECENT, RECENTLY)) {
        const at = find(id); if (stopped()) return; if (!at?.p.tradesBefore) continue;
        // 服务停过，中间空着的这一段往回补，补到接上为止。补一点就让一让，好让正在看的图先取
        const quiet = { background: true }; let gap: Span | undefined, more = false;
        try {
          await this.#turn(id, async own => { await this.#forward(at.p, at.i, at.symbol, own, quiet); gap = own.tape?.spans.at(-2); }); more = !!gap;
          while (more && !stopped()) await this.#turn(id, async ({ tape: t }) => { const from = Math.max(gap!.newest.time, now - OLDEST); more = !!t && await this.#back(at.p, id, at.symbol, t, from, quiet) && t.spans.length > 1 && !t.end && t.pages < MOST && t.spans.at(-1)!.oldest.time > from; });
        } catch (e) { console.warn('逐笔成交没有存上', id, (e as Error).message); }
      }
    } finally { this.#recording = false; }
  }

  /** 几张图看同一个品种时一个一个来，不重复取 */
  async #turn(id: SymbolId, work: (own: Own) => Promise<void>): Promise<Own> {
    let own = this.#own.get(id); if (!own) { const had = this.#store.flowTape(id); this.#own.set(id, own = { used: 0, busy: Promise.resolve(), tape: had && had.spans.length ? { ...had, pages: 0, end: false, at: 0 } : undefined }); }
    const mine = own, job = mine.busy.catch(() => {}).then(() => work(mine)); mine.busy = job; await job; return mine;
  }
  /** 先存好，再当作已经有了。没存成时手上的不变，下次重新取 */
  #save(id: SymbolId, step: number, spans: Span[], lists: readonly (readonly Trade[])[]) {
    const add: Minutes = new Map(); for (const list of lists) for (const x of list) { const m = Math.floor(x.time / MINUTE) * MINUTE, n = cellOf(x.price, step); let cells = add.get(m); if (!cells) add.set(m, cells = new Map()); let c = cells.get(n); if (!c) cells.set(n, c = [0, 0]); c[x.buy ? 0 : 1] += x.size; }
    this.#store.saveFlow(id, step, spans, add, this.#now()); return spans;
  }

  async #forward(p: MarketProvider, i: Instrument, symbol: string, own: Own, opts?: FetchOpts): Promise<void> {
    const t = own.tape, at = this.#now(); if (t && at - t.at < REST) return; const first = await p.tradesBefore!(symbol, undefined, opts); if (!first.length) return; const got: Trade[][] = []; let page = first;
    if (t) {
      const top = t.spans.at(-1)!;
      for (let n = 0; ; n++) {
        const add = page.filter(x => later(x.id, top.newest.id)); got.unshift(add);
        if (add.length < page.length) { const list = got.flat(); if (list.length) t.spans = this.#save(i.id, t.step, [...t.spans.slice(0, -1), { oldest: top.oldest, newest: endOf(list.at(-1)!) }], [list]); t.at = at; return; }
        if (n >= CATCH) break; const next = await p.tradesBefore!(symbol, page[0]!.id, opts); if (!next.length) break; page = next;
      }
    } else got.push(first);
    // 接不上的，另起一段
    const list = got.flat(), step = t?.step ?? flowStep(first.at(-1)!.price, i.priceTick), spans = this.#save(i.id, step, [...t?.spans ?? [], { oldest: endOf(list[0]!), newest: endOf(list.at(-1)!) }], [list]);
    own.tape = { step, spans, pages: 1, end: false, at };
  }
  /** 从最后一段往回取。碰到更早存过的一段就接起来。没取到时是 false */
  async #back(p: MarketProvider, id: SymbolId, symbol: string, t: Tape, from: number, opts?: FetchOpts): Promise<boolean> {
    const got: Trade[][] = []; let spans = t.spans, pages = t.pages, end = t.end, ok = true;
    for (let n = 0; n < BACK && !end && pages < MOST && spans.at(-1)!.oldest.time > from; n++) {
      // 取到一半出错，已经有的照给，下次再接着取
      const top = spans.at(-1)!, before = spans.at(-2); let page: Trade[]; try { page = await p.tradesBefore!(symbol, top.oldest.id, opts); } catch (e) { console.warn('逐笔成交没有取到', symbol, (e as Error).message); ok = false; break; }
      page = page.filter(x => later(top.oldest.id, x.id)); if (!page.length) { end = true; break; } pages++; const add = before ? page.filter(x => later(x.id, before.newest.id)) : page; got.push(add);
      spans = before && add.length < page.length ? [...spans.slice(0, -2), { oldest: before.oldest, newest: top.newest }] : [...spans.slice(0, -1), { oldest: endOf(add[0]!), newest: top.newest }];
    }
    if (spans !== t.spans) t.spans = this.#save(id, t.step, spans, got); t.pages = pages; t.end = end; return ok;
  }
}
/** 最早那一分钟多半只有后半截，从下一分钟算起 */
const startOf = (s: Span) => Math.ceil(s.oldest.time / MINUTE) * MINUTE;
