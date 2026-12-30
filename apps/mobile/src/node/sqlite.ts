/* 手机上代替 node:sqlite。数据库放在浏览器给这个网站的私有文件区，要先 open 一次才能用 */
import init, { type Database, type PreparedStatement, type SAHPoolUtil } from '@sqlite.org/sqlite-wasm';

type Value = string | number | bigint | null | Uint8Array;
type Row = Record<string, any>;
type Sqlite = Awaited<ReturnType<typeof init>>;
let lib: Sqlite | undefined, pool: SAHPoolUtil | undefined;

/** 只在后台线程里能用。上一个页面刚关掉时文件可能还没放开，多试几次 */
export async function open(): Promise<string> {
  // 用不到需要特殊响应头的那种存储，关掉它的提示
  (globalThis as any).sqlite3ApiConfig = { disable: { vfs: { opfs: true, 'opfs-wl': true } } };
  lib = await init();
  for (let n = 0; ; n++) try { pool = await lib.installOpfsSAHPoolVfs({ name: 'openmarket', directory: '/openmarket', initialCapacity: 8, ...(n && { forceReinitIfPreviouslyFailed: true }) }); /* 换新文件时坏的还留着，要多备几个位置 */ await pool.reserveMinimumCapacity(16); return lib.version.libVersion; } catch (e) { if (n >= 8) throw e; await new Promise(r => setTimeout(r, 400)); }
}
/** 现在存着哪几个数据库文件 */
export const shelf = { names: () => pool!.getFileNames(), drop: (path: string) => { pool!.unlink(path); } };
/** 测试时只用内存 */
export async function openMemory() { lib = await init(); }

class Statement {
  readonly #s: PreparedStatement; readonly #db: Database;
  constructor(db: Database, sql: string) { this.#db = db; this.#s = db.prepare(sql); }
  #with<T>(args: Value[], f: (s: PreparedStatement) => T): T { const s = this.#s; try { if (args.length) s.bind(args as never); return f(s); } finally { s.reset(); if (args.length) s.clearBindings(); } }
  all(...args: Value[]): Row[] { return this.#with(args, s => { const out: Row[] = []; while (s.step()) out.push(s.get({}) as Row); return out; }); }
  get(...args: Value[]): Row | undefined { return this.#with(args, s => s.step() ? s.get({}) as Row : undefined); }
  run(...args: Value[]) { return this.#with(args, s => { s.step(); return { changes: Number(this.#db.changes()), lastInsertRowid: Number(lib!.capi.sqlite3_last_insert_rowid(this.#db)) }; }); }
  finalize() { this.#s.finalize(); }
}

export class DatabaseSync {
  readonly #db: Database; readonly #kept = new Map<string, Statement>();
  constructor(path: string) {
    if (!lib) throw new Error('数据库还没有准备好');
    if (path !== ':memory:' && !pool) throw new Error('这里存不了文件');
    this.#db = path === ':memory:' ? new lib.oo1.DB(':memory:') : new pool!.OpfsSAHPoolDb(path);
  }
  /** 空间满了时数据库已经自己撤回，再撤一次会报错，把真正的原因盖住 */
  exec(sql: string) { if (sql === 'ROLLBACK' && lib!.capi.sqlite3_get_autocommit(this.#db)) return; this.#db.exec(sql); }
  /** 同一句只编译一次。写几千根 K 线时差很多 */
  prepare(sql: string): Statement { let s = this.#kept.get(sql); if (!s) this.#kept.set(sql, s = new Statement(this.#db, sql)); return s; }
  close() { for (const s of this.#kept.values()) s.finalize(); this.#kept.clear(); this.#db.close(); }
}
