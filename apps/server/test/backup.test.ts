import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { Script } from '@om/shared';
import { Backups } from '../src/backup.ts';
import { Store } from '../src/db/store.ts';

const DAY = 86400_000; let dir: string, store: Store, now: number, b: Backups;
const line = { id: 'd', tool: 'hline' as const, points: [{ time: 1, value: 5 }], color: null, width: 1, text: '', locked: false, hidden: false }, script: Script = { id: 's', source: 'plot(close)', inputs: {}, on: true, hidden: false };
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'om-backup-')); store = new Store(':memory:'); now = new Date(2026, 5, 1, 9).getTime(); b = new Backups(store, dir, () => now); store.setWatchlist({ id: 'main', name: '自选', items: ['hl:BTC'] }); store.setDrawings('hl:BTC', [line as never]); store.setScript(script); store.setPage({ 'om.view': '{"a":1}' }); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

it('每天一份，当天的更新，只留 30 天', () => {
  for (let i = 0; i < 33; i++) { expect(b.save()).toBe(''); expect(b.save()).toBe(''); now += DAY; } expect(b.list().filter(x => x.id.startsWith('hour-'))).toHaveLength(24); const all = b.list().filter(x => x.id.startsWith('day-')); expect(all).toHaveLength(30); expect(all[0]!.at).toBeGreaterThan(all[1]!.at); expect(all[0]).toMatchObject({ lists: 1, drawings: 1, scripts: 1, page: true, before: false });
  expect(readdirSync(dir).some(n => n.endsWith('.tmp'))).toBe(false);
});
it('换回去：内容一样，换之前的另存一份，能再换回来', () => {
  b.save(); const was = store.dump(), id = b.list()[0]!.id; store.setDrawings('hl:BTC', []); store.setDrawings('hl:ETH', [line as never]); store.removeScript('s'); store.setWatchlist({ id: 'x', name: '新的', items: [] }); store.setPage({ 'om.view': '2' }); const changed = store.dump(); now += 1000;
  expect(b.restore(id).page).toEqual({ 'om.view': '{"a":1}' }); expect(store.dump()).toEqual(was); expect(store.drawings('hl:ETH')).toEqual([]);
  const before = b.list().find(x => x.before)!; now += 1000; b.restore(before.id); expect(store.dump()).toEqual(changed);
});
it('坏的备份不列出来也不能换，换到一半出错就全部不变', () => {
  b.save(); writeFileSync(join(dir, 'day-2026-01-01.json'), '{坏'); expect(b.list().map(x => x.id.split('-')[0]).sort()).toEqual(['day', 'hour']); const was = store.dump(); expect(() => b.restore('day-2026-01-01')).toThrow('打不开'); expect(() => b.restore('../../x')).toThrow('打不开');
  expect(() => store.restore({ ...was, scripts: [{ id: 'a', item: '1' }, { id: 'a', item: '2' }] })).toThrow(); expect(store.dump()).toEqual(was);
});
it('存不了时说明原因，不影响别的', () => { const file = join(dir, 'f'); writeFileSync(file, ''); const bad = new Backups(store, join(file, 'x'), () => now); expect(bad.save()).not.toBe(''); expect(bad.error).not.toBe(''); expect(bad.list()).toEqual([]); });
it('软件窗口和网页各改各的，不会互相盖掉，每次改动版本都变', () => {
  const s = new Store(':memory:'); expect(s.page()).toEqual({ page: null, rev: 0 }); const a = s.patchPage({ set: { 'om.view': '1', 'om.old': '1' }, drop: [] }), b2 = s.patchPage({ set: { 'om.look': '2' }, drop: ['om.old'] });
  expect(b2.page).toEqual({ 'om.view': '1', 'om.look': '2' }); expect(b2.rev).toBeGreaterThan(a.rev);
});
it('名字和头像跟着备份走，以前没有这一项的备份不会把现在的清掉', () => {
  const s = new Store(':memory:'), old = s.dump(); s.setMe({ name: '甲' }); const one = s.dump(); s.setMe({ name: '乙', face: { pic: 'cat', ink: 'red' } }); s.restore(one); expect(s.me()).toEqual({ name: '甲', face: null }); s.restore(old); expect(s.me().name).toBe('甲');
});
