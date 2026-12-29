import { expect, it } from 'vitest';
import { slotOf } from '../src/order.ts';
const L = ['#股票', 'a', 'b', 'c', '#币', 'd'];
it('拖过半行才换位置，分组标题比较矮', () => {
  expect(slotOf(L, 1, 0)).toBe(1); expect(slotOf(L, 1, 30)).toBe(1); expect(slotOf(L, 1, 40)).toBe(2); expect(slotOf(L, 1, 149)).toBe(3); expect(slotOf(L, 1, 170)).toBe(4);
  expect(slotOf(L, 3, -80)).toBe(2); expect(slotOf(L, 5, -30)).toBe(4); expect(slotOf(L, 1, -999)).toBe(0); expect(slotOf(L, 1, 999)).toBe(5);
});
