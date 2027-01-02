import { expect, it } from 'vitest';
import { dayIn } from '@om/shared';
import { dayBounds, monthCells, shiftDay, shiftMonth, stack, usHours } from './journalStats.ts';

it('一天从几点到几点，夏令时那天是 23 或 25 小时', () => {
  const ny = dayIn([{ zone: 'America/New_York', from: 0 }]), len = (d: string, f: (t: number) => string) => { const [a, b] = dayBounds(d, f); expect(f(a)).toBe(d); expect(f(a - 1)).not.toBe(d); expect(f(b - 1)).toBe(d); expect(f(b)).not.toBe(d); return (b - a) / 36e5; };
  expect(len('2026-03-08', ny)).toBe(23); expect(len('2026-11-01', ny)).toBe(25); expect(len('2026-06-10', ny)).toBe(24); for (const z of ['Asia/Shanghai', 'Asia/Kathmandu', 'Pacific/Kiritimati', 'Pacific/Pago_Pago', 'UTC']) expect(len('2026-06-10', dayIn([{ zone: z, from: 0 }]))).toBe(24);
});
it('月历从周一排起', () => { const c = monthCells('2026-12'); expect(c.indexOf('2026-12-01')).toBe(1); expect(c).toHaveLength(32); expect(monthCells('2027-02')[0]).toBe('2027-02-01'); expect(shiftMonth('2026-12', 1)).toBe('2027-01'); expect(shiftMonth('2027-01', -1)).toBe('2026-12'); expect(shiftDay('2027-03-01', -1)).toBe('2027-02-28'); });
it('美股开市的时段，休市就是空的', () => { const day = Date.parse('2026-12-30T00:00Z'); expect(usHours(day, day + 864e5)).toEqual([[Date.parse('2026-12-30T14:30Z'), Date.parse('2026-12-30T21:00Z')]]); const off = Date.parse('2027-01-01T00:00Z'); expect(usHours(off, off + 864e5)).toEqual([]); });
it('挤不下的排到下一行', () => { expect(stack([0, 10, 200], [50, 50, 50], 300)).toEqual([0, 1, 0]); expect(stack([290, 295], [50, 50], 300)).toEqual([0, 1]); });
