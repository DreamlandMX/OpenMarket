import { mkdtemp } from 'node:fs/promises';
import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import type { Instrument } from '@om/shared';
import { announced, Companies } from '../src/company.ts';
import { Points } from '../src/market/points.ts';
import { Hyperliquid } from '../src/providers/hyperliquid.ts';

const H = 36e5; let server: Server | undefined; afterEach(() => { server?.close(); server = undefined; });
const serve = async (answer: (url: URL, body: any) => unknown) => { server = createServer((req, res) => { let body = ''; req.on('data', d => body += d).on('end', () => res.end(JSON.stringify(answer(new URL(req.url!, 'http://x'), body ? JSON.parse(body) : undefined)))); }).listen(0, '127.0.0.1'); await once(server, 'listening'); return `http://127.0.0.1:${(server.address() as AddressInfo).port}`; };
const i = (id: string, kind: string, underlying: string) => ({ id, kind, underlying, code: underlying }) as unknown as Instrument;
it('持仓量：按分类认品种，时间挪到那一段走完，还没走完的不要，更早的接得上', async () => {
  const last = Math.floor(Date.now() / H) * H, asked: string[] = [], base = await serve(url => {
    if (url.pathname.endsWith('/instruments')) return { data: [{ instId: 'SPX-USDT-SWAP', instCategory: '1' }, { instId: 'BTC-USDT-SWAP', instCategory: '1' }] };
    const end = +(url.searchParams.get('end') ?? Infinity), rows = []; asked.push(url.searchParams.get('end') ?? ''); for (let t = last; t > last - 450 * H && rows.length < 100; t -= H) if (t < end) rows.push([String(t), '1', '1', String((t - last) / H + 1000)]); return { code: '0', data: rows };
  }), p = new Points(() => undefined, () => undefined, base);
  const one = await p.openInterest(i('hl:BTC', 'crypto-perp', 'BTC'), '1H'); expect(one).toMatchObject({ from: 'OKX', hasMore: true }); expect(one.points).toHaveLength(299); expect(one.points.at(-1)).toEqual([last, 999]); await p.openInterest(i('hl:BTC', 'crypto-perp', 'BTC'), '1H'); expect(asked).toHaveLength(3);
  const two = await p.openInterest(i('hl:BTC', 'crypto-perp', 'BTC'), '1H', one.points[0]![0]); expect(two.points.at(-1)![0]).toBe(one.points[0]![0] - H); expect(two.points).toHaveLength(150); expect(two.hasMore).toBe(false);
  expect((await p.openInterest(i('hl:xyz:SPX', 'stock-perp', 'SPX'), '1H')).none).toContain('没有这个标的');
});
it('资金费率：现货用 Hyperliquid 的合约并写明，没有的说原因', async () => {
  const hl = i('hl:BTC', 'crypto-perp', 'BTC'), provider = { funding: vi.fn(async () => ({ points: [[1, 2]], hasMore: false })) }, p = new Points(id => id === 'hl:BTC' ? hl : undefined, id => id === 'hl' ? provider as never : undefined, '');
  expect(await p.funding(i('binance:BTCUSDT', 'crypto-spot', 'BTC'))).toEqual({ points: [[1, 2]], hasMore: false, from: 'Hyperliquid 合约' }); expect(await p.funding(hl)).toEqual({ points: [[1, 2]], hasMore: false }); expect(provider.funding).toHaveBeenCalledTimes(1); expect((await p.funding(i('binance:XUSDT', 'crypto-spot', 'X'))).none).toContain('也没有'); expect((await p.funding({ ...hl, legs: [] } as never)).none).toContain('合成');
});
it('Hyperliquid 资金费率一段一段往前取，不漏不重', async () => {
  const start = Math.floor(Date.now() / H) * H - 1200 * H, base = await serve((_u, b) => { const out = []; for (let t = start; t <= Date.now(); t += H) if (t >= b.startTime && t <= b.endTime) out.push({ time: t + 40, fundingRate: '0.0000125' }); return out.slice(0, 500); }), hl = new Hyperliquid(base, 'ws://127.0.0.1:1');
  const seen: number[] = []; let to: number | undefined, more = true, n = 0; while (more && n++ < 9) { const page = await hl.funding('BTC', to); for (const [t, v] of page.points) { seen.push(t); expect(v).toBeCloseTo(0.01); } to = page.points[0]?.[0] ?? to; more = page.hasMore; if (!page.points.length) break; }
  seen.sort((a, b) => a - b); expect(new Set(seen).size).toBe(seen.length); expect(seen).toHaveLength(Math.floor((Date.now() - start) / H) + (Date.now() % H >= 40 ? 1 : 0)); hl.stop?.();
});
it('财报按业绩公告那天算，不是交季报那天', () => { const q = (end: string, at: string) => ({ end, at, eps: 1 }); expect(announced([q('2026-03-31', '2026-05-10'), q('2026-06-30', '2026-08-10')], ['2026-10-20', '2026-07-22', '2026-04-22']).map(x => x.at)).toEqual(['2026-04-22', '2026-07-22']); expect(announced([q('2026-03-31', '2026-05-10')], [])[0]!.at).toBe('2026-05-10'); });
it('财报日历：先回已经知道的，其余慢慢查，币和认不出的是空的，查到的存下来', async () => {
  let n = 0; const dir = await mkdtemp(join(tmpdir(), 'om-')), get = (async (u: string) => { n++; return u.includes('320193') ? new Response('', { status: 503 }) : new Response(JSON.stringify({ name: 'NVIDIA', filings: { recent: { form: ['8-K', '10-Q'], filingDate: ['2026-11-18', '2026-11-19'], items: ['2.02', ''] } } })); }) as unknown as typeof fetch, c = new Companies(dir, get), list = [i('a:1', 'stock-perp', 'NVDA'), i('a:2', 'stock-perp', 'AAPL'), i('a:3', 'crypto-perp', 'BTC')];
  expect(await c.earnings(list)).toEqual({ rows: { 'a:3': null }, left: 2 }); await vi.waitFor(async () => expect((await c.earnings(list)).left).toBe(0)); expect((await c.earnings(list)).rows).toEqual({ 'a:1': { name: 'NVIDIA', reports: ['2026-11-18'] }, 'a:2': null, 'a:3': null }); expect(n).toBe(2);
  expect((await new Companies(dir, get).earnings(list.slice(0, 1))).rows['a:1']!.reports).toEqual(['2026-11-18']); expect(n).toBe(2);
});
