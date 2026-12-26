import { expect, it } from 'vitest';
import { setZone, stamp } from '../lib/dates.ts';
import { nextMonth, terms } from './Expiry.tsx';

it('到期选项：美股按交易日，别的按天，一个月按日历算', () => {
  setZone('new-york'); const now = Date.parse('2026-12-24T19:54:00Z'), show = (us: boolean) => terms(now, us).map(t => `${t.name} ${t.end === undefined ? '' : stamp(t.end, false)}`);
  expect(show(true)).toEqual(['永久有效 ', '本交易日结束 2026-12-28 16:00', '下个交易日结束 2026-12-29 16:00', '1 周 2026-12-31 14:54', '1 个月 2027-01-24 14:54']);
  expect(show(false)).toEqual(['永久有效 ', '1 天 2026-12-25 14:54', '1 周 2026-12-31 14:54', '1 个月 2027-01-24 14:54']);
  expect(stamp(nextMonth(Date.parse('2027-01-31T15:00:00Z')), false)).toBe('2027-02-28 10:00'); setZone('local');
});
