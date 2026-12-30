import { afterEach, expect, it, vi } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { WebSocketServer } from 'ws';
vi.mock('ws', () => import('../src/node/ws.ts'));
import { Stream } from '../../server/src/providers/stream.ts';
import { askOf, wake } from '../src/node/ws.ts';

const { WebSocketServer: Server } = await vi.importActual<typeof import('ws')>('ws');
let server: WebSocketServer, stream: Stream;
const until = async (f: () => boolean) => { for (let n = 0; n < 400 && !f(); n++) await new Promise(r => setTimeout(r, 10)); expect(f()).toBe(true); };
afterEach(() => { stream.stop(); server.close(); for (const c of server.clients) c.terminate(); });

async function start(answer = true) {
  server = new Server({ port: 0, host: '127.0.0.1' }); await new Promise(r => server.once('listening', r));
  const got: string[] = []; server.on('connection', c => c.on('message', m => { const s = m.toString(); got.push(s); if (answer && s.includes('LIST')) c.send('{}'); if (s.startsWith('subscribe')) c.send('{"topic":"a","data":1}'); }));
  stream = new Stream({ url: `ws://127.0.0.1:${(server.address() as AddressInfo).port}`, encode: (op, t) => [`${op} ${t}`], decode: raw => { const m = JSON.parse(raw); return m.topic ? m : null; }, pingEvery: 60 });
  return got;
}

it('断开以后自己重连，恢复订阅，并通知补数据', async () => {
  const got = await start(), data: number[] = []; let resync = 0; stream.onResync(() => resync++); stream.subscribe('a', v => data.push(v)); stream.start();
  await until(() => data.length === 1 && stream.status === 'live'); for (const c of server.clients) c.terminate();
  await until(() => stream.status === 'offline'); await until(() => data.length === 2); expect(resync).toBe(1); expect(got.filter(s => s === 'subscribe a')).toHaveLength(2);
});

it('没有行情时靠心跳的回答保持连接', async () => {
  const got = await start(); stream.start(); await until(() => got.length > 6); expect(stream.status).toBe('live'); expect(server.clients.size).toBe(1);
});

it('连接还在但对方不说话了，也会断开重连', async () => {
  const got = await start(false); let resync = 0; stream.onResync(() => resync++); stream.start(); await until(() => resync === 1); expect(got.length).toBeGreaterThan(1);
});

it('从后台回来时马上断开冻住的连接', async () => {
  await start(); stream.start(); await until(() => stream.status === 'live'); expect(wake(10_000)).toBe(0); expect(wake(-1)).toBe(1); expect(stream.status).toBe('offline'); await until(() => stream.status === 'live');
});

it('Coinbase 只认订阅和取消，心跳就取消一个没订阅过的，不会动到正在看的', async () => {
  await start(); const { Coinbase } = await import('../../server/src/providers/coinbase.ts'), { CoinbaseFutures } = await import('../../server/src/providers/coinbasef.ts'), urls: string[] = [], Real = globalThis.WebSocket;
  vi.stubGlobal('WebSocket', class extends Real { constructor(url: string) { urls.push(url); super(`ws://127.0.0.1:${(server.address() as AddressInfo).port}`); } });
  const both = [new Coinbase(), new CoinbaseFutures()]; vi.stubGlobal('fetch', async () => { throw new Error('测试里不联网'); }); for (const p of both) p.subscribeQuote('A-B', () => {}); vi.unstubAllGlobals(); for (const p of both) p.stop();
  expect(urls).toHaveLength(2); for (const u of urls) { const m = askOf(u); expect(JSON.parse(m).type, u).toBe('unsubscribe'); expect(m).toContain('heartbeat'); }
  expect(askOf('wss://data-stream.binance.vision/stream')).toContain('LIST_SUBSCRIPTIONS');
});
