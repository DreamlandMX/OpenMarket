import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import type { Candle, Quote } from '@om/shared';
import { buildApp } from '../src/app.ts';
import { Store } from '../src/db/store.ts';
import { Market } from '../src/market/market.ts';
import { barOf } from '../src/providers/feeds.ts';
import { Keys } from '../src/providers/keys.ts';
import { Stocks } from '../src/providers/stocks.ts';
import { Fake } from './fake.ts';

const MIN = 60_000, DAY = 864e5, KEY = 'abcd1234abcd1234abcd', ends: (() => void)[] = [];
afterEach(() => { ends.splice(0).forEach(f => f()); vi.restoreAllMocks(); });
/** 2026-12-29 周二。纽约 9:30 是 14:30 UTC，16:00 是 21:00 */
const TUE = Date.UTC(2026, 11, 29), OPEN = TUE + 14.5 * 36e5, CLOSE = TUE + 21 * 36e5;
const text = (t: number, daily: boolean) => new Date(t).toISOString().slice(0, daily ? 10 : 19).replace('T', ' ');
const SIZE: Record<string, number> = { '1min': 1, '5min': 5, '15min': 15, '30min': 30 };
/** 假的 Twelve Data：工作日开盘时每分钟都有，价格是第几天 */
function fake(now: () => number, more: { scale?: (t: number) => number; usage?: object } = {}) {
  const asked: URL[] = [], keys: (string | null)[] = []; let answer: ((u: URL) => object | undefined) | undefined;
  const bars = (kind: string, end: number, size: number) => {
    const out: { datetime: string; open: string; high: string; low: string; close: string; volume: string }[] = []; for (let d = Math.floor(Math.min(end, now()) / DAY) * DAY; out.length < size && d > Date.UTC(2010, 0, 1); d -= DAY) {
      const w = new Date(d).getUTCDay(); if (w === 0 || w === 6) continue; const price = String((100 + (d / DAY) % 50) * (more.scale?.(d) ?? 1)), row = (t: number, daily = false) => ({ datetime: text(t, daily), open: price, high: price, low: price, close: price, volume: '10' });
      if (kind === '1day') { if (d + 14.5 * 36e5 <= now()) out.push(row(d, true)); continue; } const step = SIZE[kind]! * MIN; for (let t = d + 21 * 36e5 - step; t >= d + 14.5 * 36e5 && out.length < size; t -= step) if (t <= end && t <= now()) out.push(row(t));
    } return out.reverse();
  };
  const get = (async (input: string, init?: RequestInit) => {
    const u = new URL(input); asked.push(u); keys.push(new Headers(init?.headers).get('authorization')); const json = (o: object, status = 200) => new Response(JSON.stringify(o), { status }); const own = answer?.(u); if (own) return json(own);
    if (u.pathname === '/api_usage') return keys.at(-1) === `apikey ${KEY}` ? json({ current_usage: 1, plan_limit: 8, plan_category: 'basic', ...more.usage }) : json({ code: 401, message: 'incorrect' }, 401);
    if (u.pathname === '/stocks') return json({ data: [['AAPL', 'Apple Inc', 'NASDAQ', 'Common Stock'], ['BRK.B', 'Berkshire Hathaway', 'NYSE', 'Common Stock'], ['AAPLW', 'Apple Warrant', 'NASDAQ', 'Warrant'], ['OTCX', 'Apple OTC', 'OTC', 'Common Stock'], ['AA', 'Alcoa', 'NYSE', 'Common Stock']].map(([symbol, name, exchange, type]) => ({ symbol, name, exchange, type })) });
    if (u.pathname === '/etf') return json({ data: [{ symbol: 'SPY', name: 'SPDR S&P 500', exchange: 'NYSE' }] });
    if (u.pathname === '/quote') return json({ close: '120', previous_close: '100', high: '125', low: '99', volume: '1000' });
    const q = u.searchParams, e = q.get('end_date'); return json({ values: bars(q.get('interval')!, e ? Date.parse(`${e.length > 10 ? e.replace(' ', 'T') : `${e}T23:59:59`}Z`) : Infinity, +q.get('outputsize')!), status: 'ok' });
  }) as unknown as typeof fetch;
  return { get, asked, keys, series: () => asked.filter(u => u.pathname === '/time_series').length, set answer(f: typeof answer) { answer = f; } };
}
async function make(start: number, more?: Parameters<typeof fake>[1], filled = true) {
  let t = start; const now = () => t, web = fake(now, more), dir = mkdtempSync(join(tmpdir(), 'om-stocks-')), file = join(dir, 'stocks.json'), keys = new Keys(file, { now, get: web.get }), s = new Stocks(keys, join(dir, 'cache')), twelve = keys.meter('twelve'), store = new Store(':memory:'), market = new Market(store, [new Fake(), s], now);
  ends.push(() => { market.stop(); store.close(); rmSync(dir, { recursive: true, force: true }); }); if (filled) { expect(await twelve.fill(KEY)).toBe(''); await s.pick('AAPL'); await market.relist('us'); } web.asked.length = 0;
  return { s, keys, twelve, market, store, web, file, dir, now, go: (to: number) => { t = to; } };
}

