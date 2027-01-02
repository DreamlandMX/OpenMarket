import { beforeEach, expect, it, vi } from 'vitest';
import { forget, loadDrafts, saveDrafts } from './drafts.ts';

const kept = new Map<string, string>();
beforeEach(() => { kept.clear(); vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } }); });
it('两个窗口各写各的脚本，互相不会盖掉；没改过的窗口关掉时什么都不写', () => {
  const start = loadDrafts(); let one = start, two = start;
  one = saveDrafts({ ...one, drafts: { a: '甲写的' } }, start); two = saveDrafts({ ...two, drafts: { b: '乙写的' } }, start); expect(loadDrafts().drafts).toEqual({ a: '甲写的', b: '乙写的' });
  saveDrafts(two, two); expect(loadDrafts().drafts.a).toBe('甲写的'); one = saveDrafts({ height: 420, drafts: {} }, one); expect(loadDrafts()).toEqual({ height: 420, drafts: { b: '乙写的' } });
  forget('b'); expect(loadDrafts().drafts).toEqual({}); saveDrafts(two, two); expect(loadDrafts().drafts).toEqual({});
});
