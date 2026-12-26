import { afterEach, describe, expect, it, vi } from 'vitest';
import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, type WebSocket } from 'ws';
import type { Book, DepthView, Trade } from '@om/shared';
import { Depth, type BookEvent, type TradeEvent } from '../src/market/depth.ts';
import { Binance } from '../src/providers/binance.ts';
import { Bitget } from '../src/providers/bitget.ts';
import { depthStep, Hyperliquid, mergeParams } from '../src/providers/hyperliquid.ts';
import { Fake } from './fake.ts';

const off: (() => void)[] = [];
afterEach(() => { off.splice(0).reverse().forEach(f => f()); vi.useRealTimers(); });
const copy = (b: Book | null) => b && { bids: [...b.bids], asks: [...b.asks] };
async function exchange(answer: () => unknown = () => ({})) {
  const got: any[] = [], socks: WebSocket[] = [], http: Server = createServer((_q, r) => { r.end(JSON.stringify(answer())); }).listen(0, '127.0.0.1');
  await once(http, 'listening'); const wss = new WebSocketServer({ server: http });
  wss.on('connection', s => { socks.push(s); s.on('message', m => { const t = m.toString(); if (t !== 'ping') got.push(JSON.parse(t)); }); });
  off.push(() => { wss.clients.forEach(c => c.terminate()); wss.close(); http.close(); });
  const at = `127.0.0.1:${(http.address() as AddressInfo).port}`;
  return { got, socks, http: `http://${at}`, ws: `ws://${at}`, send: (m: unknown) => socks.at(-1)!.send(JSON.stringify(m)) };
}

