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
import { Coinbase } from '../src/providers/coinbase.ts';
import { CoinbaseFutures } from '../src/providers/coinbasef.ts';
import { Gate } from '../src/providers/gate.ts';
import { Mexc } from '../src/providers/mexc.ts';
import { Okx } from '../src/providers/okx.ts';
import { pagesOf } from '../src/providers/tradfi.ts';
import { tradeBar } from '../src/providers/tradebar.ts';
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
  wss.on('connection', (c, req) => c.on('message', raw => { if (raw.toString() === 'ping') return void c.send('pong'); const m = JSON.parse(raw.toString()); answer(m, x => c.send(JSON.stringify(x)), req.url!); })); return `ws://127.0.0.1:${(wss.address() as AddressInfo).port}`;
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
  const late: Quote[] = []; open.push(b.subscribeQuote('BTCUSDT', x => late.push(x))); await until(() => late.length > 0); expect(late[0]).toMatchObject({ last: 101, prev: 90 });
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

const okxRow = (instId: string, more: object = {}) => ({ instId, instFamily: instId.replace('-SWAP', ''), state: 'live', ctType: 'linear', settleCcy: 'USDT', instCategory: '1', ctVal: '0.01', ctMult: '1', tickSz: '0.1', lotSz: '0.01', ...more });
it('OKX：合约和现货分得清，股票代币不要，合约的数量按张换算', async () => {
  const asked: string[] = [], T = NOW - 30_000;
  const url = await rest((path, q) => {
    const data = path === 'public/instruments' ? q.get('instType') === 'SWAP' ? [okxRow('BTC-USDT-SWAP'), okxRow('BTC-USD-SWAP', { ctType: 'inverse', settleCcy: 'BTC' }), okxRow('US100-USDT-SWAP', { instCategory: '3', ctVal: '1' }), okxRow('XAU-USDT-SWAP', { instCategory: '4' }), okxRow('OLD-USDT-SWAP', { state: 'suspend' })]
        : [okxRow('BTC-EUR', { baseCcy: 'BTC', quoteCcy: 'EUR' }), okxRow('BTC-USDT', { baseCcy: 'BTC', quoteCcy: 'USDT' }), okxRow('XNFLX-USDT', { baseCcy: 'XNFLX', quoteCcy: 'USDT', instCategory: '3' })]
      : path === 'market/tickers' ? q.get('instType') === 'SWAP' ? [{ instId: 'BTC-USDT-SWAP', last: '100', open24h: '80', high24h: '110', low24h: '70', volCcy24h: '5', vol24h: '500' }] : [{ instId: 'BTC-USDT', last: '101', open24h: '80', high24h: '110', low24h: '70', volCcy24h: '900', vol24h: '9' }]
      : path === 'public/open-interest' ? [{ instId: 'BTC-USDT-SWAP', oi: '700', oiCcy: '7' }] : path === 'public/funding-rate' ? [{ instId: 'BTC-USDT-SWAP', fundingRate: '0.0001', fundingTime: `${T}`, nextFundingTime: `${T + 4 * 36e5}` }] : path === 'public/mark-price' ? 500
      : path === 'market/index-tickers' ? [{ instId: 'BTC-USDT', idxPx: '100.5' }] : path === 'market/trades' ? [{ tradeId: '2', px: '100', sz: '30', side: 'sell', ts: `${T + 1}` }, { tradeId: '1', px: '99', sz: '10', side: 'buy', ts: `${T}` }] : [];
    if (path.includes('candles')) { asked.push(`${path} ${q.get('bar')}`); const after = +q.get('after')!, n = +q.get('limit')!; return { code: '0', data: Array.from({ length: n }, (_, k) => Math.ceil(after / MIN) * MIN - (k + 1) * MIN).filter(t => t >= T - 1500 * MIN).map(t => [`${t}`, '1', '3', '1', '2', '50', '0.5', '1', '1']) }; }
    return typeof data === 'number' ? data : { code: '0', data };
  });
  const o = new Okx(url, 'ws://127.0.0.1:1', () => NOW); vi.spyOn(console, 'warn').mockImplementation(() => {});
  expect(plain(await o.listInstruments())).toEqual([['okx:BTC-USDT-SWAP', 'BTC', '比特币', 'crypto-perp'], ['okx:US100-USDT-SWAP', 'NDX100', '纳斯达克100', 'index-perp'], ['okx:XAU-USDT-SWAP', 'XAU', '黄金', 'commodity-perp'], ['okx:BTC-USDT', 'BTC/USDT', '比特币', 'crypto-spot'], ['okx:BTC-EUR', 'BTC/EUR', '比特币', 'crypto-spot']]);
  // 取到上市为止，最近的和更早的走不同的接口
  const bars = await o.getCandles('BTC-USDT-SWAP', '1m', [T - 3000 * MIN, NOW]); expect(bars).toHaveLength(1501); expect(bars.every((c, i) => !i || c.time - bars[i - 1]!.time === MIN)).toBe(true); expect(bars[0]!.volume).toBe(0.5); expect(new Set(asked)).toEqual(new Set(['market/candles 1m', 'market/history-candles 1m']));
  expect((await o.getCandles('BTC-USDT', '1m', [T - 5 * MIN, NOW]))[0]!.volume).toBe(50);
  expect(await o.recentTrades('BTC-USDT-SWAP')).toEqual([{ id: '1', time: T, price: 99, size: 0.1, buy: true }, { id: '2', time: T + 1, price: 100, size: 0.3, buy: false }]);
  // 标记价取不到，别的照样给
  expect(Object.fromEntries(await o.allQuotes())).toEqual({ 'BTC-USDT': { last: 101, prev: 80, turnover: 900, high: 110, low: 70 }, 'BTC-USDT-SWAP': { last: 100, prev: 80, turnover: 500, high: 110, low: 70, openInterest: 7, funding: 0.0001, fundingHours: 4, oracle: 100.5 } });
}, 15_000);

