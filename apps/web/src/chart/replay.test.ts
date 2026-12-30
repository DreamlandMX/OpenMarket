import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Candle, HistoryPage, Interval } from '@om/shared';
import { gather, MOST, Replay, type Stage } from './replay.ts';

const M = 60_000, NOW = 1000 * M + 30_000, bar = (i: number, close = i): Candle => ({ time: i * M, open: i, high: i, low: i, close, volume: 1 }), run = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => bar(from + i));
let replay: Replay, shown: Candle[], resets: number, key: string, size: Interval, load: Stage['load'];
beforeEach(() => {
  vi.useFakeTimers({ now: NOW }); replay = new Replay(); shown = []; resets = 0; key = 'A 1m'; size = '1m'; load = async () => ({ candles: run(1, 1000), hasMore: true });
  replay.attach({ key: () => key, interval: () => size, load: (t, s) => load(t, s), reset: () => { resets++; replay.check(); shown = replay.state().on ? replay.head().candles : []; }, push: c => shown.push(c) });
});
afterEach(() => { vi.useRealTimers(); });

it('图上只有起点以前的，每步多一根走完的', async () => {
  replay.pick(); expect(replay.state().picking).toBe(true); await replay.start(500 * M + 5); expect(replay.state()).toMatchObject({ on: true, picking: false, time: 500 * M, more: true }); expect(shown.at(-1)!.time).toBe(500 * M); expect(resets).toBe(1);
  replay.step(); expect(shown.at(-1)!.time).toBe(501 * M); expect(shown).toHaveLength(501);
});
it('播放按速度走，改速度马上生效，暂停就停', async () => {
  await replay.start(500 * M); replay.toggle(); vi.advanceTimersByTime(3000); expect(shown).toHaveLength(503); replay.speed(10); vi.advanceTimersByTime(1000); expect(shown).toHaveLength(513);
  replay.pause(); vi.advanceTimersByTime(5000); expect(shown).toHaveLength(513); replay.speed(0.5); vi.advanceTimersByTime(5000); expect(shown).toHaveLength(513);
});
it('没走完的那根不放，走完后收到的新行情可以接着放', async () => {
  await replay.start(998 * M); replay.toggle(); vi.advanceTimersByTime(5000); expect(shown.at(-1)!.time).toBe(999 * M); expect(replay.state()).toMatchObject({ playing: false, more: false });
  replay.live(bar(1000, 7)); expect(replay.state().more).toBe(false); vi.setSystemTime(1001 * M + 100); replay.live(bar(1001)); expect(replay.state().more).toBe(true); replay.step(); expect(shown.at(-1)).toMatchObject({ time: 1000 * M, close: 7 });
});
it('退出会清掉，慢的取数不会再生效', async () => {
  await replay.start(500 * M); replay.exit(); expect(resets).toBe(2); expect(replay.state().on).toBe(false); expect(replay.tape()).toHaveLength(0);
  let done!: (p: HistoryPage) => void; load = () => new Promise(r => { done = r; }); const slow = replay.start(500 * M); replay.exit(); done({ candles: run(1, 1000), hasMore: false }); await slow; expect(replay.state()).toMatchObject({ on: false, loading: false });
  load = async () => ({ candles: run(600, 1000), hasMore: false }); await replay.start(5 * M); expect(replay.state()).toMatchObject({ on: false, picking: true }); expect(replay.state().error).toContain('没有 K 线');
});
it('回放时换周期或品种，停在同一个时刻接着放，换回来不会倒退', async () => {
  await replay.start(502 * M); expect(replay.until).toBe(503 * M);
  key = 'A 5m'; size = '5m'; load = async () => ({ candles: Array.from({ length: 200 }, (_, i) => bar(5 * (i + 1))), hasMore: false }); const wait = replay.check(); expect(replay.state()).toMatchObject({ on: true, loading: true }); expect(replay.head().candles).toHaveLength(0);
  expect(await wait).toBe(''); expect(replay.head().candles.at(-1)!.time).toBe(495 * M); expect(replay.state()).toMatchObject({ on: true, loading: false, more: true }); expect(replay.until).toBe(503 * M);
  key = 'B 1m'; size = '1m'; load = async () => ({ candles: run(1, 1000), hasMore: false }); expect(await replay.check()).toBe(''); expect(replay.head().candles.at(-1)!.time).toBe(502 * M);
  key = 'C 1m'; load = async () => ({ candles: run(600, 1000), hasMore: false }); expect(await replay.check()).toContain('还没有 K 线'); expect(replay.state().on).toBe(false);
});
it('往前取到起点左边够看为止，太远时说清楚', async () => {
  const asked: (number | undefined)[] = [], page = async (to: number | undefined) => { asked.push(to); const end = to! / M - 1; return { candles: run(end - 199, end), hasMore: true }; };
  const got = await gather(run(50_000, 50_100), 49_900 * M, page); expect(got.candles.filter(c => c.time <= 49_900 * M).length).toBeGreaterThanOrEqual(300); expect(asked).toEqual([50_000 * M, 49_800 * M]); expect(got.candles.every((c, i, all) => !i || c.time === all[i - 1]!.time + M)).toBe(true);
  await expect(gather(run(50_000, 50_100), 10 * M, page)).rejects.toThrow(MOST.toLocaleString('en-US'));
});
