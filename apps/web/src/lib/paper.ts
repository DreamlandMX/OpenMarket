import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { dayIn, paperDays, paperStats, paperTrades, type Instrument, type PaperAccount, type PaperAct, type PaperBook, type PaperFill, type PaperLog, type PaperPast, type PaperReply, type PaperSide, type PaperTrade, type SymbolId, type ZoneSpan } from '@om/shared';
import { request } from './api.ts';
import { feed } from './feed.ts';
import { say } from './words.ts';

export type PaperQuote = { bad: string } | { price: number; wait: boolean };
const post = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
export const getFills = (account: string, before?: number, limit = 100) => request<PaperFill[]>(`/api/paper/fills?account=${encodeURIComponent(account)}&limit=${limit}${before ? `&before=${before}` : ''}`);
const paged = <T>(what: string) => (account: string, before?: number, limit = 100) => request<T[]>(`/api/paper/${what}?account=${encodeURIComponent(account)}&limit=${limit}${before ? `&before=${before}` : ''}`);
export const getPast = paged<PaperPast>('past'), getLogs = paged<PaperLog>('logs');
/** names 是每个账户叫什么，重置前后算同一个 */
export interface Deals { trades: PaperTrade[]; names: Record<string, string> }
const getQuote = (symbol: SymbolId, signal: AbortSignal) => request<PaperQuote>(`/api/paper/quote?symbol=${encodeURIComponent(symbol)}`, { signal });

/** 点了确认以后的那张卡。编号从第一次点就不变，重试多少次都只算一次 */
export interface PaperCard { id: string; act: PaperAct; /** 写给人看的是什么事 */ what: string; at: number; state: 'sending' | 'waiting' | 'done'; reply?: PaperReply; /** 没送到的原因 */ error?: string }
interface State { book: PaperBook | null; error: string; card: PaperCard | null; /** 选中的是哪个账户，空的是第一个。各台设备自己记 */ at: string; /** 金额藏起来 */ veiled: boolean; /** 从图上点过来的：要买还是卖 */ want?: { symbol: SymbolId; side: PaperSide; n: number } }
/** 不用 om. 开头，那样会跟着设置进备份：恢复旧备份时带回一张旧卡片，一点重试就可能再买一次 */
const AT = 'openmarket-paper-at', VEIL = 'openmarket-paper-veil', CARD = 'openmarket-paper-card', EVERY = 2000;
const load = (): PaperCard | null => { try { const c = JSON.parse(localStorage.getItem(CARD) ?? 'null') as PaperCard | null; return c?.id && c.act ? { ...c, state: c.state === 'sending' ? 'waiting' : c.state } : null; } catch { return null; } };

