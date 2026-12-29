import { expect, it, vi } from 'vitest';
import type { Instrument } from '@om/shared';
import { Store } from '../src/db/store.ts';
import { Cboe } from '../src/providers/cboe.ts';
import { fed, Feeds, fedVix } from '../src/sync/feeds.ts';

const HOUR = 3_600_000, inst = (id: string, underlying: string, kind = 'stock-perp') => ({ id, underlying, code: underlying, kind }) as unknown as Instrument;
const ALL = new Map([inst('bitget:NVDAUSDT', 'NVDA'), inst('hl:xyz:NVDA', 'NVDA'), inst('bitget:AAPLUSDT', 'AAPL'), inst('hl:BTC', 'BTC', 'crypto-perp')].map(i => [i.id, i])), of = (id: string) => ALL.get(id);
function make(phone = true) {
  const store = new Store(':memory:'), s = { now: 1000 * HOUR, bad: '', extra: 1, left: 0 }, changed = vi.fn(), asked: string[] = []; store.saveSync({ fresh: false }); if (phone) store.putSyncRows([{ key: 'lay:phone|first', value: '{}', at: 1, dirty: false, wait: null }]);
  store.setWatchlist({ id: 'main', name: '自选', items: ['#股票', 'bitget:NVDAUSDT', 'hl:xyz:NVDA', 'bitget:AAPLUSDT', 'hl:BTC'] });
  const f = new Feeds(store, { instrument: of, changed, pause: 0, now: () => s.now, ask: async (_m, url, body) => {
    asked.push(url); if (s.bad && url.includes(s.bad)) throw new Error('502'); if (url.includes('candles')) return { candles: [{ time: 1, open: 1, high: 3, low: 0.5, close: 2, volume: 0 }, { time: 864e5, open: 2, high: 4, low: 1, close: 3, volume: 0 }] };
    if (url === '/api/earnings' || url === '/api/dividends') return { rows: Object.fromEntries((body as { symbols: string[] }).symbols.map(x => [x, { day: x }])), left: s.left }; return { url, n: s.extra };
  } }); return { store, f, s, changed, asked };
}
it('组里没有手机，或者没开同步时，什么都不取', async () => { const a = make(false); await a.f.tick(); expect(a.asked).toEqual([]); const b = make(); b.store.clearSync(); await b.f.tick(); expect(b.asked).toEqual([]); });
it('放进去的手机能按原来的网址拿到，同一家公司在别的交易所也能用', async () => {
  const { store, f, asked } = make(); await f.tick(); expect(asked.filter(u => u.includes('company'))).toHaveLength(2);
  const get = (m: string, u: string, b?: unknown) => fed(store, of, m, u, b === undefined ? undefined : JSON.stringify(b))?.body as Record<string, unknown> | undefined; expect(get('GET', '/api/ipos')).toEqual({ url: '/api/ipos', n: 1 }); expect(get('GET', '/api/yields?area=jp')!.url).toContain('jp'); expect(get('GET', '/api/yields')!.url).toContain('us'); expect(get('GET', '/api/yields?area=eu')).toBeUndefined(); expect(get('GET', '/api/yields?area=us&day=2020-01-01')).toBeUndefined(); expect(get('GET', '/api/econ')).toBeTruthy();
  expect(get('GET', '/api/company?symbol=hl:xyz:NVDA')).toEqual(get('GET', '/api/company?symbol=bitget:NVDAUSDT')); expect(get('GET', '/api/payouts?symbol=bitget:AAPLUSDT')).toBeTruthy(); expect(get('GET', '/api/company?symbol=hl:BTC')).toBeUndefined(); expect(get('GET', '/api/company?symbol=no')).toBeUndefined(); expect(get('DELETE', '/api/ipos')).toBeUndefined();
  expect(get('POST', '/api/earnings', { symbols: ['hl:xyz:NVDA', 'hl:BTC'] })).toEqual({ rows: { 'hl:xyz:NVDA': { day: 'bitget:NVDAUSDT' }, 'hl:BTC': null }, left: 0 }); expect(fed(store, of, 'POST', '/api/earnings', '{坏')).toBeUndefined();
  const vix = new Cboe('https://x', () => 2 * 864e5, () => fedVix(store)); expect(await vix.getCandles('VIX', '1d', [0, 1e12])).toHaveLength(2); expect((await vix.allQuotes())[0]![1]).toMatchObject({ last: 3, prev: 2 });
});
it('内容没变就不送；到时间才再取；取不到时手机上留着原来的', async () => {
  const { store, f, s, changed, asked } = make(); await f.tick(); /* 先送一批，公司资料再送一批 */ expect(changed).toHaveBeenCalledTimes(2); const n = asked.length; await f.tick(); expect(asked).toHaveLength(n);
  // 一天里每分钟看一次，内容一直没变，一次都不送
  for (let i = 0; i < 1440; i++) { s.now += 60_000; await f.tick(); } expect(changed).toHaveBeenCalledTimes(2); expect(asked.length).toBeLessThan(125);
  s.extra = 2; s.bad = 'ipos'; s.now += 13 * HOUR; await f.tick(); expect(changed).toHaveBeenCalledTimes(4); expect(fed(store, of, 'GET', '/api/ipos')!.body).toMatchObject({ n: 1 }); expect(fed(store, of, 'GET', '/api/econ')!.body).toMatchObject({ n: 2 });
  store.setWatchlist({ id: 'main', name: '自选', items: ['hl:BTC'] }); await f.tick(); expect(Object.keys(store.extras()).filter(k => /company|payouts/.test(k))).toEqual([]);
});
it('还没取齐的不送出去', async () => { const { store, f, s } = make(); s.left = 3; await f.tick(); expect(store.extras()['feed:earnings']).toBeUndefined(); s.left = 0; s.now += HOUR; await f.tick(); expect(store.extras()['feed:earnings']).toBeTruthy(); });
it('第一次没取齐，等一下再问就有了，不用等半小时', async () => { const { store, f, s, asked } = make(); s.left = 2; const t = setInterval(() => { if (asked.filter(u => u === '/api/dividends').length >= 2) s.left = 0; if (asked.filter(u => u === '/api/earnings').length >= 3) s.left = 0; }, 0); await f.tick(); clearInterval(t); expect(asked.filter(u => u === '/api/earnings').length).toBeLessThanOrEqual(6); expect(store.extras()['feed:dividends']).toBeTruthy(); });
it('经济日历后台还在取时，一分钟后再问，不用等半小时', async () => { let loading = true, n = 0, now = 1e12; const store = new Store(':memory:'); store.saveSync({ fresh: false }); store.setWatchlist({ id: 'main', name: '自选', items: ['hl:BTC'] }); const f = new Feeds(store, { instrument: of, changed: () => {}, pause: 0, phone: () => true, now: () => now, ask: async (_m, url) => { if (url === '/api/econ') { n++; return { loading, events: [] }; } if (url.includes('candles')) return { candles: [] }; return {}; } }); await f.tick(); await f.tick(); expect(n).toBe(1); now += 61_000; loading = false; await f.tick(); expect(n).toBe(2); expect(store.extras()['feed:econ']).toBeTruthy(); });
it('公司资料取得慢时，先取到的已经送到手机', async () => { let go = () => {}; const slow = new Promise<void>(r => { go = r; }), store = new Store(':memory:'); store.saveSync({ fresh: false }); store.setWatchlist({ id: 'main', name: '自选', items: ['bitget:NVDAUSDT'] }); let sent = 0; const f = new Feeds(store, { instrument: id => ({ id, kind: 'stock-perp', underlying: 'NVDA' }) as never, changed: () => { sent++; }, pause: 0, phone: () => true, ask: async (_m, url) => { if (url.startsWith('/api/company')) await slow; if (url.includes('candles')) return { candles: [] }; return url === '/api/earnings' || url === '/api/dividends' ? { rows: {}, left: 0 } : { events: [1] }; } }); const all = f.tick(); await new Promise(r => setTimeout(r, 30)); expect(store.extras()['feed:econ']).toBeTruthy(); expect(sent).toBe(1); go(); await all; expect(store.extras()['feed:company NVDA']).toBeTruthy(); expect(sent).toBe(2); });
