import { afterEach, expect, it, vi } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { WebSocketServer } from 'ws';
vi.mock('ws', () => import('../src/node/ws.ts'));
import { Stream } from '../../server/src/providers/stream.ts';
import { wake } from '../src/node/ws.ts';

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
