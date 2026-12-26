import { expect, it } from 'vitest';
import { arrange } from './arrange.ts';

it('不挤的时候原地不动', () => expect(arrange([20, 100, 200], 19, [130, 170, 141], 400)).toEqual([20, 100, 200]));
it('排开后不重叠、不盖住现价、不出画面，上下顺序不变', () => {
  for (let n = 0; n < 300; n++) {
    const r = (m: number) => Math.random() * m, height = 120 + r(500), at = r(height), keep = n % 3 ? [at - 11, at + 30, at] as const : null, ys = Array.from({ length: 1 + Math.floor(r(12)) }, () => n % 2 ? r(height) : at + r(10) - 5), out = arrange(ys, 19, keep, height);
    const kept = ys.map((y, i) => ({ y, to: out[i]! })).filter(t => t.to !== null).sort((a, b) => a.to - b.to);
    kept.forEach((t, i) => { expect(t.to).toBeGreaterThanOrEqual(9.5 - 1e-6); expect(t.to).toBeLessThanOrEqual(height - 9.5 + 1e-6); if (keep) expect(t.to <= keep[0] - 9.5 + 1e-6 || t.to >= keep[1] + 9.5 - 1e-6).toBe(true); if (keep) expect(t.to > keep[2]).toBe(t.y >= keep[2]); if (i) { expect(t.to - kept[i - 1]!.to).toBeGreaterThanOrEqual(19 - 1e-6); expect(t.y).toBeGreaterThanOrEqual(kept[i - 1]!.y); } });
  }
});
it('放不下的去掉离现价最远的', () => expect(arrange([10, 20, 30, 40], 19, null, 40).filter(y => y !== null)).toHaveLength(2));
it('放不下时先去掉不要紧的，要紧的都放不下才去掉远的', () => {
  expect(arrange([10, 20, 30, 40], 19, null, 40, [true, false, false, true]).map(y => y !== null)).toEqual([true, false, false, true]);
  expect(arrange([10, 20, 30], 19, null, 40, [true, true, true]).map(y => y !== null)).toEqual([true, true, false]);
});
