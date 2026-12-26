import { expect, it } from 'vitest';
import type { Earning, Instrument } from '@om/shared';
import { awayText, calendarOf, companiesIn, dividendGroups } from './calendar.ts';

const s = (underlying: string, from = 'bitget', kind = 'stock-perp') => ({ id: `${from}:${underlying}`, code: underlying, name: underlying, underlying, kind }) as unknown as Instrument;
it('同一家公司只列一次，币和分组标题不算', () => { const all = [s('NVDA'), s('NVDA', 'hl'), s('AAPL'), s('BTC', 'hl', 'crypto-perp')], by = new Map(all.map(i => [i.id, i])); expect(companiesIn(['#美股', 'bitget:NVDA', 'hl:NVDA', 'hl:BTC', 'bitget:AAPL'] as never, by as never)).toEqual({ stocks: [all[0], all[2]], others: 1 }); });
it('分成刚发过、本周、下周和按月，推不出的放最后', () => {
  // 2026-12-25 是周五
  const now = Date.parse('2026-12-25T10:00Z'), year = (d: string): Earning => { const last = Date.parse(d) - 364 * 864e5, at = (n: number) => new Date(last + n * 864e5).toISOString().slice(0, 10); return { name: 'X', reports: [at(273), at(182), at(91), at(0)] }; };
  const list = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map(x => s(x)), rows = { 'bitget:A': year('2026-12-26'), 'bitget:B': year('2026-12-28'), 'bitget:C': year('2027-01-20'), 'bitget:D': { name: 'D', reports: ['2026-12-20'] }, 'bitget:E': { name: 'E', reports: ['2026-05-01'] }, 'bitget:F': null } as Record<string, Earning | null>, { groups, none } = calendarOf(list, rows as never, now);
  expect(groups.map(g => [g.name, g.rows.map(r => r.i.code).join()])).toEqual([['最近两周发过', 'D'], ['本周', 'A'], ['下周', 'B'], ['2027年1月', 'C'], ['推算不出下次', 'E']]); expect(none).toBe(1); expect(groups[1]!.rows[0]).toMatchObject({ away: 1, guess: true }); expect(groups[0]!.rows[0]).toMatchObject({ away: -5, guess: false });
  expect([0, 1, -1, 5, -5].map(awayText)).toEqual(['今天', '明天', '昨天', '5 天后', '5 天前']);
});
it('除息日：确认的和预计的分开，不分红的只记数，还没查到的不列', () => {
  const now = Date.parse('2026-12-25T10:00Z'), list = ['A', 'B', 'C', 'D'].map(x => s(x)), { groups, none } = dividendGroups(list, { 'bitget:A': { last: { day: '2026-12-10', amount: 0.2 }, next: { day: '2027-03-11', amount: 0.2 }, times: 4 }, 'bitget:B': null, 'bitget:C': { last: { day: '2026-09-28', amount: 1 }, next: { day: '2026-12-28', amount: 1 }, times: 4 } }, now);
  expect(groups.map(g => [g.name, g.rows.map(r => `${r.i.code} ${r.day} ${r.guess}`).join()])).toEqual([['下周', 'C 2026-12-28 true'], ['2027年3月', 'A 2027-03-11 true'], ['最近一个月除过', 'A 2026-12-10 false']]); expect(none).toBe(1);
});
