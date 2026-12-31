import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.ts';
import { Store } from '../src/db/store.ts';
import { Market } from '../src/market/market.ts';
import { pricePrecision } from '../src/providers/hyperliquid.ts';
import { Fake } from './fake.ts';

let app: FastifyInstance, market: Market, fake: Fake;
beforeEach(async () => { fake = new Fake(); fake.now = Date.now(); const store = new Store(':memory:'); store.setWatchlist({ id: 'main', name: '自选', items: ['hl:GONE'] }); market = new Market(store, [fake]); app = await buildApp(market, store); market.start(); await market.instruments(); });
afterEach(async () => { market.stop(); await app.close(); });
const headers = { host: '127.0.0.1:4310' };

describe('接口', () => {
  it('拒绝外部网站和伪造的主机名', async () => {
    expect((await app.inject({ url: '/api/watchlists', headers: { ...headers, origin: 'https://evil.example' } })).statusCode).toBe(403);
    expect((await app.inject({ url: '/api/watchlists', headers: { host: 'evil.example' } })).statusCode).toBe(403);
    expect((await app.inject({ url: '/api/watchlists', headers: { ...headers, origin: 'http://localhost:5173' } })).statusCode).toBe(200);
  });
  it('K 线参数检查', async () => {
    const get = (q: string) => app.inject({ url: `/api/candles?${q}`, headers });
    expect((await get('symbol=hl:NOPE&interval=1m')).statusCode).toBe(404);
    expect((await get('symbol=hl:BTC&interval=60m')).statusCode).toBe(400);
    expect((await get('symbol=hl:BTC&interval=1m&limit=abc')).statusCode).toBe(400);
    expect((await get('symbol=hl:BTC&interval=1m&limit=5')).json().candles).toHaveLength(5); expect((await get('symbol=hl:BTC&interval=7m&limit=5&quiet=1')).json().candles).toHaveLength(5);
    fake.fail = true; expect((await get('symbol=hl:ETH&interval=1m&limit=5')).statusCode).toBe(502);
  });
  it('比值：取 K 线、存画线、进自选和建提醒都和普通品种一样，没有盘口', async () => {
    const id = 'ratio:hl:BTC|hl:ETH', q = encodeURIComponent(id), get = (url: string) => app.inject({ url, headers });
    expect((await get(`/api/ratio?symbol=${q}`)).json()).toMatchObject({ id, code: 'BTC/ETH', kind: 'ratio', legs: [{ id: 'hl:BTC' }, { id: 'hl:ETH' }] });
    for (const bad of ['hl:BTC', 'ratio:hl:BTC|hl:NOPE', 'ratio:hl:BTC|hl:BTC']) expect((await get(`/api/ratio?symbol=${encodeURIComponent(bad)}`)).statusCode).toBe(404);
    for (const i of ['1m', '1h', '1w']) { const { candles } = (await get(`/api/candles?symbol=${q}&interval=${i}&limit=5`)).json(); expect(candles.length).toBeGreaterThan(3); expect(candles.every((c: { close: number; high: number; low: number }) => c.close === 1 && c.high >= 1 && c.low <= 1)).toBe(true); }
    expect((await get(`/api/candles?symbol=${encodeURIComponent('ratio:hl:BTC|hl:NOPE')}&interval=1m`)).statusCode).toBe(404);
    expect((await app.inject({ method: 'PUT', url: '/api/watchlists/main', headers, payload: { name: '自选', items: [id] } })).statusCode).toBe(200);
    expect((await app.inject({ method: 'PUT', url: `/api/drawings?symbol=${q}`, headers, payload: [] })).statusCode).toBe(200);
    expect(() => market.subscribeBook(id, 1, () => {})).toThrow('比值和价差没有这项数据');
  });
  it('自选：能保留已下架的，不能加不存在的或重复的', async () => {
    const put = (items: unknown) => app.inject({ method: 'PUT', url: '/api/watchlists/main', headers, payload: { name: '自选', items } });
    expect((await put(['hl:BTC', 'hl:GONE'])).statusCode).toBe(200);
    expect((await put(['hl:NOPE'])).statusCode).toBe(400);
    expect((await put(['#'])).statusCode).toBe(400);
    expect((await put(['#加密', 'hl:BTC', '#加密'])).statusCode).toBe(400);
    expect((await put(['#加密', 'hl:BTC', 'hl:GONE'])).statusCode).toBe(200);
    expect((await put(['hl:BTC', 'hl:GONE'])).statusCode).toBe(200);
    expect((await put(['hl:BTC', 'hl:BTC'])).statusCode).toBe(400);
    expect((await app.inject({ url: '/api/watchlists', headers })).json()).toEqual([{ id: 'main', name: '自选', items: ['hl:BTC', 'hl:GONE'] }]);
    expect((await put(null)).statusCode).toBe(400);
  });
  it('颜色标记：只存自选里的，移出自选就去掉', async () => {
    const put = (url: string, payload: unknown) => app.inject({ method: 'PUT', url, headers, payload: payload as object }), get = async () => (await app.inject({ url: '/api/flags', headers })).json(), list = (items: string[], id = 'main') => put(`/api/watchlists/${id}`, { name: id, items });
    await list(['#组', 'hl:BTC', 'hl:ETH']); expect(await get()).toEqual({});
    expect((await put('/api/flags', { 'hl:BTC': 'red', 'hl:ETH': 'blue', 'hl:NOPE': 'pink', '#组': 'red' })).json()).toEqual({ 'hl:BTC': 'red', 'hl:ETH': 'blue' });
    for (const bad of [[], { 'hl:BTC': 'url(x)' }, { 'hl:BTC': null }]) expect((await put('/api/flags', bad)).statusCode).toBe(400);
    await list(['hl:ETH']); await list(['hl:ETH', 'hl:BTC']); expect(await get()).toEqual({ 'hl:ETH': 'blue' });
    await put('/api/flags', {}); expect(await get()).toEqual({});
    // 另一张表里还有它，颜色就留着
    await list(['hl:BTC'], 'two'); await put('/api/flags', { 'hl:BTC': 'red', 'hl:ETH': 'blue' }); await list([]); expect(await get()).toEqual({ 'hl:BTC': 'red' });
    await app.inject({ method: 'DELETE', url: '/api/watchlists/two', headers }); expect(await get()).toEqual({});
  });
  it('备注：跟着自选走，空的和太长的拒绝', async () => {
    const put = (url: string, payload: unknown) => app.inject({ method: 'PUT', url, headers, payload: payload as object }), get = async () => (await app.inject({ url: '/api/notes', headers })).json(), list = (items: string[]) => put('/api/watchlists/main', { name: 'main', items });
    await list(['hl:BTC', 'hl:ETH']); expect((await put('/api/notes', { 'hl:BTC': '看 6 万', 'hl:NOPE': 'x' })).json()).toEqual({ 'hl:BTC': '看 6 万' });
    for (const bad of [[], { 'hl:BTC': '' }, { 'hl:BTC': 'x'.repeat(201) }, { 'hl:BTC': 1 }]) expect((await put('/api/notes', bad)).statusCode).toBe(400);
    await list(['hl:ETH']); expect(await get()).toEqual({});
  });
  it('多张自选表：新建、改名、删除，重名和超量的拒绝，最后一张删不掉', async () => {
    const put = async (id: string, name: unknown, items: unknown = []) => (await app.inject({ method: 'PUT', url: `/api/watchlists/${id}`, headers, payload: { name, items } as object })).statusCode;
    const del = async (id: string) => (await app.inject({ method: 'DELETE', url: `/api/watchlists/${id}`, headers })).statusCode, names = async () => (await app.inject({ url: '/api/watchlists', headers })).json().map((l: { name: string }) => l.name);
    expect(await put('b', '科技', ['hl:BTC', 'hl:GONE'])).toBe(200); expect(await put('c', '科技')).toBe(400); expect(await put('main', '科技')).toBe(400);
    for (const bad of ['', ' 空格', '字'.repeat(21), 5]) expect(await put('c', bad)).toBe(400);
    expect(await put('a.b', '名字')).toBe(400); expect(await put('main', '改了')).toBe(200); expect(await names()).toEqual(['改了', '科技']);
    expect(await put('b', '科技', Array.from({ length: 2001 }, (_, i) => `#${i}`))).toBe(400);
    for (let i = 2; i < 30; i++) expect(await put(`x${i}`, `表${i}`)).toBe(200); expect(await put('more', '再来')).toBe(400); expect(await put('b', '科技2')).toBe(200);
    for (const id of ['main', ...Array.from({ length: 28 }, (_, i) => `x${i + 2}`)]) expect(await del(id)).toBe(200); expect(await del('b')).toBe(400); expect(await names()).toEqual(['科技2']);
  });
  it('删掉一张表再撤销，里面已经下架的品种也能放回来', async () => {
    const put = async (items: string[]) => (await app.inject({ method: 'PUT', url: '/api/watchlists/b', headers, payload: { name: '科技', items } })).statusCode;
    expect(await put(['hl:BTC', 'hl:GONE'])).toBe(200); expect((await app.inject({ method: 'PUT', url: '/api/watchlists/main', headers, payload: { name: '自选', items: [] } })).statusCode).toBe(200);
    expect((await app.inject({ method: 'DELETE', url: '/api/watchlists/b', headers })).statusCode).toBe(200); expect(await put(['hl:NEVER'])).toBe(400); expect(await put(['hl:BTC', 'hl:GONE'])).toBe(200);
  });
  it('模板：两种分开算，重名、超量和格式不对的拒绝', async () => {
    const put = async (id: string, kind: unknown, name: unknown, body: unknown = { a: 1 }) => (await app.inject({ method: 'PUT', url: `/api/templates/${id}`, headers, payload: { id, kind, name, body } as object })).statusCode, all = async () => (await app.inject({ url: '/api/templates', headers })).json();
    expect(await all()).toEqual([]); expect(await put('a', 'look', '夜盘')).toBe(200); expect(await put('b', 'look', '夜盘')).toBe(400); expect(await put('b', 'indicators', '夜盘')).toBe(200);
    expect(await put('a', 'indicators', '别的')).toBe(400); expect(await put('a', 'look', '改名', { b: [2] })).toBe(200); expect(await all()).toEqual([{ id: 'a', kind: 'look', name: '改名', body: { b: [2] } }, { id: 'b', kind: 'indicators', name: '夜盘', body: { a: 1 } }]);
    for (const [kind, name, body] of [['x', '名'], ['look', ''], ['look', '字'.repeat(21)], ['look', '名', []], ['look', '名', null], ['look', '名', { a: 'x'.repeat(64_000) }]] as const) expect(await put('c', kind, name, body === undefined ? {} : body)).toBe(400);
    for (let i = 1; i < 50; i++) expect(await put(`t${i}`, 'look', `模板${i}`)).toBe(200); expect(await put('more', 'look', '再来')).toBe(400); expect(await put('c', 'indicators', '再来')).toBe(200); expect(await put('t1', 'look', '还能改')).toBe(200);
    for (const t of await all()) expect((await app.inject({ method: 'DELETE', url: `/api/templates/${t.id}`, headers })).statusCode).toBe(200); expect(await all()).toEqual([]);
  });
  it('脚本：保存、修改、删除，格式不对的拒绝', async () => {
    const one = { id: 'a-1', source: 'indicator("x")', on: true, hidden: false, inputs: { n: 5, b: true, s: 'x' } };
    const put = (payload: unknown, id = 'a-1') => app.inject({ method: 'PUT', url: `/api/scripts/${id}`, headers, payload: payload as object }), all = async () => (await app.inject({ url: '/api/scripts', headers })).json();
    expect(await all()).toEqual([]);
    expect((await put({ ...one, extra: 1 })).statusCode).toBe(200); expect((await put({ ...one, id: 'b' }, 'b')).statusCode).toBe(200);
    expect((await put({ ...one, on: false })).statusCode).toBe(200); expect(await all()).toEqual([{ ...one, on: false }, { ...one, id: 'b' }]);
    for (const bad of [[], { ...one, id: 'c' }, { ...one, source: 5 }, { ...one, source: 'x'.repeat(400_001) }, { ...one, on: 1 }, { ...one, inputs: [] }, { ...one, inputs: { a: {} } }]) expect((await put(bad)).statusCode).toBe(400);
    expect((await app.inject({ method: 'DELETE', url: '/api/scripts/a-1', headers })).statusCode).toBe(200); expect((await all()).map((s: { id: string }) => s.id)).toEqual(['b']);
    expect((await app.inject({ method: 'DELETE', url: '/api/scripts/b', headers: { ...headers, origin: 'https://evil.example' } })).statusCode).toBe(403);
  });
  it('画线：按品种保存，格式不对的拒绝', async () => {
    const line = { id: 'a1', tool: 'trend', points: [{ time: 1, value: 2 }, { time: 3, value: 4 }], color: null, width: 1, dash: false };
    const put = (payload: unknown, symbol = 'hl:BTC') => app.inject({ method: 'PUT', url: `/api/drawings?symbol=${symbol}`, headers, payload: payload as object });
    const get = async (symbol: string) => (await app.inject({ url: `/api/drawings?symbol=${symbol}`, headers })).json();
    expect((await put([line])).statusCode).toBe(200);
    expect(await get('hl:BTC')).toEqual([line]);
    expect(await get('hl:ETH')).toEqual([]);
    for (const bad of [{}, [{ ...line, tool: 'toString' }], [{ ...line, points: [] }], [{ ...line, color: 'red;' }], [{ ...line, width: 9 }], [line, line]]) expect((await put(bad)).statusCode).toBe(400);
    const text = { ...line, id: 't1', tool: 'text', points: [line.points[0]], text: '支撑\n关注' }, channel = { ...line, id: 'c1', tool: 'channel', points: [...line.points, { time: 1, value: 9 }] };
    for (const bad of [{ ...text, text: undefined }, { ...text, text: ' ' }, { ...text, text: 'a'.repeat(501) }, { ...line, text: '两\n行' }, { ...channel, text: '多余' }, { ...line, locked: false }, { ...channel, points: line.points }]) expect((await put([bad])).statusCode).toBe(400);
    expect((await put([text, { ...channel, locked: true }])).statusCode).toBe(200);
    expect(await get('hl:BTC')).toEqual([text, { ...channel, locked: true }]);
    expect((await put(Array.from({ length: 500 }, (_, i) => ({ ...text, id: `t${i}`, text: '字'.repeat(500) })))).statusCode).toBe(200);
    expect((await put([line])).statusCode).toBe(200);
    const stroke = (n: number, id = 's') => ({ ...line, id, tool: 'brush', points: Array.from({ length: n }, (_, i) => ({ time: 1798036200000 + i, value: 47106.63 })) });
    expect((await put([stroke(1)])).statusCode).toBe(400); expect((await put([stroke(301)])).statusCode).toBe(400);
    expect((await put(Array.from({ length: 500 }, (_, i) => stroke(300, `s${i}`)))).statusCode).toBe(200);
    expect((await put([line])).statusCode).toBe(200);
    const shape = (tool: string, n: number) => ({ ...stroke(n), tool });
    for (const [bad, n] of [['poly', 2], ['path', 1], ['path', 101], ['hs', 6], ['vline', 2]] as const) expect((await put([shape(bad, n)])).statusCode).toBe(400);
    for (const [good, n] of [['poly', 3], ['path', 2], ['path', 100], ['hs', 7], ['vline', 1]] as const) expect((await put([shape(good, n)])).statusCode).toBe(200);
    for (const tool of ['note', 'pin', 'table', 'comment', 'sign']) {
      expect((await put([{ ...text, tool }])).statusCode).toBe(200);
      expect((await put([{ ...text, tool, text: undefined }])).statusCode).toBe(400);
    }
    expect((await put([{ ...text, tool: 'flag' }])).statusCode).toBe(400);
    expect((await put([line])).statusCode).toBe(200);
    expect((await put([line], 'hl:NOPE')).statusCode).toBe(404);
    expect(await get('hl:BTC')).toEqual([line]);
    const patch = async (payload: unknown, symbol = 'hl:BTC') => app.inject({ method: 'PATCH', url: `/api/drawings?symbol=${symbol}`, headers, payload: payload as object }), far = { ...line, id: 'far' };
    expect((await patch({ put: [far], drop: [] })).json()).toEqual([line, far]); expect((await patch({ put: [], drop: ['a1'] })).json()).toEqual([far]); expect((await patch({ put: [{ ...far, width: 9 }], drop: [] })).statusCode).toBe(400); expect((await patch({ put: [far], drop: [] }, 'hl:NOPE')).statusCode).toBe(404); expect(await get('hl:BTC')).toEqual([far]);
    expect((await put([])).statusCode).toBe(200);
    expect(await get('hl:BTC')).toEqual([]);
  });
});
it('实时月线包含本月之前的日线', async () => {
  const got: { time: number; volume: number }[] = [], day = Math.floor(Date.now() / 864e5) * 864e5, d = new Date(day);
  const off = market.subscribeCandle('hl:BTC', '1M', c => got.push(c));
  fake.bars.get('1d')!({ ...Fake.bar(day), volume: 5 });
  await vi.waitFor(() => expect(got).toHaveLength(1));
  expect(got[0]!.time).toBe(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
  expect(got[0]!.volume).toBe(d.getUTCDate() - 1 + 5);
  off(); expect(fake.bars.size).toBe(0);
});
it('Hyperliquid 价格精度', () => { expect([pricePrecision(46998, 5), pricePrecision(138.77, 3), pricePrecision(0.012345, 0), pricePrecision(7358.2, 3)]).toEqual([0, 2, 6, 1]); });

it('accepts 2000 ordered public rows and rejects invalid links before fetching', async () => {
  const items = Array.from({length:2000}, (_, i) => i % 25 === 0 ? '#' + '组'.repeat(33) + i : 'tv-row:' + i + ':NSE:ABC');
  expect((await app.inject({method:'POST',url:'/api/import/tradingview',headers,payload:{url:'https://example.org'}})).statusCode).toBe(400);
  expect((await app.inject({method:'PUT',url:'/api/watchlists/shared',headers,payload:{name:'shared',items}})).statusCode).toBe(200);
  expect((await app.inject({url:'/api/watchlists',headers})).json()[1].items).toEqual(items);
});
it('一瞬间来很多个现价时，同一个品种只发最后一个；不看了就不再发', async () => {
  const push = new Map<string, (q: never) => void>(); market.subscribeQuote = ((id: string, f: (q: never) => void) => { push.set(id, f); return () => { push.delete(id); }; }) as never;
  await app.ready(); const got: [string, number][] = [], ws = await app.injectWS('/ws', { headers: { host: '127.0.0.1' } }, { onInit: w => { w.on('message', (d: Buffer) => { const m = JSON.parse(d.toString()); if (m.type === 'quote') got.push([m.symbol, m.quote.last]); }); } }), wait = (ms: number) => new Promise(r => setTimeout(r, ms));
  for (const symbol of ['a:1', 'a:2']) ws.send(JSON.stringify({ op: 'sub', channel: 'quote', symbol })); await wait(40);
  push.get('a:1')!({ last: 0 } as never); await wait(20); expect(got).toEqual([['a:1', 0]]); for (let i = 1; i <= 100; i++) { push.get('a:1')!({ last: i } as never); push.get('a:2')!({ last: -i } as never); } await wait(120); expect(got.slice(1)).toEqual([['a:1', 100], ['a:2', -100]]);
  push.get('a:2')!({ last: 7 } as never); push.get('a:2')!({ last: 8 } as never); ws.send(JSON.stringify({ op: 'unsub', channel: 'quote', symbol: 'a:2' })); await wait(120); expect(got.at(-1)![1]).not.toBe(9); expect(push.has('a:2')).toBe(false); ws.terminate();
});