it('OKX：盘口编号接不上就重新要一份，K 线和价格走不同的连接', async () => {
  const seen: string[] = []; let n = 0;
  const url = await rest((_p, q) => ({ code: '0', data: q.get('instType') === 'SWAP' ? [okxRow('BTC-USDT-SWAP')] : [] })), ws = await push((m, send, path) => {
    for (const arg of m.args) { seen.push(`${path} ${m.op} ${arg.channel}`); if (m.op !== 'subscribe') continue;
      if (arg.channel === 'books') { n++; send({ arg, action: 'snapshot', data: [{ bids: [['99', '100', '0', '1']], asks: [['101', '200', '0', '1']], seqId: 10, prevSeqId: -1 }] }); send({ arg, action: 'update', data: [{ bids: [['99', '0', '0', '0'], ['98', '300', '0', '1']], asks: [], seqId: 12, prevSeqId: n === 1 ? 11 : 10 }] }); }
      if (arg.channel === 'candle1Dutc') send({ arg, data: [['1798416000000', '1', '3', '1', '2', '50', '0.5', '1', '0']] }); }
  });
  const o = new Okx(url, ws); open.push(() => o.stop()); const books: (Book | null)[] = [], bars: Candle[] = []; expect(o.idle).toBe(true);
  open.push(o.subscribeBook('BTC-USDT-SWAP', 1, b => books.push(b && { bids: [...b.bids], asks: [...b.asks] })), o.subscribeCandle('BTC-USDT-SWAP', '1d', c => bars.push(c)));
  await until(() => books.at(-1)?.bids[0]?.[0] === 98 && bars.length > 0); expect(books).toContain(null); expect(books.at(-1)).toEqual({ bids: [[98, 3]], asks: [[101, 2]] }); expect(n).toBe(2);
  expect(bars[0]).toMatchObject({ time: 1798416000000, volume: 0.5 }); expect(seen).toContain('/business subscribe candle1Dutc'); expect(seen).toContain('/public subscribe books'); expect(o.idle).toBe(false);
});

