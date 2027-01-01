import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import type { Candle, Quote } from '@om/shared';
import { Store } from '../src/db/store.ts';
import { Market } from '../src/market/market.ts';
import { Cme } from '../src/providers/cme.ts';
import { STOCK_FEEDS } from '../src/providers/feeds.ts';
import { Keys } from '../src/providers/keys.ts';
import { Oanda } from '../src/providers/oanda.ts';
import { Stocks } from '../src/providers/stocks.ts';
import { Fake } from './fake.ts';

const MIN = 60_000, HOUR = 36e5, DAY = 864e5, ends: (() => void)[] = [], KEY = 'abcd1234abcd1234abcd', SECRET = 'wxyz5678wxyz5678wxyz5678';
afterEach(() => { ends.splice(0).forEach(f => f()); vi.restoreAllMocks(); });
/** 2026-12-29 周二，纽约 9:30 是 14:30 UTC */
const TUE = Date.UTC(2026, 11, 29), OPEN = TUE + 14.5 * HOUR, CLOSE = TUE + 21 * HOUR, iso = (t: number) => new Date(t).toISOString();
/** 每家的价格不一样，拼在一起马上看得出来 */
const PRICE = { alpaca: 100, twelve: 200, massive: 300, fmp: 400, alpha: 500 };
type House = keyof typeof PRICE | 'oanda';
function fake(now: () => number) {
  const asked: { id: House; url: URL; head: Headers }[] = [], down = new Map<House, () => Response>();
  const days = (from: number, to: number) => { const out: number[] = []; for (let d = Math.floor(from / DAY) * DAY; d <= to; d += DAY) { const w = new Date(d).getUTCDay(); if (w && w !== 6 && d + 14.5 * HOUR <= now()) out.push(d); } return out; };
  const mins = (from: number, to: number, step: number) => days(from, to).flatMap(d => { const out: number[] = []; for (let t = d + 9 * HOUR; t < d + 24 * HOUR; t += step) if (t >= from && t <= to && t <= now()) out.push(t); return out; });
  const get = (async (input: string, init?: RequestInit) => {
    const url = new URL(input), [, id = '', ...rest] = url.pathname.split('/'), path = `/${rest.join('/')}`, q = url.searchParams, json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status }); if (url.host === 'api.twelvedata.com') return json({ data: path.endsWith('') && url.pathname === '/stocks' ? [{ symbol: 'AAPL', name: 'Apple Inc', exchange: 'NASDAQ', type: 'Common Stock' }] : [] });
    const h = id as House; asked.push({ id: h, url, head: new Headers(init?.headers) }); const bad = down.get(h); if (bad) return bad();
    const p = PRICE[h as keyof typeof PRICE];
    if (h === 'alpaca') {
      const bar = (t: number) => ({ t: iso(t), o: p, h: p + 1, l: p - 1, c: p, v: 10, vw: p }); if (path === '/v2/stocks/snapshots') return json(Object.fromEntries(q.get('symbols')!.split(',').map(s => [s, { latestTrade: { t: iso(now() - 1000), p: p + 5 } }])));
      const size = q.get('timeframe')!, from = Date.parse(q.get('start')!), to = Math.min(q.get('end') ? Date.parse(q.get('end')!) : now(), q.get('feed') === 'sip' ? now() - 15 * MIN : now()); let all = size === '1Day' ? days(from, to).map(t => t + 5 * HOUR) : mins(Math.max(from, to - 40 * DAY), to, size === '1Min' ? MIN : parseInt(size) * MIN); all = all.slice(-10000); if (q.get('sort') === 'desc') all.reverse(); return json({ bars: Object.fromEntries(q.get('symbols')!.split(',').map(s => [s, all.map(bar)])), next_page_token: null });
    }
    if (h === 'twelve') { if (path === '/api_usage') return json({ plan_limit: 8, plan_category: 'basic' }); if (path === '/quote') return json({ close: `${p}`, previous_close: '190', high: `${p}`, low: `${p}`, volume: '5' }); const daily = q.get('interval') === '1day', all = daily ? days(now() - 900 * DAY, now()) : mins(now() - 30 * DAY, now(), parseInt(q.get('interval')!) * MIN).filter(t => t % DAY >= 14.5 * HOUR && t % DAY < 21 * HOUR); return json({ values: all.slice(-+q.get('outputsize')!).map(t => ({ datetime: daily ? iso(t).slice(0, 10) : iso(t).slice(0, 19).replace('T', ' '), open: `${p}`, high: `${p}`, low: `${p}`, close: `${p}`, volume: '1' })) }); }
    if (h === 'massive') {
      if (path.startsWith('/futures/v1/contracts')) return json({ results: [['ESH7', '2027-03-19'], ['ESM7', '2027-06-18'], ['ESZ6', '2026-12-18'], ['ESH7-ESM7', '2027-03-19']].map(([ticker, last_trade_date]) => ({ ticker, last_trade_date, type: 'single' })) });
      if (path.startsWith('/futures/v1/aggs/')) { const d = q.get('resolution') === '1session'; return json({ results: (d ? days(now() - 700 * DAY, now() - DAY) : mins(now() - 9 * DAY, now() - 8 * HOUR, 30 * MIN)).map((t, i) => ({ ticker: 'ESH7', window_start: (d ? t - 2 * HOUR : t) * 1e6, ...(d && { session_end_date: iso(t).slice(0, 10) }), open: 6000, high: 6010, low: 5990, close: 6000 + i % 2, volume: 9 })) }); }
      if (path.startsWith('/v2/aggs/grouped')) return json({ results: [{ T: 'AAPL', t: 0, o: p, h: p, l: p, c: p, v: 3 }] }); const day = path.includes('/1/day/'); return json({ results: (day ? days(now() - 700 * DAY, now() - 5 * HOUR) : mins(now() - 20 * DAY, now() - 5 * HOUR, 30 * MIN)).reverse().map(t => ({ t, o: p, h: p, l: p, c: p, v: 3 })) });
    }
    if (h === 'fmp') return path === '/stable/quote' ? json([{ price: p, previousClose: p, dayHigh: p, dayLow: p, volume: 1 }]) : json(days(now() - 900 * DAY, now()).reverse().map(t => ({ date: iso(t).slice(0, 10), open: p, high: p, low: p, close: p, volume: 1 })));
    if (h === 'alpha') return json({ 'Time Series (Daily)': Object.fromEntries(days(now() - 140 * DAY, now()).map(t => [iso(t).slice(0, 10), { '1. open': `${p}`, '2. high': `${p}`, '3. low': `${p}`, '4. close': `${p}`, '5. volume': '1' }])) });
    if (path === '/v3/accounts') return json({ accounts: [{ id: '101-1' }] }); if (path.endsWith('/instruments')) return json({ instruments: [['EUR_USD', 'CURRENCY', 'EUR/USD', 5], ['XAU_USD', 'METAL', 'Gold', 3], ['SPX500_USD', 'CFD', 'US SPX 500', 1]].map(([name, type, displayName, displayPrecision]) => ({ name, type, displayName, displayPrecision })) });
    if (path.endsWith('/pricing')) return json({ prices: q.get('instruments')!.split(',').map(instrument => ({ instrument, bids: [{ price: '1.1' }], asks: [{ price: '1.2' }] })) });
    const step = q.get('granularity') === 'D' ? DAY : q.get('granularity') === 'M5' ? 5 * MIN : HOUR, to = q.get('to') ? +q.get('to')! * 1000 : now(), from = q.get('from') ? +q.get('from')! * 1000 : to - step * +q.get('count')!, out: object[] = []; for (let t = Math.ceil(from / step) * step; t <= to; t += step) out.push({ time: `${t / 1000}.000000000`, volume: 7, complete: true, mid: { o: '1', h: '1.3', l: '0.9', c: '1.05' } }); return json({ candles: out });
  }) as unknown as typeof fetch;
  return { asked, down, get, of: (id: House) => asked.filter(a => a.id === id) };
}
async function make(start: number, fill: House[]) {
  let t = start; const now = () => t, web = fake(now), dir = mkdtempSync(join(tmpdir(), 'om-keys-')), file = join(dir, 'stocks.json'), keys = new Keys(file, { now, get: web.get, base: 'http://x' }), s = new Stocks(keys, join(dir, 'cache')), cme = new Cme(keys, join(dir, 'cache')), oanda = new Oanda(keys), store = new Store(':memory:'), market = new Market(store, [new Fake(), s, cme, oanda], now);
  ends.push(() => { market.stop(); store.close(); rmSync(dir, { recursive: true, force: true }); }); for (const id of fill) expect(await keys.meter(id).fill(KEY, SECRET)).toBe(''); if (fill.length) await s.pick('AAPL'); for (const p of ['us', 'cme', 'oanda']) await market.relist(p); web.asked.length = 0;
  return { keys, s, cme, oanda, market, web, file, dir, now, go: (to: number) => { t = to; } };
}
const LIMIT = () => new Response('{}', { status: 429 }), DEAD = () => { throw new Error('offline'); }, NONE = () => new Response('{}', { status: 404 });
/** 一张图里只有一家的价格 */
const from = (bars: readonly Candle[]) => { const all = [...new Set(bars.map(c => Math.round(c.close / 100) * 100))]; expect(all).toHaveLength(1); return Object.entries(PRICE).find(([, p]) => p === all[0])?.[0]; };

