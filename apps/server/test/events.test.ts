import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { USUAL_REMIND } from '@om/shared';
import { Econ, labor, mergeEcon, parseBea, parseCensus, parseFomc, parseFred, parseWeek } from '../src/econ.ts';
import { parsePayouts, PayoutFeed } from '../src/payouts.ts';
import { parseOptions, parseYields } from '../src/market/rates.ts';

const iso = (t: number) => new Date(t).toISOString(), row = (m: string, d: string) => `<div class="fomc-meeting__month col"><strong>${m}</strong></div><div class="fomc-meeting__date col">${d}</div>`;
const fomc = `<h4><a>2026 FOMC Meetings</a></h4>${row('January', '27-28')}${row('June', '16-17*')}${row('August', '22 (notation vote)')}<h4>2024 FOMC Meetings</h4>${row('Apr/May', '30-1')}`;
it('美联储会议：跨月算后一个月，临时投票不算，夏令时算对', () => { expect(parseFomc(fomc).map(f => [iso(f.time), f.note])).toEqual([['2026-01-28T19:00:00.000Z', undefined], ['2026-06-17T18:00:00.000Z', '美联储利率决议，附经济预测和点阵图'], ['2024-05-01T18:00:00.000Z', undefined]]); });
it('其他官方日程', () => {
  expect(parseBea({ 'Gross Domestic Product': { release_dates: ['2027-01-28T13:30:00+00:00'] }, 'Travel and Tourism Satellite Account': { release_dates: ['2025-02-06T15:00:00+00:00'] }, file_last_updated: 'x' })).toEqual([{ kind: 'gdp', time: Date.parse('2027-01-28T13:30:00Z') }]);
  expect(parseCensus('<tr height="20"><td><a href="/retail">Advance Monthly Sales for Retail and Food Services</a></td><td sorttable_customkey="202701150830">x</td></tr><tr><td><a>Business Formation Statistics</a></td><td sorttable_customkey="202701131000"></td></tr>').map(f => [f.kind, iso(f.time)])).toEqual([['retail', '2027-01-15T13:30:00.000Z']]);
  expect(parseFred('<span>Wednesday August 12, 2026</span> Friday January 09, 2026', 'cpi').map(f => iso(f.time))).toEqual(['2026-08-12T12:30:00.000Z', '2026-01-09T13:30:00.000Z']);
  for (const k of ['cpi', 'ppi', 'jobs', 'jolts'] as const) { const all = labor(2027, k); expect(all).toHaveLength(12); for (const f of all) expect([1, 2, 3, 4, 5]).toContain(new Date(f.time).getUTCDay()); } expect(labor(2026, 'cpi')).toEqual([]);
});
const week = parseWeek([{ title: 'Core CPI m/m', country: 'USD', date: '2026-08-12T08:30:00-04:00', impact: 'High', forecast: '0.2%', previous: '0.3%' }, { title: 'CPI m/m', country: 'GBP', date: '2026-08-12T02:00:00-04:00', impact: 'Medium', forecast: '', previous: '' }, { title: 'Strange One', country: 'USD', date: '2026-08-13T10:00:00-04:00', impact: 'Low', forecast: '1', previous: '2' }, { title: 'x', country: 'ZZZ', date: '2026-08-13T10:00:00-04:00', impact: 'Low' }]);
it('预测值并到官方的那一次里，别的国家另外列', () => {
  const all = mergeEcon(parseFred('Wednesday August 12, 2026', 'cpi'), week); expect(all.map(e => [e.name, e.country, e.impact])).toEqual([['CPI 月率', 'GBP', 2], ['CPI 消费者物价', 'USD', 3], ['Strange One', 'USD', 1]]); expect(all[1]!.parts).toEqual([{ name: '核心 CPI 月率', forecast: '0.2%', previous: '0.3%' }]); expect(all[0]!.parts).toBeUndefined();
});
it('经济日历：存在本机，断网用旧的，快到时只提醒一次', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'om-')); let now = Date.parse('2026-08-12T12:00:00Z'), calls = 0, down = false; const get = (async (u: string) => { calls++; if (down || u.includes('census')) return new Response('', { status: 503 }); return new Response(u.includes('federalreserve') ? fomc : u.includes('bea.gov') ? '{"Gross Domestic Product":{"release_dates":["2026-08-26T12:30:00+00:00"]}}' : u.includes('faireconomy') ? JSON.stringify([{ title: 'Core CPI m/m', country: 'USD', date: '2026-08-12T08:30:00-04:00', impact: 'High', forecast: '0.2%', previous: '' }]) : u.includes('rid=10&y=2026') ? 'Wednesday August 12, 2026' : ''); }) as unknown as typeof fetch;
  const e = new Econ(dir, get, () => now), first = await e.get(); expect(first.loading).toBe(true); expect(first.events.length).toBeGreaterThan(48); while ((await e.get()).loading) await new Promise(r => setTimeout(r, 5));
  const got = await e.get(); expect(got.failed).toEqual(['美国普查局', '圣路易斯联储']); const cpi = got.events.find(x => x.id === 'cpi 2026-08-12')!; expect(cpi.parts).toHaveLength(1);
  const told: string[][] = [], tell = (a: string, b: string) => { told.push([a, b]); }; await e.check(USUAL_REMIND, tell); await e.check({ ...USUAL_REMIND, on: true }, tell); expect(told).toEqual([]); now += 20 * 60_000; await e.check({ ...USUAL_REMIND, on: true }, tell); await e.check({ ...USUAL_REMIND, on: true }, tell); expect(told).toEqual([['10 分钟后：美国 CPI 消费者物价', '核心 CPI 月率：预测 0.2%，上次 无']]);
  await new Promise(r => setTimeout(r, 80)); down = true; const again = new Econ(dir, get, () => now); expect((await again.get()).events.some(x => x.id === 'gdp 2026-08-26')).toBe(true); expect(calls).toBeGreaterThan(10);
});
it('分红和拆股：排好日期，一天只取一次，不是美股不问', async () => {
  const raw = { chart: { result: [{ events: { dividends: { a: { amount: 0.25, date: 1796221800 }, b: { amount: 0.01, date: 1780579800 } }, splits: { c: { date: 1718026200, numerator: 10, denominator: 1 } } } }] } }, want = { dividends: [{ day: '2026-06-04', amount: 0.01 }, { day: '2026-12-02', amount: 0.25 }], splits: [{ day: '2024-06-10', a: 10, b: 1 }] };
  expect(parsePayouts(raw)).toEqual(want); expect(parsePayouts({})).toEqual({ dividends: [], splits: [] });
  let n = 0; const dir = await mkdtemp(join(tmpdir(), 'om-')), get = (async (u: string) => { n++; return u.includes('AAPL') ? new Response('', { status: 503 }) : u.includes('NONE') ? new Response('', { status: 404 }) : new Response(JSON.stringify(raw)); }) as unknown as typeof fetch, f = new PayoutFeed(dir, get), i = (underlying: string, kind = 'stock-perp') => ({ kind, underlying }) as never;
  expect(await Promise.all([f.get(i('NVDA')), f.get(i('NVDA'))])).toEqual([want, want]); expect(await new PayoutFeed(dir, get).get(i('NVDA'))).toEqual(want); expect(n).toBe(1); expect(await f.get(i('BTC', 'crypto-perp'))).toBeNull(); expect(await f.get(i('SAMSUNG'))).toBeNull(); expect(n).toBe(1); expect(await f.get(i('NONE'))).toBeNull();
  await expect(f.get(i('AAPL'))).rejects.toThrow('503'); await expect(f.get(i('AAPL'))).rejects.toThrow(); expect(n).toBe(3);
});
it('国债收益率和期权', () => {
  expect(parseYields('Date,"1 Mo","1.5 Month","2 Yr","10 Yr"\n12/24/2026,4.1,,3.5,4.0\n12/23/2026,4.2,4.1,,4.1')).toEqual([{ day: '2026-12-23', y: [4.2, null, null, null, null, null, null, null, 4.1, null, null] }, { day: '2026-12-24', y: [4.1, null, null, null, 3.5, null, null, null, 4, null, null] }]);
  expect(parseOptions([{ instrument_name: 'BTC-29JAN27-36000-P', underlying_price: 50000, estimated_delivery_price: 49900, mark_price: 0.01, mark_iv: 55, bid_price: null, ask_price: 0.012, open_interest: 3, volume: 1 }, { instrument_name: 'BTC-PERPETUAL' }], 5)).toEqual({ spot: 49900, at: 5, list: [{ expiry: '2027-01-29', strike: 36000, type: 'P', ask: 600, mark: 500, iv: 55, oi: 3, volume: 1 }] });
});
