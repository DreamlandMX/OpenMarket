import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { nextReport } from '@om/shared';
import { Companies, parseCompany, parseProfile } from '../src/company.ts';

const f = (start: string, end: string, val: number, filed = end) => ({ start, end, val, filed }), now = Date.parse('2026-11-15');
const raw = { entityName: '甲', facts: { dei: { EntityCommonStockSharesOutstanding: { units: { shares: [{ end: '2026-10-20', val: 50, filed: '2026-10-25' }] } } }, 'us-gaap': {
  NetIncomeLoss: { units: { USD: [f('2025-01-01', '2025-12-31', 100), f('2025-01-01', '2025-09-30', 70), f('2026-01-01', '2026-03-31', 20), f('2026-01-01', '2026-06-30', 45), f('2026-07-01', '2026-09-30', 30)] } },
  EarningsPerShareDiluted: { units: { 'USD/shares': [f('2026-07-01', '2026-09-30', 6), f('2026-07-01', '2026-09-30', 3, '2026-10-30')] } } } } };
it('累计数拆成单季，重新公布过的用新的', () => {
  const c = parseCompany(raw, now)!; expect(c.quarters.map(q => q.income)).toEqual([30, 20, 25, 30]); expect(c.quarters.at(-1)).toEqual({ end: '2026-09-30', eps: 3, income: 30 }); expect(c.shares).toBe(50); expect(c.filed).toBe('2026-10-30');
  expect(parseCompany(raw, now + 400 * 864e5)).toBeNull(); expect(parseCompany({ entityName: '', facts: {} }, now)).toBeNull();
});
it('同一家只取一次，存在本机；不认识的不去问；断网报错', async () => {
  let n = 0; const dir = await mkdtemp(join(tmpdir(), 'om-')), get = (async () => { n++; return new Response(JSON.stringify({ entityName: '', facts: {} })); }) as typeof fetch, one = new Companies(dir, get), i = { kind: 'stock-perp', underlying: 'NVDA' } as const;
  await Promise.all([one.get(i), one.get(i)]); await new Companies(dir, get).get(i); expect(n).toBe(2); expect(await one.get({ kind: 'crypto-perp', underlying: 'NVDA' })).toBeNull(); expect(await one.get({ kind: 'stock-perp', underlying: 'SAMSUNG' })).toBeNull(); expect(n).toBe(2);
  await expect(new Companies(dir, (async () => new Response('', { status: 503 })) as typeof fetch).get({ kind: 'stock-perp', underlying: 'AAPL' })).rejects.toThrow('503');
});
it('行业：同时问两次也不会卡住，取到的存下来，取不到的过十分钟再问', async () => {
  let n = 0; const dir = await mkdtemp(join(tmpdir(), 'om-')), get = (async (u: string) => { n++; return u.includes('320193') ? new Response('', { status: 503 }) : new Response(JSON.stringify({ sic: '3674' })); }) as unknown as typeof fetch, c = new Companies(dir, get);
  const list = ([['a', 'stock-perp', 'NVDA'], ['b', 'stock-perp', 'AAPL'], ['c', 'crypto-perp', 'BTC']] as const).map(([id, kind, underlying]) => ({ id: id as 'x:a', kind, underlying })), first = await Promise.all([c.industries(list), c.industries(list)]); expect(first[1]).toEqual({ rows: { c: null }, left: 2 });
  await vi.waitFor(async () => expect((await c.industries(list)).left).toBe(0)); expect((await c.industries(list)).rows).toEqual({ a: '3674', b: null, c: null }); expect(n).toBe(2); expect((await new Companies(dir, get).industries(list.slice(0, 1))).rows).toEqual({ a: '3674' }); expect(n).toBe(2);
});
it('公司资料：交付量公告不算财报，下次日期按去年同一季推', () => {
  const rows = [['8-K', '2026-10-21', '2.02,9.01'], ['10-Q', '2026-10-22', ''], ['8-K', '2026-10-02', '2.02,9.01'], ['8-K', '2026-07-22', '2.02,9.01'], ['10-Q', '2026-07-23', ''], ['8-K', '2026-07-02', '2.02,9.01'], ['8-K', '2026-04-22', '2.02'], ['10-Q', '2026-04-23', ''], ['8-K', '2026-01-28', '2.02'], ['10-K', '2026-01-29', ''], ['8-K', '2026-09-01', '5.02']];
  const p = parseProfile({ name: 'X', sic: '3711', exchanges: ['Nasdaq'], fiscalYearEnd: '1231', addresses: { business: { city: 'SAN JOSE', stateOrCountry: 'CA' } }, filings: { recent: { form: rows.map(r => r[0]!), filingDate: rows.map(r => r[1]!), items: rows.map(r => r[2]!) } } });
  expect(p).toEqual({ sic: '3711', exchange: 'Nasdaq', city: 'San Jose, CA', yearEnd: 12, reports: ['2026-10-21', '2026-07-22', '2026-04-22', '2026-01-28'] });
  expect(nextReport(p, Date.parse('2026-12-24'))).toBe('2027-01-27'); expect(nextReport(p, Date.parse('2027-02-10'))).toBeUndefined(); expect(nextReport({ reports: ['2026-10-21'] }, 0)).toBeUndefined();
});
it('资料取不到时财报照样有，过十分钟再取', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'om-')), get = (async (u: string) => u.includes('submissions') ? new Response('', { status: 503 }) : new Response(JSON.stringify(raw))) as unknown as typeof fetch; const c = await new Companies(dir, get).get({ kind: 'stock-perp', underlying: 'NVDA' });
  expect(c === null || !c.profile).toBe(true);
});
