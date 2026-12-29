import { afterEach, expect, it, vi } from 'vitest';
import type { Quote } from '@om/shared';
import { Binance } from '../src/providers/binance.ts';
import { Bitget } from '../src/providers/bitget.ts';
import { Hyperliquid } from '../src/providers/hyperliquid.ts';
import { Market } from '../src/market/market.ts';
import { Store } from '../src/db/store.ts';
import { Fake } from './fake.ts';

afterEach(() => vi.unstubAllGlobals());
const answer = (f: (url: string, body: any) => unknown) => vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => Response.json(f(url, init?.body && JSON.parse(init.body as string))));

it('三家的行情都读成一样的格式，没有价格和下架的不要', async () => {
  answer(() => [{ symbol: 'BTCUSDT', lastPrice: '110', openPrice: '100', quoteVolume: '5', highPrice: '120', lowPrice: '90' }, { symbol: 'OLD', lastPrice: '0' }]);
  expect(await new Binance().allQuotes()).toEqual([['BTCUSDT', { last: 110, prev: 100, turnover: 5, high: 120, low: 90 }]]);
  answer(() => ({ code: '00000', data: [{ symbol: 'NVDAUSDT', lastPr: '2', open24h: '1', quoteVolume: '3', high24h: '4', low24h: '1', markPrice: '2', indexPrice: '2', fundingRate: '0.1', holdingAmount: '7' }, { symbol: 'X', lastPr: '' }] }));
  expect(await new Bitget().allQuotes()).toEqual([['NVDAUSDT', { last: 2, prev: 1, turnover: 3, high: 4, low: 1, mark: 2, oracle: 2, funding: 0.1, openInterest: 7 }]]);
  const ctx = { markPx: '2', prevDayPx: '1', dayNtlVlm: '3', oraclePx: '2', funding: '0.1', openInterest: '7' };
  answer((_u, b) => b.dex === 'xyz' ? [{ universe: [{ name: 'xyz:GOLD' }] }, [ctx]] : b.dex ? null : [{ universe: [{ name: 'BTC' }, { name: 'DEAD', isDelisted: true }, { name: 'NONE' }] }, [ctx, ctx, { markPx: null }]]);
  expect((await new Hyperliquid().allQuotes()).map(([s]) => s)).toEqual(['BTC', 'xyz:GOLD']);
});
it('10 秒内用同一份，同时问只取一次；取不到时给上次的，并说明是哪家', async () => {
  let asked = 0, down = false; const quote: Quote = { last: 1, prev: 1, turnover: 1 };
  const fake = Object.assign(new Fake(), { allQuotes: async (): Promise<[string, Quote][]> => { asked++; if (down) throw new Error('断网'); return [['BTC', quote], ['NOPE', quote]]; } }), market = new Market(new Store(':memory:'), [fake]); vi.spyOn(console, 'warn').mockImplementation(() => {});
  market.start(); const [a, b] = await Promise.all([market.quotes(), market.quotes()]); expect(asked).toBe(1); expect(a.quotes).toEqual({ 'hl:BTC': quote }); expect(b.failed).toEqual([]);
  await market.quotes(); expect(asked).toBe(1); down = true; const late = await market.quotes(Date.now() + 11_000); expect(asked).toBe(2); expect(late.failed).toEqual(['hl']); expect(late.quotes).toEqual({ 'hl:BTC': quote }); market.stop();
});