it('Coinbase 现货：主动买卖要反过来，没有成交的一页不算到头，K 线用成交拼', async () => {
  const pages: string[] = [], T = Math.floor(Date.now() / MIN) * MIN, iso = (t: number) => new Date(t).toISOString();
  const url = await rest((path, q) => path === 'products' ? [{ id: 'BTC-USD', base_currency: 'BTC', quote_currency: 'USD', quote_increment: '0.01', base_increment: '0.00000001', status: 'online' }, { id: 'OLD-USD', status: 'delisted' }, { id: 'OFF-USD', status: 'online', trading_disabled: true }]
    : path === 'products/stats' ? { 'BTC-USD': { stats_24hour: { open: '80', high: '110', low: '70', last: '100', volume: '5' } }, 'OLD-USD': { stats_24hour: {} } }
    : path.endsWith('/trades') ? [{ trade_id: 9, side: 'sell', size: '2', price: '100', time: iso(T) }, { trade_id: 8, side: 'buy', size: '1', price: '99', time: iso(T - 1) }]
    : (pages.push(q.get('start')!), +q.get('end')! * 1000 >= T ? [[T / 1000, 90, 100, 95, 98, 7]] : +q.get('start')! * 1000 <= T - 900 * MIN && +q.get('end')! * 1000 >= T - 900 * MIN ? [[T / 1000 - 54_000, 1, 1, 1, 1, 1]] : []));
  const ws = await push((m, send) => { for (const { name, product_ids } of m.channels) if (m.type === 'subscribe') { const product_id = product_ids[0];
    if (name === 'matches') { send({ type: 'last_match', trade_id: 9, side: 'sell', size: '2', price: '97', time: iso(T + 1), product_id }); setTimeout(() => send({ type: 'match', trade_id: 10, side: 'buy', size: '3', price: '101', time: iso(T + 2), product_id }), 700); setTimeout(() => send({ type: 'match', trade_id: 11, side: 'sell', size: '4', price: '102', time: iso(T + MIN), product_id }), 900); }
    if (name === 'level2_batch') { send({ type: 'snapshot', product_id, bids: [['99', '1']], asks: [['101', '2']] }); send({ type: 'l2update', product_id, changes: [['buy', '99', '0'], ['buy', '98', '5'], ['sell', '100', '6']] }); } } });
  const c = new Coinbase(url, ws); open.push(() => c.stop());
  expect(plain(await c.listInstruments())).toEqual([['coinbase:BTC-USD', 'BTC/USD', '比特币', 'crypto-spot']]); expect(await c.allQuotes()).toEqual([['BTC-USD', { last: 100, prev: 80, turnover: 500, high: 110, low: 70 }]]);
  expect((await c.getCandles('BTC-USD', '1m', [T - 1200 * MIN, Date.now()])).map(x => (x.time - T) / MIN)).toEqual([-900, 0]); expect(pages.length).toBeGreaterThanOrEqual(4);
  expect((await c.recentTrades('BTC-USD')).map(t => [t.id, t.buy])).toEqual([['8', false], ['9', true]]);
  const bars: Candle[] = []; let book: Book | null = null; open.push(c.subscribeCandle('BTC-USD', '1m', x => bars.push(x)), c.subscribeBook('BTC-USD', 1, b => { book = b && { bids: [...b.bids], asks: [...b.asks] }; }));
  await until(() => bars.at(-1)?.time === T + MIN && book?.asks[0]?.[0] === 100); expect(book!.bids).toEqual([[98, 5]]);
  // 取来的那根里已经有的成交不再加一遍；换下一根之前，先把上一根最后的样子给出来
  expect(bars.filter(b => b.time === T).at(-1)).toEqual({ time: T, open: 95, high: 101, low: 90, close: 101, volume: 10 }); expect(bars.at(-1)).toEqual({ time: T + MIN, open: 102, high: 102, low: 102, close: 102, volume: 4 });
});

it('Coinbase 合约：真会到期的不要，按张换算，一条推送里可以有几个品种', async () => {
  const row = (product_id: string, root: string, type: string, funding: string, size: string, more: object = {}) => ({ product_id, price: '110', price_percentage_change_24h: '10', volume_24h: '200', high_24h: '120', low_24h: '90', price_increment: '0.5', new_at: '2026-12-13T14:00:00Z', future_product_details: { contract_root_unit: root, contract_size: size, funding_rate: funding, index_price: '109', open_interest: '300', futures_asset_type: `FUTURES_ASSET_TYPE_${type}`, display_name: 'China 指数' }, ...more });
  const url = await rest(path => path === 'products' ? { products: [row('BIP', 'BTC', 'CRYPTO', '0.00001', '0.01'), row('BIT-JAN', 'BTC', 'CRYPTO', '', '0.01'), row('NVDA', 'CDENVDA', 'STOCKS', '0', '0.01'), row('BRKB', 'CDEBRK.B', 'STOCKS', '0', '0.01'), row('SHP', 'SHIB', 'CRYPTO', '0', '10000'), row('CHN', 'CDECHN', 'INDICES', '0', '1'), row('OFF', 'CDEOFF', 'STOCKS', '0', '1', { is_disabled: true })] } : { trades: [{ trade_id: '1', price: '110', size: '5', time: '2026-12-28T00:00:00Z', side: 'SELL' }] });
  const ws = await push((m, send) => { if (m.type === 'subscribe' && m.channel === 'ticker') send({ channel: 'ticker', events: [{ type: 'update', tickers: m.product_ids.map((product_id: string) => ({ product_id, price: product_id === 'BIP' ? '220' : '55', price_percent_chg_24_h: '10', volume_24_h: '100', high_24_h: '1', low_24_h: '1' })) }] }); if (m.type === 'subscribe' && m.channel === 'level2') send({ channel: 'l2_data', events: [{ type: 'snapshot', product_id: 'BIP', updates: [{ side: 'bid', price_level: '109', new_quantity: '100' }, { side: 'offer', price_level: '111', new_quantity: '50' }] }] }); });
  const c = new CoinbaseFutures(url, ws); open.push(() => c.stop());
  expect(plain(await c.listInstruments())).toEqual([['coinbasef:BIP', 'BTC', '比特币', 'crypto-perp'], ['coinbasef:NVDA', 'NVDA', '英伟达', 'stock-perp'], ['coinbasef:BRKB', 'BRKB', '伯克希尔', 'stock-perp'], ['coinbasef:SHP', 'kSHIB', '柴犬币', 'crypto-perp'], ['coinbasef:CHN', 'CHN', 'China 指数', 'index-perp']]);
  expect((await c.allQuotes())[0]).toEqual(['BIP', { last: 110, prev: 100, turnover: 220, high: 120, low: 90, funding: 0.00001, fundingHours: 1, oracle: 109, openInterest: 3 }]); expect(await c.recentTrades('BIP')).toMatchObject([{ size: 0.05, buy: true }]);
  const got: Record<string, Quote> = {}; let book: Book | null = null; open.push(c.subscribeQuote('BIP', q => { got.BIP = q; }), c.subscribeQuote('NVDA', q => { got.NVDA = q; }), c.subscribeBook('BIP', 1, b => { book = b && { bids: [...b.bids], asks: [...b.asks] }; }));
  await until(() => got.BIP?.last === 220 && got.NVDA?.last === 55 && !!book); expect(got.BIP).toMatchObject({ prev: 200, funding: 0.00001 }); expect(book).toEqual({ bids: [[109, 1]], asks: [[111, 0.5]] });
});

