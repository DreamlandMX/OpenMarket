import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isBackupId, isPageSettings, type BackupInfo, type PageSettings } from '@om/shared';
import type { Dump, Store } from './db/store.ts';

/** 每天的留 30 份，恢复之前自动存的留 5 份 */
const DAYS = 30, BEFORE = 5, EVERY = 60 * 60_000;
const two = (n: number) => String(n).padStart(2, '0'), dayOf = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
interface File { app: 'openmarket'; at: number; data: Dump }

/** 每天自动存一份画线、脚本、自选、提醒、布局和页面设置。当天有改动时每小时更新当天那一份，以前的不动 */
export class Backups {
  readonly #store: Store; readonly #dir: string; readonly #now: () => number; #timer?: NodeJS.Timeout; #last = ''; #error = '';
  constructor(store: Store, dir: string, now: () => number = Date.now) { this.#store = store; this.#dir = dir; this.#now = now; }

  start() { this.save(); this.#timer = setInterval(() => this.save(), EVERY); this.#timer.unref(); }
  stop() { clearInterval(this.#timer); this.save(); }
  /** 存今天的。没存成时留着原因 */
  save(): string {
    try {
      const id = `day-${dayOf(this.#now())}`, data = this.#store.dump(), text = JSON.stringify(data); if (this.#last === id + text) return '';
      this.#write(id, data); this.#last = id + text; this.#trim('day-', DAYS); return this.#error = '';
    } catch (e) { return this.#error = (e as Error).message; }
  }
  get error() { return this.#error; }
  list(): BackupInfo[] {
    return this.#ids().flatMap((id): BackupInfo[] => { const f = this.#read(id); if (!f) return []; const { watchlists, drawings, scripts, alerts, templates, page } = f.data;
      return [{ id, at: f.at, before: id.startsWith('before-'), lists: watchlists.length, drawings: drawings.reduce((n, d) => { const v: unknown = JSON.parse(d.items); return n + (Array.isArray(v) ? v.length : 0); }, 0), scripts: scripts.length, alerts: alerts.length, templates: templates.length, page: !!page }]; }).sort((a, b) => b.at - a.at);
  }
  /** 换回那一份。先把现在的另存一份，换错了还能换回来 */
  restore(id: string): { page: PageSettings | null } {
    const f = isBackupId(id) ? this.#read(id) : undefined; if (!f) throw Object.assign(new Error('这份备份打不开或者已经没有了'), { statusCode: 404 });
    this.#write(`before-${this.#now()}`, this.#store.dump()); this.#trim('before-', BEFORE); this.#store.restore(f.data); return { page: f.data.page };
  }
  #ids() { try { return readdirSync(this.#dir).filter(n => n.endsWith('.json')).map(n => n.slice(0, -5)).filter(isBackupId); } catch { return []; } }
  #read(id: string): File | undefined {
    try { const f = JSON.parse(readFileSync(join(this.#dir, `${id}.json`), 'utf8')) as File, d = f.data; if (f.app !== 'openmarket' || ![d.watchlists, d.drawings, d.scripts, d.alerts, d.events, d.templates, d.marks].every(Array.isArray) || !d.watchlists.length || d.page !== null && !isPageSettings(d.page)) return undefined; return f; } catch { return undefined; }
  }
  /** 先写到旁边再换过去，写到一半断电也不会留下坏的 */
  #write(id: string, data: Dump) { mkdirSync(this.#dir, { recursive: true }); const to = join(this.#dir, `${id}.json`); writeFileSync(`${to}.tmp`, JSON.stringify({ app: 'openmarket', at: this.#now(), data } satisfies File)); renameSync(`${to}.tmp`, to); }
  #trim(head: string, keep: number) { for (const id of this.#ids().filter(i => i.startsWith(head)).sort().slice(0, -keep)) rmSync(join(this.#dir, `${id}.json`)); }
}
