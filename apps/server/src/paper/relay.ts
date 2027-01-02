import { isPaperRequest, PAPER_BLOCK, PAPER_DEAL_BLOCKS, PAPER_DEALS, PAPER_DOES, PAPER_NOTE_SLOTS, PAPER_NOTES, PAPER_SLOTS, type PaperAccount } from '@om/shared';
import type { PaperStore } from './book.ts';
import type { PaperDesk } from './desk.ts';
import { SLOTS, URGENT, type Answered, type Asked, type Block, type DealBlock, type NoteBlock, type PaperSync, type Shot } from './port.ts';

/** 没有别的变化时，隔这么久也更新一次“最后更新的时间” */
const FRESH = 30 * 60_000, OLD = 30 * 864e5, /** 收起来的账户越攒越多时，一共最多送几块 */ MOST_BLOCKS = 200, DEVICE = /^[\w-]{8,64}\|\d{1,2}$/;
/** 现价和算到哪一根一直在变，不为它们送 */
const sign = (a: PaperAccount) => JSON.stringify({ ...a, seq: 0, peak: 0, worst: 0, notes: 0, ...(a.day && { day: { ...a.day, equity: 0, peak: 0, lost: 0, fell: 0 } }), positions: a.positions.map(p => ({ ...p, last: 0 })), ...(a.run && { run: { ...a.run, bar: 0, took: 0, source: '', inputs: {}, links: [], next: [] } }) });

