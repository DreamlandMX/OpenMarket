import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ahead } from './ahead.ts';

beforeEach(() => { vi.useFakeTimers(); }); afterEach(() => { vi.useRealTimers(); });
const run = async (stop: () => void, ms = 2000) => { await vi.advanceTimersByTimeAsync(ms); return stop; };

it('停一会儿才准备上下两个，短时间内不重复取', async () => {
  const got: string[] = [], get = async (s: string) => { got.push(s); }, ids = ['a:1', 'a:2', 'a:3', 'a:4'];
  ahead(ids, 'a:2', '1h', get); await vi.advanceTimersByTimeAsync(1000); expect(got).toEqual([]);
  await vi.advanceTimersByTimeAsync(1000); expect(got).toEqual(['a:3', 'a:1']);
  await run(ahead(ids, 'a:2', '1h', get)); expect(got).toHaveLength(2);
  await run(ahead(ids, 'a:2', '5m', get)); expect(got).toHaveLength(4);
  await vi.advanceTimersByTimeAsync(61 * 3600_000); await run(ahead(ids, 'a:2', '1h', get)); expect(got).toHaveLength(6);
});
it('连着翻时不取，取不到时不停地重试也不会有', async () => {
  const get = vi.fn(async () => { throw new Error('断网'); }), ids = ['b:1', 'b:2'];
  for (let i = 0; i < 5; i++) { const stop = ahead(ids, 'b:1', '1h', get); await vi.advanceTimersByTimeAsync(200); stop(); } expect(get).not.toHaveBeenCalled();
  for (let i = 0; i < 5; i++) await run(ahead(ids, 'b:1', '1h', get)); expect(get).toHaveBeenCalledTimes(1);
});
it('只有一个品种、品种是合成的时不取', async () => { const get = vi.fn(async () => {}); await run(ahead(['c:1'], 'c:1', '1h', get)); await run(ahead(['c:1', 'ratio:c:1|c:2'], 'c:1', '1h', get)); expect(get).not.toHaveBeenCalled(); });
it('左右相邻的周期也准备好，上下品种先取', async () => { const got: string[] = [], get = async (s: string, i: string) => { got.push(`${s} ${i}`); }; await run(ahead(['d:1', 'd:2'], 'd:1', '1h', get, ['15m', '1h', '4h', '1d'])); expect(got).toEqual(['d:2 1h', 'd:1 4h', 'd:1 15m']); });
