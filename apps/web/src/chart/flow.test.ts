import { expect, it, vi } from 'vitest';
import type { FlowPage } from '@om/shared';
import { Flow, grouped, lowerOf, spread, totals, type Cell } from './flow.ts';

const M = 60_000, wait = () => new Promise(r => setTimeout(r, 20));
it('小 K 线的量平摊到走过的价位，涨算买、跌算卖、没动一半一半', () => {
  const cells = new Map<number, Cell>(); spread({ open: 10, close: 11, low: 10, high: 11.9, volume: 4 }, 1, cells); expect([...cells]).toEqual([[10, [2, 0]], [11, [2, 0]]]);
  spread({ open: 11, close: 10, low: 10, high: 10, volume: 3 }, 1, cells); spread({ open: 11, close: 11, low: 11, high: 11, volume: 1 }, 1, cells); spread({ open: 1, close: 1, low: 1, high: 1, volume: 0 }, 1, cells);
  expect([...cells]).toEqual([[10, [2, 3]], [11, [2.5, 0.5]]]); expect(totals(cells)).toEqual({ buy: 4.5, sell: 3.5, peak: 10, most: 5 }); expect([...grouped(cells, 5)]).toEqual([[2, [4.5, 3.5]]]); expect(grouped(cells, 1)).toBe(cells);
});
it('估算用的小周期', () => expect(['1m', '1h', '4h', '1d', '1w', '1M'].map(i => lowerOf(i as '1m'))).toEqual(['1m', '1m', '5m', '30m', '4h', '1d']));
it('有真实成交的用真实的，更早的用小 K 线估；从头来过时旧的整份换掉', async () => {
  vi.stubGlobal('document', { hidden: false }); const T = 100 * 36e5, changed = vi.fn(), asked: unknown[][] = [];
  let next: FlowPage = { step: 1, since: T, more: false, spans: [[T, T + M]], minutes: [[T, [10, 3, 1]], [T + M, [10, 1, 0, 11, 0, 2]]] };
  const flow = new Flow({ flow: async (...a) => { asked.push(a.slice(0, 4)); return next; }, page: async () => ({ candles: [{ time: T - M, open: 1, close: 2, low: 9, high: 9, volume: 7 }, { time: T, open: 1, close: 2, low: 9, high: 9, volume: 7 }], hasMore: false }) }, changed);
  expect(flow.print(T)).toBeNull(); flow.set({ id: 'bitget:X', interval: '1h', tick: 0.01 }); flow.need(T - 36e5, 10_000); await wait();
  expect(asked[0]).toEqual(['bitget:X', T - 36e5, undefined, undefined]); expect(changed).toHaveBeenCalled();
  expect(flow.print(T)).toEqual({ real: true, cells: new Map([[10, [4, 1]], [11, [0, 2]]]) }); expect(flow.print(T - 36e5)).toEqual({ real: false, cells: new Map([[9, [7, 0]]]) }); expect(flow.print(T + 36e5)).toBeNull();
  next = { step: 1, since: T + M, more: false, spans: [[T + M, T + M]], minutes: [[T + M, [12, 5, 5]]] }; flow.need(T - 2 * 36e5, 10_000); await new Promise(r => setTimeout(r, 300));
  expect(asked[1]).toEqual(['bitget:X', T - 2 * 36e5, T, T + M]); expect(flow.print(T)).toEqual({ real: false, cells: new Map([[9, [7, 0]]]) }); flow.set(null); vi.unstubAllGlobals();
});
it('中间空着的那段用估算，两头有真实成交的照旧', async () => {
  vi.stubGlobal('document', { hidden: false }); const T = 100 * 36e5, H = 36e5, small = [0, 1, 2, 3].map(n => ({ time: T + n * H, open: 1, close: 2, low: 9, high: 9, volume: 7 }));
  const flow = new Flow({ flow: async () => ({ step: 1, since: T, more: false, spans: [[T, T + H + M], [T + 3 * H, T + 3 * H]], minutes: [[T, [10, 3, 1]], [T + H, [10, 1, 1]], [T + 3 * H, [10, 5, 5]]] }), page: async () => ({ candles: small, hasMore: false }) }, () => {});
  flow.set({ id: 'bitget:X', interval: '1h', tick: 0.01 }); flow.need(T, 10_000); await wait(); expect([0, 1, 2, 3].map(n => flow.print(T + n * H)?.real)).toEqual([true, false, false, true]); flow.set(null); vi.unstubAllGlobals();
});
