import { expect, it } from 'vitest';
import { isUsStock, usCloses, usOpen, usParts, usPhaseEnd, usSession } from './usmarket.ts';
import { gradeOf, rateBars } from './rating.ts';
import { dividendOf, lastYear, type Company } from './company.ts';

const at = (s: string) => { const r = usSession(Date.parse(s)); return `${r.phase} ${new Date(r.close).toISOString().slice(0, 16)}`; };
it('普通交易日的四个时段，冬令时和夏令时', () => {
  expect(at('2026-12-22T08:59:00Z')).toBe('night 2026-12-21T21:00'); expect(at('2026-12-22T09:00:00Z')).toBe('pre 2026-12-21T21:00'); expect(at('2026-12-22T14:30:00Z')).toBe('regular 2026-12-21T21:00');
  expect(at('2026-12-22T21:00:00Z')).toBe('post 2026-12-22T21:00'); expect(at('2026-12-23T01:00:00Z')).toBe('night 2026-12-22T21:00'); expect(at('2026-07-07T13:30:00Z')).toBe('regular 2026-07-06T20:00');
});
it('提前收盘、假日和周末', () => {
  expect(at('2026-12-24T17:59:00Z')).toBe('regular 2026-12-23T21:00'); expect(at('2026-12-24T19:20:00Z')).toBe('post 2026-12-24T18:00'); expect(at('2026-12-24T22:00:00Z')).toBe('closed 2026-12-24T18:00');
  // 圣诞节后是周末，周日晚上夜盘重新开始
  expect(at('2026-12-25T16:00:00Z')).toBe('closed 2026-12-24T18:00'); expect(at('2026-12-28T00:59:00Z')).toBe('closed 2026-12-24T18:00'); expect(at('2026-12-28T01:00:00Z')).toBe('night 2026-12-24T18:00');
  // 耶稣受难日、感恩节和第二天、独立日遇到周六
  for (const d of ['2026-04-03', '2026-11-26', '2026-07-03', '2027-01-01', '2026-01-19', '2026-05-25', '2025-04-18']) expect(at(`${d}T16:00:00Z`), d).toContain('closed');
  expect(at('2026-11-27T18:30:00Z')).toBe('post 2026-11-27T18:00');
});
it('只有美股按美股时间', () => { const k = 'stock-perp' as const; expect(['NVDA', 'QQQ', 'SAMSUNG', 'XIAOMIHKD'].map(underlying => isUsStock({ kind: k, underlying }))).toEqual([true, true, false, false]); expect(isUsStock({ kind: 'crypto-perp', underlying: 'BTC' })).toBe(false); });
it('一直涨是偏多，一直跌是偏空，太短不评', () => {
  const bars = (step: number) => Array.from({ length: 300 }, (_, i) => { const c = 1000 + step * i + Math.sin(i) * 0.5; return { time: i * 864e5, open: c - step / 2, high: c + 1, low: c - 1, close: c, volume: 10 }; });
  expect(rateBars(bars(2))!.averages.grade).toBe(2); expect(rateBars(bars(-2))!.averages.grade).toBe(-2); expect(rateBars(bars(2).slice(0, 50))).toBeNull(); expect([0.51, 0.5, 0.1, -0.1, -0.11, -0.6].map(gradeOf)).toEqual([2, 1, 0, 0, -1, -2]);
});
it('近一年缺一个季度就不算，分红改用实付总额', () => {
  const q = (end: string, more = {}) => ({ end, eps: 1, paid: 10, ...more }), c: Company = { name: '', filed: '', shares: 20, quarters: [q('2025-12-31'), q('2026-03-31', { dividend: 1 }), q('2026-06-30', { dividend: 1 }), q('2026-09-30', { dividend: 1 })] };
  expect(lastYear(c, 'eps')).toBe(4); expect(lastYear(c, 'dividend')).toBeUndefined(); expect(dividendOf(c)).toBe(2); expect(lastYear({ ...c, quarters: [q('2025-06-30'), ...c.quarters.slice(1)] }, 'eps')).toBeUndefined();
});
it('接下来两次收盘跳过周末和假日，提前收盘也对', () => {
  const next = (s: string) => usCloses(Date.parse(s)).map(t => new Date(t).toISOString().slice(0, 16));
  expect(next('2026-12-24T19:54:00Z')).toEqual(['2026-12-28T21:00', '2026-12-29T21:00']); expect(next('2026-12-24T17:00:00Z')).toEqual(['2026-12-24T18:00', '2026-12-28T21:00']); expect(next('2026-07-01T14:00:00Z')).toEqual(['2026-07-01T20:00', '2026-07-02T20:00']);
});
it('这个时段什么时候结束，今天几点开盘', () => {
  const end = (s: string) => { const t = usPhaseEnd(Date.parse(s)); return `${new Date(t).toISOString().slice(0, 16)} ${usSession(t).phase}`; };
  expect(end('2026-12-22T10:00:00Z')).toBe('2026-12-22T14:30 regular'); expect(end('2026-12-22T15:00:00Z')).toBe('2026-12-22T21:00 post'); expect(end('2026-12-22T22:00:00Z')).toBe('2026-12-23T01:00 night'); expect(end('2026-12-23T02:00:00Z')).toBe('2026-12-23T09:00 pre');
  expect(end('2026-12-24T20:06:00Z')).toBe('2026-12-24T22:00 closed'); expect(end('2026-12-24T23:00:00Z')).toBe('2026-12-28T01:00 night'); expect(end('2026-07-07T13:30:00Z')).toBe('2026-07-07T20:00 post');
  expect(new Date(usOpen(Date.parse('2026-12-22T18:00:00Z'))).toISOString()).toBe('2026-12-22T14:30:00.000Z'); expect(new Date(usOpen(Date.parse('2026-07-07T18:00:00Z'))).toISOString()).toBe('2026-07-07T13:30:00.000Z');
});
it('每一段从什么时候算到什么时候：盘中和前一天收盘比，其余和最近一次收盘比', () => {
  const see = (t: string) => usParts(Date.parse(t)).map(p => `${p.phase} ${new Date(p.from).toISOString().slice(5, 16)} ${p.to === undefined ? '现在' : new Date(p.to).toISOString().slice(5, 16)}`);
  // 周二凌晨的夜盘，周一收盘是 21:00Z
  expect(see('2026-12-15T07:00:00Z')).toEqual(['regular 12-11T21:00 12-14T21:00', 'post 12-14T21:00 12-15T01:00', 'night 12-14T21:00 现在']);
  expect(see('2026-12-15T12:00:00Z').slice(-2)).toEqual(['night 12-14T21:00 12-15T09:00', 'pre 12-14T21:00 现在']);
  expect(see('2026-12-15T16:00:00Z')).toEqual(['post 12-14T21:00 12-15T01:00', 'night 12-14T21:00 12-15T09:00', 'pre 12-14T21:00 12-15T14:30', 'regular 12-14T21:00 现在']);
  expect(see('2026-12-15T22:00:00Z')).toEqual(['regular 12-14T21:00 12-15T21:00', 'post 12-15T21:00 现在']);
  // 周六休市，两段都走完了
  expect(see('2026-12-19T15:00:00Z')).toEqual(['regular 12-17T21:00 12-18T21:00', 'post 12-18T21:00 12-19T01:00']);
});
it('同一个时段里问多少次，结束的时间都一样；换了时段就重新算', () => {
  const at = (s: string) => usPhaseEnd(Date.parse(s)), end = at('2026-09-14T15:00:00Z');
  expect(new Date(end).toISOString()).toBe('2026-09-14T20:00:00.000Z'); expect(at('2026-09-14T19:59:59Z')).toBe(end); expect(at('2026-09-14T13:31:00Z')).toBe(end); expect(at('2026-09-14T20:00:00Z')).toBeGreaterThan(end);
});