describe('Bitget 盘口', () => {
  it('漏了一条就标成同步中，重新订阅后恢复', async () => {
    const x = await exchange(), p = new Bitget(x.http, x.ws), seen: (Book | null)[] = [];
    off.push(p.subscribeBook('NVDAUSDT', 1, b => seen.push(copy(b))), () => p.stop()); p.start();
    await vi.waitFor(() => expect(x.got).toHaveLength(1));
    const push = (action: string, seq: number, pseq: number, bids: string[][], asks: string[][]) => x.send({ action, arg: { channel: 'books', instId: 'NVDAUSDT' }, data: [{ seq, pseq, bids, asks }] });
    push('snapshot', 5, 0, [['10', '1'], ['9', '2']], [['11', '1']]); push('update', 7, 5, [['10', '0'], ['9.5', '3']], [['11', '4']]);
    await vi.waitFor(() => expect(seen).toHaveLength(2)); expect(seen[1]).toEqual({ bids: [[9.5, 3], [9, 2]], asks: [[11, 4]] });
    push('update', 12, 9, [['8', '1']], []); push('update', 13, 12, [['7', '1']], []);
    await vi.waitFor(() => expect(x.got.map(m => m.op)).toEqual(['subscribe', 'unsubscribe', 'subscribe'])); expect(seen.slice(2)).toEqual([null]);
    push('snapshot', 20, 0, [['10', '1']], [['11', '1']]); await vi.waitFor(() => expect(seen.at(-1)).toEqual({ bids: [[10, 1]], asks: [[11, 1]] }));
  });
});
describe('Binance 盘口', () => {
  it('快照和增量接得上，漏了就重新取', async () => {
    let id = 100; const x = await exchange(() => ({ lastUpdateId: id, bids: [['10', '1']], asks: [['11', '1']] })), p = new Binance(x.http, x.ws), seen: (Book | null)[] = [];
    off.push(p.subscribeBook('BTCUSDT', 1, b => seen.push(copy(b))), () => p.stop()); p.start();
    await vi.waitFor(() => { expect(seen).toHaveLength(1); expect(x.got).toHaveLength(1); });
    const push = (U: number, u: number, b: string[][], a: string[][] = []) => x.send({ stream: 'btcusdt@depth@100ms', data: { U, u, b, a } });
    push(90, 99, [['5', '5']]); push(98, 102, [['10', '2']]); push(103, 104, [['9', '1']]);
    await vi.waitFor(() => expect(seen.at(-1)).toEqual({ bids: [[10, 2], [9, 1]], asks: [[11, 1]] }));
    id = 300; push(110, 111, [['1', '1']]); await vi.waitFor(() => expect(seen.at(-1)).toBe(null));
    await vi.waitFor(() => expect(seen.at(-1)).toEqual({ bids: [[10, 1]], asks: [[11, 1]] }), 4000);
  });
});
describe('Hyperliquid 盘口', () => {
  it('合并参数', () => { expect([1, 2, 5, 10, 100].map(s => mergeParams(47110, s))).toEqual([{}, { nSigFigs: 5, mantissa: 2 }, { nSigFigs: 5, mantissa: 5 }, { nSigFigs: 4 }, { nSigFigs: 3 }]); expect(mergeParams(141, 0.05)).toEqual({ nSigFigs: 5, mantissa: 5 }); expect(mergeParams(0, 5)).toEqual({}); });
  it('快的 5 档接上慢的 20 档', async () => {
    const x = await exchange(), p = new Hyperliquid(x.http, x.ws), seen: (Book | null)[] = [], lv = (...n: number[]) => n.map(px => ({ px: String(px), sz: '1' }));
    off.push(p.subscribeBook('BTC', 1, b => seen.push(b))); await vi.waitFor(() => expect(x.got.filter(m => m.subscription)).toHaveLength(2), 2000);
    x.send({ channel: 'l2Book', data: { coin: 'BTC', time: 1, levels: [lv(10, 9, 8), lv(11, 12, 13)] } }); x.send({ channel: 'l2Book', data: { coin: 'BTC', time: 2, fast: true, levels: [lv(10, 9.5), lv(11, 12)] } });
    await vi.waitFor(() => expect(seen).toHaveLength(2)); expect(seen[0]).toMatchObject({ near: 0 }); expect(seen[1]).toMatchObject({ near: 2, bids: [[10, 1], [9.5, 1], [9, 1], [8, 1]], asks: [[11, 1], [12, 1], [13, 1]] });
  });
});
describe('分发', () => {
  it('两个页面合并价格不同，只向交易所要一份；都关掉后才停', async () => {
    vi.useFakeTimers(); const p = new Fake(), d = new Depth(), a: BookEvent[] = [], b: BookEvent[] = [];
    const offA = d.book(p, 'BTC', 1, e => a.push(e)); p.books[0]!.on({ bids: [[10, 1], [9, 1], [8, 1]], asks: [[11, 1]] });
    const offB = d.book(p, 'BTC', 2, e => b.push(e)); expect(p.books).toHaveLength(1); expect(a[0]!.bids).toHaveLength(3); expect(b[0]!.bids).toEqual([[10, 1], [8, 2]]); expect(b[0]!.spread).toBe(1);
    p.books[0]!.on(null); expect(a.at(-1)).toBe(null); offA(); offB(); vi.advanceTimersByTime(4000); const offC = d.book(p, 'BTC', 1, () => {}); vi.advanceTimersByTime(9000); expect(p.books).toHaveLength(1);
    offC(); vi.advanceTimersByTime(6000); expect(p.books).toHaveLength(0);
  });
  it('深度图和盘口共用一份数据，限速，断开时马上清空', () => {
    vi.useFakeTimers(); const p = new Fake(), d = new Depth(), got: (DepthView | null)[] = []; off.push(() => d.stop());
    const offA = d.book(p, 'BTC', 1, () => {}), offB = d.depth(p, 'BTC', 0.1, e => got.push(e)); expect(p.books).toHaveLength(1);
    for (let i = 1; i <= 5; i++) p.books[0]!.on({ bids: [[99, i]], asks: [[101, 1]] });
    vi.advanceTimersByTime(1); expect(got).toHaveLength(1); expect(got[0]!.bids).toEqual([[99, 5]]);
    p.books[0]!.on({ bids: [[99, 6]], asks: [[101, 1]] }); vi.advanceTimersByTime(100); expect(got).toHaveLength(1); vi.advanceTimersByTime(150); expect(got[1]!.bids).toEqual([[99, 6]]);
    p.books[0]!.on({ bids: [[99, 7]], asks: [[101, 1]] }); p.books[0]!.on(null); vi.advanceTimersByTime(500); expect(got.slice(2)).toEqual([null]); offA(); offB(); vi.advanceTimersByTime(6000); expect(p.books).toHaveLength(0);
  });
  it('Hyperliquid：范围越大合并得越粗，20 档放得下', () => {
    expect([0.001, 0.005, 0.02, 0.1].map(r => depthStep(87000, r))).toEqual([5, 100, 100, 1000]); expect(depthStep(87000, 0)).toBe(10); expect(depthStep(0, 0.01)).toBe(1);
  });
  it('成交先补历史，断线后补上漏的，不重复', async () => {
    const p = new Fake(), d = new Depth(), got: TradeEvent[] = [], t = (id: number): Trade => ({ id: String(id), time: id, price: 1, size: 1, buy: true }); off.push(() => d.stop());
    p.recent = [t(1), t(2)]; d.trades(p, 'BTC', e => got.push(e)); await vi.waitFor(() => expect(got).toEqual([{ trades: [t(1), t(2)], reset: true }]));
    p.tape[0]!([t(2), t(3)]); p.tape[0]!([t(4)]); await vi.waitFor(() => expect(got.slice(1)).toEqual([{ trades: [t(3), t(4)] }]));
    p.tape[0]!([t(8)]); await vi.waitFor(() => expect(got).toHaveLength(3)); p.recent = [t(4), t(6), t(8)]; d.refill(p);
    await vi.waitFor(() => expect(got).toHaveLength(4)); expect(got[3]).toEqual({ trades: [1, 2, 3, 4, 6, 8].map(t), reset: true });
  });
});
