import { expect, it, vi } from 'vitest';
import type { Candle } from '@om/shared';
import { Recent } from './recent.ts';

const H = 3600_000, bars = (n: number, end = 1000 * H): Candle[] => Array.from({ length: n }, (_, i) => ({ time: end - (n - 1 - i) * H, open: 1, high: 1, low: 1, close: i, volume: 1 }));
it('同一张图同时要只问一次，之后直接给', async () => {
  const get = vi.fn(async () => bars(5)), r = new Recent(get, () => 1000 * H); const [a, b] = await Promise.all([r.prime('a:1', '1h'), r.prime('a:1', '1h')]); expect(a).toEqual(b); expect(get).toHaveBeenCalledTimes(1);
  await r.prime('a:1', '1h'); expect(get).toHaveBeenCalledTimes(1); await r.prime('a:1', '4h'); expect(get).toHaveBeenCalledTimes(2);
});
it('离开时留下的比后台的新，隔太久的不用', async () => {
  let now = 1000 * H; const get = vi.fn(async () => bars(3)), r = new Recent(get, () => now); r.put('a:1', '1h', bars(1500)); expect(await r.prime('a:1', '1h')).toHaveLength(1000); expect(get).not.toHaveBeenCalled();
  now += 121 * H; await r.prime('a:1', '1h'); expect(get).toHaveBeenCalledTimes(1);
});
it('合成的和空的不留，只留最近看的二十四张，取不到时给空的', async () => {
  const get = vi.fn(async (): Promise<Candle[]> => { throw new Error('断网'); }), r = new Recent(get, () => 1000 * H); r.put('ratio:a:1|a:2', '1h', bars(3)); r.put('a:0', '1h', []); for (let i = 1; i <= 25; i++) r.put(`a:${i}`, '1h', bars(3));
  expect(await r.prime('ratio:a:1|a:2', '1h')).toEqual([]); expect(await r.prime('a:0', '1h')).toEqual([]); expect(await r.prime('a:1', '1h')).toEqual([]); expect(await r.prime('a:2', '1h')).toHaveLength(3); expect(get).toHaveBeenCalledTimes(3);
});
