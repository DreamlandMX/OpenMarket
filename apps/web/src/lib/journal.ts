import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { dayIn, sameEntry, type JournalEntry, type ZoneSpan } from '@om/shared';
import { request } from './api.ts';
import { feed } from './feed.ts';

/* 交易日记的读写。停手半秒存一次，切走、锁屏再存一次；别处改了同一篇，由后台合起来 */

interface Saved { entries: Record<string, JournalEntry>; zones: ZoneSpan[] }
interface State extends Saved { ready: boolean; error: string }
/** 一篇正在写的。base 是上次和后台一样时的样子 */
interface Draft { base: JournalEntry | undefined; now: JournalEntry; /** 又改过几次 */ turn: number; /** 最近一次改、存是第几下 */ mark: number; typed: number; timer?: ReturnType<typeof setTimeout> | undefined; busy: boolean; error: string; saved?: number }
export type SaveState = { state: 'clean' | 'writing' | 'saved' | 'failed'; at?: number; error?: string };
const SOON = 500, /** 没存上，隔这么久再试 */ AGAIN = 4000, /** 停手这么久，才把别处写的换进来 */ STILL = 4000, /** 离开页面时浏览器一共只让带 64 KB，留一点余量 */ CARRY = 60_000;
const bytes = (s: string) => new TextEncoder().encode(s).length;
/** 光标还在写字的框里。这时把字换掉，光标会跳、输入法选到一半的字会断 */
const writing = () => typeof document !== 'undefined' && document.hasFocus() && !!document.activeElement?.closest('.j-ed textarea');
const json = (method: string, body: unknown, more: RequestInit = {}): RequestInit => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), ...more });