/** 电脑这边：把账户和成交放到同步里给手机看，收手机的指令，做完写回执 */
export class PaperRelay implements PaperSync {
  readonly #desk: PaperDesk; readonly #store: PaperStore; readonly #machine: string; readonly #now: () => number; readonly #changed: () => void;
  readonly #shots = new Map<string, { sign: string; at: number; text: string }>(); readonly #blocks = new Map<string, { count: number; rev: number; text: string }>();
  readonly #notes = new Map<string, { shot: string; at: number; rows: [string, string][] }>(); readonly #deals = new Map<string, { sign: string; rows: [string, string][] }>();
  constructor(o: { desk: PaperDesk; store: PaperStore; machine: string; now: () => number; changed: () => void }) { this.#desk = o.desk; this.#store = o.store; this.#machine = o.machine; this.#now = o.now; this.#changed = o.changed; o.desk.onChange(() => this.#changed()); }

  mine(): ReadonlyMap<string, string> {
    const out = new Map<string, string>(); if (this.#desk.frozen) return out; const now = this.#now();
    for (const a of this.#desk.accounts) {
      const s = sign(a), had = this.#shots.get(a.id), run = a.run; let text = had?.text;
      if (!had || had.sign !== s || now - had.at > FRESH) { text = JSON.stringify({ at: now, does: PAPER_DOES, account: { ...a, ...(run && { run: { ...run, source: '', inputs: {}, links: [], next: [] } }) } } satisfies Shot); this.#shots.set(a.id, { sign: s, at: now, text }); } out.set(`pacc:${this.#machine}|${a.id}`, text!);
      // 只放最近的几块，位置轮着用，中转里不会越存越多
      const last = Math.floor((a.count - 1) / PAPER_BLOCK); for (let b = Math.max(0, last - PAPER_SLOTS + 1); b <= last; b++) {
        const key = `pfil:${this.#machine}|${a.id}|${b % PAPER_SLOTS}`, from = b * PAPER_BLOCK + 1, count = Math.min(a.count, from + PAPER_BLOCK - 1), rev = this.#desk.revOf(a.id, from, count); let hit = this.#blocks.get(key);
        if (!hit || hit.count !== count || hit.rev !== rev) this.#blocks.set(key, hit = { count, rev, text: JSON.stringify({ from, fills: this.#desk.span(a.id, from, count) } satisfies Block) }); out.set(key, hit.text);
      }
      // 委托和日志跟着账户一起送。只有日志变了就等下一次，不单独花一次次数
      let notes = this.#notes.get(a.id); if (!notes || notes.shot !== text || now - notes.at > FRESH) { const rows: [string, string][] = [], most = a.notes ?? 0, end = Math.floor((most - 1) / PAPER_NOTES); for (let b = Math.max(0, end - PAPER_NOTE_SLOTS + 1); b <= end; b++) { const from = b * PAPER_NOTES + 1; rows.push([`plog:${this.#machine}|${a.id}|${b % PAPER_NOTE_SLOTS}`, JSON.stringify({ from, ...this.#store.notes(a.id, from, from + PAPER_NOTES - 1) } satisfies NoteBlock)]); } this.#notes.set(a.id, notes = { shot: text!, at: now, rows }); }
      for (const [k, v] of notes.rows) out.set(k, v);
    }
    let left = MOST_BLOCKS; for (const { id, root, name, trades, sign } of this.#desk.deals()) {
      let hit = this.#deals.get(id); if (!hit || hit.sign !== sign) { const rows: [string, string][] = [], end = Math.ceil(trades.length / PAPER_DEALS); for (let b = Math.max(0, end - PAPER_DEAL_BLOCKS); b < end; b++) rows.push([`ptrd:${this.#machine}|${id}|${b % PAPER_DEAL_BLOCKS}`, JSON.stringify({ root, ...(name && { name }), from: b * PAPER_DEALS, trades: trades.slice(b * PAPER_DEALS, (b + 1) * PAPER_DEALS) } satisfies DealBlock)]); this.#deals.set(id, hit = { sign, rows }); }
      left -= hit.rows.length; if (left < 0) break; for (const [k, v] of hit.rows) out.set(k, v);
    }
    for (const [slot, v] of this.#store.slots()) if (now - v.reply.at < OLD) out.set(`prep:${slot}`, JSON.stringify(v)); return out;
  }
  /** 账本只能看的时候，什么都不当成删掉 */
  owns(key: string) { return !this.#desk.frozen && (key.startsWith(`pacc:${this.#machine}|`) || ['pfil', 'plog', 'ptrd'].some(k => key.startsWith(`${k}:${this.#machine}|`)) || key.startsWith('prep:') && this.#store.hasSlot(key.slice(5))); }
  take(key: string, value: string | null) {
    if (value === null) return; let v: unknown; try { v = JSON.parse(value); } catch { return; }
    if (key.startsWith(`pacc:${this.#machine}|`)) { const { account } = v as Shot, own = this.#desk.accounts.find(a => a.id === account?.id); if (own && account.seq > own.seq) this.#desk.freeze(`别处收到的账比这台电脑上的新（第 ${account.seq} 步，这里只到第 ${own.seq} 步），账本可能被换成了以前的`); return; }
    if (!key.startsWith('preq:')) return; const slot = key.slice(5), { to, req } = v as Asked; if (to !== this.#machine || !DEVICE.test(slot) || Number(slot.split('|')[1]) >= SLOTS + URGENT) return;
    // 更新的手机发来的、这里不认识的：也回一声，不然那边一直等
    if (!isPaperRequest(req)) { const id = (req as { id?: unknown } | null)?.id; if (typeof id !== 'string' || !/^[\w-]{8,64}$/.test(id) || this.#desk.frozen || this.#store.slot(slot)?.id === id) return; this.#store.setSlot(slot, { id, reply: { id, ok: false, text: '电脑上的 OpenMarket 要先更新，才能做这件事', at: this.#now() } } satisfies Answered); this.#changed(); return; }
    void this.#desk.handle(req).then(reply => { const had = this.#store.slot(slot); if (this.#desk.frozen || had?.id === req.id) return; this.#store.setSlot(slot, { id: req.id, reply } satisfies Answered); this.#changed(); }).catch(e => console.error('手机的模拟指令没有处理成', e));
  }
}
