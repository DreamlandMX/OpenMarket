import { afterEach, expect, it, vi } from 'vitest';
import { WebSocketServer, type WebSocket } from 'ws';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { Stream } from '../src/providers/stream.ts';

let wss: WebSocketServer | undefined, stream: Stream | undefined;
afterEach(() => { stream?.stop(); wss?.clients.forEach(c => c.terminate()); wss?.close(); });

async function setup(opts: { silent?: boolean } = {}) {
  const got: string[][] = [], socks: WebSocket[] = [];
  wss = new WebSocketServer({ port: 0, host: '127.0.0.1', autoPong: !opts.silent });
  await once(wss, 'listening');
  wss.on('connection', s => { socks.push(s); got.push([]); const mine = got.at(-1)!; s.on('message', m => mine.push(m.toString())); });
  stream = new Stream({
    url: `ws://127.0.0.1:${(wss.address() as AddressInfo).port}`, pingEvery: 150,
    encode: (op, topics) => [`${op} ${topics.join(',')}`], decode: raw => { const [topic, data] = raw.split('='); return data ? { topic: topic!, data } : null; },
  });
  return { got, socks, stream };
}

it('同一主题只订阅一次，全部取消后才退订', async () => {
  const { got, socks, stream } = await setup(), a: string[] = [], b: string[] = [];
  const offA = stream.subscribe('x', d => a.push(d)), offB = stream.subscribe('x', d => b.push(d));
  stream.start();
  await vi.waitFor(() => expect(got[0]).toEqual(['subscribe x']));
  socks[0]!.send('x=1'); await vi.waitFor(() => expect([a, b]).toEqual([['1'], ['1']]));
  offA(); offA(); socks[0]!.send('x=2'); await vi.waitFor(() => expect(b).toEqual(['1', '2']));
  expect(a).toEqual(['1']); offB();
  await vi.waitFor(() => expect(got[0]).toEqual(['subscribe x', 'unsubscribe x']));
});
it('断开后重连、恢复订阅，并通知补数据', async () => {
  const { got, socks, stream } = await setup(), states: string[] = [], resync = vi.fn();
  stream.onStatus(s => states.push(s)); stream.onResync(resync);
  stream.subscribe('x', () => {}); stream.start();
  await vi.waitFor(() => expect(got[0]).toHaveLength(1));
  expect(resync).not.toHaveBeenCalled();
  socks[0]!.terminate();
  await vi.waitFor(() => expect(got[1]).toEqual(['subscribe x']), 3000);
  expect(resync).toHaveBeenCalledOnce(); expect(states).toEqual(['live', 'offline', 'live']);
});
it('连接假死时先标为过期，再断开重连', async () => {
  const { socks, stream } = await setup({ silent: true }), states: string[] = [];
  stream.onStatus(s => states.push(s)); stream.start();
  await vi.waitFor(() => expect(socks).toHaveLength(1));
  socks[0]!.send('x=1');
  await vi.waitFor(() => expect(socks.length).toBeGreaterThan(1), 3000);
  await new Promise(r => setTimeout(r, 40));
  // 重新连上但还没有数据时，不能显示正常
  expect(states).toEqual(['live', 'stale', 'offline']);
});
