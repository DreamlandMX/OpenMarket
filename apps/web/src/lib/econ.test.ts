import { expect, it } from 'vitest';
import type { EconEvent } from '@om/shared';
import { econDays } from './econ.ts';
import { companyMarks, econMarks, placeMarks, splitText } from '../chart/dayMarks.ts';
import { nearest, strikesOf } from '../panels/Options.tsx';
import { pickDays } from './yields.ts';

const ev = (time: string, impact: 1 | 2 | 3, country = 'USD'): EconEvent => ({ id: time + country, time: Date.parse(time), name: 'x', impact, country }), utc = (t: number) => new Date(t).toISOString().slice(0, 10);
it('经济日历按重要程度、国家和时间分到每一天', () => {
  const all = [ev('2026-12-24T10:00Z', 3), ev('2026-12-25T01:00Z', 2), ev('2026-12-25T20:00Z', 3), ev('2026-12-25T21:00Z', 3, 'GBP'), ev('2027-01-08T13:30Z', 1), ev('2027-01-13T13:30Z', 3)], now = Date.parse('2026-12-25T12:00Z'), ask = { impact: 2 as const, countries: ['USD'], next: true };
  expect(econDays(all, ask, now, utc).map(d => [d.day, d.rows.length])).toEqual([['2026-12-25', 2], ['2027-01-13', 1]]); expect(econDays(all, { ...ask, countries: [], impact: 1 }, now, utc).map(d => d.rows.length)).toEqual([3, 1, 1]); expect(econDays(all, { ...ask, next: false }, now, utc).map(d => d.day)).toEqual(['2026-12-24']);
});
it('图上的标记：同一根叠起来，同一种并成一个，图外的不画', () => {
  const marks = [...companyMarks(['2026-02-20'], { dividends: [{ day: '2026-02-20', amount: 0.25 }], splits: [{ day: '2026-02-21', a: 1, b: 10 }] }), ...econMarks([ev('2026-02-20T13:30Z', 3), ev('2026-02-20T14:00Z', 3), ev('2026-02-20T14:00Z', 2), ev('2026-02-20T14:00Z', 3, 'GBP')])], day = (t: number) => Math.floor((t - Date.parse('2026-02-20T00:00Z')) / 864e5);
  expect(placeMarks(marks, day).map(m => [m.kind, m.at, m.up])).toEqual([['report', 0, 0], ['dividend', 0, 1], ['split', 1, 0], ['econ', 0, 2]]); expect(placeMarks(marks, day)[1]!.text).toBe('2026-02-20 除息，每股分红 0.25 美元'); expect(placeMarks(marks, () => undefined)).toEqual([]); expect([splitText({ a: 10, b: 1 }), splitText({ a: 3, b: 2 }), splitText({ a: 1, b: 10 })]).toEqual(['1 股拆成 10 股', '1 股拆成 1.5 股', '10 股合成 1 股']);
});
it('期权按行权价排，国债挑出一个月前和一年前', () => {
  const o = (strike: number, type: 'C' | 'P', expiry = 'a') => ({ expiry, strike, type, mark: 1, iv: 1, oi: 1, volume: 0 }), rows = strikesOf([o(3, 'C'), o(1, 'P'), o(1, 'C'), o(2, 'C', 'b')], 'a'); expect(rows.map(r => [r.strike, !!r.C, !!r.P])).toEqual([[1, true, true], [3, true, false]]); expect(nearest(rows, 2.4)).toBe(3); expect(nearest([], 1)).toBeUndefined();
  const days = ['2025-12-23', '2025-12-26', '2026-11-20', '2026-11-25', '2026-12-24'].map(day => ({ day, y: [] })); expect(pickDays(days).map(d => d.d.day)).toEqual(['2026-12-24', '2026-11-20', '2025-12-23']); expect(pickDays([])).toEqual([]);
});