it('读得懂两种时间，高低价包得住开收价', () => {
  expect(barOf({ datetime: '2026-12-31', open: '2', high: '1.9', low: '2.5', close: '3' })).toEqual({ time: Date.UTC(2026, 11, 31), open: 2, high: 3, low: 2, close: 3, volume: 0 }); expect(barOf({ datetime: '2026-12-31 20:59:00', open: '1', high: '1', low: '1', close: '1', volume: '5' })).toMatchObject({ time: Date.UTC(2026, 11, 31, 20, 59), volume: 5 });
});
it('密钥不对就不存；对的只存在自己的文件里，页面和网址里都没有', async () => {
  const { s, keys, twelve, web, file, market } = await make(CLOSE + 36e5, {}, false); expect(twelve.state().on).toBe(false); expect(await twelve.fill('短')).toContain('不对'); expect(await twelve.fill('x'.repeat(20))).toContain('不认'); expect(s.on).toBe(false); expect(await s.find('aapl')).toEqual([]);
  expect(await twelve.fill(` ${KEY} `)).toBe(''); expect(twelve.state()).toMatchObject({ on: true, minute: 8, daily: 800 }); expect(JSON.stringify(s.board())).not.toContain(KEY); expect(readFileSync(file, 'utf8')).toContain(KEY);
  await s.pick('AAPL'); await market.relist('us'); await market.page('us:AAPL', '1d', undefined, 50); expect(web.asked.every(u => !u.href.includes(KEY))).toBe(true); expect(web.keys).toContain(`apikey ${KEY}`);
  keys.drop('twelve'); await market.relist('us'); expect(readFileSync(file, 'utf8')).not.toContain(KEY); expect(market.has('us:AAPL')).toBe(false);
});
it('付费的套餐按它自己的次数算', async () => { const { twelve } = await make(CLOSE + 36e5, { usage: { plan_category: 'grow', plan_limit: 55 } }); expect(twelve.state()).toMatchObject({ minute: 55 }); expect(twelve.state().daily).toBeUndefined(); });
it('搜得到代码、中文名和英文名；不收权证和场外的；看过的才进名单', async () => {
  const { s, market } = await make(CLOSE + 36e5), ids = async (q: string) => (await s.find(q)).map(i => i.id); expect(await ids('aapl')).toEqual(['us:AAPL']); expect(await ids('苹果')).toEqual(['us:AAPL']); expect(await ids('apple')).toEqual(['us:AAPL']); expect(await ids('brk.b')).toEqual(['us:BRK.B']); expect(await ids('brkb')).toEqual(['us:BRK.B']); expect(await ids('aa')).toEqual(['us:AA', 'us:AAPL']);
  expect(market.instrument('us:AAPL')).toMatchObject({ code: 'AAPL', name: '苹果', kind: 'stock', underlying: 'AAPL' }); expect(market.has('us:SPY')).toBe(false); await s.pick('SPY'); await market.relist('us'); expect(market.has('us:SPY')).toBe(true); expect(await s.pick('NOPE')).toBeUndefined();
});
it('问一次存下 5000 根，换周期、往前翻和再打开都不再问', async () => {
  const { market, web, go } = await make(CLOSE + 36e5), a = await market.page('us:AAPL', '30m', undefined, 500); expect(a.candles).toHaveLength(500); expect(a.candles.at(-1)!.time).toBe(CLOSE - 30 * MIN); expect(web.series()).toBe(1);
  await market.page('us:AAPL', '30m', a.candles[0]!.time, 500); const h = await market.page('us:AAPL', '1h', undefined, 100); expect(h.candles.at(-1)!.time).toBe(CLOSE - 36e5); await market.page('us:AAPL', '4h', undefined, 200); await market.page('us:AAPL', '30m', undefined, 500); expect(web.series()).toBe(1);
  await market.page('us:AAPL', '1d', undefined, 400); await market.page('us:AAPL', '1w', undefined, 100); await market.page('us:AAPL', '1d', undefined, 1100); expect(web.series()).toBe(2);
  // 周末一直不用问，周三开盘以后才要新的
  go(TUE + DAY + 10 * 36e5); await market.page('us:AAPL', '30m', undefined, 500); expect(web.series()).toBe(2); go(OPEN + DAY + 40 * MIN); const n = await market.page('us:AAPL', '30m', undefined, 500); expect(web.series()).toBe(3); expect(n.candles.at(-1)!.time).toBe(OPEN + DAY + 30 * MIN); expect(new Set(n.candles.map(c => c.time)).size).toBe(500);
});
it('比 5000 根更早的接着问，到头就停', async () => {
  const { market, web } = await make(CLOSE + 36e5); const m = await market.page('us:AAPL', '1m', undefined, 1000); expect(m.candles.length).toBeGreaterThan(700); const first = m.candles[0]!.time, more = await market.page('us:AAPL', '1m', first, 1000); expect(more.candles.at(-1)!.time).toBeLessThan(first); expect(web.series()).toBe(1);
  expect(await market.page('us:AAPL', '1m', Date.UTC(2020, 0, 5), 1000)).toMatchObject({ candles: [], hasMore: false }); expect(web.series()).toBe(1);
});
it('拆股以后以前的价格对不上，重新取', async () => {
  let split = false; const { market, go } = await make(CLOSE + 36e5, { scale: () => split ? .1 : 1 }), was = (await market.page('us:AAPL', '1d', undefined, 100)).candles; split = true; go(CLOSE + DAY + 36e5); const now = (await market.page('us:AAPL', '1d', undefined, 100)).candles; expect(now.find(c => c.time === was[5]!.time)?.close ?? now[0]!.close).toBeLessThan(20); expect(now.every(c => c.close < 20)).toBe(true);
});
it('开盘时正在看的一分钟问一次，一次就够几个周期和报价用；休市时不问', async () => {
  const { s, market, web, go, now } = await make(OPEN + 60 * MIN), bars: Candle[] = [], days: Candle[] = [], quotes: Quote[] = []; market.subscribeCandle('us:AAPL', '5m', c => bars.push(c)); market.subscribeCandle('us:AAPL', '1d', c => days.push(c)); market.subscribeQuote('us:AAPL', q => quotes.push(q));
  const run = async (minutes: number) => { for (let n = 0; n < minutes * 6; n++) { go(now() + 10_000); await s.tick(); } }; await run(10); expect(web.asked.filter(u => u.pathname === '/quote')).toHaveLength(1); expect(web.series()).toBeGreaterThanOrEqual(8); expect(web.series()).toBeLessThanOrEqual(11);
  expect(bars.at(-1)!.time).toBeGreaterThanOrEqual(Math.floor((now() - 70_000) / 3e5) * 3e5); expect(bars.map(c => c.time)).toEqual([...bars.map(c => c.time)].sort((a, b) => a - b)); expect(days.at(-1)!.time).toBe(TUE); expect(quotes.at(-1)).toMatchObject({ prev: 100, high: 125 });
  go(CLOSE + 10 * MIN); await run(3); const done = web.asked.length; go(CLOSE + 5 * 36e5); await run(10); expect(web.asked.length).toBe(done);
});
it('自选里很多只、整天开着，也用不完当天的次数', async () => {
  const { s, twelve, web, go, now } = await make(OPEN - 30 * MIN), off = ['AAPL', 'AA', 'SPY', 'BRK.B', ...Array.from({ length: 26 }, (_, i) => `X${i}`)].map(c => s.subscribeQuote(c, () => {})); s.subscribeCandle('AAPL', '1m', () => {}); s.subscribeCandle('AA', '1m', () => {});
  while (now() < CLOSE + 36e5) { go(now() + 15_000); await s.tick(); } expect(web.asked.length).toBeLessThanOrEqual(650); expect(web.asked.length).toBeGreaterThan(400); expect(twelve.state().used).toBeLessThanOrEqual(650); off.forEach(f => f());
});
it('一分钟的次数用完时说清楚还要等多久；当天用完了也说', async () => {
  const { s, twelve, market, go, web } = await make(CLOSE + 36e5 + 5000), open = () => market.page('us:AAPL', '1d', undefined, 50); for (let n = 0; n < 8; n++) await s.deep(`S${n}`, '1d', [0, CLOSE + DAY]); await expect(open()).rejects.toThrow('填好的几家现在都用不了，55 秒后自动再试'); expect(twelve.state().stuck).toBe('minute');
  go(CLOSE + 36e5 + 65_000); web.answer = () => ({ code: 429, message: 'You have run out of API credits for the day.' }); await expect(open()).rejects.toThrow('今天都用满了'); web.answer = undefined; go(TUE + DAY + 1000); expect(twelve.state()).toMatchObject({ used: 0 }); expect((await open()).candles).toHaveLength(50);
});
it('后台的事剩得不多时就不做，留给打开图用', async () => {
  const { s, web } = await make(CLOSE + 36e5, { usage: { daily_usage: 600 } }); await expect(s.deep('AA', '1d', [0, CLOSE + DAY], { background: true })).rejects.toThrow('留给打开图用'); await expect(s.deep('AA', '1d', [0, CLOSE + DAY], { quiet: true })).rejects.toThrow('留给打开图用'); expect(web.asked).toHaveLength(0); await s.deep('AA', '1d', [0, CLOSE + DAY]); expect(web.asked).toHaveLength(1);
});
it('关掉再开，用过的次数、看过的和报价都还在', async () => {
  const { s, file, dir, now, web } = await make(CLOSE + 36e5); s.subscribeQuote('AAPL', () => {}); await s.tick(); await s.deep('AAPL', '1d', [0, CLOSE + DAY]); s.stop(); const kept = new Keys(file, { now, get: web.get }), again = new Stocks(kept, join(dir, 'cache')); expect(kept.meter('twelve').state()).toMatchObject({ on: true, used: 2 }); expect((await again.listInstruments()).map(i => i.id)).toEqual(['us:AAPL']); expect(await again.allQuotes()).toMatchObject([['AAPL', { last: 120, prev: 100 }]]);
});
it('有了正股，同名的合约照样在', async () => { const { market } = await make(CLOSE + 36e5); market.start(); const all = await market.instruments(); expect(all.some(i => i.id === 'us:AAPL')).toBe(true); expect(all.length).toBeGreaterThan(1); });
it('接口：状态里没有密钥，错的密钥说得出原因，找和选都行', async () => {
  const { s, keys, market, store } = await make(CLOSE + 36e5, {}, false), app = await buildApp(market, store, undefined, undefined, undefined, undefined, undefined, undefined, { stocks: s, keys }); ends.push(() => void app.close()); const ask = (method: 'GET' | 'PUT' | 'POST' | 'DELETE', url: string, payload?: object) => app.inject({ method, url, headers: { host: 'localhost' }, ...(payload && { payload }) });
  const on = (r: { json(): any }) => r.json().keys.find((k: { id: string }) => k.id === 'twelve').on; expect(on(await ask('GET', '/api/keys'))).toBe(false); expect((await ask('PUT', '/api/keys/twelve', { key: 'x'.repeat(20) })).statusCode).toBe(400); expect((await ask('PUT', '/api/keys/nope', { key: KEY })).statusCode).toBe(404); const ok = await ask('PUT', '/api/keys/twelve', { key: KEY }); expect(on(ok)).toBe(true); expect(ok.json().using).toBe('twelve'); expect((await ask('POST', '/api/keys-first', { id: 'fmp' })).json().first).toBe('fmp'); expect((await ask('POST', '/api/keys-first', { id: 'oanda' })).statusCode).toBe(400); expect((await ask('POST', '/api/keys-first', { id: '' })).json().first).toBeUndefined(); expect(ok.body).not.toContain(KEY);
  expect((await ask('GET', '/api/stocks/find?q=spy')).json()).toMatchObject([{ id: 'us:SPY' }]); expect((await ask('POST', '/api/stocks/pick', { code: 'SPY' })).json()).toMatchObject({ id: 'us:SPY' }); expect((await ask('POST', '/api/stocks/pick', { code: 'ZZZ' })).statusCode).toBe(404); expect((await ask('GET', '/api/candles?symbol=us:SPY&interval=1d&limit=10')).json().candles).toHaveLength(10);
  expect(on(await ask('DELETE', '/api/keys/twelve'))).toBe(false); expect((await ask('GET', '/api/instruments')).json().some((i: { id: string }) => i.id.startsWith('us:'))).toBe(false);
});
