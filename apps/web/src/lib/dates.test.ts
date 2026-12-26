import { afterEach, expect, it } from 'vitest';
import { axisDate, fullStamp, sampleDay, setDates, showClock, USUAL_DATES, weekdayOf, allWhole, clock, day, inputStamp, offsetName, parseStamp, seconds, setZone, stamp, zoneOf } from './dates.ts';

declare const process: { env: Record<string, string | undefined> };
const zone = process.env.TZ; afterEach(() => { setZone('local'); if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; });
it.each(['America/New_York', 'Asia/Shanghai', 'UTC', 'Pacific/Kiritimati'])('电脑在 %s 时，日线的日期都一样，分钟线用当地时间', tz => {
  process.env.TZ = tz; const t = Date.UTC(2026, 11, 23), d = new Date(t);
  expect(stamp(t, true)).toBe('2026-12-23'); expect(day(t, true)).toBe('2026-12-23');
  expect(stamp(t, false).endsWith(`${String(d.getHours()).padStart(2, '0')}:00`)).toBe(true); expect(parseStamp(stamp(t, false).replace(' ', 'T'), false)).toBe(t);
  // 选 23 日就包含 23 日那根，不包含 24 日
  const at = parseStamp('2026-12-23', true); expect(at).toBeGreaterThanOrEqual(t); expect(at).toBeLessThan(t + 864e5);
});
it('按周期或 K 线时间认出要不要用 UTC', () => {
  expect((['1d', '3d', '1w', '1M', '12M'] as const).map(zoneOf)).toEqual(['UTC', 'UTC', 'UTC', 'UTC', 'UTC']); expect((['1m', '13m', '12h'] as const).map(zoneOf)).toEqual(['', '', '']);
  expect(allWhole([0, 864e5])).toBe(true); expect(allWhole([0, 36e5])).toBe(false); expect(allWhole([])).toBe(false);
});
it('选了纽约或北京，和电脑在哪里无关，日线不变', () => {
  process.env.TZ = 'Europe/London'; const winter = Date.UTC(2026, 11, 24, 3, 5, 9), summer = Date.UTC(2026, 6, 1, 3);
  setZone('new-york'); expect(stamp(winter, false)).toBe('2026-12-23 22:05'); expect(seconds(winter)).toBe('22:05:09'); expect(offsetName(winter)).toBe('UTC−5'); expect(offsetName(summer)).toBe('UTC−4'); expect(clock(summer)).toBe('23:00');
  expect(zoneOf('1h')).toBe('America/New_York'); expect(zoneOf('1d')).toBe('UTC'); expect(stamp(Date.UTC(2026, 11, 24), true)).toBe('2026-12-24');
  setZone('beijing'); expect(stamp(winter, false)).toBe('2026-12-24 11:05'); expect(offsetName(winter)).toBe('UTC+8'); expect(parseStamp('2026-12-24T11:05', false)).toBe(Date.UTC(2026, 11, 24, 3, 5));
});
it('输入框里的时间按选中的时区读，夏令时前后也对', () => {
  setZone('new-york');
  // 3 月 8 日拨快、11 月 1 日拨慢，逐小时来回换
  for (const from of [Date.UTC(2026, 2, 7), Date.UTC(2026, 9, 31)]) for (let h = 0; h < 72; h++) { const t = from + h * 36e5, back = parseStamp(inputStamp(t), false); expect(back === t || inputStamp(back) === inputStamp(t)).toBe(true); }
  expect(parseStamp('2026-03-08T02:30', false)).toBe(Date.UTC(2026, 2, 8, 7, 30)); expect(parseStamp('2026-11-01T01:30', false)).toBe(Date.UTC(2026, 10, 1, 5, 30)); expect(parseStamp('', false)).toBeNaN(); expect(inputStamp(NaN)).toBe('');
});
it('日期写法、上午下午、星期几只改显示，不改存的和填的', () => {
  setZone('beijing'); const t = Date.UTC(2026, 11, 24, 16, 5); setDates({ date: 'han', hour12: true, weekday: true });
  expect(fullStamp(t, false)).toBe(`${weekdayOf(t, false)} ${sampleDay('han', t)} ${showClock(t)}`); expect(weekdayOf(t, false)).toBe('周五'); expect(showClock(t)).toContain('上午'); expect(sampleDay('han', t)).toContain('2026年12月25日'); expect(stamp(t, false)).not.toContain('周');
  expect([axisDate(t, 'YYYY', false, false), axisDate(t, 'YYYY-MM', false, false), axisDate(t, 'MM-DD', false, false)]).toEqual(['2026', '2026年12月', '12月25日']); expect(axisDate(t, 'YYYY-MM-DD HH:mm', true, false)).toContain('周五');
  expect(['slash', 'us', 'eu', 'dot'].map(f => sampleDay(f as 'us', t))).toEqual(['2026/12/25', '12/25/2026', '25/12/2026', '25.12.2026']);
  expect(day(t, false)).toBe('2026-12-25'); expect(inputStamp(t)).toBe('2026-12-25T00:05'); setDates(USUAL_DATES); expect(stamp(t, false)).toBe('2026-12-25 00:05');
});
it('主要交易所的时区；跟随交易所时美股用纽约，别的用 UTC', async () => {
  const { setExchange, zoneName, ZONES } = await import('./dates.ts'), t = Date.UTC(2026, 11, 24, 3, 5); expect(Object.keys(ZONES)).toHaveLength(13);
  setZone('exchange'); setExchange(false); expect(stamp(t, false)).toBe('2026-12-24 03:05'); setExchange(true); expect(stamp(t, false)).toBe('2026-12-23 22:05'); expect(zoneOf('1h')).toBe('America/New_York');
  for (const s of [0, 29, 31, 59.9]) { expect(zoneName('tokyo', t + s * 1000)).toBe('东京 UTC+9'); expect(zoneName('los-angeles', t + s * 1000)).toBe('洛杉矶 UTC−8'); }
  setZone('tokyo'); expect(stamp(t, false)).toBe('2026-12-24 12:05'); expect(zoneName('sydney', t)).toBe('悉尼 UTC+11'); expect(zoneName('london', Date.UTC(2026, 6, 1))).toBe('伦敦 UTC+1'); setZone('local');
});
