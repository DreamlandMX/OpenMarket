import { expect, it } from 'vitest';
import { seasons } from './season.ts';
const bar = (d: string, close: number) => ({ time: Date.parse(d), open: close, high: close, low: close, close, volume: 1 });
it('从前一年最后的收盘价算起，年中才有数据的那年从第一天算起，太短的不画', () => {
  const r = seasons([bar('2024-08-01', 50), bar('2024-12-31', 100), bar('2025-01-01', 110), bar('2025-12-31', 200), bar('2026-01-01', 180)]);
  expect(r.map(s => s.year)).toEqual([2026, 2025]); expect(r[0]!.points.at(-1)!.pct).toBeCloseTo(-10); expect(r[1]!.points.map(p => Math.round(p.pct))).toEqual([0, 10, 100]); expect(r[1]!.points[0]!.x).toBe(0);
  const late = seasons(Array.from({ length: 30 }, (_, i) => ({ ...bar('2025-08-19', 50 + i), time: Date.parse('2025-08-19') + i * 864e5 })))[0]!; expect(late.from).toBe(Date.parse('2025-08-19')); expect(late.points[0]).toMatchObject({ pct: 0 }); expect(late.points[0]!.x).toBeCloseTo(230 / 365); expect(late.points.at(-1)!.pct).toBeCloseTo(58);
});
