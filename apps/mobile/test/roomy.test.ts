import { beforeAll, expect, it, vi } from 'vitest';
vi.mock('node:sqlite', () => import('../src/node/sqlite.ts'));
import { DatabaseSync, openMemory } from '../src/node/sqlite.ts';
import { isFull, roomy } from '../src/roomy.ts';

beforeAll(openMemory);

it('空间满了时说的是真正的原因，不是撤回失败', () => {
  const db = new DatabaseSync(':memory:'); db.exec('CREATE TABLE t (v TEXT); PRAGMA max_page_count = 4'); const put = db.prepare('INSERT INTO t VALUES (?)');
  const save = () => { db.exec('BEGIN IMMEDIATE'); try { for (let n = 0; n < 50; n++) put.run('x'.repeat(2000)); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } };
  let why: unknown; try { save(); } catch (e) { why = e; } expect(isFull(why)).toBe(true);
  expect(db.prepare('SELECT count(*) n FROM t').get()!.n).toBe(0); db.close();
});

it('存不下时清一次再来，还不行就说清楚', async () => {
  const full = new Error('SQLITE_FULL: sqlite3 result code 13: database or disk is full'); let room = false, cleared = 0;
  const keep = roomy(async () => { cleared++; await Promise.resolve(); room = true; }), run = async () => { if (!room) throw full; return 1; };
  expect(await Promise.all([keep(run), keep(run)])).toEqual([1, 1]); expect(cleared).toBe(1);
  await expect(roomy(async () => {})(async () => { throw full; })).rejects.toThrow('空间满了');
  await expect(roomy(async () => { cleared++; })(async () => { throw new Error('连不上'); })).rejects.toThrow('连不上'); expect(cleared).toBe(1);
});
