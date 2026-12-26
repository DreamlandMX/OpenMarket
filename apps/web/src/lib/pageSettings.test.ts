import { expect, it } from 'vitest';
import { changesOf, putSettings, readSettings, theirs } from './pageSettings.ts';
it('只管自己的设置，备份里没有的去掉', () => {
  const m = new Map([['om.view', '1'], ['om.old', '2'], ['别人的', '3']]), box = { get length() { return m.size; }, key: (i: number) => [...m.keys()][i] ?? null, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); }, clear() {} } as Storage;
  expect(readSettings(box)).toEqual({ 'om.view': '1', 'om.old': '2' }); putSettings({ 'om.view': '9' }, box); expect([...m]).toEqual([['om.view', '9'], ['别人的', '3']]);
});
it('只送改过的几项', () => { expect(changesOf({ a: '1', b: '2' }, { a: '1', b: '2' })).toBe(null); expect(changesOf({ a: '1', b: '2' }, { a: '3', c: '4' })).toEqual({ set: { a: '3', c: '4' }, drop: ['b'] }); });
it('别处改的拿过来，这里刚改的不动', () => { expect([...theirs({ a: '1', b: '1', c: '1', d: '1' }, { a: '1', b: '2', c: '1', d: '1' }, { a: '9', b: '9', c: '1', e: '5' })].sort()).toEqual(['a', 'd', 'e']); });
