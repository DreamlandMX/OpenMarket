import { expect, it } from 'vitest';
import { blockOf, letterOf, spanOf, tpo } from './tpo.ts';

const H = 36e5, D = 24 * H;
it('按天分段，半小时一个字母，同一块里到过两次只算一次', () => {
  const bar = (t: number, low: number, high: number) => ({ timestamp: t, low, high }), bars = [bar(0, 0, 10), bar(H / 4, 5, 12), bar(H / 2, 5, 6), bar(H, 5, 23.5), bar(D, 0, 24)];
  const t = tpo(bars, H / 4, 0.01); expect(t.step).toBe(1); expect(t.block).toBe(H / 2); expect(t.sessions.map(s => [s.from, s.to])).toEqual([[0, 3], [4, 4]]);
  const [a] = t.sessions; expect(a!.low).toBe(0); expect(a!.rows).toHaveLength(24); expect(a!.rows[5]).toEqual([0, 1, 2]); expect(a!.rows[12]).toEqual([0, 2]); expect(a!.rows[23]).toEqual([2]); expect(a!.peak).toBe(6);
  expect(a!.area[0]).toBeLessThanOrEqual(5); expect(a!.area[1]).toBeGreaterThanOrEqual(10);
});
it('4 小时按周，日线按月，周线按年', () => {
  const of = (ms: number, n: number) => tpo(Array.from({ length: n }, (_, i) => ({ timestamp: 4 * D + i * ms, low: 1, high: 2 })), ms, 0.1).sessions.map(s => s.to - s.from + 1);
  expect(of(4 * H, 84)).toEqual([42, 42]); expect(of(D, 50)).toEqual([27, 23]); expect(of(7 * D, 60)[0]).toBe(52);
});
it('字母用完从头来', () => expect([0, 25, 26, 51, 52].map(letterOf).join('')).toBe('AZazA'));
it('自己选多久一段、一个字母多久、分几格、价值区多大', () => {
  expect([spanOf(H, 'week'), spanOf(H / 4), spanOf(D, 'day'), spanOf(4 * H, 'day'), spanOf(7 * D, 'month')]).toEqual(['week', 'day', 'month', 'day', 'month']);
  expect([blockOf(H / 4), blockOf(H / 4, 60), blockOf(H, 30), blockOf(H, 240), blockOf(8 * H / 60, 15)].map(b => b / 6e4)).toEqual([30, 60, 60, 240, 8]);
  const bars = Array.from({ length: 48 }, (_, i) => ({ timestamp: 4 * D + i * H, low: i % 10, high: i % 10 + 5 })), o = { span: 'week' as const, minutes: 240, rows: 48, share: 0.7 }, w = tpo(bars, H, 0.01, o); expect(w.sessions).toHaveLength(1); expect(Math.max(...w.sessions[0]!.rows.flat())).toBe(11); expect(w.step).toBeLessThan(tpo(bars, H, 0.01, { ...o, rows: 12 }).step);
  const wide = (share: number) => { const [a, b] = tpo(bars, H, 0.01, { ...o, share }).sessions[0]!.area; return b - a; }; expect(wide(0.9)).toBeGreaterThan(wide(0.5));
});
