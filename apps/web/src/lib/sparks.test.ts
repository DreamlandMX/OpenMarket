import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { sparkLine, SparkStore } from './sparks.ts';

beforeEach(() => { vi.useFakeTimers(); }); afterEach(() => { vi.useRealTimers(); });
it('几行合成一次问，没取到的过几秒再问，都有了就十五分钟一次；没人看了就停', async () => {
  let ready = false; const get = vi.fn(async (ids: string[]) => Object.fromEntries(ids.map(id => [id, id === 'a' || ready ? [1, 2] : null]))), s = new SparkStore(get), offs = ['a', 'b', 'c'].map(id => s.watch(id));
  await vi.advanceTimersByTimeAsync(200); expect(get.mock.calls).toEqual([[['a', 'b', 'c']]]); expect(s.of('a')).toEqual([1, 2]); expect(s.of('b')).toBeUndefined();
  ready = true; await vi.advanceTimersByTimeAsync(1600); expect(get.mock.calls[1]).toEqual([['b', 'c']]); await vi.advanceTimersByTimeAsync(600_000); expect(get).toHaveBeenCalledTimes(2);
  offs.forEach(f => f()); await vi.advanceTimersByTimeAsync(3600_000); expect(get).toHaveBeenCalledTimes(2);
});
it('折线接上现价，平的放中间，数据不够就不画', () => { expect(sparkLine([1, 3], 2, 46, 18)).toBe('1.0,16.0 23.0,2.0 45.0,9.0'); expect(sparkLine([2, 2], 2, 46, 18)).toContain('1.0,9.0'); expect(sparkLine([], 2, 46, 18)).toBe(''); expect(sparkLine(undefined, 2, 46, 18)).toBe(''); expect(sparkLine([2], undefined, 46, 18)).toBe(''); });
