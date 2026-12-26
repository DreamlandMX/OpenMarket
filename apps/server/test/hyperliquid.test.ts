import { afterEach, expect, it } from 'vitest';
import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Hyperliquid } from '../src/providers/hyperliquid.ts';

let server: Server;
afterEach(() => { server.close(); });
const DAY = 864e5, T0 = Date.UTC(2021, 0, 1);

it('分段下载不漏掉段末的 K 线，也不重复', async () => {
  // 模拟交易所对旧数据的处理：收盘时间必须早于 endTime，并多返回一根包含起点的 K 线
  server = createServer((req, res) => {
    let body = '';
    req.on('data', d => body += d).on('end', () => {
      const { startTime, endTime } = JSON.parse(body).req, rows = [];
      for (let t = T0; t < T0 + 7000 * DAY; t += DAY) if (t + DAY > startTime && t + DAY <= endTime) rows.push({ t, o: '1', h: '2', l: '1', c: '1', v: '0' });
      res.end(JSON.stringify(rows.slice(-5000)));
    });
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const hl = new Hyperliquid(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, 'ws://127.0.0.1:1');
  const get = async (from: number, to: number) => (await hl.getCandles('BTC', '1d', [T0 + from * DAY, T0 + to * DAY])).map(c => (c.time - T0) / DAY);
  expect(await get(3, 6)).toEqual([3, 4, 5]);
  expect(await get(2.5, 5.5)).toEqual([3, 4, 5]);
  expect(await get(0, 6500)).toEqual(Array.from({ length: 6500 }, (_, i) => i));
});
