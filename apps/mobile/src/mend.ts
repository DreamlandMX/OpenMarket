/* 数据库文件坏了就换一个新的，坏的留着不删。这里的文件改不了名，所以新的那个名字后面多一个数字，数字最大的就是正在用的 */
import type { Recovered } from '@om/shared';
import { Backups } from '../../server/src/backup.ts';
import { Store, type Dump } from '../../server/src/db/store.ts';
import { isBroken } from '../../server/src/recover.ts';

export interface Shelf { names(): string[]; drop(path: string): void }
const nth = (base: string, name: string) => { if (name === `${base}.db`) return 0; const n = new RegExp(`^${base}-(\\d+)\\.db$`).exec(name)?.[1]; return n ? Number(n) : undefined; };
const own = (base: string, shelf: Shelf) => shelf.names().flatMap(name => { const n = nth(base, name); return n === undefined ? [] : [{ name, n }]; }).sort((a, b) => b.n - a.n);
/** 正在用哪个文件。base 是 /openmarket 这样，不带后面的 .db */
export const nowOf = (base: string, shelf: Shelf) => own(base, shelf)[0]?.name ?? `${base}.db`;
/** 换新的。只留刚坏的这一份，更早坏掉的删掉，免得越占越多 */
function fresh(base: string, shelf: Shelf, now: number) { for (const { name } of own(base, shelf).slice(1)) shelf.drop(name); return `${base}-${now}.db`; }

/** 打开随便哪个文件，坏了就从空的开始 */
export function openOr<T>(base: string, shelf: Shelf, make: (path: string) => T, now = Date.now()): T {
  try { return make(nowOf(base, shelf)); } catch (e) { if (!isBroken(e)) throw e; console.warn('文件坏了，换新的', base, e); return make(fresh(base, shelf, now)); }
}
/** 打开自选、画线、提醒这些。和电脑版 recover.ts 一个做法：还读得出来的先用，读不出来换最近的自动备份 */
export function openMain(base: string, shelf: Shelf, auto: string, hurt: boolean, now = Date.now(), make: (path: string) => Store = p => new Store(p)): { store: Store; path: string; got: Recovered | null } {
  const path = nowOf(base, shelf); let store: Store | undefined, rest: Dump | undefined;
  try { store = make(path); const dump = store.dump(); if (!hurt) return { store, path, got: null }; rest = dump; } catch (e) { if (!isBroken(e)) { try { store?.close(); } catch { /* 已经关了 */ } throw e; } console.warn('数据文件坏了', e); }
  try { store?.close(); } catch { /* 坏的也要放开 */ }
  const to = fresh(base, shelf, now); let next: Store | undefined, from = 0;
  try { next = make(to); if (!rest) { const f = new Backups(next, auto).latest(); if (f) { rest = f.data; from = f.at; } } if (rest) next.restore(rest); return { store: next, path: to, got: { at: now, from: rest ? from : null } }; }
  // 空间满了会停在半路。空的新文件不能留，不然下次打开就用它，原来的内容看不到了
  catch (e) { try { next?.close(); } catch { /* 没开成 */ } if (shelf.names().includes(to)) shelf.drop(to); throw e; }
}
/** 接口的回答像是数据库坏了 */
export const looksHurt = (status: number, body: unknown) => status >= 500 && typeof body === 'string' && /disk image is malformed|not a database/.test(body);
