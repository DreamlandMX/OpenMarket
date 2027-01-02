import { PAPER_DOES, PAPER_NOTES, paperBar, paperOpen, paperUrgent, providerOf, type Instrument, type PaperAccount, type PaperBook, type PaperFill, type PaperLog, type PaperPast, type PaperReply, type PaperRequest, type SymbolId } from '@om/shared';
import type { Market } from '../market/market.ts';
import { SLOTS, URGENT, type Answered, type Asked, type Block, type DealBlock, type Deals, type NoteBlock, type PaperPort, type PaperQuote, type PaperSync, type Shot } from './port.ts';

/** 存在这台手机上：自己的编号，和每个位置放着哪条指令。不能进备份，不然恢复到另一台手机就会重号 */
interface Saved { device: string; slots: Record<string, Asked & { sent?: boolean; reply?: PaperReply }> }
export interface Keep { get(): string | undefined; set(text: string): void }

/** 手机这边：只看电脑的账，把指令排好队送过去。自己不成交 */
export class PaperRemote implements PaperPort, PaperSync {
  readonly #market: Pick<Market, 'instrument' | 'page' | 'viaOf' | 'subscribeCandle'>; readonly #keep: Keep; readonly #now: () => number; readonly #changed: () => void; readonly #paired: () => boolean; readonly #on = new Set<() => void>();
  #saved: Saved; readonly #shots = new Map<string, { machine: string; shot: Shot }>(); readonly #blocks = new Map<string, Block>(); readonly #notes = new Map<string, NoteBlock>(); readonly #deals = new Map<string, DealBlock>(); readonly #last = new Map<SymbolId, number>(); readonly #subs = new Map<SymbolId, () => void>();
  constructor(o: { market: Pick<Market, 'instrument' | 'page' | 'viaOf' | 'subscribeCandle'>; keep: Keep; now: () => number; /** 有新的指令要送 */ changed: () => void; paired: () => boolean }) {
    this.#market = o.market; this.#keep = o.keep; this.#now = o.now; this.#changed = o.changed; this.#paired = o.paired; let saved: Saved | undefined; try { saved = JSON.parse(o.keep.get() ?? 'null') ?? undefined; } catch { /* 重新来 */ } this.#saved = saved?.device && saved.slots ? saved : { device: crypto.randomUUID(), slots: {} }; if (!saved) this.#save();
  }
  #save() { this.#keep.set(JSON.stringify(this.#saved)); }
  #tell() { this.#on.forEach(f => f()); }
  onChange(f: () => void) { this.#on.add(f); return () => { this.#on.delete(f); }; }

  // ---- 同步 ----
  mine() { return new Map(Object.entries(this.#saved.slots).map(([n, { to, req }]) => [`preq:${this.#saved.device}|${n}`, JSON.stringify({ to, req } satisfies Asked)])); }
  owns(key: string) { return key.startsWith(`preq:${this.#saved.device}|`); }
  sent(key: string) { const s = this.owns(key) && this.#saved.slots[key.split('|')[1]!]; if (s && !s.sent) { s.sent = true; this.#save(); this.#tell(); } }
  take(key: string, value: string | null) {
    const kind = key.slice(0, 5), id = key.slice(5), [machine = '', account = ''] = id.split('|'); let v: unknown = null; try { v = value === null ? null : JSON.parse(value); } catch { return; }
    if (kind === 'pacc:') { if (v) this.#shots.set(account, { machine, shot: v as Shot }); else this.#shots.delete(account); this.#look(); }
    else if (kind === 'pfil:') { if (v) this.#blocks.set(id, v as Block); else this.#blocks.delete(id); }
    else if (kind === 'plog:') { if (v) this.#notes.set(id, v as NoteBlock); else this.#notes.delete(id); }
    else if (kind === 'ptrd:') { if (v) this.#deals.set(id, v as DealBlock); else this.#deals.delete(id); }
    else if (kind === 'prep:' && machine === this.#saved.device) { const s = this.#saved.slots[account], a = v as Answered | null; if (!s || a?.id !== s.req.id || s.reply) return; s.reply = a.reply; s.sent = true; this.#save(); } else return; this.#tell();
  }
  /** 断开同步后不再显示，账户还在电脑上。没有结果的指令也不留 */
  clear() { this.#shots.clear(); this.#blocks.clear(); this.#notes.clear(); this.#deals.clear(); this.#saved.slots = {}; this.#save(); this.#look(); this.#tell(); }

  // ---- 页面 ----
  /** 有持仓的品种，这里自己看现价，只用来显示 */
  #look() {
    const want = new Set([...this.#shots.values()].flatMap(s => s.shot.account.positions.map(p => p.symbol))); for (const [s, stop] of this.#subs) if (!want.has(s)) { stop(); this.#subs.delete(s); this.#last.delete(s); }
    for (const s of want) if (!this.#subs.has(s)) try { this.#subs.set(s, this.#market.subscribeCandle(s, '1m', c => { const i = this.#market.instrument(s); if (i && paperOpen(i, c.time)) this.#last.set(s, c.close); })); } catch { /* 品种列表还没到，下次再接 */ }
  }
  book(): PaperBook {
    this.#look(); const all = [...this.#shots.values()].sort((a, b) => Number(!!a.shot.account.run) - Number(!!b.shot.account.run) || a.shot.account.made - b.shot.account.made), slots = Object.values(this.#saved.slots).sort((a, b) => a.req.at - b.req.at);
    return { accounts: all.map(({ shot: { account: a } }): PaperAccount => ({ ...a, positions: a.positions.map(p => ({ ...p, last: this.#last.get(p.symbol) ?? p.last })) })), replies: slots.flatMap(s => s.reply ?? []).sort((a, b) => b.at - a.at), at: this.#now(), asked: slots.filter(s => !s.reply).map(s => ({ ...s.req, sent: !!s.sent })), remote: !this.#paired() ? { paired: false } : all.length ? { seen: Math.max(...all.map(a => a.shot.at)), ...((n => n && { does: n })(Math.min(...all.map(a => a.shot.does ?? 0)))) } : { waiting: true } };
  }
  /** 没收齐的那一段之前的都不给，不把新旧拼在一起 */
  fills(account: string, limit: number, before?: number): PaperFill[] {
    const s = this.#shots.get(account); if (!s) return []; const by = new Map([...this.#blocks].filter(([k]) => k.startsWith(`${s.machine}|${account}|`)).flatMap(([, b]) => b.fills.map(f => [f.n, f] as const))), out: PaperFill[] = [];
    for (let n = Math.min(s.shot.account.count, (before ?? Infinity) - 1); n > 0 && out.length < limit; n--) { const f = by.get(n); if (!f) break; out.push(f); } return out;
  }
  /** 一条条往前数，中间缺了就停。编号两种一起数，所以要看全部的块 */
  #noted<T extends { n: number }>(account: string, pick: (b: NoteBlock) => readonly T[], limit: number, before = Infinity): T[] {
    const s = this.#shots.get(account); if (!s) return []; const all = [...this.#notes].filter(([k]) => k.startsWith(`${s.machine}|${account}|`)).map(([, b]) => b).sort((a, b) => b.from - a.from), out: T[] = []; let next: number | undefined;
    for (const b of all) { if (next !== undefined && b.from + PAPER_NOTES !== next) break; next = b.from; out.push(...pick(b).filter(x => x.n < before).sort((x, y) => y.n - x.n)); } return out.slice(0, limit);
  }
  past(account: string, limit: number, before?: number): PaperPast[] { return this.#noted(account, b => b.past, limit, before); }
  logs(account: string, limit: number, before?: number): PaperLog[] { return this.#noted(account, b => b.logs, limit, before); }
  trades(): Deals {
    const names: Record<string, string> = {}, trades = [...this.#deals.values()].sort((a, b) => a.from - b.from).flatMap(b => { if (b.name) names[b.root] ??= b.name; return b.trades; }).sort((a, b) => a.to - b.to); for (const { shot: { account: a } } of this.#shots.values()) names[a.root ?? a.id] = a.name; return { trades, names };
  }
  away(): PaperAccount[] { return []; }
  curve(): [number, number][] { return []; }
  async quote(symbol: SymbolId): Promise<PaperQuote> {
    const i = this.#market.instrument(symbol); if (!i) return { bad: '没有这个品种' }; const bad = paperBar(i, this.#market.viaOf(symbol, '1m')); if (bad) return { bad }; return lastPrice(this.#market, i, this.#now());
  }
  /** 放进一个空位置。没有结果的绝不覆盖 */
  async request(r: PaperRequest): Promise<PaperReply | { id: string; waiting: true }> {
    const no = (text: string): PaperReply => ({ id: r.id, ok: false, text, at: this.#now() }), had = Object.values(this.#saved.slots).find(s => s.req.id === r.id); if (had) { if (!had.reply) this.#changed(); return had.reply ?? { id: r.id, waiting: true }; }
    const { act } = r, all = [...this.#shots.values()].sort((a, b) => b.shot.at - a.shot.at), to = 'account' in act ? this.#shots.get(act.account)?.machine : all[0]?.machine; if (!this.#paired()) return no('还没有和电脑配对'); if (!to) return no('还没有收到电脑上的账户，请在电脑上更新并打开 OpenMarket');
    // 旧电脑不认识的指令送过去没有回音，会一直占着位置
    const does = all.find(s => s.machine === to)?.shot.does ?? 1; if (does < PAPER_DOES && (act.do === 'open' || act.do === 'rename' || act.do === 'limits' || act.do === 'away' || act.do === 'order' && act.type === 'stop')) return no('电脑上的 OpenMarket 要先更新，才能做这件事');
    // 结果已经有了的位置，先用最早的那个
    const free = (from: number, n: number) => Array.from({ length: n }, (_, i) => String(from + i)).filter(k => !this.#saved.slots[k] || this.#saved.slots[k].reply).sort((a, b) => (this.#saved.slots[a]?.req.at ?? 0) - (this.#saved.slots[b]?.req.at ?? 0))[0], slot = free(0, SLOTS) ?? (paperUrgent(act) ? free(SLOTS, URGENT) : undefined);
    if (slot === undefined) return no(`还有 ${Object.values(this.#saved.slots).filter(s => !s.reply).length} 条在等电脑处理，先等一等`);
    this.#saved.slots[slot] = { to, req: { ...r, at: this.#now() } }; this.#save(); this.#changed(); this.#tell(); return { id: r.id, waiting: true };
  }
}
/** 最近的成交价 */
export async function lastPrice(market: Pick<Market, 'page'>, i: Instrument, now: number): Promise<PaperQuote> {
  try { const c = (await market.page(i.id, '1m', undefined, 5)).candles.at(-1), wait = !paperOpen(i, now); return !c ? { bad: '现在取不到这个品种的价格' } : !wait && now - c.time > 6 * 60_000 ? { bad: '这个品种好几分钟没有新的成交价' } : { price: c.close, wait }; } catch { return { bad: `${providerOf(i.id)} 的行情现在取不到` }; }
}
