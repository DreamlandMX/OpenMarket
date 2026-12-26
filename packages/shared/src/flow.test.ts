import { expect, it } from 'vitest';
import { cellOf, flowStep, niceStep } from './flow.ts';

it('一格多高：取整，不小于最小变动价，是它的整数倍', () => {
  expect([0.013, 0.02, 3, 7, 60].map(niceStep)).toEqual([0.02, 0.02, 5, 10, 100]); expect(flowStep(140, 0.01)).toBe(0.01); expect(flowStep(50_000, 0.1)).toBe(5); expect(flowStep(1, 0.5)).toBe(0.5);
});
it('价格落在哪一格，小数误差不会掉到下一格', () => { expect(cellOf(0.3, 0.1)).toBe(3); expect(cellOf(139.88, 0.01)).toBe(13988); expect(cellOf(139.889, 0.01)).toBe(13988); });
