import { randomUUID } from 'node:crypto';
import { dayIn, paperDay, paperLimit, paperNo, paperNotes, paperReset, paperSplit, paperTrades, PAPER_HANDS, type PaperCtx, type PaperGone, type PaperOrder, type PaperSaid, type PaperTrade, type ZoneSpan, floorTime, intervalMs, isInterval, KEY_HOUSES, newPaper, nextTime, paperBar, paperCancel, paperClose, paperCopy, paperGuard, paperLife, paperMoney, paperMove, paperOpen, paperOrder, PAPER_DRIFT, PAPER_RUNS, providerOf, scriptName, type Candle, type Instrument, type Interval, type PaperAccount, type PaperAct, type PaperBook, type PaperFill, type PaperMove, type PaperReply, type PaperRequest, type Script, type SymbolId } from '@om/shared';
import type { Runner } from '../alerts/script.ts';
import type { Market } from '../market/market.ts';
import type { Unsubscribe } from '../providers/provider.ts';
import { isStrategy } from '../../../web/src/pine/backtest.ts';
import type { Entry, PaperStore, Seen } from './book.ts';
import { feedError, followStep } from './follow.ts';
import type { Deals, PaperPort, PaperQuote } from './port.ts';

const UTC: readonly ZoneSpan[] = [{ zone: 'UTC', from: 0 }];
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
/** 一次跳这么多，先等下一笔确认 */
const JUMP = 0.15, /** 正股差这么多，先看是不是拆股 */ SPLIT = 0.3, /** 隔这么久没有更新，就当中间可能漏了 */ QUIET = 3 * MIN, /** 空档超过这么久，先用粗的 K 线找可能碰到价的那一段 */ LONG = 6 * HOUR;
/** 跟单用多少根历史；涨到 MOST 就停，让用户重新开始 */
const BARS = 2000, MOST = 10_000, /** 算一次最多多久 */ TRIAL = 10_000, WAITS = [5_000, 10_000, 20_000, 40_000];
type Feed = Pick<Market, 'instrument' | 'instruments' | 'page' | 'since' | 'subscribeCandle' | 'onResync' | 'provider' | 'viaOf'>;
interface Track { seen?: Seen | undefined; ready: boolean; held?: Candle | undefined; odd?: number | undefined; stop: Unsubscribe; dirty: boolean; busy: boolean; on: boolean; /** 已经看过是不是拆股 */ split?: boolean }
/** 不用再试，直接停下来告诉用户的 */
class Halt extends Error {}
/** 脚本没有算成。可能只是电脑忙，再试两次 */
class Sick extends Error {}
export interface Said { title: string; text: string }
/** b 股变 a 股，day 是哪一天 */
export type Split = { day: string; a: number; b: number };
/** 做一件事的时候，成交、没成交就结束的委托和要记的日志都放在这里 */
type Notes = Pick<PaperCtx, 'day' | 'digits'> & { fills: PaperFill[]; gone: PaperGone[]; made: PaperOrder[]; logs: PaperSaid[] };
const sure = <T>(v: T | string): T => { if (typeof v === 'string') throw new Error(v); return v; };
const money = (v: number) => Number(v.toPrecision(8)).toString();