class Journal {
  #state: State = { entries: {}, zones: [{ zone: 'UTC', from: 0 }], ready: false, error: '' }; readonly #on = new Set<() => void>(); readonly #drafts = new Map<string, Draft>(); #asked = false; #busy = false; #again = false; #tick = 0; /** 时区最近是第几下改的 */ #zoned = 0; /** 光标离开以后要再取一次 */ #owed = false;
  constructor() {
    feed.changed.on(m => { if (this.#asked && (m.what === 'journal' || m.what === 'all')) void this.load(); }); if (typeof document === 'undefined') return;
    // 切走、锁屏、来电：写了一半的马上存，也马上送给别的设备
    const leave = () => { void this.flush(true); }; document.addEventListener('visibilitychange', () => { if (document.hidden) leave(); }); addEventListener('pagehide', leave);
    const rest = () => { if (this.#owed) setTimeout(() => { if (this.#owed && !writing()) { this.#owed = false; void this.load(); } }, 100); }; document.addEventListener('focusout', rest); addEventListener('blur', rest);
  }
  readonly state = () => this.#state; readonly subscribe = (f: () => void) => { this.#on.add(f); return () => { this.#on.delete(f); }; };
  #set(p: Partial<State>) { this.#state = { ...this.#state, ...p }; this.#on.forEach(f => f()); }
  ask() { if (!this.#asked) { this.#asked = true; void this.load(); } }
  async load() {
    if (this.#busy) { this.#again = true; return; } this.#busy = true; const start = this.#tick;
    try {
      const got = await request<Saved>('/api/journal'), entries = { ...got.entries };
      // 正在写的不换掉。没在写的才用新的
      for (const [k, d] of this.#drafts) { if (this.#dirty(d) || this.#held(d)) { entries[k] = d.now; if (!this.#dirty(d)) this.#later(); } /* 取的路上又改过，取到的是旧的 */ else if (d.mark > start) { entries[k] = d.now; this.#again = true; } else this.#drafts.delete(k); } this.#set({ ...got, ...(this.#zoned > start && { zones: this.#state.zones }), entries, ready: true, error: '' });
    } catch (e) { this.#set({ error: (e as Error).message }); }
    this.#busy = false; if (this.#again) { this.#again = false; void this.load(); }
  }
  #held(d: Draft) { return Date.now() - d.typed < STILL || d.typed > 0 && writing(); }
  #later() { if (writing()) this.#owed = true; else setTimeout(() => void this.load(), STILL); }
  #dirty(d: Draft) { return d.busy || !!d.timer || !sameEntry(d.base, d.now); }
  entry(key: string): JournalEntry | undefined { const e = this.#state.entries[key]; return e?.gone === undefined ? e : undefined; }
  status(key: string): SaveState { const d = this.#drafts.get(key); return !d ? { state: 'clean' } : d.error ? { state: 'failed', error: d.error } : this.#dirty(d) ? { state: 'writing' } : { state: 'saved', ...(d.saved && { at: d.saved }) }; }
  /** 改几样。写字用 wait，停手才存；点按钮的马上存 */
  edit(key: string, patch: Partial<JournalEntry>, wait = false) {
    const had = this.#state.entries[key]; let d = this.#drafts.get(key); if (!d) this.#drafts.set(key, d = { base: had, now: had ?? { edited: 0 }, turn: 0, mark: 0, typed: 0, busy: false, error: '' });
    const { gone: _, ...rest } = d.now, now = { ...rest, ...patch } as Record<string, unknown>; for (const k of Object.keys(now)) if (now[k] === undefined || now[k] === '' || Array.isArray(now[k]) && !(now[k] as unknown[]).length) delete now[k];
    d.now = { ...now, edited: Date.now() } as unknown as JournalEntry; d.turn++; d.mark = ++this.#tick; d.typed = wait ? Date.now() : 0; clearTimeout(d.timer); d.timer = setTimeout(() => { d.timer = undefined; void this.#save(key); }, wait ? SOON : 0); this.#set({ entries: { ...this.#state.entries, [key]: d.now } });
  }
  /** 用户自己点的删除。留一条“已删”，别的设备才知道 */
  drop(key: string) { const at = Date.now(); let d = this.#drafts.get(key); if (!d) this.#drafts.set(key, d = { base: this.#state.entries[key], now: { edited: at }, turn: 0, mark: 0, typed: 0, busy: false, error: '' }); d.now = { edited: at, gone: at }; d.turn++; d.mark = ++this.#tick; d.typed = 0; this.#set({ entries: { ...this.#state.entries, [key]: d.now } }); return this.#save(key); }
  async #save(key: string, /** 正在离开页面，还能带多少 */ last?: { left: number }): Promise<void> {
    const d = this.#drafts.get(key); if (!d || d.busy && !last) return; clearTimeout(d.timer); d.timer = undefined; if (sameEntry(d.base, d.now)) { this.#set({}); return; } d.busy = true; const sent = d.now, turn = d.turn;
    try {
      const body = { key, base: d.base ?? null, entry: sent }, size = last ? bytes(JSON.stringify(body)) : 0, keepalive = !!last && size < last.left; if (last && keepalive) last.left -= size;
      const got = await request<JournalEntry>('/api/journal', json('PUT', body, { keepalive })); d.busy = false; d.mark = ++this.#tick; d.error = ''; d.saved = Date.now();
      // 存的时候又写了几个字，或者刚停手：手里这份不换，下次存的时候后台会接着合
      if (d.turn !== turn || !sameEntry(got, sent) && this.#held(d)) { d.base = sent; if (d.turn !== turn) d.timer ??= setTimeout(() => { d.timer = undefined; void this.#save(key); }, SOON); else this.#later(); this.#set({}); return; }
      d.base = d.now = got; this.#set({ entries: { ...this.#state.entries, [key]: got } });
    } catch (e) { d.busy = false; d.error = (e as Error).message; d.timer ??= setTimeout(() => { d.timer = undefined; void this.#save(key); }, AGAIN); this.#set({}); }
  }
  /** 没存的全部存掉。send 是马上送给别的设备 */
  async flush(send = false) { const open = [...this.#drafts].filter(([, d]) => this.#dirty(d)).map(([k]) => k); const last = send ? { left: CARRY } : undefined; await Promise.all(open.map(k => this.#save(k, last))); if (send && this.#asked) void request('/api/journal/send', json('POST', {}, { keepalive: true })).catch(() => { /* 过一会儿自己会送 */ }); }
  async zone(zone: string) { const zones = await request<ZoneSpan[]>('/api/journal/zone', json('PUT', { zone })); this.#zoned = ++this.#tick; this.#set({ zones }); }
}
export const journal = new Journal();
export function useJournal(live = true): State { useEffect(() => { if (live) journal.ask(); }, [live]); return useSyncExternalStore(journal.subscribe, journal.state); }
/** 一篇日记：内容、改、存好了没有 */
export function useEntry(key: string) { const { entries, ready } = useJournal(), entry = entries[key]?.gone === undefined ? entries[key] : undefined; const edit = useCallback((p: Partial<JournalEntry>, wait?: boolean) => journal.edit(key, p, wait), [key]); return { entry, ready, edit, drop: () => journal.drop(key), status: journal.status(key) }; }
/** 这一刻算哪个交易日 */
export function useDayOf() { const { zones } = useJournal(); return useMemo(() => dayIn(zones), [zones]); }
