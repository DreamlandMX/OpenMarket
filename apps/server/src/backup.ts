import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isBackupId, isPageSettings, type BackupInfo, type PageSettings } from '@om/shared';
import type { Dump, Store } from './db/store.ts';

/** 每天的留 30 份，恢复之前自动存的留 5 份 */
const DAYS = 30, BEFORE = 5, /** 改动过的每小时另留一份 */ HOURS = 24, EVERY = 60 * 60_000;
const two = (n: number) => String(n).padStart(2, '0'), dayOf = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
export interface File { app: 'openmarket'; at: number; data: Dump }

/** 每张表一行里有哪些字，后一组里的是 JSON */
const ROWS = { watchlists: [['id', 'name'], ['items']], drawings: [['symbol'], ['items']], scripts: [['id'], ['item']], alerts: [['id'], ['item']], events: [[], ['item']], templates: [['id', 'kind', 'name', 'body'], []], marks: [['key', 'value'], []] } as const;
const isJson = (v: unknown) => { try { return typeof v === 'string' && typeof JSON.parse(v) === 'object'; } catch { return false; } };
/** 从文件里来的可能是别的东西，或者只剩一半，一行一行看过才用 */
export function isFile(v: unknown): v is File {
  const f = v as File | null, d = f?.data as unknown as Record<string, unknown> | undefined; if (f?.app !== 'openmarket' || !Number.isFinite(f.at) || !d || typeof d !== 'object' || d.page !== null && !isPageSettings(d.page)) return false;
  return Object.entries(ROWS).every(([k, [words, json]]) => Array.isArray(d[k]) && (d[k] as Record<string, unknown>[]).every(r => !!r && typeof r === 'object' && words.every(w => typeof r[w] === 'string') && json.every(j => isJson(r[j])) && (k !== 'events' || Number.isSafeInteger(r.id)))) && !!(d.watchlists as unknown[]).length && /* 0.2.9.3 才有的，以前的备份没有 */ (d.journal === undefined || Array.isArray(d.journal) && (d.journal as Record<string, unknown>[]).every(r => !!r && typeof r === 'object' && typeof r.key === 'string' && isJson(r.body)));
}

/** 每天自动存一份画线、脚本、自选、提醒、布局和页面设置。当天有改动时每小时更新当天那一份，另外最近 24 次有改动的每小时各留一份 */
export class Backups {
  readonly #store: Store; readonly #dir: string; readonly #now: () => number; #timer?: NodeJS.Timeout; #last = ''; #error = '';
  constructor(store: Store, dir: string, now: () => number = Date.now) { this.#store = store; this.#dir = dir; this.#now = now; }

  start() { this.save(); this.#timer = setInterval(() => this.save(), EVERY); this.#timer.unref(); }
  stop() { clearInterval(this.#timer); this.save(); }
  /** 存今天的。没存成时留着原因 */
  save(): string {
    try {
      const id = `day-${dayOf(this.#now())}`, data = this.#store.dump(), text = JSON.stringify(data); if (this.#last === id + text) return '';
      this.#write(id, data); const hours = this.#ids().filter(i => i.startsWith('hour-')).sort(), /* 时间调到过以后的，那时存的不算 */ last = hours.findLast(i => Number(i.slice(5)) <= this.#now() + EVERY); if (!last || this.#now() - Number(last.slice(5)) >= EVERY * 0.9) { this.#write(`hour-${this.#now()}`, data); this.#trim('hour-', HOURS); }
      this.#last = id + text; this.#trim('day-', DAYS); return this.#error = '';
    } catch (e) { return this.#error = (e as Error).message; }
  }
  get error() { return this.#error; }
  list(): BackupInfo[] {
    return this.#ids().flatMap((id): BackupInfo[] => { const f = this.#read(id); if (!f) return []; const { watchlists, drawings, scripts, alerts, templates, page } = f.data;
      return [{ id, at: f.at, before: id.startsWith('before-'), lists: watchlists.length, drawings: drawings.reduce((n, d) => { const v: unknown = JSON.parse(d.items); return n + (Array.isArray(v) ? v.length : 0); }, 0), scripts: scripts.length, alerts: alerts.length, templates: templates.length, page: !!page }]; }).sort((a, b) => b.at - a.at);
  }
  /** 换回那一份 */
  restore(id: string): { page: PageSettings | null } {
    const f = isBackupId(id) ? this.#read(id) : undefined; if (!f) throw Object.assign(new Error('这份备份打不开或者已经没有了'), { statusCode: 404 }); return this.#use(f);
  }
  /** 最近的一份，数据文件坏了时用 */
  latest(): File | undefined { const soon = this.#now() + EVERY; return this.#ids().flatMap(id => this.#read(id) ?? []).sort((a, b) => Number(a.at > soon) - Number(b.at > soon) || b.at - a.at)[0]; }
  /** 现在的全部内容，存成文件带走。密码、令牌和同步的密钥本来就不在里面 */
  file(): File { return { app: 'openmarket', at: this.#now(), data: this.#store.dump() }; }
  /** 换成从文件里读来的 */
  take(v: unknown): { page: PageSettings | null } { if (!isFile(v)) throw Object.assign(new Error('这个文件不是 OpenMarket 的备份，或者不完整'), { statusCode: 400 }); return this.#use(v); }
  /** 先把现在的另存一份，换错了还能换回来 */
  #use(f: File): { page: PageSettings | null } {
    this.#write(`before-${this.#now()}`, this.#store.dump()); this.#trim('before-', BEFORE); this.#store.restore(f.data); return { page: f.data.page };
  }
  #ids() { try { return readdirSync(this.#dir).filter(n => n.endsWith('.json')).map(n => n.slice(0, -5)).filter(isBackupId); } catch { return []; } }
  #read(id: string): File | undefined {
    try { const f: unknown = JSON.parse(readFileSync(join(this.#dir, `${id}.json`), 'utf8')); return isFile(f) ? f : undefined; } catch { return undefined; }
  }
  /** 先写到旁边再换过去，写到一半断电也不会留下坏的 */
  #write(id: string, data: Dump) { mkdirSync(this.#dir, { recursive: true }); const to = join(this.#dir, `${id}.json`); writeFileSync(`${to}.tmp`, JSON.stringify({ app: 'openmarket', at: this.#now(), data } satisfies File)); renameSync(`${to}.tmp`, to); }
  #trim(head: string, keep: number) { for (const id of this.#ids().filter(i => i.startsWith(head)).sort().slice(0, -keep)) rmSync(join(this.#dir, `${id}.json`)); }
}
