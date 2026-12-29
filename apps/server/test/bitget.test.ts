import { afterEach, beforeEach, expect, it } from 'vitest';
import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Interval } from '@om/shared';
import { Bitget } from '../src/providers/bitget.ts';

const MIN = 60_000, DAY = 864e5, NOW = Date.UTC(2026, 11, 23, 12, 0, 30), LISTED = Date.UTC(2026, 9, 1);
const MS: Record<string, number> = { '1m': MIN, '4H': 240 * MIN, '1Dutc': DAY };
let server: Server, bitget: Bitget, asked: string[];

/** 按 2026-12-23 实测到的规则模拟两个接口 */
beforeEach(async () => {
  asked = [];
  server = createServer((req, res) => {
    const url = new URL(req.url!, 'http://x'), q = url.searchParams, ms = MS[q.get('granularity')!]!, path = url.pathname.slice(1);
    const limit = +q.get('limit')!, end = +q.get('endTime')!, start = q.has('startTime') ? +q.get('startTime')! : end - 90 * DAY, current = Math.floor(NOW / ms) * ms;
    asked.push(path);
    if (path === 'contracts') return res.end(JSON.stringify({ code: '00000', data: [
      { symbol: 'NVDAUSDT', baseCoin: 'NVDA', isRwa: 'YES', symbolStatus: 'normal', pricePlace: '2', priceEndStep: '5', volumePlace: '2', fundInterval: '8' },
      { symbol: 'STXSTOCKUSDT', baseCoin: 'STXSTOCK', isRwa: 'YES', symbolStatus: 'normal', pricePlace: '2', priceEndStep: '1', volumePlace: '2', fundInterval: '8' },
      { symbol: 'XAUUSDT', baseCoin: 'XAU', isRwa: 'YES', symbolStatus: 'normal', pricePlace: '1', priceEndStep: '1', volumePlace: '3', fundInterval: '4' },
      { symbol: 'BTCUSDT', baseCoin: 'BTC', isRwa: 'NO', symbolStatus: 'normal', pricePlace: '1', priceEndStep: '1', volumePlace: '4', fundInterval: '8' }] }));
    if (end - start > 90 * DAY) return res.end(JSON.stringify({ code: '40017', msg: 'Parameter verification failed' }));
    const rows: string[][] = [], recent = path === 'candles';
    for (let t = recent ? Math.min(end, current) : Math.min(end - ms, current - ms); rows.length < limit && (recent ? t > start : t >= start); t -= ms)
      if (t >= LISTED && (!recent || t > NOW - 30 * DAY)) rows.unshift([`${t}`, '2', '3', '1', '2', '5', '10']);
    res.end(JSON.stringify({ code: '00000', data: rows }));
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  bitget = new Bitget(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, 'ws://127.0.0.1:1', () => NOW);
});
afterEach(() => { server.close(); });

const times = async (interval: Interval, from: number, to: number) => (await bitget.getCandles('NVDAUSDT', interval, [from, to])).map(c => c.time);
const expected = (ms: number, from: number, to: number) => { const out = []; for (let t = Math.ceil(from / ms) * ms; t < to; t += ms) out.push(t); return out; };

it('最近的 K 线含当前这根，边界不多不少', async () => {
  const from = NOW - 30_000 - 2500 * MIN;
  expect(await times('1m', from, NOW + MIN)).toEqual(expected(MIN, from, NOW));
  expect(await times('1m', from + 1, from + 10 * MIN)).toEqual(expected(MIN, from + 1, from + 10 * MIN));
});
it('跨过两个接口的交界处没有缺口和重复', async () => {
  const from = NOW - 26 * DAY, to = NOW - 24.5 * DAY;
  expect(await times('1m', from, to)).toEqual(expected(MIN, from, to));
  expect(new Set(asked)).toEqual(new Set(['candles', 'history-candles']));
});
it('日线跨度超过 90 天时分段，上市前返回已有的部分', async () => {
  expect(await times('1d', Date.UTC(2025, 0, 1), NOW)).toEqual(expected(DAY, LISTED, NOW));
});
it('上市前只问一次就停', async () => {
  expect(await times('1m', LISTED - 9000 * MIN, LISTED - MIN)).toEqual([]);
  expect(asked).toHaveLength(1);
});
it('列出股票类和加密货币的合约，名称和分类正确', async () => {
  expect((await bitget.listInstruments()).map(i => [i.id, i.code, i.name, i.kind, i.priceTick])).toEqual([
    ['bitget:NVDAUSDT', 'NVDA', '英伟达', 'stock-perp', 0.05], ['bitget:STXSTOCKUSDT', 'STX', '希捷', 'stock-perp', 0.01], ['bitget:XAUUSDT', 'XAU', '黄金', 'commodity-perp', 0.1], ['bitget:BTCUSDT', 'BTC', '比特币', 'crypto-perp', 0.1]]);
  // 加密合约的历史早得多
  expect(bitget.earliest('1d', NOW, 'NVDAUSDT')).toBe(Date.UTC(2025, 0, 1)); expect(bitget.earliest('1d', NOW, 'BTCUSDT')).toBe(Date.UTC(2019, 6, 1));
});
it('取到一半不要了：马上停手，不会有没人接的错误（测试工具遇到会报失败）', async () => {
  const stop = new AbortController(), got = bitget.getCandles('NVDAUSDT', '1m', [NOW - 60 * DAY, NOW], { signal: stop.signal }).catch(e => e.name);
  setTimeout(() => stop.abort(), 60); expect(await got).toBe('AbortError'); await new Promise(r => setTimeout(r, 150)); /* 已经发出去的，电脑忙时会晚一点才数到 */ const n = asked.length; await new Promise(r => setTimeout(r, 300)); expect(asked.length).toBe(n);
  expect((await times('4h', NOW - 2 * DAY, NOW)).length).toBe(12);
});
