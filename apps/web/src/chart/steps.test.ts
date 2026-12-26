import { expect, it } from 'vitest';
import type { Candle } from '@om/shared';
import { Bars } from './heikin.ts';
import { Breaks, join, Kagi, Points, Ranges, thickness, type Maker } from './steps.ts';

const flat = (close: number, time: number): Candle => ({ time, open: close, high: close, low: close, close, volume: 1 });
const run = (m: Maker, closes: number[]) => { const out: Candle[] = []; closes.forEach((c, i) => join(out, m.add(flat(c, i * 1000)))); return out; }, path = (list: Candle[]) => list.map(c => [c.open, c.close]);

it('三线反转：创新高新低才加，掉头要越过最近三根的另一头，从最后一根的另一头画起', () => {
  expect(path(run(new Breaks(), [10, 10, 12, 11, 14, 16, 13, 10.5, 9, 9.5, 8, 15, 17]))).toEqual([[10, 12], [12, 14], [14, 16], [14, 9], [9, 8], [9, 17]]);
  // 三根都要越过，不是只看最后一根
  expect(path(run(new Breaks(), [10, 12, 14, 16, 18, 13]))).toEqual([[10, 12], [12, 14], [14, 16], [16, 18]]); expect(path(run(new Breaks(), [10, 12, 14, 16, 18, 11.9])).at(-1)).toEqual([16, 11.9]);
});
it('等幅图：每根一样高，一次走很远就加好几根，时间各差 1 毫秒', () => {
  const out = run(new Ranges(10), [100, 104, 97, 107, 137, 126]); expect(out.map(c => [c.open, c.high, c.low, c.close])).toEqual([[100, 107, 97, 107], [107, 117, 107, 117], [117, 127, 117, 127], [127, 137, 127, 137], [137, 137, 127, 127]]);
  expect(out.map(c => c.time)).toEqual([3000, 4000, 4001, 4002, 5000]); expect(out.every(c => Math.abs(c.high - c.low - 10) < 1e-9)).toBe(true);
});
it('卡吉图：顺着走加长同一竖，反着走满才换；成交量不丢', () => {
  const out = run(new Kagi(5), [100, 103, 106, 110, 107, 105, 101, 104, 106, 120]); expect(path(out)).toEqual([[100, 110], [110, 101], [101, 120]]); expect(out.map(c => c.time)).toEqual([2000, 5000, 8000]); expect(out.reduce((a, c) => a + c.volume, 0)).toBe(10);
  expect(thickness(out)).toEqual([{ thick: true, turn: undefined }, { thick: true, turn: undefined }, { thick: true, turn: undefined }]);
  expect(thickness(run(new Kagi(5), [100, 110, 95, 102, 90, 112]))).toEqual([{ thick: true, turn: undefined }, { thick: true, turn: 100 }, { thick: false, turn: undefined }, { thick: false, turn: undefined }, { thick: false, turn: 102 }]);
});
it('点数图：掉头要走 3 格，新的一列从隔壁一格开始', () => {
  expect(path(run(new Points(10), [100, 109, 125, 131, 112, 101, 100, 95, 78, 105, 110]))).toEqual([[100, 130], [120, 80], [90, 110]]);
  // 价差会到负数
  expect(path(run(new Points(1), [1, 0, -2.5, 0.2, 1]))).toEqual([[1, -2], [-1, 1]]);
});
let price = 100, seed = 7; const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647 - 0.5;
const walk = Array.from({ length: 3000 }, (_, i) => { const open = price; price += rand() * 3; return { time: i * 60_000, open, close: price, high: Math.max(open, price) + 0.3, low: Math.min(open, price) - 0.3, volume: 1 }; });
for (const made of ['breaks', 'ranges', 'kagi', 'points'] as const) it(`${made}：分几次往前补，和一次算完一样；实时接上也一样`, () => {
  const parts = new Bars(made); parts.older({ candles: walk.slice(2000, 2500), hasMore: true }); parts.older({ candles: walk.slice(900, 2000), hasMore: true }); const got = parts.older({ candles: walk.slice(0, 900), hasMore: false });
  const once = new Bars(made); once.brick = parts.brick; expect(parts.whole).toBe(true); expect(got).toEqual(once.older({ candles: walk.slice(0, 2500), hasMore: false })); expect(parts.real()).toEqual(walk.slice(0, 2500));
  for (const c of walk.slice(2500)) join(got, parts.next(c)); const all = new Bars(made); all.brick = parts.brick; expect(got).toEqual(all.older({ candles: walk, hasMore: false }));
  expect(got.length).toBeGreaterThan(20); expect(got.every((c, i) => !i || c.time > got[i - 1]!.time)).toBe(true);
});
it('没走完的那根不算', () => { const b = new Bars('kagi', 1, c => c.time < 100); b.older({ candles: [flat(10, 1), flat(20, 100)], hasMore: false }); expect(b.next(flat(30, 100))).toEqual([]); expect(b.next(flat(30, 200)).map(c => c.close)).toEqual([30]); });