/** 模拟交易的柜台：接行情、成交、补停机的空档、让策略跟单。账只有这里能改 */
export class PaperDesk implements PaperPort {
  readonly #store: PaperStore; readonly #market: Feed; readonly #runner: Runner; readonly #scripts: () => Script[]; readonly #now: () => number; readonly #tell: (s: Said) => void;
  #accounts: PaperAccount[] = []; readonly #tracks = new Map<SymbolId, Track>(); readonly #marks: Map<SymbolId, Seen>; readonly #on = new Set<() => void>(); readonly #doing = new Map<string, Promise<PaperReply>>(); readonly #timers: NodeJS.Timeout[] = []; #stopped = false;
  /** 每个策略下一次什么时候算 */ readonly #due = new Map<string, { slot: number; at: number; tries: number; busy: boolean }>();
  constructor(o: { store: PaperStore; market: Feed; runner: Runner; scripts: () => Script[]; now?: () => number; tell?: (s: Said) => void; /** 一天按哪里的时间算 */ zones?: () => readonly ZoneSpan[]; /** 这只股票的拆股日。取不到就抛错 */ splits?: (s: SymbolId) => Promise<readonly Split[]> }) {
    this.#store = o.store; this.#market = o.market; this.#runner = o.runner; this.#scripts = o.scripts; this.#now = o.now ?? Date.now; this.#tell = o.tell ?? (() => {}); this.#zones = o.zones ?? (() => UTC); this.#splits = o.splits ?? (async () => []); this.#marks = this.#store.marks(); this.#accounts = this.#load();
    this.#market.onResync(p => { if (!this.#stopped) void this.#catch([...this.#tracks.keys()].filter(s => providerOf(s) === p)); });
  }
  readonly #splits: (s: SymbolId) => Promise<readonly Split[]>; readonly #zones: () => readonly ZoneSpan[]; readonly #day = (at: number) => dayIn(this.#zones())(at);
  /** 账本里的现价是上次成交时的，换成最后看到的，不然换天时起点会算错 */
  #load() { const all = this.#store.accounts(); for (const a of all) for (const p of a.positions) p.last = this.#marks.get(p.symbol)?.last ?? p.last; return all; }
  #notes(): Notes { return { digits: this.#digits, day: this.#day, fills: [], gone: [], made: [], logs: [] }; }
  get frozen() { return this.#store.frozen; }
  get accounts(): readonly PaperAccount[] { return this.#accounts; }
  onChange(f: () => void) { this.#on.add(f); return () => { this.#on.delete(f); }; }
  book(): PaperBook { return { accounts: this.#accounts, replies: this.#store.replies(20), at: this.#now(), ...(this.frozen && { frozen: this.frozen }) }; }
  fills(account: string, limit: number, before?: number) { return this.#store.fills(account, limit, before); }
  span(account: string, from: number, to: number) { return this.#store.span(account, from, to); }
  past(account: string, limit: number, before?: number) { return this.#store.past(account, limit, before); }
  logs(account: string, limit: number, before?: number) { return this.#store.logs(account, limit, before); }
  away() { return this.#store.away(); }
  /** 每个账户平完的交易。收起来的不会再变，只算一次 */
  readonly #done = new Map<string, { sign: string; trades: PaperTrade[] }>(); #gone: PaperAccount[] | undefined;
  deals(): { id: string; root: string; name?: string; trades: PaperTrade[]; sign: string }[] {
    const one = (a: PaperAccount, name?: string) => { const root = a.root ?? a.id, sign = `${a.count} ${a.trades}`; let hit = this.#done.get(a.id); if (hit?.sign !== sign) this.#done.set(a.id, hit = { sign, trades: paperTrades(this.#store.span(a.id, 1, a.count), a.id, root) }); return { id: a.id, root, ...(name && { name }), trades: hit!.trades, sign }; };
    return [...this.#accounts.map(a => one(a)), ...(this.#gone ??= this.#store.away()).map(a => one(a, a.name))].filter(x => x.trades.length);
  }
  trades(): Deals { const names: Record<string, string> = {}, all = this.deals(); for (const d of all) if (d.name) names[d.root] ??= d.name; for (const a of this.#accounts) names[a.root ?? a.id] = a.name; return { trades: all.flatMap(d => d.trades).sort((a, b) => a.to - b.to), names }; }
  /** 这一段里有没有补过策略价，补过就要重新送 */
  readonly #late = new Map<string, Map<number, number>>(); revOf(account: string, from: number, to: number) { let n = 0; for (const [k, v] of this.#late.get(account) ?? []) if (k >= from && k <= to) n += v; return n; }
  freeze(why: string) { if (this.frozen) return; console.error('模拟交易停住了', why); this.#store.frozen = why; this.#on.forEach(f => f()); }
  request(r: PaperRequest) { return this.handle({ ...r, at: this.#now() }); }
  /** 给界面看的价。几个窗口一起问，或者上一次还没取到，用同一份；下单时另外取 */
  quote(s: SymbolId): Promise<PaperQuote> { /* 不看时钟，调时间也不受影响 */ const now = performance.now(), had = this.#asks.get(s); if (had && (had.done ? now - had.done < 1200 : now - had.from < 10_000)) return had.q; const ask: { q: Promise<PaperQuote>; from: number; done: number } = { q: this.#quote(s).finally(() => { ask.done = performance.now(); }), from: now, done: 0 }; if (this.#asks.size > 50) this.#asks.clear(); this.#asks.set(s, ask); return ask.q; }
  readonly #asks = new Map<SymbolId, { q: Promise<PaperQuote>; from: number; done: number }>();
  async #quote(s: SymbolId): Promise<PaperQuote> { try { const { price, wait } = await this.#price(this.#tradable(s)); return { price, wait }; } catch (e) { return { bad: (e as Error).message }; } }
  curve(account: string) { return this.#store.curve(account); }

  async start() {
    try { await this.#open(); } finally { this.#ready(); }
  }
  /** 停机的空档补完以前，来的指令先等着 */
  #ready: () => void = () => {}; readonly #opened = new Promise<void>(done => { this.#ready = done; });
  async #open() {
    // 下面几件都要等品种列表
    await this.#market.instruments(); if (this.#stopped) return; this.ensure(); this.#watch(); await this.#catch([...this.#tracks.keys()]); if (this.#stopped) return;
    this.#timers.push(setInterval(() => this.tick(), 1000), setInterval(() => this.#keep(), 10_000), setInterval(() => this.#hourly(), 10 * MIN)); for (const t of this.#timers) t.unref(); this.#hourly();
  }
  stop() { if (this.#stopped) return; this.#stopped = true; this.#timers.forEach(clearInterval); for (const t of this.#tracks.values()) t.stop(); this.#runner.stop(); this.#keep(); this.#store.close(); }

  // ---- 写账 ----
  /** 换上新的账户。先写进账本，写不成就当没发生 */
  #commit(next: PaperAccount[], more: Entry = {}, c?: Notes) {
    const now = this.#now(), notes = next.map((a, i) => ({ id: a.id, ...paperNotes(this.#accounts.find(x => x.id === a.id)?.orders ?? [], a, i || !c ? { fills: [] } : c, now) }));
    this.#store.write({ ...more, ...(c && { fills: c.fills.map(fill => ({ account: next[0]!.id, fill })) }), past: notes.flatMap(n => n.past.map(past => ({ account: n.id, past }))), logs: notes.flatMap(n => n.logs.map(log => ({ account: n.id, log }))), accounts: next, marks: this.#dirty(), curve: [...next.map((a): [string, number, number] => [a.id, now, paperMoney(a).equity]), ...more.curve ?? []] });
    for (const t of more.theory ?? []) { const m = this.#late.get(t.account) ?? new Map<number, number>(); m.set(t.n, (m.get(t.n) ?? 0) + 1); this.#late.set(t.account, m); }
    for (const a of next) { const i = this.#accounts.findIndex(x => x.id === a.id); if (i < 0) this.#accounts.push(a); else this.#accounts[i] = a; } if (more.away) this.#gone = undefined; if (more.away) this.#accounts = this.#accounts.filter(a => !more.away!.includes(a.id));
    this.#watch(); this.#on.forEach(f => f());
  }
  #dirty(): [string, Seen][] { return [...this.#tracks].flatMap(([s, t]): [string, Seen][] => { if (!t.dirty || !t.seen) return []; t.dirty = false; this.#marks.set(s, t.seen); return [[s, t.seen]]; }); }
  /** 设了限额的，今天最糟的时候也要存，不然重开软件就忘了 */ readonly #worst = new Map<string, string>();
  /** 看到哪里了，隔一会儿存一次。存旧了也不要紧，接着补就是 */
  #keep() { if (this.frozen) return; const marks = this.#dirty(), accounts = this.#accounts.filter(a => (a.limits?.loss || a.limits?.drop) && a.day && this.#worst.get(a.id) !== `${a.day.peak} ${a.day.lost} ${a.day.fell}`); if (marks.length || accounts.length) try { this.#store.write({ marks, ...(accounts.length && { accounts }) }); for (const a of accounts) this.#worst.set(a.id, `${a.day!.peak} ${a.day!.lost} ${a.day!.fell}`); } catch (e) { console.warn('模拟交易的行情位置没有存上', (e as Error).message); } }
  #hourly() { if (this.frozen) return; const at = Math.floor(this.#now() / HOUR) * HOUR; try { const curve = this.#accounts.filter(a => a.positions.length).map((a): [string, number, number] => [a.id, at, paperMoney(a).equity]); if (curve.length) this.#store.write({ curve }); this.#store.backup(this.#now()); } catch (e) { console.warn('模拟交易没有备份成', (e as Error).message); } }
  readonly #digits = (s: SymbolId) => this.#market.instrument(s)?.volumePrecision ?? 8;
  #account(id: string) { const a = this.#accounts.find(x => x.id === id); if (!a) throw new Error('没有这个账户，可能已经重置过了'); return a; }

  // ---- 行情 ----
  /** 有持仓、有挂单、有策略在跑的品种才接 */
  #watch() {
    const want = new Set(this.frozen ? [] : this.#accounts.flatMap(a => [...a.positions.map(p => p.symbol), ...a.orders.map(o => o.symbol), ...(a.run && a.run.state !== 'halted' ? [a.run.symbol] : [])]));
    for (const [s, t] of this.#tracks) if (!want.has(s)) { t.stop(); this.#tracks.delete(s); } for (const s of want) if (!this.#tracks.has(s)) this.#follow(s, this.#marks.get(s));
  }
  #follow(s: SymbolId, seen?: Seen): Track {
    const t: Track = { seen, ready: false, stop: () => {}, dirty: false, busy: false, on: false }; this.#tracks.set(s, t); this.#join(s, t); return t;
  }
  /** 品种列表还没到的时候接不上，补行情时再接一次 */
  #join(s: SymbolId, t: Track) { if (!t.on) try { t.stop = this.#market.subscribeCandle(s, '1m', c => this.#candle(s, t, c)); t.on = true; } catch (e) { console.warn('模拟交易接不上行情', s, (e as Error).message); } }
  #candle(s: SymbolId, t: Track, c: Candle) {
    if (this.#stopped || this.#tracks.get(s) !== t) return; if (!t.ready) { t.held = c; return; } const now = this.#now(), i = this.#market.instrument(s); if (!i || !paperOpen(i, c.time)) return;
    const was = t.seen, via = this.#market.viaOf(s, '1m'); if (was && c.time < was.time) return;
    // 隔了很久，中间可能漏了，先去补。正股自动换了一家的，只认新的价
    if (was && was.via === via && c.time > was.time + MIN && now - was.at > QUIET) { t.held = c; void this.#catch([s]); return; }
    const fresh = !was || was.via !== via, seen: Seen = { time: c.time, high: c.high, low: c.low, last: c.close, at: now, ...(via && { via }) };
    let e: PaperMove = fresh ? { symbol: s, at: now, first: c.close, hi: c.close, lo: c.close, last: c.close, how: 'live' } : c.time === was.time
      ? { symbol: s, at: now, hi: c.high > was.high ? c.high : Math.max(was.last, c.close), lo: c.low < was.low ? c.low : Math.min(was.last, c.close), last: c.close, how: 'live' } : { symbol: s, at: now, first: c.open, hi: c.high, lo: c.low, last: c.close, how: 'live' };
    if (c.time === was?.time && c.close === was.last && c.high <= was.high && c.low >= was.low) { was.at = now; return; }
    if (!fresh) {
      const far = (v: number, to: number) => Math.abs(v / to - 1) > JUMP, wild = far(c.close, was.last);
      // 跳得离谱：第一次先不算，下一笔还在那附近才认，并且只按那时的价
      if (i.kind === 'stock' && Math.abs(c.close / was.last - 1) > SPLIT && !t.split) { t.split = true; t.held = c; void this.#catch([s]); return; }
      if (wild && (t.odd === undefined || far(c.close, t.odd) || Math.abs(c.close / t.odd - 1) > JUMP / 3)) { t.odd = c.close; return; }
      if (wild || t.odd !== undefined || far(e.hi, was.last) || far(e.lo, was.last)) e = { symbol: s, at: now, first: c.close, hi: c.close, lo: c.close, last: c.close, how: 'live' }; t.odd = undefined;
    }
    // 没记上账的，位置不往前走，下一笔接着从这里看
    if (this.#move([e])) { t.seen = seen; t.dirty = true; }
  }
  /** 行情走了一段，每个账户都过一遍。只有成交、撤单才写账本 */
  #move(list: PaperMove[]): boolean {
    let good = true; for (const e of list) for (const a of [...this.#accounts]) {
      if (this.frozen || !a.positions.some(p => p.symbol === e.symbol) && !a.orders.some(o => o.symbol === e.symbol)) continue;
      const next = paperCopy(a), c = this.#notes(); if (!paperMove(next, e, c)) { Object.assign(a, { positions: next.positions, peak: next.peak, worst: next.worst, ...(next.day && { day: next.day }) }); continue; }
      try { this.#commit([next], {}, c); this.#say(next, c.fills, c.logs); } catch (x) { good = false; console.error('模拟交易没有记上账', x); if (!this.#lost) this.#tell({ title: '模拟：账没有记上', text: `${a.name}：${(x as Error).message}。看看硬盘是不是满了，会自动再试` }); this.#lost = true; }
    }
    if (good && list.length) this.#lost = false; return good;
  }
  /** 已经说过账没有记上 */ #lost = false;
  /** 自己成交的才说一声，用户刚点的不用 */
  #say(a: PaperAccount, fills: readonly PaperFill[], logs: readonly PaperSaid[] = []) {
    for (const l of logs) if (l.do === 'lock' || l.do === 'goal') this.#tell(l.do === 'lock' ? { title: '模拟：今天不能再开新仓', text: `${a.name}：${l.text}` } : { title: '模拟：今天到目标利润了', text: `${a.name}：今天已经赚到 ${l.limits!.goal} 美元` });
    for (const f of fills) { const name = this.#market.instrument(f.symbol)?.code ?? f.symbol, what = f.open ? f.side > 0 ? '买入' : '卖空' : { stop: '止损', take: '止盈', broke: '强制平仓' }[f.why as string] ?? '平仓';
      this.#tell({ title: `模拟：${name} ${what}`, text: `${a.name}：${f.qty}，成交价 ${money(f.price)}${f.profit !== undefined ? `，${f.profit >= 0 ? '赚' : '亏'} ${Math.abs(f.profit).toFixed(2)}` : ''}${f.how === 'live' ? '' : '（停机后补算）'}` }); }
  }

  /** 补上没看到的那一段。几个品种一起按时间先后算 */
  async #catch(symbols: SymbolId[]) {
    const mine = symbols.flatMap(s => { const t = this.#tracks.get(s); return t && !t.busy ? [{ s, t }] : []; }); for (const { t } of mine) { t.ready = false; t.busy = true; }
    const got = await Promise.all(mine.map(async x => { try { this.#join(x.s, x.t); if (!x.t.on) throw new Error('还没有这个品种的行情'); let steps = await this.#gap(x.s, x.t.seen); if (await this.#parted(x.s, x.t, steps.moves)) steps = await this.#gap(x.s, x.t.seen); return { ...x, steps }; } catch (e) { console.warn('模拟交易补算没有取到行情，过一会儿再试', x.s, (e as Error).message); this.#later(x.s, x.t); return undefined; } }));
    const lost = new Set<SymbolId>(), move = (list: PaperMove[]) => { if (!this.#move(list)) for (const e of list) lost.add(e.symbol); }; if (this.#stopped) return; const ok = got.flatMap(x => x ? [x] : []), steps = ok.flatMap(x => x.steps.moves).sort((a, b) => a.at - b.at);
    for (const e of steps) {
      // 粗的这一段碰不到价就直接走过去，碰得到才去取分钟线
      if (lost.has(e.symbol)) continue; if (!e.fine) { move([e]); continue; } const hits = this.#accounts.some(a => { const c = paperCopy(a); return paperMove(c, { ...e, how: 'guess' }, { digits: this.#digits, fills: [] }); }); if (!hits) { move([e]); continue; }
      let small: PaperMove[] = []; try { small = (await e.fine()).map((c): PaperMove => ({ symbol: e.symbol, from: c.time, at: c.time + MIN, first: c.open, hi: c.high, lo: c.low, last: c.close, how: 'late' })); } catch { /* 取不到就按不利的算 */ } if (this.#stopped) return; move(small.length ? small : [{ ...e, how: 'guess' }]);
    }
    for (const { s, t, steps } of ok) { if (this.#tracks.get(s) !== t) continue; if (lost.has(s)) { this.#later(s, t); continue; } if (steps.seen) { t.seen = steps.seen; t.dirty = true; } t.ready = true; t.busy = false; const c = t.held; t.held = undefined; if (c) this.#candle(s, t, c); }
  }
  /** 过一会儿再补 */
  #later(s: SymbolId, t: Track) { setTimeout(() => { if (!this.#stopped && this.#tracks.get(s) === t) { t.busy = false; void this.#catch([s]); } }, 15_000).unref(); }
  /** 正股一下差了很多：看是不是拆股。是的话先把持仓和挂单换算好，不然会当成大跌平掉 */
  async #parted(s: SymbolId, t: Track, moves: readonly PaperMove[]): Promise<boolean> {
    const seen = t.seen, i = this.#market.instrument(s), held = () => this.#accounts.filter(a => a.positions.some(p => p.symbol === s) || a.orders.some(o => o.symbol === s)); if (i?.kind !== 'stock' || !seen || !held().length) return false;
    const to = moves.map(m => m.first ?? m.last).find(v => Math.abs(v / seen.last - 1) > SPLIT); if (to === undefined) return false;
    const since = new Date(seen.time - 3 * DAY).toISOString().slice(0, 10), hit = (await this.#splits(s)).findLast(x => x.day >= since && Math.abs(to * x.a / x.b / seen.last - 1) < 0.25); if (!hit || t.seen !== seen) return false; const ratio = hit.a / hit.b, text = `${hit.b} 股变 ${hit.a} 股`;
    const next = held().map(a => { const b = paperCopy(a); paperSplit(b, s, ratio); return b; }), was = seen.last; t.seen = { ...seen, high: seen.high / ratio, low: seen.low / ratio, last: was / ratio }; t.dirty = true;
    try { for (const b of next) this.#commit([b], {}, { ...this.#notes(), logs: [{ do: 'split', symbol: s, text }] }); } catch (e) { t.seen = seen; throw e; } this.#tell({ title: `模拟：${i.code} 拆股了`, text: `${text}。持仓、挂单和止损止盈已经换算，盈亏不变` }); return true;
  }
  async #gap(s: SymbolId, seen: Seen | undefined): Promise<{ moves: (PaperMove & { fine?: () => Promise<Candle[]> })[]; seen?: Seen }> {
    const i = this.#market.instrument(s); if (!i) throw new Error('没有这个品种'); const now = this.#now(), via = this.#market.viaOf(s, '1m'), share = i.kind === 'stock', ok = (c: Candle) => paperOpen(i, c.time);
    if (!seen || seen.via !== via) { const c = (await this.#market.page(s, '1m', undefined, 2)).candles.at(-1); return c && ok(c) ? { moves: [{ symbol: s, at: now, first: c.close, hi: c.close, lo: c.close, last: c.close, how: 'late' }], seen: { time: c.time, high: c.high, low: c.low, last: c.close, at: now, ...(via && { via }) } } : { moves: [] }; }
    const moves: (PaperMove & { fine?: () => Promise<Candle[]> })[] = []; let from = seen.time; const big: Interval = share ? '1d' : '1h', long = now - seen.time > (share ? 5 * DAY : LONG);
    const part = async (a: number, b: number) => (await this.#between(s, a, b)).filter(ok), small = (c: Candle) => { if (c.time === seen.time) moves.push({ symbol: s, from: seen.at, at: Math.min(now, c.time + MIN), hi: c.high > seen.high ? c.high : Math.max(seen.last, c.close), lo: c.low < seen.low ? c.low : Math.min(seen.last, c.close), last: c.close, how: 'late' }); else moves.push({ symbol: s, from: c.time, at: Math.min(now, c.time + MIN), first: c.open, hi: c.high, lo: c.low, last: c.close, how: 'late' }); };
    if (long) {
      const edge = nextTime(big, floorTime(big, seen.time)), end = floorTime(big, now); const first = await part(from, edge); first.forEach(small);
      // 这家的分钟线已经没有了，这一小段没法知道碰没碰到价
      if (!first.length && !share && edge - from > 2 * MIN && this.#accounts.some(a => a.positions.some(p => p.symbol === s && (p.stop !== undefined || p.take !== undefined)) || a.orders.some(o => o.symbol === s))) this.#tell({ title: `模拟：${i.code} 有一段没查到`, text: '关机时间太久，刚关机后不到一小时的行情已经取不到了。那段时间碰没碰到止损、止盈或挂单价，请自己核对' });
      for (const c of (await this.#market.since(s, big, edge)).filter(c => c.time < end)) moves.push({ symbol: s, from: c.time, at: nextTime(big, c.time), first: c.open, hi: c.high, lo: c.low, last: c.close, how: 'late', fine: () => part(c.time, nextTime(big, c.time)) }); from = Math.max(edge, end);
    }
    const tail = await part(from, now + MIN); tail.forEach(small); const last = tail.at(-1), price = moves.at(-1)?.last;
    return { moves, seen: last ? { time: last.time, high: last.high, low: last.low, last: last.close, at: now, ...(via && { via }) } : price !== undefined ? { time: floorTime('1m', now), high: price, low: price, last: price, at: now, ...(via && { via }) } : { ...seen, at: now } };
  }
  /** 一段时间里的分钟线 */
  async #between(s: SymbolId, from: number, to: number): Promise<Candle[]> {
    if (to > this.#now()) return (await this.#market.since(s, '1m', from)).filter(c => c.time < to);
    const out: Candle[] = []; let end: number | undefined = to; for (let n = 0; n < 20; n++) { const p = await this.#market.page(s, '1m', end, 1000); out.unshift(...p.candles.filter(c => c.time >= from && c.time < to)); end = p.candles[0]?.time; if (!p.hasMore || end === undefined || end <= from) break; } return out;
  }

  /** 现在的成交价。wait 是正股休市，要等开盘 */
  async #price(i: Instrument): Promise<{ price: number; wait: boolean; seen: Seen }> {
    const now = this.#now(), wait = !paperOpen(i, now), t = this.#tracks.get(i.id), p = this.#market.provider(providerOf(i.id)), via = this.#market.viaOf(i.id, '1m'), slow = KEY_HOUSES.find(k => k.id === via)?.pace === 'minute';
    if (!wait && t?.ready && t.seen && t.odd === undefined && p?.status() === 'live' && now - t.seen.at < (slow ? QUIET : MIN)) return { price: t.seen.last, wait, seen: t.seen };
    const c = (await this.#market.page(i.id, '1m', undefined, 5)).candles.at(-1); if (!c) throw new Error('现在取不到这个品种的价格');
    if (!wait && now - (c.time + MIN) > 5 * MIN) throw new Error('这个品种好几分钟没有新的成交价，暂时不能按市价成交'); return { price: c.close, wait, seen: { time: c.time, high: c.high, low: c.low, last: c.close, at: now, ...(via && { via }) } };
  }
  /** 新接的品种从刚取到的价开始看，以前的最高最低不算 */
  #begin(s: SymbolId, seen: Seen) { const t = this.#tracks.get(s) ?? this.#follow(s); if (!t.ready && !t.busy) { t.seen = seen; t.ready = true; t.dirty = true; const c = t.held; t.held = undefined; if (c) queueMicrotask(() => this.#candle(s, t, c)); } }
  #tradable(s: SymbolId): Instrument { const i = this.#market.instrument(s); if (!i) throw new Error('没有这个品种'); const bad = paperBar(i, this.#market.viaOf(s, '1m')); if (bad) throw new Error(bad); return i; }

  // ---- 指令 ----
  /** 同一个编号只做一次，再来就还给它原来的结果 */
  handle(r: PaperRequest): Promise<PaperReply> {
    const had = this.#store.reply(r.id); if (had) return Promise.resolve(had); const busy = this.#doing.get(r.id); if (busy) return busy;
    const job = this.#opened.then(() => this.#handle(r)).finally(() => this.#doing.delete(r.id)); this.#doing.set(r.id, job); return job;
  }
  async #handle(r: PaperRequest): Promise<PaperReply> {
    const reply = (ok: boolean, text: string, again = false): PaperReply => ({ id: r.id, ok, text, at: this.#now(), ...(again && { again }) });
    if (this.frozen) return reply(false, this.frozen); const late = this.#now() - r.at > paperLife(r.act), act = r.act;
    try {
      if (late) throw Object.assign(new Error(act.do === 'close' || act.do === 'end' ? '隔得太久了，请看着现价再确认一次' : '送到时已经过期，没有执行'), { again: act.do === 'close' || act.do === 'end' });
      const text = await this.#act(act, r, t => reply(true, t)); return this.#store.reply(r.id) ?? reply(true, text);
    } catch (e) { const had = this.#store.reply(r.id); if (had) { console.error('模拟交易', e); return had; } const no = reply(false, (e as Error).message, !!(e as { again?: boolean }).again); try { const a = act.do === 'order' ? this.#accounts.find(x => x.id === act.account && !x.run) : undefined; if (a && act.do === 'order') { const b = paperCopy(a), c = this.#notes(); c.made.push({ id: r.id, symbol: act.symbol, side: act.side, type: act.type, qty: act.qty, price: act.price ?? act.seen ?? 0, at: r.at, why: 'hand', no: paperNo(b), ...(act.stop !== undefined && { stop: act.stop }), ...(act.take !== undefined && { take: act.take }) }); c.gone.push({ id: r.id, state: late ? 'late' : 'no', why: no.text }); this.#commit([b], { reply: no }, c); } else { this.#store.write({ reply: no }); this.#on.forEach(f => f()); } } catch (x) { console.error('模拟交易的结果没有记上', x); } return no; }
  }
  /** 等行情的都先等完，最后一段一口气改完、写完 */
  async #act(act: PaperAct, r: PaperRequest, done: (text: string) => PaperReply): Promise<string> {
    const c = this.#notes(), ctx = (): PaperCtx => ({ ...c, at: this.#now(), how: 'live' }), write = (a: PaperAccount, text: string, more: Entry = {}) => { this.#commit([a], { ...more, reply: done(text) }, c); this.#say(a, [], c.logs); return text; }, hands = () => this.#accounts.filter(a => !a.run), free = (name: string, but?: string) => { if (this.#accounts.some(a => a.id !== but && !a.run && a.name === name)) throw new Error('已经有这个名字的账户了'); };
    if (act.do === 'run') return this.#begins(act, r, done);
    if (act.do === 'order') {
      if (this.#account(act.account).run) throw new Error('这是策略的账户，不能手动下单'); if (!act.v && hands().length > 1) throw new Error('电脑上有好几个模拟账户，这台设备要先更新才能下单'); const i = this.#tradable(act.symbol), now = await this.#price(i), a = paperCopy(this.#account(act.account));
      if (act.type === 'market' && act.seen !== undefined && Math.abs(now.price / act.seen - 1) > PAPER_DRIFT) throw new Error(`价格已经变成 ${money(now.price)}，和下单时差了 ${(Math.abs(now.price / act.seen - 1) * 100).toFixed(1)}%，没有成交`); if (act.until !== undefined && act.until <= this.#now()) throw new Error('送到时已经过期，没有执行');
      const t = sure(paperOrder(a, { ...act, id: r.id, why: 'hand' }, now, ctx())); this.#begin(act.symbol, now.seen); return write(a, t.text);
    }
    if (act.do === 'close' || act.do === 'guard') {
      const p = this.#account(act.account).positions.find(x => x.id === act.pos); if (!p) throw new Error('这笔已经平掉了'); const i = this.#market.instrument(p.symbol), now = i ? await this.#price(i) : { price: p.last, wait: false }, a = paperCopy(this.#account(act.account));
      const t = act.do === 'guard' ? sure(paperGuard(a, act.pos, act, now.price, c)) : sure(paperClose(a, act.pos, act.qty, 'hand', { ...now, order: r.id, ...(!i && { note: '品种已经下架，按最后的价结束' }) }, ctx())); return write(a, t.text);
    }
    if (act.do === 'cancel') { const a = paperCopy(this.#account(act.account)); return write(a, sure(paperCancel(a, act.order, c)).text); }
    if (act.do === 'pause' || act.do === 'resume') {
      const a = paperCopy(this.#account(act.account)), run = a.run; if (!run) throw new Error('这个账户没有在跑策略'); a.seq++;
      if (act.do === 'pause') { if (run.state === 'on') run.state = 'paused'; for (const o of a.orders) if (!o.pos) c.gone.push({ id: o.id, state: 'cancel', why: '策略暂停了' }); a.orders = a.orders.filter(o => o.pos); c.logs.push({ do: 'pause' }); run.why = '你暂停了'; return write(a, '已暂停。不开新仓，已有的照常处理'); }
      if (a.halted) throw new Error(a.halted); if (run.ended) throw new Error('这个策略已经停止了'); run.state = 'on'; delete run.why; this.#due.delete(a.id); c.logs.push({ do: 'resume' }); const text = write(a, '继续跑了，从策略的下一笔开始跟'); /* 停下时行情可能已经不接了 */ void this.#catch([run.symbol]); return text;
    }
    if (act.do === 'end') {
      const now = new Map<SymbolId, { price: number; wait: boolean }>(); for (const p of this.#account(act.account).positions) { const i = this.#market.instrument(p.symbol); now.set(p.symbol, i ? await this.#price(i) : { price: p.last, wait: false }); }
      const a = paperCopy(this.#account(act.account)), { fills } = c; for (const o of a.orders) c.gone.push({ id: o.id, state: 'cancel', why: '全部撤掉并平仓' }); a.orders = []; c.logs.push({ do: 'end' }); for (const p of [...a.positions]) { const n = now.get(p.symbol); if (n) sure(paperClose(a, p.id, undefined, 'end', { ...n, order: randomUUID() }, ctx())); } a.seq++;
      if (a.run) { a.run.state = 'halted'; a.run.ended = true; delete a.run.why; a.run.links = []; } this.#runner.drop(a.id); return write(a, a.run ? a.positions.length ? '策略已停止，持仓等开盘后平掉' : fills.length ? '策略已停止，持仓已平掉' : '策略已停止' : a.positions.length ? '挂单已撤掉，持仓等开盘后平掉' : fills.length ? '挂单已撤掉，持仓已平掉' : '挂单已全部撤掉');
    }
    if (act.do === 'reset') {
      // 重置就是换一个新编号的账户，以前的指令、挂单都进不来。旧的收起来，还在账本里
      const old = this.#account(act.account); if (old.run) throw new Error('策略账户不能重置，停止以后重新开始就行'); const now = this.#now(), b = paperCopy(old); paperDay(b, now, this.#day); const a = paperReset(b, newPaper(randomUUID(), old.name, now, act)), was = paperNotes(old.orders, { ...b, orders: [] }, { fills: [], gone: old.orders.map(o => ({ id: o.id, state: 'cancel', why: '账户重置了' })) }, now); c.logs.push({ do: 'reset', made: act.start });
      const next = paperNotes([], a, c, now), text = '重置好了', shut: PaperAccount = { ...old, orders: [], seq: old.seq + 1, notes: (old.notes ?? 0) + was.past.length + was.logs.length }; this.#store.write({ accounts: [shut, a], away: [old.id], past: was.past.map(past => ({ account: old.id, past })), logs: [...was.logs.map(log => ({ account: old.id, log })), ...next.logs.map(log => ({ account: a.id, log }))], reply: done(text), curve: [[a.id, now, a.start]] });
      const i = this.#accounts.indexOf(old); this.#accounts[i < 0 ? this.#accounts.length : i] = a; this.#gone = undefined; this.#watch(); this.#on.forEach(f => f()); return text;
    }
    if (act.do === 'open') { if (hands().length >= PAPER_HANDS) throw new Error(`手动账户最多 ${PAPER_HANDS} 个`); free(act.name); const a = newPaper(r.id, act.name, this.#now(), act); paperDay(a, this.#now(), this.#day); c.logs.push({ do: 'open', made: act.start }); return write(a, '账户建好了'); }
    if (act.do === 'rename') { const a = paperCopy(this.#account(act.account)); if (a.run) throw new Error('策略账户不能改名'); free(act.name, a.id); a.name = act.name; a.seq++; c.logs.push({ do: 'name', text: act.name }); return write(a, '名字改好了'); }
    if (act.do === 'limits') { const a = paperCopy(this.#account(act.account)); if (a.run) throw new Error('策略账户没有每日限额'); return write(a, paperLimit(a, act.limits, ctx()).text); }
    if (act.do === 'away') { const a = this.#account(act.account); if (a.run) throw new Error('策略账户请在策略那一页停止'); if (a.positions.length || a.orders.length) throw new Error('还有持仓或挂单，先平掉、撤掉，才能收起来'); if (hands().length < 2) throw new Error('至少留一个手动账户'); const b = paperCopy(a); b.seq++; c.logs.push({ do: 'away' }); return write(b, '收起来了。以前的记录还能翻看', { away: [a.id] }); }
    if (act.do === 'drop') { const old = this.#account(act.account); if (!old.run) throw new Error('手动账户不能删，可以重置'); if (!old.run.ended || old.positions.length) throw new Error('先停止策略，持仓平掉以后才能删'); this.#commit([], { away: [old.id], reply: done('删掉了') }); return '删掉了'; }
    throw new Error('不认识的指令');
  }
  /** 账本坏过、是别的电脑的：用户看过以后，换成新编号的账户接着用 */
  thaw() {
    if (!this.frozen) return; this.#store.thaw(a => ({ ...a, id: randomUUID(), root: a.root ?? a.id, seq: a.seq + 1, orders: [], ...(a.run && { run: { ...a.run, state: 'halted' as const, ended: true, links: [], why: '账本是复制来的，请重新开始这个策略' } }) })); this.#accounts = this.#load(); this.#gone = undefined; this.#watch(); void this.#catch([...this.#tracks.keys()]); this.#on.forEach(f => f());
  }
  /** 手动账户一直有一个 */
  ensure() { if (!this.frozen && !this.#accounts.some(a => !a.run)) this.#commit([newPaper(randomUUID(), '手动账户', this.#now())]); }

  // ---- 策略 ----
  async #bars(s: SymbolId, interval: Interval, from: number | undefined): Promise<Candle[]> { const now = this.#now(), all = from === undefined ? (await this.#market.page(s, interval, undefined, BARS)).candles : await this.#market.since(s, interval, from); return all.filter(c => nextTime(interval, c.time) <= now); }
  async #begins(act: Extract<PaperAct, { do: 'run' }>, r: PaperRequest, done: (text: string) => PaperReply): Promise<string> {
    const s = this.#scripts().find(x => x.id === act.script); if (!s) throw new Error('没有找到这个脚本'); if (!isStrategy(s.source)) throw new Error('这是指标，不是策略，没有买卖可以跟'); if (!isInterval(act.interval)) throw new Error('周期不对'); const interval = act.interval, room = () => { if (this.#accounts.filter(a => a.run && !a.run.ended).length >= PAPER_RUNS) throw new Error(`同时最多跑 ${PAPER_RUNS} 个策略，先停掉一个`); }; room();
    const i = this.#tradable(act.symbol), bad = feedError(s.source, s.inputs, await this.#market.instruments(), i); if (bad) throw new Error(bad); const bars = await this.#bars(i.id, interval, undefined); if (bars.length < 50) throw new Error('历史 K 线太少，还不能跑');
    const id = randomUUID(), t = performance.now(), { follow: f } = await this.#runner.run(id, { source: s.source, inputs: s.inputs, lines: [], follow: true, bars, instrument: i, interval }).finally(() => this.#runner.drop(id)), took = Math.round(performance.now() - t); if (!f) throw new Error('没有算出来'); if (f.missing.length) throw new Error(`有行情没有取到：${f.missing[0]}`); if (took > TRIAL) throw new Error(`算一次要 ${Math.round(took / 1000)} 秒，太慢了，跟不上行情`);
    const now = await this.#price(i); room(); const a = newPaper(r.id, scriptName(s.source), this.#now(), act);
    a.run = { name: scriptName(s.source), script: s.id, source: s.source, inputs: { ...s.inputs }, symbol: i.id, interval, from: bars[0]!.time, state: 'on', bar: f.time, took, links: f.lots.map(l => ({ lot: l.key, group: String(f.trade ?? ''), size: l.size })), slow: f.slow, hold: now.price, next: f.entries.map(e => e.id), ...(f.trade !== undefined && { skip: String(f.trade) }), ...(act.use !== undefined && { use: act.use }) };
    const text = f.lots.length ? '开始了。策略现在已经有持仓，这一笔不跟，从下一笔开始' : '开始了，等策略的第一笔'; const c = this.#notes(); c.logs.push({ do: 'start', text: a.name }); this.#commit([a], { reply: done(text) }, c); this.#begin(i.id, now.seen); return text;
  }
  /** 收盘后两秒算一次。刚收盘的那根还没取到就过一会儿再看 */
  tick() {
    const now = this.#now(); if (this.frozen || this.#stopped) return;
    for (const a of [...this.#accounts]) {
      // 到了新的一天。停机的空档没补完先不换，不然昨天的成交会算到今天
      if (!a.run && a.day?.date !== this.#day(now) && a.positions.every(p => this.#tracks.get(p.symbol)?.ready)) { const next = paperCopy(a); if (paperDay(next, now, this.#day)) try { this.#commit([next]); } catch (e) { console.warn('模拟交易换天没有记上', (e as Error).message); } continue; }
      const run = a.run; if (!run || run.state === 'halted' || !isInterval(run.interval) || !this.#tracks.get(run.symbol)?.ready) continue; const slot = floorTime(run.interval, now); let d = this.#due.get(a.id); if (!d) this.#due.set(a.id, d = { slot: 0, at: 0, tries: 0, busy: false }); if (d.busy) continue;
      if (d.slot !== slot) Object.assign(d, { slot, at: Math.max(now, slot + 2000), tries: 0 }); if (now < d.at || nextTime(run.interval, run.bar ?? 0) >= slot) continue;
      d.busy = true; void this.#round(a.id).then(ok => { if (ok || d.tries >= WAITS.length) d.at = Infinity; else d.at = this.#now() + WAITS[d.tries++]!; }, (e: Error) => { if (this.#stopped) return; if (e instanceof Halt || e instanceof Sick && d.tries >= 2) { this.#halt(a.id, e.message); return; } console.warn('策略这一根没有算成，过一会儿再试', run.name, e.message); d.at = this.#now() + (WAITS[d.tries++] ?? MIN); }).finally(() => { d.busy = false; });
    }
  }
  /** 算一根。返回有没有新的收盘 */
  async #round(id: string): Promise<boolean> {
    const run = this.#account(id).run!, interval = run.interval as Interval, i = this.#market.instrument(run.symbol); if (!i) throw new Error('这个品种现在没有行情'); const bars = await this.#bars(run.symbol, interval, run.from), last = bars.at(-1); if (!last) throw new Error('没有取到 K 线'); if (last.time <= (run.bar ?? 0)) return false;
    if (bars[0]!.time !== run.from) throw new Halt('开头的历史 K 线取不到了，接着算结果会变。请停止后重新开始'); if (bars.length > MOST) throw new Halt('历史已经很长，再往后会算不动。请停止后重新开始');
    const t = performance.now(); let f; try { f = (await this.#runner.run(id, { source: run.source, inputs: run.inputs, lines: [], follow: true, bars, instrument: i, interval })).follow; } catch (e) { throw new Sick((e as Error).message); } finally { this.#runner.drop(id); } if (this.#stopped) return true;
    const took = Math.round(performance.now() - t); if (!f) throw new Error('没有算出来'); if (f.missing.length) throw new Error(`有行情没有取到：${f.missing[0]}`); const now = await this.#price(i), at = this.#now(), had = this.#accounts.find(x => x.id === id); if (!had?.run || had.run.state === 'halted' || /* 暂停又继续时，同一根可能已经算过了 */ (had.run.bar ?? 0) >= last.time || this.#stopped) return true;
    const a = paperCopy(had), close = nextTime(interval, last.time), live = now.wait || at - close < 30_000 + Math.min(5 * MIN, intervalMs(interval) / 10), r = followStep(a, f, { at, price: now.price, wait: now.wait, live, next: bars.at(-2)?.time === had.run.bar, digits: this.#digits, id: randomUUID }); a.run!.took = took; if (a.run!.state === 'on') { if (r.notes.length) a.run!.why = r.notes.at(-1)!; else if (!a.run!.skip || a.run!.skip !== String(f.trade)) delete a.run!.why; }
    this.#commit([a], { theory: r.theory.map(x => ({ account: id, ...x })) }, { ...this.#notes(), ...r }); this.#say(a, r.fills); return true;
  }
  #halt(id: string, why: string) { const had = this.#accounts.find(a => a.id === id); if (!had?.run || had.run.state === 'halted') return; const a = paperCopy(had); a.run!.state = 'halted'; a.run!.why = why; const c = this.#notes(); for (const o of a.orders) if (!o.pos) c.gone.push({ id: o.id, state: 'cancel', why: '策略停了' }); c.logs.push({ do: 'halt', text: why }); a.orders = a.orders.filter(o => o.pos); a.seq++; this.#commit([a], {}, c); this.#tell({ title: `模拟：策略停了`, text: `${a.name}：${why}。持仓的止损止盈还在看` }); }
}