it('前面的用满了换下一家，整张换；两分钟以后才换回来', async () => {
  const { market, web, go, now, s } = await make(CLOSE + 2 * HOUR, ['alpaca', 'twelve', 'fmp']), page = () => market.page('us:AAPL', '1d', undefined, 200);
  let p = await page(); expect(p.via).toBe('alpaca'); expect(from(p.candles)).toBe('alpaca'); web.down.set('alpaca', LIMIT); go(now() + 61 * MIN); const older = await market.page('us:AAPL', '5m', undefined, 100); expect(older.via).toBe('twelve'); expect(from(older.candles)).toBe('twelve');
  p = await page(); expect(p.via).toBe('twelve'); expect(from(p.candles)).toBe('twelve'); web.down.clear(); go(now() + MIN); expect((await page()).via).toBe('twelve'); go(now() + 1.5 * MIN); /* 还没试过，先不换 */ expect((await page()).via).toBe('twelve'); await s.tick(); await new Promise(r => setTimeout(r, 20)); p = await page(); expect(p.via).toBe('alpaca'); expect(from(p.candles)).toBe('alpaca'); expect(s.board().using).toBe('alpaca');
});
it('连不上、密钥失效、没有这个品种，都会换；没有的那家不再一直问', async () => {
  const { market, web, keys, go, now } = await make(CLOSE + 2 * HOUR, ['alpaca', 'twelve', 'fmp']); web.down.set('alpaca', DEAD); expect((await market.page('us:AAPL', '1d', undefined, 50)).via).toBe('twelve'); web.down.set('twelve', () => new Response('{"code":401}', { status: 401 })); go(now() + DAY); expect((await market.page('us:AAPL', '1d', undefined, 50)).via).toBe('fmp'); expect(keys.meter('twelve').state().stuck).toBe('key');
  web.down.clear(); web.down.set('twelve', () => new Response('{"code":401}', { status: 401 })); go(now() + DAY); web.down.set('alpaca', NONE); await keys.meter('alpaca').probe(); web.asked.length = 0; expect((await market.page('us:AAPL', '1d', undefined, 50)).via).toBe('fmp'); expect(web.of('alpaca').length).toBe(1); go(now() + 2 * HOUR); await market.page('us:AAPL', '1d', undefined, 50); expect(web.of('alpaca').length).toBe(1);
});
it('只有日线的几家，看短周期时跳过，说清楚', async () => {
  const { market } = await make(CLOSE + 2 * HOUR, ['fmp', 'alpha']); expect((await market.page('us:AAPL', '1w', undefined, 50)).via).toBe('fmp'); await expect(market.page('us:AAPL', '5m', undefined, 50)).rejects.toThrow('只有日线、周线和月线'); await expect(market.page('us:AAPL', '1h', undefined, 50)).rejects.toThrow('Alpha Vantage只有');
});
it('都用满了，图还在，写着什么时候恢复', async () => {
  const { market, web, go, now } = await make(CLOSE + 2 * HOUR, ['twelve', 'fmp']); await market.page('us:AAPL', '1d', undefined, 100); web.down.set('twelve', () => new Response('{"code":429,"message":"for the day"}')); web.down.set('fmp', LIMIT); go(now() + DAY); const p = await market.page('us:AAPL', '1d', undefined, 100); expect(p.candles).toHaveLength(100); expect(p.hasMore).toBe(false); expect(p.halted).toContain('今天都用满了'); expect(from(p.candles)).toBe('twelve');
});
it('自己选先用哪家；换密钥和删掉马上生效', async () => {
  const { keys, market, s, cme, web } = await make(CLOSE + 2 * HOUR, ['alpaca', 'massive', 'fmp']); keys.prefer('fmp'); expect((await market.page('us:AAPL', '1d', undefined, 50)).via).toBe('fmp'); expect((await market.page('us:AAPL', '30m', undefined, 50)).via).toBe('alpaca'); keys.drop('fmp'); expect(s.board()).toMatchObject({ using: 'alpaca' }); expect(s.board().first).toBeUndefined();
  web.down.set('massive', () => new Response('{}', { status: 401 })); await expect(market.page('cme:ES', '1d', undefined, 50)).rejects.toThrow('不认这个密钥'); web.down.clear(); expect(await keys.meter('massive').fill(`${KEY}2`)).toBe(''); expect(cme.via('ES')).toBeTruthy(); expect((await market.page('cme:ES', '1d', undefined, 50)).candles).toHaveLength(50);
});
it('开盘时换了一家：正在看的图收到通知，之后只来新那家的', async () => {
  const { market, s, web, go, now } = await make(OPEN + 2 * HOUR, ['alpaca', 'twelve']), bars: Candle[] = [], quotes: Quote[] = []; let told = 0; s.onResync(() => { told++; }); market.subscribeCandle('us:AAPL', '5m', c => bars.push(c)); market.subscribeQuote('us:AAPL', q => quotes.push(q));
  const run = async (minutes: number) => { for (let n = 0; n < minutes * 6; n++) { go(now() + 10_000); await s.tick(); await new Promise(r => setImmediate(r)); } }; await run(3); expect(from(bars)).toBe('alpaca'); expect(bars.at(-1)!.close).toBe(105); expect(quotes.at(-1)).toMatchObject({ via: 'alpaca', last: 105 }); expect(told).toBe(0);
  web.down.set('alpaca', LIMIT); bars.length = 0; await run(4); expect(told).toBe(1); const moved = bars.filter(c => c.close === 200); expect(moved.length).toBeGreaterThan(0); expect(from(bars.slice(bars.indexOf(moved[0]!)))).toBe('twelve'); expect(quotes.at(-1)).toMatchObject({ via: 'twelve' });
  /* 一直不好也不来回跳，隔得越来越久 */ const tries = web.of('alpaca').length; await run(20); expect(told).toBe(1); expect(web.of('alpaca').length - tries).toBeLessThanOrEqual(4); web.down.clear(); await run(31); expect(told).toBe(2); expect(bars.at(-1)!.close).toBe(105);
});
it('Alpaca 带着盘前盘后，只留盘中，和别家形状一样', async () => {
  const { market } = await make(CLOSE + 2 * HOUR, ['alpaca']), p = await market.page('us:AAPL', '30m', undefined, 300); expect(p.candles.every(c => c.time % DAY >= 14.5 * HOUR && c.time % DAY < 21 * HOUR)).toBe(true); expect(p.candles.at(-1)!.time).toBe(CLOSE - 30 * MIN); const d = await market.page('us:AAPL', '1d', undefined, 30); expect(d.candles.every(c => c.time % DAY === 0)).toBe(true);
});
it('密钥只在请求头和自己的文件里，状态里没有；0.2.7 的接着用', async () => {
  const { keys, s, market, web, file, dir, now } = await make(CLOSE + 2 * HOUR, ['alpaca', 'twelve', 'massive', 'oanda']); for (const id of ['alpaca', 'twelve', 'massive'] as const) { keys.prefer(id); await market.page('us:AAPL', '1d', undefined, 20); } expect(new Set(web.asked.map(a => a.id)).size).toBe(3);
  expect(web.asked.some(a => a.url.href.includes(KEY) || a.url.href.includes(SECRET))).toBe(false); expect(web.of('alpaca')[0]!.head.get('apca-api-key-id')).toBe(KEY); expect(JSON.stringify(s.board())).not.toMatch(new RegExp(`${KEY}|${SECRET}`)); expect(readFileSync(file, 'utf8')).toContain(SECRET);
  const old = join(dir, 'old.json'); writeFileSync(old, JSON.stringify({ key: KEY, minute: 8, daily: 800, used: { day: Math.floor(now() / DAY), n: 12 }, picked: [{ c: 'MSFT', n: '微软' }] })); const again = new Keys(old, { now, get: web.get }); expect(again.meter('twelve').state()).toMatchObject({ on: true, used: 12, daily: 800 }); expect(again.picked).toEqual([{ c: 'MSFT', n: '微软' }]);
});
it('只填了一家的，用满了下一分钟就再试，不多等', async () => { const { keys, web, market, go, now } = await make(CLOSE + 2 * HOUR, ['alpaca']); web.down.set('alpaca', LIMIT); await expect(market.page('us:AAPL', '1d', undefined, 9)).rejects.toThrow('60 秒后自动再试'); web.down.clear(); go(now() + MIN); expect(keys.meter('alpaca').free).toBe(true); });
it('FMP 不认请求头时改放网址；错的密钥不存', async () => {
  const { keys, web } = await make(CLOSE, []); web.down.set('fmp', () => web.asked.at(-1)!.url.searchParams.get('apikey') ? new Response('[{"price":1}]') : new Response('{}', { status: 401 })); expect(await keys.meter('fmp').fill(KEY)).toBe(''); web.down.set('alpha', () => new Response('{"Error Message":"the parameter apikey is invalid"}')); expect(await keys.meter('alpha').fill(KEY)).toContain('不认'); expect(keys.meter('alpha').on).toBe(false); expect(await keys.meter('alpaca').fill(KEY, '短')).toContain('Secret');
});
it('Alpha Vantage 说用满了，当成今天用满', async () => { const { keys, web } = await make(CLOSE, ['alpha']), m = keys.meter('alpha'); web.down.set('alpha', () => new Response('{"Information":"standard API rate limit is 25 requests per day"}')); await expect(STOCK_FEEDS.alpha!.page(m, 'AAPL', '1d', undefined, CLOSE)).rejects.toThrow('今天用满了'); expect(m.state()).toMatchObject({ stuck: 'day', used: 25 }); });

