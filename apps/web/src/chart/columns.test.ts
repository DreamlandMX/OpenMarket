import { expect, it } from 'vitest';
import { columnAt, columnFrom, zeroAt } from './columns.ts';

it('柱子连排：放大时中间只有一条一样粗的细线，缩小时没有线，也不会叠', () => {
  for (const ratio of [0.67, 1, 1.25, 1.5, 2, 2.625, 3]) for (const space of [0.4, 1, 1.3, 3, 7.7, 24]) {
    const xs = Array.from({ length: 40 }, (_, i) => Math.floor(i * space + 0.5)), all = xs.slice(1, -1).map((x, i) => columnAt(xs[i]!, x, xs[i + 2]!, ratio));
    for (let i = 1; i < all.length; i++) {
      const a = all[i - 1]!, b = all[i]!, gap = (b.x - a.x - a.width) * ratio;
      if (space * ratio >= 2) expect(b.width).toBeGreaterThan(0); expect(gap).toBeCloseTo(space >= 7 ? Math.max(1, Math.floor(ratio)) : 0, 6);
    }
  }
});
it('柱子的底边和零线齐平，正的负的都盖住零线，边都在整像素上', () => {
  for (const ratio of [1, 1.5, 2.625]) for (const zero of [50, 50.3, 50.8]) {
    const line = zeroAt(zero, ratio), up = columnFrom(zero, 20.4, ratio), down = columnFrom(zero, 80.2, ratio), tiny = columnFrom(zero, zero - 0.01, ratio);
    expect(up.y + up.height).toBeCloseTo(line.top + line.size, 6); expect(down.y).toBe(line.top); expect(tiny.height).toBeGreaterThanOrEqual(line.size - 1e-9);
    for (const v of [up.y, down.y, down.y + down.height, line.top]) expect(Math.abs(v * ratio - Math.round(v * ratio))).toBeLessThan(1e-6);
  }
});