/** 账户只有一份，几个地方一起看。有人看着时两秒取一次，没人看就不取 */
class Paper {
  #state: State = { book: null, error: '', card: null, at: '', veiled: false }; readonly #on = new Set<() => void>(); #watching = 0; #timer: ReturnType<typeof setInterval> | undefined; #busy = false; #again = false;
  constructor() { try { this.#state = { ...this.#state, card: load(), at: (localStorage.getItem(AT) ?? '').split(' ')[0]!, veiled: localStorage.getItem(VEIL) === 'on' }; } catch { /* 不能存东西的地方 */ } feed.changed.on(m => { if (m.what === 'paper' || m.what === 'all') void this.refresh(); }); }
  readonly state = () => this.#state; readonly subscribe = (f: () => void) => { this.#on.add(f); return () => { this.#on.delete(f); }; };
  #set(p: Partial<State>) { this.#state = { ...this.#state, ...p }; if ('card' in p) try { if (p.card) localStorage.setItem(CARD, JSON.stringify(p.card)); else localStorage.removeItem(CARD); } catch { /* 存不了就只在这一页 */ } this.#on.forEach(f => f()); }
  /** 换账户 */
  pick(id: string) { const a = this.#state.book?.accounts.find(x => x.id === id); try { localStorage.setItem(AT, `${id} ${a?.root ?? id}`); } catch { /* 存不了就只在这一页 */ } this.#set({ at: id }); }
  veil(on: boolean) { try { localStorage.setItem(VEIL, on ? 'on' : 'off'); } catch { /* 同上 */ } this.#set({ veiled: on }); }
  /** 图上点了买入或卖出：打开填好的下单，还要再点一次才成交 */
  want(symbol: SymbolId, side: PaperSide) { this.#set({ want: { symbol, side, n: (this.#state.want?.n ?? 0) + 1 } }); }
  watch() { this.#watching++; void this.refresh(); this.#timer ??= setInterval(() => { if (!document.hidden) void this.refresh(); }, EVERY); return () => { if (!--this.#watching) { clearInterval(this.#timer); this.#timer = undefined; } }; }
  /** 一次只取一份，取的时候又变了就再取一次 */
  async refresh() {
    if (this.#busy) { this.#again = true; return; } this.#busy = true;
    try { const book = await request<PaperBook>('/api/paper'), c = this.#state.card, hit = c && c.state !== 'done' ? book.replies.find(r => r.id === c.id) : undefined; this.#set({ book, error: '', ...(hit && { card: { ...c!, state: 'done', reply: hit } }) }); this.#follow(book); } catch (e) { this.#set({ error: (e as Error).message }); }
    this.#busy = false; if (this.#again) { this.#again = false; void this.refresh(); }
  }
  /** 第一次就记住选的是哪个。重置过的，跟到接着它的那个；别的情况不换，让人自己重新选 */
  #follow({ accounts }: PaperBook) {
    const { at } = this.#state, hands = accounts.filter(a => !a.run); if (!at) { if (hands[0]) this.pick(hands[0].id); return; } if (accounts.some(a => a.id === at)) return; let root = at; try { root = (localStorage.getItem(AT) ?? '').split(' ')[1] ?? at; } catch { /* 就用它自己 */ } const next = hands.find(a => (a.root ?? a.id) === root); if (next) this.pick(next.id);
  }
  async #go(c: PaperCard) {
    const { error: _, ...rest } = c; this.#set({ card: { ...rest, state: 'sending' } });
    const mine = () => this.#state.card?.id === c.id;
    try { const r = await request<PaperReply | { id: string; waiting: true }>('/api/paper/request', post({ id: c.id, act: c.act })); if (mine()) this.#set({ card: 'waiting' in r ? { ...rest, state: 'waiting' } : { ...rest, state: 'done', reply: r } }); void this.refresh(); return 'waiting' in r ? undefined : r; }
    // 可能已经送到了，只是回应没有回来。留着这张卡，用同一个编号再问
    catch (e) { if (mine()) this.#set({ card: { ...rest, state: 'waiting', error: (e as Error).message } }); return undefined; }
  }
  send(act: PaperAct, what: string) { return this.#go({ id: crypto.randomUUID(), act, what, at: Date.now(), state: 'sending' }); }
  retry() { const c = this.#state.card; if (c && c.state !== 'done') void this.#go(c); }
  clear() { this.#set({ card: null }); }
  async thaw() { try { this.#set({ book: await request<PaperBook>('/api/paper/thaw', post({})) }); } catch (e) { this.#set({ error: (e as Error).message }); } }
}
export const paper = new Paper();
export function usePaper(live: boolean): State { useEffect(() => live ? paper.watch() : undefined, [live]); return useSyncExternalStore(paper.subscribe, paper.state); }

/** 下单要用的价，和成交用的是同一个来源 */
export function usePaperQuote(symbol: SymbolId | undefined, live: boolean): PaperQuote | undefined {
  const [got, setGot] = useState<{ symbol: SymbolId; q: PaperQuote }>();
  useEffect(() => { if (!symbol || !live) return; const stop = new AbortController(); let t: ReturnType<typeof setTimeout>;
    // 上一个回来了才问下一个。行情源慢的时候不会越堆越多，把别的请求也堵住
    const ask = async () => { if (!document.hidden) try { const one = new AbortController(), late = setTimeout(() => one.abort(), 10_000), off = () => one.abort(); stop.signal.addEventListener('abort', off, { once: true }); const q = await getQuote(symbol, one.signal).finally(() => { clearTimeout(late); stop.signal.removeEventListener('abort', off); }); if (!stop.signal.aborted) setGot({ symbol, q }); } catch { /* 下次再问 */ } if (!stop.signal.aborted) t = setTimeout(() => void ask(), EVERY); }; void ask(); return () => { stop.abort(); clearTimeout(t); }; }, [symbol, live]);
  return got?.symbol === symbol ? got?.q : undefined;
}
/** 正在看的账户。选过的不在了就是空的，让人重新选，不悄悄换成别的 */
export function accountOf({ book, at }: Pick<State, 'book' | 'at'>): PaperAccount | undefined { const all = book?.accounts ?? []; return at ? all.find(a => a.id === at) : all.find(a => !a.run) ?? all[0]; }
/** 现在能下单的手动账户 */
export const handsOf = (book: PaperBook | null) => book?.accounts.filter(a => !a.run) ?? [];
/** 电脑会做这一版的事：多个账户、触发单、每日限额。手机连着旧版电脑时不会 */
export const canDo = (book: PaperBook | null) => !book?.remote || 'seen' in book.remote && (book.remote.does ?? 0) >= 2;

/** 一页一页取，最新的在前。mark 变了就重新取最近的一页，和已经有的接起来 */
function usePages<T extends { n: number }>(get: (account: string, before?: number) => Promise<T[]>, id: string | undefined, mark: unknown) {
  const [all, setAll] = useState<{ id: string | undefined; list: T[]; ready: boolean; end: boolean }>({ id, list: [], ready: false, end: false }), now = useRef(id); now.current = id; const own = all.id === id ? all : { id, list: [], ready: false, end: false };
  useEffect(() => { if (id) get(id).then(f => { if (now.current === id) setAll(old => { const had = old.id === id ? old : { list: [] as T[], end: false }, last = f.at(-1)?.n ?? 0, first = had.list[0]?.n ?? 0; /* 中间隔了一段没取到的，就从新的开始 */ const joined = first >= last - 1 || !had.list.length; return { id, ready: true, end: f.length < 100 || joined && had.end, list: [...f, ...joined ? had.list.filter(x => x.n < last) : []] }; }); }, () => { /* 下次有变化再取 */ }); }, [id, mark, get]);
  const more = () => { const last = own.list.at(-1)?.n; if (id && last) void get(id, last).then(f => { if (now.current === id) setAll(old => old.id !== id ? old : { ...old, end: !f.length, list: [...old.list, ...f.filter(x => x.n < (old.list.at(-1)?.n ?? 0))] }); }, () => { /* 再点一次 */ }); };
  return { list: own.list, ready: own.ready, more: own.list.length && !own.end && (own.list.at(-1)?.n ?? 1) > 1 ? more : undefined };
}
export const usePaperFills = (a: PaperAccount | undefined) => usePages(getFills, a?.id, a?.count);
export const usePaperPast = (a: PaperAccount | undefined) => usePages(getPast, a?.id, `${a?.seq} ${a?.notes}`);
export const usePaperLogs = (a: PaperAccount | undefined) => usePages(getLogs, a?.id, `${a?.seq} ${a?.notes}`);

/** 所有账户平完的交易。几个地方共用一份，账户有变化才重新取 */
let deals: Deals | undefined, dealsMark = '', asking: Promise<void> | undefined; const dealsOn = new Set<() => void>();
const freshDeals = (mark: string) => { if (asking || mark === dealsMark) return; asking = request<Deals>('/api/paper/trades').then(d => { deals = d; dealsMark = mark; }, () => { /* 下次有变化再取 */ }).finally(() => { asking = undefined; dealsOn.forEach(f => f()); }); };
export function useDeals(live = true): Deals | undefined {
  const { book } = usePaper(live), mark = book ? book.accounts.map(a => `${a.id} ${a.count} ${a.name}`).join() + (book.remote && 'seen' in book.remote ? ` ${book.remote.seen}` : '') : '';
  const got = useSyncExternalStore(useCallback((f: () => void) => { dealsOn.add(f); return () => { dealsOn.delete(f); }; }, []), () => deals); useEffect(() => { if (live && mark) freshDeals(mark); }, [live, mark, got]); return got;
}
export const useAway = (on: boolean) => { const [list, setList] = useState<PaperAccount[]>([]); useEffect(() => { if (on) request<PaperAccount[]>('/api/paper/away').then(setList, () => { /* 手机上没有 */ }); }, [on]); return list; };
/** 这个账户现在这一段平完的交易，和统计 */
export function useAccountTrades(a: PaperAccount | undefined) { const all = useDeals(!!a), trades = useMemo(() => a && all ? all.trades.filter(t => t.account === a.id) : [], [all, a?.id]); return { trades, stats: useMemo(() => paperStats(trades), [trades]), ready: !!all }; }
export { dayIn, paperDays, paperTrades, type ZoneSpan };

/** 买一和卖一。没有盘口的两边都是最新价 */
export interface Best { bid: number; ask: number; /** 真的有盘口 */ real: boolean }
export function useBest(i: Instrument | undefined, last: number | undefined, live = true): Best | undefined {
  const [got, setGot] = useState<{ id: SymbolId; bid: number; ask: number }>(), book = !!i && live && !i.legs && i.kind !== 'stock' && i.kind !== 'index' && i.kind !== 'future' && i.kind !== 'otc', id = i?.id, tick = i?.priceTick;
  useEffect(() => { if (!book || !id || !tick) return; return feed.onBook(id, tick, b => { const bid = b?.bids[0]?.[0], ask = b?.asks[0]?.[0]; setGot(old => bid === undefined || ask === undefined ? undefined : old?.id === id && old.bid === bid && old.ask === ask ? old : { id, bid, ask }); }); }, [book, id, tick]);
  return got && got.id === id && book ? { bid: got.bid, ask: got.ask, real: true } : last === undefined ? undefined : { bid: last, ask: last, real: false };
}
/** 后台写好的中文，换成现在的语言 */
export const told = (text: string) => { const whole = say(text), parts = text.split('。').filter(Boolean); return whole !== text && parts.length > 1 && /[\u4e00-\u9fff]/.test(whole) ? parts.map(say).join('. ') : whole; };
