import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Candle, Interval } from '@om/shared';
import { Replay } from './replay.ts';
import { Together } from './together.ts';

const M = 60_000, NOW = 1200 * M + 30_000; let all: Replay[], shown: Candle[][], keys: string[], fail: boolean[], sizes: number[], loads: number, t: Together;
const flush = async () => { await vi.advanceTimersByTimeAsync(1); }, last = (i: number) => shown[i]!.at(-1)!.time / M;
beforeEach(() => {
  vi.useFakeTimers({ now: NOW }); sizes = [1, 5, 15]; keys = ['A', 'B', 'C']; fail = [false, false, false]; shown = [[], [], []]; loads = 0; all = [new Replay(), new Replay(), new Replay()];
  all.forEach((r, i) => r.attach({ key: () => `${keys[i]} ${sizes[i]}`, interval: () => `${sizes[i]}m` as Interval, load: async () => { loads++; if (fail[i]) throw new Error('断网'); const n = sizes[i]!; return { candles: Array.from({ length: Math.floor(1200 / n) }, (_, k) => ({ time: (k + 1) * n * M, open: 1, high: 1, low: 1, close: 1, volume: 1 })), hasMore: false }; }, reset: () => { r.check(); shown[i] = r.state().on ? [...r.head().candles] : []; }, push: c => shown[i]!.push(c) }));
  t = new Together(all); t.show([0, 1, 2]);
});
afterEach(() => { vi.useRealTimers(); });
it('几个周期一起走，大周期的走完了才出来', async () => {
  await all[0]!.start(598 * M); await flush(); expect([last(0), last(1), last(2)]).toEqual([598, 590, 570]); all[0]!.step(); await flush(); expect([last(0), last(1), last(2)]).toEqual([599, 595, 585]); expect(loads).toBe(3);
  expect(all[1]!.state().following).toBe(true); expect(t.driver(1)).toBe(all[0]); expect(t.driver(0)).toBe(all[0]);
});
it('播放时跟着走，带头的退出就都退出', async () => {
  await all[0]!.start(600 * M); await flush(); all[0]!.toggle(); await vi.advanceTimersByTimeAsync(10_000); expect(last(0)).toBe(610); expect(last(1)).toBe(605); all[0]!.exit(); await flush(); expect(all.every(r => !r.active && !r.state().following)).toBe(true); expect(shown).toEqual([[], [], []]); expect(t.driver(1)).toBe(all[1]);
});
it('跟着的换品种后接着跟，带头的换品种也接着放', async () => {
  await all[0]!.start(600 * M); await flush(); keys[1] = 'D'; all[1]!.check(); await flush(); await flush(); expect(all[1]!.state()).toMatchObject({ on: true, following: true }); expect(last(1)).toBe(595); keys[0] = 'E'; all[0]!.check(); await flush(); await flush(); expect(all.every(r => r.state().on)).toBe(true); expect(t.driver(1)).toBe(all[0]); all[0]!.step(); await flush(); expect(last(1)).toBe(595);
});
it('有一张取不到就留着实时的，不反复去取，别的照常', async () => {
  fail[1] = true; await all[0]!.start(600 * M); await flush(); expect(all[1]!.state()).toMatchObject({ on: false, following: true, error: '断网' }); const n = loads; all[0]!.step(); all[0]!.step(); await flush(); expect(loads).toBe(n); expect(last(2)).toBe(585); all[0]!.exit(); await flush(); expect(all[1]!.state()).toMatchObject({ following: false, error: '' });
});
it('关掉一起回放就各放各的，少了几张图的也停下', async () => {
  await all[0]!.start(600 * M); await flush(); t.show([0, 1]); await flush(); expect(all[2]!.state().on).toBe(false); expect(all[1]!.state().on).toBe(true); t.show([]); await flush(); expect(all.map(r => r.state().on)).toEqual([true, false, false]); await all[1]!.start(500 * M); await flush(); expect(last(0)).toBe(600); expect(last(1)).toBe(500); t.show([0, 1]); await flush(); expect(all[1]!.state().following).toBe(true); expect(last(1)).toBe(595);
});
