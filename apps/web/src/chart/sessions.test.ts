import { expect, it, vi } from 'vitest';
vi.mock('klinecharts', () => ({}));
const { bands, dayStarts, phaseOf } = await import('./Sessions.tsx');
const M = 6e4, at = (s: string) => Date.parse(s);

it('按美股时间分盘前、盘中、盘后和夜盘，1 小时线看中间那一刻', () => {
  // 2026-12-22 周二，纽约比 UTC 晚 5 小时
  expect(phaseOf(at('2026-12-22T09:00Z'), 15 * M)).toBe('pre'); expect(phaseOf(at('2026-12-22T14:15Z'), 15 * M)).toBe('pre'); expect(phaseOf(at('2026-12-22T14:30Z'), 15 * M)).toBe('regular');
  expect(phaseOf(at('2026-12-22T14:00Z'), 60 * M)).toBe('regular'); expect(phaseOf(at('2026-12-22T21:00Z'), 15 * M)).toBe('post'); expect(phaseOf(at('2026-12-23T01:00Z'), 15 * M)).toBe('night');
});
it('连着的合成一段，盘中不标', () => {
  const from = at('2026-12-22T14:00Z'), times = Array.from({ length: 32 }, (_, i) => from + i * 15 * M);
  expect(bands(times, 15 * M)).toEqual([{ from: 0, to: 1, phase: 'pre' }, { from: 28, to: 31, phase: 'post' }]);
});
it('新一天的第一根，最左边那根不算', () => {
  const from = at('2026-12-22T00:00Z'), starts = dayStarts(Array.from({ length: 72 }, (_, i) => from + i * 60 * M)); expect(starts.length).toBeGreaterThanOrEqual(2); expect(starts[1]! - starts[0]!).toBe(24); expect(starts).not.toContain(0);
});
it('4 小时一根的按半小时切开：一根里能有两个时段', async () => {
  const { slices } = await import('./Sessions.tsx'), H = 36e5, t = Date.UTC(2026, 11, 22, 8);
  // 冬天纽约 UTC−5：3 点到 7 点先是夜盘再是盘前，7 点到 11 点盘前到 9 点半
  expect(slices([t, t + 4 * H, t + 8 * H, t + 12 * H], 4 * H)).toEqual([{ from: 0, to: 0.25, phase: 'night' }, { from: 0.25, to: 1.625, phase: 'pre' }, { from: 3.25, to: 4, phase: 'post' }]);
});
