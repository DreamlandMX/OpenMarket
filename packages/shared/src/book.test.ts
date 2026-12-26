import { expect, it } from 'vitest';
import { autoRange, bookSteps, depthAt, depthView, defaultStep, joinBooks, mergeLevels, mergeTrades, OrderBook, type Level, type Trade } from './book.ts';

it('增量更新：插入、修改、删除，和重新排序的结果一样', () => {
  const b = new OrderBook(), want = { bids: new Map<number, number>(), asks: new Map<number, number>() }; let seed = 7;
  const rnd = (n: number) => (seed = seed * 16807 % 2147483647) % n;
  b.reset([[9, 1], [10, 2], [8, 0]], [[12, 1], [11, 3]]); expect(b.bids).toEqual([[10, 2], [9, 1]]); expect(b.asks).toEqual([[11, 3], [12, 1]]);
  b.reset([], []);
  for (let i = 0; i < 3000; i++) { const side = rnd(2) ? 'bids' : 'asks', p = (side === 'bids' ? 1 : 101) + rnd(100), s = rnd(3); b.set(side, p, s); if (s) want[side].set(p, s); else want[side].delete(p); }
  expect(b.bids).toEqual([...want.bids].sort((x, y) => y[0] - x[0])); expect(b.asks).toEqual([...want.asks].sort((x, y) => x[0] - y[0]));
  expect(b.crossed).toBe(false); b.set('bids', 500, 1); expect(b.crossed).toBe(true);
});
it('合并价格：买单往下、卖单往上，小数不出错，不完整的最后一档不要', () => {
  expect(mergeLevels([[10.3, 1], [10.2, 2], [10, 1], [9.9, 5], [9.5, 1]], 0.5, 'bids')).toEqual([[10, 4], [9.5, 6]]);
  expect(mergeLevels([[10.1, 1], [10.5, 2], [10.6, 1], [11, 1], [11.1, 9]], 0.5, 'asks')).toEqual([[10.5, 3], [11, 2]]);
  expect(mergeLevels([[0.3, 0.1], [0.2, 0.2]], 0.1, 'bids')).toEqual([[0.3, 0.1], [0.2, 0.2]]);
  expect(mergeLevels([[10.3, 1]], 5, 'bids')).toEqual([[10, 1]]);
  const many: Level[] = Array.from({ length: 100 }, (_, i) => [100 - i, 1]); expect(mergeLevels(many, 2, 'bids', 5)).toEqual([[100, 1], [98, 2], [96, 2], [94, 2], [92, 2]]);
});
it('快慢两份盘口接在一起不重复', () => {
  const j = joinBooks({ bids: [[10, 1], [9, 1]], asks: [[11, 1], [12, 1]] }, { bids: [[10, 5], [9, 5], [8, 5]], asks: [[11, 5], [13, 5]] }, 123);
  expect(j).toEqual({ bids: [[10, 1], [9, 1], [8, 5]], asks: [[11, 1], [12, 1], [13, 5]], near: 2, deep: 123 });
});
it('可以合并的价格', () => {
  expect(bookSteps('bitget:NVDAUSDT', 0.01, 141)).toEqual([0.01, 0.05, 0.1]);
  expect(bookSteps('binance:BTCUSDT', 0.01, 47000)).toEqual([0.01, 0.05, 0.1, 0.5, 1, 5, 10, 50, 100]);
  expect(bookSteps('hl:BTC', 1, 47000)).toEqual([1, 2, 5, 10, 100]); expect(bookSteps('hl:xyz:NVDA', 0.01, 141)).toEqual([0.01, 0.02, 0.05, 0.1]); expect(bookSteps('hl:BTC', 1, 120000)).toEqual([1, 20, 50, 100]);
  expect(defaultStep([0.01, 0.05, 0.1, 0.5, 1, 5, 10], 47000)).toBe(5); expect(defaultStep([0.01, 0.05, 0.1], 141)).toBe(0.01);
});
it('成交去重、排序、限量', () => {
  const t = (id: number, time = id): Trade => ({ id: String(id), time, price: 1, size: 1, buy: true }), ids = (l: Trade[]) => l.map(x => x.id).join();
  const a = mergeTrades([], [t(1), t(2), t(3, 2)]); expect(ids(a)).toBe('3,2,1'); expect(mergeTrades(a, [t(2)])).toBe(a);
  expect(ids(mergeTrades(a, [t(9), t(0), t(9)]))).toBe('9,3,2,1,0'); expect(ids(mergeTrades(a, [t(9)], 2))).toBe('9,3');
});

it('深度图：累计准确，只到数据为止', () => {
  const v = depthView({ bids: [[99, 1], [98, 2], [95, 4]], asks: [[101, 3], [103, 1], [150, 9]] }, 0.1, 1000)!;
  expect(v).toEqual({ mid: 100, range: 0.1, bids: [[99, 1], [98, 3], [95, 7]], asks: [[101, 3], [103, 4]], bidEnd: 95 });
  expect([99.5, 99, 98.5, 95, 94.9].map(p => depthAt(v, p))).toEqual([0, 1, 1, 7, undefined]); expect([100.5, 101, 109].map(p => depthAt(v, p))).toEqual([0, 3, 4]);
  expect(depthView({ bids: [], asks: [] }, 0.1)).toBeNull(); expect(depthAt(depthView({ bids: [[99, 1]], asks: [] }, 0.1)!, 105)).toBeUndefined();
});
it('深度图：档位太多时分段，每段留下的累计仍和逐档相加一样', () => {
  const side = (dir: number): Level[] => Array.from({ length: 5000 }, (_, i) => [Number((1000 + dir * (i + 1) * 0.01).toFixed(2)), 1 + i % 7 / 10]), book = { bids: side(-1), asks: side(1) }, v = depthView(book, 0.02)!;
  expect(v.bids.length).toBeLessThanOrEqual(151); expect(v.asks.length).toBeGreaterThan(100); expect(v.bidEnd).toBeUndefined();
  for (const [p, s] of v.asks) expect(s).toBeCloseTo(book.asks.filter(l => l[0] <= p).reduce((n, l) => n + l[1], 0), 6);
});
it('深度图：自动范围放得下数据，小变动不跳', () => {
  const b = (d: number) => ({ bids: [[100 - d, 1]] as Level[], asks: [[100 + d, 1]] as Level[] });
  expect(autoRange(b(0.18))).toBe(0.002); expect(autoRange(b(2.8))).toBe(0.03); expect(autoRange(b(60))).toBe(0.05); expect(autoRange(b(0.1), 0.002)).toBe(0.002); expect(autoRange(b(0.5), 0.002)).toBe(0.005); expect(autoRange(b(0.05), 0.002)).toBe(0.0005);
});
