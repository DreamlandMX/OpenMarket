import { afterEach, expect, it, vi } from 'vitest';
import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer } from 'ws';
import type { Book, Candle, Instrument, Quote } from '@om/shared';
import { Store } from '../src/db/store.ts';
import { Market } from '../src/market/market.ts';
import { BinanceFutures } from '../src/providers/binancef.ts';
import { Bybit } from '../src/providers/bybit.ts';
import { Cboe, parseDaily } from '../src/providers/cboe.ts';
import { Gate } from '../src/providers/gate.ts';
import { Mexc } from '../src/providers/mexc.ts';
import type { MarketProvider } from '../src/providers/provider.ts';
import { Fake } from './fake.ts';

const MIN = 60_000, NOW = Date.UTC(2026, 11, 28, 12, 0, 30), open: (() => void)[] = [];
afterEach(() => { open.splice(0).forEach(f => f()); vi.restoreAllMocks(); });
/** 假接口：答案由 f 给，返回数字表示状态码 */
async function rest(f: (path: string, q: URLSearchParams) => unknown) {
  const server: Server = createServer((req, res) => { const u = new URL(req.url!, 'http://x'), a = f(u.pathname.slice(1), u.searchParams); if (typeof a === 'number') { res.statusCode = a; return res.end(); } res.end(typeof a === 'string' ? a : JSON.stringify(a)); }).listen(0, '127.0.0.1');
  await once(server, 'listening'); open.push(() => server.close()); return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
async function push(answer: (m: any, send: (x: unknown) => void, path: string) => void) {
  const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' }); await once(wss, 'listening'); open.push(() => { wss.clients.forEach(c => c.terminate()); wss.close(); });
  wss.on('connection', (c, req) => c.on('message', raw => { const m = JSON.parse(raw.toString()); answer(m, x => c.send(JSON.stringify(x)), req.url!); })); return `ws://127.0.0.1:${(wss.address() as AddressInfo).port}`;
}
const until = async (f: () => boolean) => { for (let i = 0; i < 200 && !f(); i++) await new Promise(r => setTimeout(r, 20)); expect(f()).toBe(true); };
const plain = (l: Instrument[]) => l.map(i => [i.id, i.code, i.name, i.kind, ...(i.abroad ? ['国外'] : [])]);

it('MEXC：只要股票、指数这些，代码换成大家熟悉的，数量按张换算', async () => {
  const row = (symbol: string, baseCoin: string, ...p: string[]) => ({ symbol, baseCoin, quoteCoin: 'USDT', state: 0, priceUnit: 0.01, priceScale: 2, contractSize: 0.01, conceptPlate: p.map(x => `mc-trade-zone-${x}`) }), T = 1798459200;
  const url = await rest((path, q) => ({ success: true, code: 0, data: path === 'detail' ? [row('FSTOCK_USDT', 'FSTOCK', 'tradfi', 'usstocks'), row('F_USDT', 'F', 'PerpDex'), row('US30_USDT', 'US30', 'tradfi', 'stockindex'), row('TESLA_USDT', 'TESLA', 'tradfi', 'usstocks'), row('HK0700', 'HK0700', 'tradfi', 'hkstocks'), row('NICKEL_USDT', 'NICKEL', 'tradfi', 'Commodities'), { ...row('OLD_USDT', 'OLD', 'tradfi'), state: 3 }]
    : path === 'ticker' ? [{ symbol: 'FSTOCK_USDT', lastPrice: 12, riseFallRate: 0.5, riseFallRatesOfTimezone: [0.2, 0.5, 0.5], amount24: 9, holdVol: 100, fairPrice: 12, indexPrice: 12, fundingRate: 0 }]
    : +q.get('end')! > T ? { time: [T, T + 60], open: [1, 2], high: [3, 3], low: [1, 1], close: [2, 2], vol: [100, 200] } : { time: [] } }));
  const m = new Mexc(url, 'ws://127.0.0.1:1', () => T * 1000 + 30_000);
  expect(plain(await m.listInstruments())).toEqual([['mexc:FSTOCK_USDT', 'F', '福特', 'stock-perp'], ['mexc:US30_USDT', 'US30', '道琼斯30', 'index-perp'], ['mexc:TESLA_USDT', 'TSLA', '特斯拉', 'stock-perp'], ['mexc:HK0700', 'TENCENT', '腾讯', 'stock-perp', '国外'], ['mexc:NICKEL_USDT', 'NICKEL', '镍', 'commodity-perp']]);
  expect(await m.getCandles('FSTOCK_USDT', '1m', [T * 1000 - 5000 * MIN, T * 1000 + 5 * MIN])).toEqual([{ time: T * 1000, open: 1, high: 3, low: 1, close: 2, volume: 1 }]);
  expect(await m.allQuotes()).toMatchObject([['FSTOCK_USDT', { last: 12, prev: 10, openInterest: 1 }]]);
});

it('Gate：用标记价，涨跌和 24 小时前的标记价比，没人看时不连接', async () => {
  const asked: string[] = [], c = (name: string, contract_type: string) => ({ name, contract_type, mark_price: '18', mark_price_round: '0.001', quanto_multiplier: '0.1', status: 'trading' });
  const url = await rest((path, q) => { if (path === 'contracts') return [c('VOLX_USDT', 'indices'), c('BTC_USDT', ''), c('USDC_USDT', 'forex')]; if (path === 'tickers') return [{ contract: 'VOLX_USDT', last: '19', mark_price: '18', index_price: '17.9', volume_24h_quote: '670', funding_rate: '0', total_size: '100' }]; asked.push(q.get('contract')!); return [{ t: +q.get('to')! - 60, o: '20', h: '21', l: '19', c: '20', v: 0 }]; });
  const ws = await push((m, send) => { if (m.channel === 'futures.candlesticks') send({ channel: m.channel, event: 'update', result: [{ t: 1798459200, o: '18', h: '19', l: '17', c: '18.5', v: 0, n: `${m.payload[0]}_${m.payload[1]}` }] }); }), g = new Gate(url, ws, () => NOW); open.push(() => g.stop());
  expect(await g.listInstruments()).toMatchObject([{ id: 'gate:VOLX_USDT', name: 'VIX期货', kind: 'index-perp', marked: true, pricePrecision: 3 }]);
  expect(await g.allQuotes()).toEqual([]); g.keep(['VOLX_USDT']); expect(await g.allQuotes()).toMatchObject([['VOLX_USDT', { last: 18, prev: NaN }]]); await new Promise(r => setTimeout(r, 100)); expect(await g.allQuotes()).toMatchObject([['VOLX_USDT', { last: 18, prev: 20 }]]);
  await g.getCandles('VOLX_USDT', '15m', [NOW - 100 * MIN, NOW]); expect(new Set(asked)).toEqual(new Set(['mark_VOLX_USDT'])); expect(g.earliest('1m', NOW)).toBe(NOW - 9990 * MIN);
  expect(g.idle).toBe(true); const got: Candle[] = []; g.subscribeCandle('VOLX_USDT', '15m', x => got.push(x)); expect(g.idle).toBe(false); await until(() => got.length > 0); expect(got[0]).toMatchObject({ close: 18.5, volume: 0 });
});

it('Bybit：行情先给完整的，后面只给变了的；盘口接着改', async () => {
  const s = (symbol: string, baseCoin: string, symbolType: string) => ({ symbol, baseCoin, symbolType, quoteCoin: 'USDT', status: 'Trading', contractType: 'LinearPerpetual', priceFilter: { tickSize: '0.10' }, lotSizeFilter: { qtyStep: '0.001' } });
  const url = await rest((_, q) => ({ retCode: 0, result: q.get('cursor') ? { list: [s('US30USDT', 'US30', 'stock')], nextPageCursor: '' } : { list: [s('BTCUSDT', 'BTC', ''), s('XAUUSDT', 'XAU', 'commodity')], nextPageCursor: 'x' } }));
  const ws = await push((m, send) => { if (m.op !== 'subscribe') return; for (const topic of m.args) { if (topic.startsWith('tickers')) { send({ topic, type: 'snapshot', data: { symbol: 'BTCUSDT', lastPrice: '100', prevPrice24h: '90', turnover24h: '5' } }); send({ topic, type: 'delta', data: { lastPrice: '101' } }); } else { send({ topic, type: 'snapshot', data: { b: [['99', '1'], ['98', '1']], a: [['100', '1']] } }); send({ topic, type: 'delta', data: { b: [['99', '0']], a: [['100', '3']] } }); } } });
  const b = new Bybit(url, ws); open.push(() => b.stop());
  expect(plain(await b.listInstruments())).toEqual([['bybit:BTCUSDT', 'BTC', '比特币', 'crypto-perp'], ['bybit:XAUUSDT', 'XAU', '黄金', 'commodity-perp'], ['bybit:US30USDT', 'US30', '道琼斯30', 'index-perp']]);
  const q: Quote[] = [], books: string[] = []; b.subscribeQuote('BTCUSDT', x => q.push(x)); open.push(b.subscribeBook('BTCUSDT', 1, (x: Book | null) => books.push(JSON.stringify([x?.bids, x?.asks])))); await until(() => q.length === 2 && books.length === 2);
  expect(q[1]).toMatchObject({ last: 101, prev: 90, turnover: 5 }); expect(books[1]).toBe('[[[98,1]],[[100,3]]]');
});

it('币安合约：盘口走 public，别的走 market；盘口断了一条就重新取', async () => {
  const x = (symbol: string, baseAsset: string, contractType: string, underlyingType: string) => ({ symbol, baseAsset, contractType, underlyingType, quoteAsset: 'USDT', status: 'TRADING', filters: [{ filterType: 'PRICE_FILTER', tickSize: '0.10' }, { filterType: 'LOT_SIZE', stepSize: '0.001' }] }), paths = new Set<string>(); let shots = 0;
  const url = await rest(path => path === 'exchangeInfo' ? { symbols: [x('BTCUSDT', 'BTC', 'PERPETUAL', 'COIN'), x('TSLAUSDT', 'TSLA', 'TRADIFI_PERPETUAL', 'EQUITY'), x('BTCUSDT_270326', 'BTC', 'CURRENT_QUARTER', 'COIN')] } : path === 'depth' ? (shots++, { lastUpdateId: 10, bids: [['99', '1']], asks: [['100', '1']] }) : path === 'ticker/24hr' ? { lastPrice: '1', openPrice: '1', quoteVolume: '1', highPrice: '1', lowPrice: '1' } : 404);
  const ws = await push((m, send, path) => { if (m.method !== 'SUBSCRIBE') return; for (const stream of m.params) { paths.add(`${path} ${stream}`); if (stream.includes('@depth')) setTimeout(() => { send({ stream, data: { U: 9, u: 12, pu: 8, b: [['99', '2']], a: [] } }); send({ stream, data: { U: 13, u: 14, pu: 12, b: [], a: [['100', '5']] } }); send({ stream, data: { U: 20, u: 21, pu: 19, b: [], a: [] } }); }, 300); } });
  const b = new BinanceFutures(url, ws); open.push(() => b.stop());
  expect(plain(await b.listInstruments())).toEqual([['binancef:BTCUSDT', 'BTC', '比特币', 'crypto-perp'], ['binancef:TSLAUSDT', 'TSLA', '特斯拉', 'stock-perp']]);
  const books: string[] = []; open.push(b.subscribeBook('BTCUSDT', 1, x => books.push(JSON.stringify(x && [x.bids, x.asks])))); open.push(b.subscribeQuote('BTCUSDT', () => {})); await until(() => books.includes('null'));
  expect(books).toEqual(['[[[99,1]],[[100,1]]]', '[[[99,2]],[[100,1]]]', '[[[99,2]],[[100,5]]]', 'null']); expect(shots).toBe(1);
  expect([...paths].sort()).toEqual(['/market/stream btcusdt@markPrice', '/market/stream btcusdt@ticker', '/public/stream btcusdt@depth@100ms']);
});

it('VIX：官方日线，盘中周期是空的，周线能合成', async () => {
  const csv = 'DATE,OPEN,HIGH,LOW,CLOSE\r\n12/22/2026,17.5,18.22,17.08,17.35\r\n12/23/2026,17.26,17.5,15.68,15.68\r\n12/24/2026,15.68,15.69,14.69,14.82\r\n坏的一行';
  expect(parseDaily(csv)).toHaveLength(3); const url = await rest(() => csv), store = new Store(':memory:'), m = new Market(store, [new Cboe(url, () => NOW)], () => NOW); open.push(() => { m.stop(); store.close(); }); m.start(); await m.instruments();
  expect((await m.page('cboe:VIX', '1d', undefined, 10)).candles.map(c => c.close)).toEqual([17.35, 15.68, 14.82]); expect(await m.page('cboe:VIX', '15m', undefined, 100)).toEqual({ candles: [], hasMore: false });
  expect((await m.page('cboe:VIX', '1w', undefined, 3)).candles).toMatchObject([{ open: 17.5, high: 18.22, low: 14.69, close: 14.82 }]); expect((await m.quotes()).quotes['cboe:VIX']).toMatchObject({ last: 14.82, prev: 15.68 }); expect(m.statuses()).toEqual([]);
});

const ins = (id: string, code: string, kind: Instrument['kind'] = 'stock-perp'): Instrument => ({ id, code, name: code, kind, underlying: code, priceTick: 1, pricePrecision: 0, volumePrecision: 0, session: '24x7' });
class Some extends Fake { list: Instrument[] | Error; asked = 0; constructor(id: string, list: Instrument[] | Error, more: Partial<MarketProvider> = {}) { super(); this.id = id; this.list = list; Object.assign(this, more); } override async listInstruments() { this.asked++; if (this.list instanceof Error) throw this.list; return this.list as never; } }
it('补缺的只补别家没有的；补过的一直留着；不开放的地区安静地没有', async () => {
  vi.spyOn(console, 'info').mockImplementation(() => {}); const store = new Store(':memory:'), kept: string[][] = []; open.push(() => store.close());
  const main = new Some('bitget', [ins('bitget:NVDA', 'NVDA'), ins('bitget:XAU', 'XAU', 'commodity-perp'), ins('bitget:F', 'F', 'crypto-perp')]), extra = { fills: () => true, late: true }, shut = new Some('bybit', new Error('api.bybit.com 返回 403'), { regional: true });
  const a = new Some('mexc', [ins('mexc:NVDA', 'NVDA'), ins('mexc:F', 'F'), ins('mexc:GOLD', 'GOLD', 'commodity-perp'), ins('mexc:US30', 'US30', 'index-perp')], { ...extra, keep: s => kept.push([...s]) }), b = new Some('gate', [ins('gate:US30', 'US30', 'index-perp'), ins('gate:VZ', 'VZ')], { ...extra, keep: () => {} });
  const m = new Market(store, [main, shut, a, b]); open.push(() => m.stop()); let told = 0; m.onInstruments(() => told++); m.start(); await until(() => m.has('gate:VZ'));
  const ids = async () => (await m.instruments()).map(i => i.id); expect(await ids()).toEqual(['bitget:NVDA', 'bitget:XAU', 'bitget:F', 'mexc:F', 'mexc:US30', 'gate:VZ']); expect(kept.at(-1)).toEqual(['F', 'US30']); expect(told).toBeGreaterThan(0); expect(shut.asked).toBe(1);
  // 重开以后主要那家也有了 VZ，自选里的 gate:VZ 还在
  const again = new Market(store, [new Some('bitget', [...main.list as Instrument[], ins('bitget:VZ', 'VZ')]), shut, a, b]); open.push(() => again.stop()); again.start(); await until(() => again.has('bitget:VZ')); await new Promise(r => setTimeout(r, 50)); expect(again.has('gate:VZ')).toBe(true); expect(again.has('mexc:NVDA')).toBe(false);
});
