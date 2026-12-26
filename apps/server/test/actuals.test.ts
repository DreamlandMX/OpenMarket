import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { dividendDates, type EconEvent } from '@om/shared';
import { ACTUALS, Actuals, parseVintages, seriesFor, valueOf } from '../src/actuals.ts';
import { parseIpos } from '../src/ipo.ts';
import { parseEuro, parseJapan, Rates } from '../src/market/rates.ts';

const jobs = `observation_date,PAYEMS_20261204,PAYEMS_20261203,UNRATE_20261204,UNRATE_20261203
2026-09-01,1000,1000,4.0,4.0
2026-10-01,1144,1165,4.1,4.1
2026-11-01,1138,,4.0,`;
const payems = ACTUALS.jobs![0]!, unrate = ACTUALS.jobs![1]!, day = '2026-12-04';
it('用公布当天和前一天的两版算出实际值、上次和修正', () => {
  expect(valueOf(payems, parseVintages(jobs, 'PAYEMS', day), false)).toEqual({ name: '非农就业人数', actual: '-6K', previous: '165K', revised: '144K' }); expect(valueOf(unrate, parseVintages(jobs, 'UNRATE', day), false)).toEqual({ name: '失业率', actual: '4.0%', previous: '4.1%' });
  const same = parseVintages(jobs.replace('1138,,', '1138,1138,').replace('1165', '1144'), 'PAYEMS', day); expect(valueOf(payems, same, true)).toBeNull(); expect(valueOf(ACTUALS.gdp![0]!, same, false)).toBeNull(); expect(valueOf(ACTUALS.gdp![0]!, same, true)).toMatchObject({ actual: '1138.0%' }); expect(() => parseVintages('<html>', 'X', day)).toThrow();
});
const e = (id: string, time: string, more: Partial<EconEvent> = {}): EconEvent => ({ id, name: id, country: 'USD', impact: 3, time: Date.parse(time), ...more } as EconEvent);
it('过去的填上实际值；没有来源、没有取到、还没更新分得清；存下来不重复问', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'om-')); let calls = 0, down = false, now = Date.parse('2026-12-04T14:00Z'); const get = (async () => { calls++; if (down) return new Response('', { status: 503 }); return new Response(calls === 1 ? jobs.replace('1138,,4.0,', ',,,') : jobs + '\n'); }) as unknown as typeof fetch;
  const list = [e('jobs 2026-12-04', '2026-12-04T13:30Z', { parts: [{ name: '非农就业人数', forecast: '50K', previous: '165K' }] }), e('x', '2026-12-03T13:30Z', { country: 'GBP', parts: [{ name: 'CPI 月率', forecast: '1%', previous: '' }] }), e('cpi 2026-12-10', '2026-12-10T13:30Z')], a = new Actuals(dir, get, () => now);
  expect((await a.fill(list)).map(x => x.actual)).toEqual(['load', 'none', undefined]); await vi.waitFor(() => expect(calls).toBe(1)); await new Promise(r => setTimeout(r, 30)); await a.fill(list); expect(calls).toBe(1); now += 11 * 60_000; await a.fill(list);
  await vi.waitFor(async () => expect((await a.fill(list))[0]!.parts![0]).toEqual({ name: '非农就业人数', forecast: '50K', previous: '165K', actual: '-6K', revised: '144K' })); expect((await a.fill(list))[2]).not.toHaveProperty('actual'); const had = calls;
  await new Promise(r => setTimeout(r, 30)); await new Actuals(dir, get, () => now).fill([list[0]!]); await new Promise(r => setTimeout(r, 20)); expect(calls).toBeGreaterThanOrEqual(had);
  down = true; const b = new Actuals(await mkdtemp(join(tmpdir(), 'om-')), get, () => now); await b.fill(list); await vi.waitFor(async () => expect((await b.fill(list))[0]!.actual).toBe('failed'));
});
it('只有名字对得上的才去查，别的国家不查', () => { expect(seriesFor(e('w', '2026-12-04T13:30Z', { parts: [{ name: '初请失业金人数', forecast: '', previous: '' }] })).map(s => s.id)).toEqual(['ICSA']); expect(seriesFor(e('w', '2026-12-04T13:30Z', { country: 'GBP', parts: [{ name: 'CPI 月率', forecast: '', previous: '' }] }))).toEqual([]); });
it('下次除息日按去年推；太久没分红的不推', () => {
  const now = Date.parse('2026-12-25T10:00Z'), q = ['2025-12-11', '2026-03-12', '2026-06-11', '2026-09-10', '2026-12-10'].map(day => ({ day, amount: 0.25 })); expect(dividendDates(q, now)).toEqual({ last: { day: '2026-12-10', amount: 0.25 }, times: 4, next: { day: '2027-03-11', amount: 0.25 } });
  expect(dividendDates(q.slice(0, 2), now)).not.toHaveProperty('next.day', '2026-06-11'); expect(dividendDates([{ day: '2024-01-01', amount: 1 }], now)).toBeNull(); expect(dividendDates([], now)).toBeNull();
});
it('上市日历：状态分开，没定日期的不编', () => {
  const none = -62135596800000, r = (x: object) => ({ issuer_nm: 'A', symbol: 'AA', custom_group_exchange_nm: 'NYSE', current_file_price_range_usd: '4.00 - 5.00', current_shares_filed: 10, withdrawn_postponed_dt: none, price_dt: none, init_file_dt: Date.parse('2026-12-01'), amended_file_dt: none, expected_dt_report: 'TBA', deal_status_desc: 'Filed', ...x }), got = parseIpos({ calendarList: [r({}), r({ issuer_nm: 'B', expected_dt_report: '1/12/2027' }), r({ issuer_nm: 'C', price_dt: Date.parse('2026-12-11'), offer_px_usd: 20, deal_status_desc: 'Priced' }), r({ issuer_nm: 'D', withdrawn_postponed_dt: Date.parse('2026-11-12'), withdrawn_postponed_txt: 'Postponed' })] });
  expect(got.map(x => [x.name, x.status, x.expected, x.day])).toEqual([['B', 'expected', '1/12/2027', ''], ['C', 'priced', '', '2026-12-11'], ['A', 'filed', '', '2026-12-01'], ['D', 'postponed', '', '2026-11-12']]); expect(got[1]!.price).toBe('20.00'); expect(() => parseIpos({})).toThrow();
});
it('欧元区和日本的收益率', async () => {
  expect(parseEuro('KEY,DATA_TYPE_FM,TIME_PERIOD,OBS_VALUE\nk,SR_10Y,2026-12-23,3.29512\nk,SR_3M,2026-12-23,2.7931\nk,SR_2Y,2026-12-22,bad')).toEqual([{ day: '2026-12-23', y: [null, 2.793, null, null, null, null, null, null, 3.295, null, null] }]);
  const jp = 'Interest Rate,,\nDate,1Y,2Y,10Y\n2026/12/24,1.774,1.892,2.774\n2026/1/5,-,1,2\n'; expect(parseJapan(jp)).toEqual([{ day: '2026-01-05', y: [null, null, null, null, 1, null, null, null, 2, null, null] }, { day: '2026-12-24', y: [null, null, null, 1.774, 1.892, null, null, null, 2.774, null, null] }]);
  let n = 0; const r = new Rates((async () => { n++; return new Response(jp); }) as unknown as typeof fetch, () => Date.parse('2026-12-25')); expect((await r.until('jp', '2026-12-26')).map(d => d.day)).toEqual(['2026-12-24']); expect(await r.until('jp', '1970-01-01')).toEqual([]); await r.until('jp', '2026-01-06'); expect(n).toBe(2);
});
