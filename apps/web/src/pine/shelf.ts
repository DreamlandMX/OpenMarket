import type { HistoryPage, Script } from '@om/shared';
import type { Keeper } from './keep.ts';
import { Lanes } from './lanes.ts';
import { ScriptMarket } from './market.ts';

export interface ScriptApi { load: () => Promise<Script[]>; save: (s: Script) => Promise<unknown>; remove: (id: string) => Promise<unknown>; page: (symbol: string, interval: string, to?: number, signal?: AbortSignal, limit?: number, /** 不急，让正在看的图先取 */ quiet?: boolean) => Promise<HistoryPage>; /** 总股数，脚本算市值用 */ shares?: (symbol: string) => Promise<number | undefined> }
/** 一格图上的脚本引擎 */
export interface Member { /** 代码、参数或列表变了，old 是改之前的 */ changed: (id: string, old: Script | undefined) => void; /** 出错提示、画不画买卖箭头 */ tell: () => void; /** 图上开着几个 */ running: () => number; /** 同一个标签页的图算在一起 */ group?: unknown }

/** 几格共用的脚本库：代码和参数只有一份。开没开、藏没藏由每格自己记 */
export class ScriptShelf {
  readonly api: ScriptApi; readonly keeper: Keeper | undefined; readonly version: string; readonly market: ScriptMarket;
  readonly #members = new Set<Member>(); readonly #unsaved = new Map<string, ReturnType<typeof setTimeout>>(); #loading: Promise<void> | undefined;
  /** 同时算的最多三个，几张图、几个标签页合起来 */ readonly lanes = new Lanes<object>(3); scripts: Script[] = []; ready = false; error = ''; deals = true;
  constructor(api: ScriptApi, keeper?: Keeper, version = '') { this.api = api; this.keeper = keeper; this.version = version; this.market = new ScriptMarket(api.page, api.shares); }

  join(m: Member) { this.#members.add(m); }
  leave(m: Member) { this.#members.delete(m); }
  /** 同一个标签页的格子一共开着几个 */
  running(group?: unknown) { let n = 0; for (const m of this.#members) if (m.group === group) n += m.running(); return n; }
  #tell() { for (const m of this.#members) m.tell(); }
  #fail(error: string) { if (error === this.error) return; this.error = error; this.#tell(); }

  load() { return this.ready ? Promise.resolve() : this.#loading ??= this.#read().finally(() => { this.#loading = undefined; }); }
  async #read() {
    try { this.scripts = await this.api.load(); this.ready = true; this.error = ''; } catch (e) { this.#fail(`脚本没有读到：${(e as Error).message}`); }
  }
  #edits = 0;
  /** 别的窗口改了脚本，重新取。这里还没存的以这里为准 */
  async refresh() {
    if (!this.ready) return; let all: Script[], n; do { n = this.#edits; try { all = await this.api.load(); } catch { return; } } while (n !== this.#edits);
    const was = new Map(this.scripts.map(s => [s.id, s])), mine = (id: string) => this.#unsaved.has(id) ? was.get(id) : undefined, same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b), got = new Set(all.map(s => s.id));
    // 没变的参数和样子还用原来的，不然会白白重算
    this.scripts = [...all.map(s => { const old = was.get(s.id); return mine(s.id) ?? (!old ? s : same(old, s) ? old : { ...s, inputs: same(old.inputs, s.inputs) ? old.inputs : s.inputs, ...(s.looks && { looks: same(old.looks, s.looks) ? old.looks! : s.looks }) }); }), ...this.scripts.filter(s => !got.has(s.id) && this.#unsaved.has(s.id))];
    for (const id of new Set([...was.keys(), ...got])) { const old = was.get(id), now = this.scripts.find(s => s.id === id); if (old !== now) for (const m of this.#members) m.changed(id, old); }
  }
  /** 新的加在最后 */
  put(s: Script, by: Member) {
    const old = this.scripts.find(x => x.id === s.id);
    this.scripts = old ? this.scripts.map(x => x.id === s.id ? s : x) : [...this.scripts, s]; this.#edits++; this.#save(s.id);
    for (const m of this.#members) if (m !== by) m.changed(s.id, old);
  }
  remove(id: string) {
    this.#edits++;
    const old = this.scripts.find(x => x.id === id);
    clearTimeout(this.#unsaved.get(id)); this.#unsaved.delete(id); void this.keeper?.drop(id);
    this.scripts = this.scripts.filter(s => s.id !== id); for (const m of this.#members) m.changed(id, old);
    this.api.remove(id).then(() => { this.#edits++; this.#fail(''); }, e => this.#fail(`脚本没有删掉：${(e as Error).message}`));
  }
  showDeals(on: boolean) { this.deals = on; this.#tell(); }

  #save(id: string, delay = 400) { clearTimeout(this.#unsaved.get(id)); this.#unsaved.set(id, setTimeout(() => void this.#send(id), delay)); }
  async #send(id: string) {
    const s = this.scripts.find(x => x.id === id), mine = this.#unsaved.get(id); if (!s) return;
    try { await this.api.save(s); if (this.#unsaved.get(id) === mine) this.#unsaved.delete(id); this.#edits++; this.#fail(''); }
    catch (e) { this.#fail(`脚本没有保存，正在重试：${(e as Error).message}`); if (this.#unsaved.get(id) === mine) this.#save(id, 3000); }
  }
  /** 关页面前把还没存的马上存掉 */
  flush() { for (const [id, t] of this.#unsaved) { clearTimeout(t); void this.#send(id); } }
}