it('期货看的是主要的那张，快到期换下一张，各存各的；和股票分开算次数', async () => {
  const { market, cme, web, go, keys } = await make(CLOSE, ['massive']), i = market.instrument('cme:ES'); expect(i).toMatchObject({ code: 'ES', kind: 'future', cat: 'index', underlying: 'SP500' }); const d = await market.page('cme:ES', '1d', undefined, 100); expect(d.candles).toHaveLength(100); expect(d.candles.at(-1)!.time).toBe(TUE - DAY); expect(web.asked.at(-1)!.url.pathname).toContain('ESH7');
  const h = await market.page('cme:ES', '30m', undefined, 50); expect(h.candles.at(-1)!.time).toBeLessThanOrEqual(CLOSE - 8 * HOUR); expect(keys.meter('massive').room).toBe(5); expect((await cme.allQuotes())[0]).toMatchObject(['ES', { prev: 6000 }]);
  go(Date.UTC(2027, 2, 14)); await market.page('cme:ES', '1d', undefined, 50); expect(web.asked.at(-1)!.url.pathname).toContain('ESM7'); web.down.set('massive', () => new Response('{}', { status: 403 })); await expect(market.page('cme:ES', '1h', undefined, 50)).rejects.toThrow('Futures Basic');
});
it('OANDA：名字、分类和报价；没有密钥就没有品种', async () => {
  const { market, oanda, web, keys } = await make(CLOSE, ['oanda']); expect(market.instrument('oanda:EUR_USD')).toMatchObject({ code: 'EUR/USD', name: '欧元兑美元', kind: 'otc', cat: 'fx', underlying: 'EUR' }); expect(market.instrument('oanda:XAU_USD')).toMatchObject({ name: '黄金', cat: 'commodity', underlying: 'XAU' }); expect(market.instrument('oanda:SPX500_USD')).toMatchObject({ cat: 'index', underlying: 'SP500' });
  const d = await market.page('oanda:EUR_USD', '1d', undefined, 60); expect(d.candles).toHaveLength(60); expect(d.candles.every(c => c.time % DAY === 0)).toBe(true); const q: Quote[] = []; market.subscribeQuote('oanda:EUR_USD', x => q.push(x)); await oanda.tick(); expect(q.at(-1)).toMatchObject({ last: 1.15, prev: 1.05 }); expect(web.asked.every(a => !/order|trade|position/i.test(a.url.pathname))).toBe(true); keys.drop('oanda'); await market.relist('oanda'); expect(market.has('oanda:EUR_USD')).toBe(false);
});
