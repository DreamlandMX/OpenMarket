/* 手机上代替 node:fs、node:path 和 node:url。文件其实存在一个小数据库里，先 useFiles 才能用 */
import type { DatabaseSync } from './sqlite.ts';
let db: DatabaseSync | undefined;
export function useFiles(to: DatabaseSync) { db = to; to.exec('CREATE TABLE IF NOT EXISTS files (path TEXT PRIMARY KEY, body BLOB NOT NULL)'); }
const gone = (path: string) => Object.assign(new Error(`没有这个文件：${path}`), { code: 'ENOENT' });
const need = () => { if (!db) throw new Error('文件区还没有准备好'); return db; };
type Coding = string | { encoding?: string; withFileTypes?: boolean } | undefined;

export function readFileSync(path: string, how?: Coding): any { const row = need().prepare('SELECT body FROM files WHERE path = ?').get(path); if (!row) throw gone(path); const b = Buffer.from(row.body as Uint8Array); return how ? b.toString('utf8') : b; }
export function writeFileSync(path: string, body: string | Uint8Array) { need().prepare('INSERT INTO files VALUES (?, ?) ON CONFLICT(path) DO UPDATE SET body = excluded.body').run(path, typeof body === 'string' ? new TextEncoder().encode(body) : new Uint8Array(body)); }
export const existsSync = (path: string) => !!db?.prepare('SELECT 1 x FROM files WHERE path = ?').get(path);
export const statSync = (path: string) => { const row = need().prepare('SELECT length(body) n FROM files WHERE path = ?').get(path); if (!row) throw gone(path); return { size: Number(row.n) }; };
export const mkdirSync = (_path?: string, _o?: unknown) => undefined;
export function renameSync(from: string, to: string) { const b = readFileSync(from); writeFileSync(to, b); rmSync(from); }
export const rmSync = (path: string, _o?: unknown) => { need().prepare('DELETE FROM files WHERE path = ?').run(path); };
interface Entry { name: string; isDirectory(): boolean; isFile(): boolean }
export function readdirSync(dir: string, how?: Coding): any[] {
  const head = `${dir}/`, names = new Map<string, boolean>(); for (const { path } of need().prepare('SELECT path FROM files WHERE substr(path, 1, ?) = ?').all(head.length, head)) { const [name, ...more] = (path as string).slice(head.length).split('/'); names.set(name!, more.length > 0); }
  return [...names].map(([name, folder]): string | Entry => typeof how === 'object' && how.withFileTypes ? { name, isDirectory: () => folder, isFile: () => !folder } : name);
}
const later = <A extends unknown[], T>(f: (...a: A) => T) => async (...a: A): Promise<T> => f(...a);
export const readFile = later(readFileSync), writeFile = later(writeFileSync), rename = later(renameSync), readdir = later(readdirSync), mkdir = later(mkdirSync), rm = later(rmSync), unlink = later((p: string) => rmSync(p));
export const stat = later((path: string) => { const row = need().prepare('SELECT length(body) n FROM files WHERE path = ?').get(path); if (!row) throw gone(path); return { size: Number(row.n), isFile: () => true, isDirectory: () => false }; });

export const dirname = (p: string) => p.slice(0, Math.max(0, p.lastIndexOf('/')));
export const basename = (p: string) => p.slice(p.lastIndexOf('/') + 1);
export const join = (...p: string[]) => p.filter(Boolean).join('/').replace(/\/{2,}/g, '/');
export const fileURLToPath = () => '/app/file';
export const tmpdir = () => '/tmp';
