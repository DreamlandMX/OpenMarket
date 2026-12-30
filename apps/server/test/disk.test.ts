import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { Interval, Range } from '@om/shared';
import { buildApp } from '../src/app.ts';
import { Store } from '../src/db/store.ts';
import { Disk } from '../src/disk.ts';
import { History } from '../src/market/history.ts';
import { Market } from '../src/market/market.ts';
import { Fake } from './fake.ts';

const MIN = 60_000;
class Other extends Fake { override id = 'bitget'; override async listInstruments() { return (await super.listInstruments()).map(i => ({ ...i, id: i.id.replace('hl:', 'bitget:') })); } }
let dir: string, store: Store, market: Market, hl: Fake, other: Other;
beforeEach(async () => { dir = mkdtempSync(join(tmpdir(), 'om-disk-')); store = new Store(join(dir, 'x.db')); hl = new Fake(); other = new Other(); hl.now = other.now = Date.now(); store.setWatchlist({ id: 'main', name: '自选', items: [] }); market = new Market(store, [hl, other]); market.start(); await market.instruments(); });
afterEach(() => { market.stop(); store.close(); rmSync(dir, { recursive: true, force: true }); });
const bars = (id: string) => store.candles(id, '1m', [0, Infinity]).length;

it('只清能重新下载的，自选、脚本和 Hyperliquid 的都在，再看时能补回来', async () => {
  const app = await buildApp(market, store, undefined, undefined, undefined, undefined, undefined, undefined, { disk: new Disk(store, market, dir) }), headers = { host: '127.0.0.1:4310' };
  for (const id of ['b', 'a', 'c']) store.setScript({ id, source: 'plot(close)', inputs: {}, on: true, hidden: false });
  for (let k = 0; k < 10; k++) await market.since('bitget:BTC', '1m', Date.now() - 20_000 * MIN); await market.since('hl:BTC', '1m', Date.now() - 500 * MIN); store.saveCandles('bitget:GONE', '1m', [Fake.bar(MIN)], [0, 2 * MIN]);
  const kept = bars('hl:BTC'), was = store.dump(), use = (await app.inject({ url: '/api/disk', headers })).json(); expect(Math.abs(store.barsSize({ symbol: 'bitget:BTC', interval: '1m' }) / 80 - bars('bitget:BTC'))).toBeLessThanOrEqual(2); expect(use.kept).toBeGreaterThan(0); expect(use.total).toBeGreaterThanOrEqual(use.bars + use.kept);
  const [a, b] = await Promise.all([0, 1].map(() => app.inject({ method: 'POST', url: '/api/disk/clear', headers }))); expect(a!.json()).toEqual(b!.json()); expect(a!.json()).toMatchObject({ bars: 0 }); expect(a!.json().freed).toBeGreaterThan(500_000);
  expect(bars('bitget:BTC')).toBe(0); expect(bars('hl:BTC')).toBe(kept); expect(bars('bitget:GONE')).toBe(1); expect(store.dump()).toEqual(was); expect(store.scripts().map(s => s.id)).toEqual(['b', 'a', 'c']);
  // 跑到这里可能已经跨过整分钟，假交易所的时钟也要跟上
  other.now = Date.now() + MIN; expect((await market.page('bitget:BTC', '1m', undefined, 300)).candles).toHaveLength(300); await app.close();
});
it('一批一批删，停在中间也没有缺口', () => {
  const T = 1000 * MIN, s = { symbol: 'bitget:BTC', interval: '1m' as Interval }; store.saveCandles(s.symbol, '1m', Array.from({ length: 100 }, (_, i) => Fake.bar(T + i * MIN)), [T, T + 100 * MIN]);
  expect(store.dropBars(s, T + 90 * MIN, 40)).toBe(true); expect(bars(s.symbol)).toBe(60); expect(store.coverage(s.symbol, '1m')).toEqual([[T + 40 * MIN, T + 100 * MIN]]);
  expect(store.dropBars(s, T + 90 * MIN, 40)).toBe(true); expect(store.dropBars(s, T + 90 * MIN, 40)).toBe(false); expect(store.coverage(s.symbol, '1m')).toEqual([[T + 90 * MIN, T + 100 * MIN]]); expect(store.barsSize(s)).toBe(800);
});
it('正在取的时候被清掉，会重新取，不会少一段', async () => {
  const now = Date.now(), h = new History(store, () => now); other.now = now; await h.range(other, 'bitget:BTC', '1m', [now - 200 * MIN, now - 100 * MIN]);
  const get = other.getCandles.bind(other); let once = true; other.getCandles = async (s: string, i: Interval, r: Range) => { if (once) { once = false; await h.clear([{ symbol: 'bitget:BTC', interval: '1m' }]); } return get(s, i, r); };
  const got = await h.range(other, 'bitget:BTC', '1m', [now - 200 * MIN, now]); expect(got.length).toBeGreaterThanOrEqual(199); expect(got.every((c, i) => !i || c.time - got[i - 1]!.time === MIN)).toBe(true);
});