it('用成交拼 K 线：取现成的失败会再试，停了以后不再给', async () => {
  vi.useFakeTimers(); vi.spyOn(console, 'warn').mockImplementation(() => {}); try {
    const T = Math.floor(Date.now() / MIN) * MIN, got: Candle[] = []; let send!: (t: any[]) => void, tries = 0;
    const b = tradeBar('1m', { trades: f => { send = f; return () => {}; }, seed: async () => { if (!tries++) throw new Error('断了'); return { time: T, open: 1, high: 1, low: 1, close: 1, volume: 1 }; } }, c => got.push(c)), t = (price: number, time = T) => [{ id: '1', time, price, size: 1, buy: true }];
    send(t(5)); await vi.advanceTimersByTimeAsync(1000); expect(got).toEqual([]); await vi.advanceTimersByTimeAsync(3000); expect(tries).toBe(2); expect(got.at(-1)).toMatchObject({ high: 5, volume: 1 });
    // 迟到的旧成交不管
    send(t(9, T - 1)); send(t(3)); await vi.advanceTimersByTimeAsync(300); expect(got.at(-1)).toMatchObject({ high: 5, close: 3, volume: 2 }); const n = got.length; send(t(7)); b.stop(); await vi.advanceTimersByTimeAsync(1000); expect(got).toHaveLength(n);
  } finally { vi.useRealTimers(); }
});

it('Coinbase 按页取：开始时间不会在将来，页和页不重也不漏', async () => {
  const D = 864e5, day = Math.floor(NOW / D) * D, check = (from: number, to: number, ms: number) => { const p = pagesOf(from, to, ms, 300, NOW); for (const [n, [a, b]] of p.entries()) { expect(a).toBeLessThanOrEqual(NOW); expect((b - a) / ms).toBeLessThan(300); if (n) expect(a).toBe(p[n - 1]![1] + ms); } return p; };
  expect(check(day - 299 * D, day + 2 * D, D)).toEqual([[day - 299 * D, day]]); expect(check(day - 300 * D, day + 2 * D, D)).toHaveLength(2); expect(check(day - 1000 * D + 5, day - 10 * D, D).at(-1)![1]).toBe(day - 11 * D); expect(check(NOW + 1, NOW + D, D)).toEqual([]);
  for (let n = 290; n < 310; n++) check(NOW - n * MIN, NOW + 2 * MIN, MIN);
  const bad = vi.fn(), url = await rest((path, q) => { if (path === 'products') return { products: [{ product_id: 'B', future_product_details: { funding_rate: '0', contract_size: '1' } }] }; const s = +q.get('start')! * 1000; if (s > NOW) { bad(); return 400; } return path.startsWith('products/A') ? [] : { candles: [] }; });
  await new Coinbase(url, '', () => NOW).getCandles('A', '1d', [day - 299 * D, day + 2 * D]); await new CoinbaseFutures(url, '', () => NOW).getCandles('B', '1d', [day - 299 * D, day + 2 * D]); expect(bad).not.toHaveBeenCalled();
});
