import { expect, it } from 'vitest';
import { countdown, RANGES } from './range.ts';
import { intervalMs } from '@om/shared';

it('倒计时格式', () => {
  expect(countdown(59_999)).toBe('00:59');
  expect(countdown(3_600_000)).toBe('01:00:00');
  expect(countdown(6 * 864e5 + 3_661_000)).toBe('6天 01:01:01');
  expect(countdown(0)).toBe('');
});
it('每个快捷范围都能由首次加载的 1000 根覆盖', () => {
  const now = Date.UTC(2026, 11, 31, 23);
  for (const r of RANGES) if (r.label !== '全部') expect((now - r.from(now)) / intervalMs(r.interval), r.label).toBeLessThan(1000);
});
