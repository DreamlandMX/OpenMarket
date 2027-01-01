import { beforeEach, expect, test, vi } from 'vitest';
import { still } from '../../web/src/pine/still.ts';

vi.stubGlobal('localStorage', { getItem: () => null, setItem() {}, removeItem() {} });
const { Guard, SAFE } = await import('../src/crash.ts');
const disk = new Map<string, string>(), box = { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => { disk.set(k, v); }, removeItem: (k: string) => { disk.delete(k); } };
let seen = true;
/** 打开一次页面。崩了就是什么都没来得及做，计时也没了 */
const open = (alone = true) => { still.set(false); const g = new Guard(box, () => seen); g.begin(alone); return g; }, crash = () => vi.clearAllTimers();
beforeEach(() => { vi.useFakeTimers(); disk.clear(); seen = true; still.set(false); });

test('正常离开、刷新、退到后台被关掉，都不算崩', () => {
  open().leave(); open(); expect(still.on()).toBe(false); crash(); disk.clear();
  const g = open(); seen = false; g.look(); crash(); seen = true; open(); expect(still.on()).toBe(false);
});
test('开着时崩了，下次先不算；没点运行就一直不算', () => {
  open(); crash(); const g = open(); expect(still.on()).toBe(true); vi.advanceTimersByTime(SAFE * 2); g.leave(); crash(); open(); expect(still.on()).toBe(true);
});
test('点了运行又崩，还是先不算；撑过去了，以后照常', () => {
  open(); crash(); open().run(); expect(still.on()).toBe(false); vi.advanceTimersByTime(SAFE - 1); crash();
  const g = open(); expect(still.on()).toBe(true); g.run(); vi.advanceTimersByTime(SAFE); g.leave(); crash(); open(); expect(still.on()).toBe(false);
});
test('点了运行马上切走，没撑够时间，下次还是先不算。切回来重新计时', () => {
  open(); crash(); const g = open(); g.run(); seen = false; g.look(); vi.advanceTimersByTime(SAFE * 3); seen = true; g.look(); vi.advanceTimersByTime(SAFE - 1); expect(disk.size).toBe(2); vi.advanceTimersByTime(1); expect(disk.size).toBe(0);
});
test('平稳开了很久以后才关掉的，不算一打开就崩', () => { open(); vi.advanceTimersByTime(SAFE); crash(); open(); expect(still.on()).toBe(false); });
test('另一个页面正开着，记号是它的', () => { open(); open(false); expect(still.on()).toBe(false); });
test('记号不和页面设置一起存', () => { open(); crash(); open(); expect(disk.size).toBe(2); for (const k of disk.keys()) expect(k.startsWith('om.')).toBe(false); });
