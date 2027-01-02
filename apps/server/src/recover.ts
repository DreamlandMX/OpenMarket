import { existsSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Recovered } from '@om/shared';
import { Backups } from './backup.ts';
import { Store, type Dump } from './db/store.ts';

/** 数据文件坏了，不是被占用、没权限这些。11 是内容坏了，26 是根本不是数据库 */
export const isBroken = (e: unknown) => { const { errcode, message = '' } = (e ?? {}) as { errcode?: number; message?: string }; return [11, 26].includes((errcode ?? 0) & 0xff) || /malformed|not a database/.test(message); };
const NOTE = 'recovered.json', HURT = '.hurt';
/** 用的时候才发现坏了：记下来，下次启动就换 */
export function markHurt(db: string) { try { writeFileSync(db + HURT, ''); } catch { /* 记不下来，下次再说 */ } }
export function readRecovered(dir: string): Recovered | null { try { return JSON.parse(readFileSync(join(dir, NOTE), 'utf8')) as Recovered; } catch { return null; } }
export function dropRecovered(dir: string) { rmSync(join(dir, NOTE), { force: true }); }

/** 打开数据文件。坏了就挪到旁边留着，能从里面读出来的先用，读不出来换最近的自动备份，软件照样能开 */
export function openStore(db: string, auto: string, now = Date.now()): Store {
  let store: Store | undefined, rest: Dump | undefined, why: unknown;
  /** 是空的，或者不见了但备份还在 */
  const ready = `${db}.ready`, tails = ['', '-wal', '-shm']; if (!existsSync(db) && existsSync(ready)) renameSync(ready, db);
  const missing = !existsSync(db) && existsSync(auto) && readdirSync(auto).some(n => /^(day|hour)-.*\.json$/.test(n)), empty = missing || existsSync(db) && !statSync(db).size, hurt = existsSync(db + HURT);
  if (!empty) try { store = new Store(db); const dump = store.dump(); if (!hurt) return store; rest = dump; } catch (e) { if (!isBroken(e)) { try { store?.close(); } catch { /* 已经关了 */ } throw e; } why = e; }
  try { store?.close(); } catch { /* 坏的也要放开，不然挪不走 */ }
  // 先在旁边做好一整份再换上。做到一半断电，下次启动还会从头再来，不会留下一份空的
  const made = `${db}.new`; for (const t of tails) { rmSync(made + t, { force: true }); rmSync(ready + t, { force: true }); } const next = new Store(made); let from = 0;
  try { if (!rest) { const found = new Backups(next, auto, () => now).latest(); if (found) { rest = found.data; from = found.at; } } if (rest) next.restore(rest); } finally { next.close(); } renameSync(made, ready);
  const bad = `${db}.坏的-${now}`; for (const tail of tails) if (existsSync(db + tail)) renameSync(db + tail, bad + tail); renameSync(ready, db); rmSync(db + HURT, { force: true });
  const fresh = new Store(db);
  console.error('数据文件坏了，已换新的', why ?? (empty ? '文件是空的或者不见了' : '用的时候发现坏了'), rest ? from ? `用了 ${new Date(from).toISOString()} 的备份` : '内容都还读得出来' : '没有备份');
  // 空的又没有备份，就是第一次用
  if (rest || !empty) writeFileSync(join(dirname(db), NOTE), JSON.stringify({ at: now, from: rest ? from : null } satisfies Recovered));
  return fresh;
}
