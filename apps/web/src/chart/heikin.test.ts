import { expect, it } from 'vitest';
import type { Candle } from '@om/shared';
import { Bars, Bricks, brickSize, heikin, HOLD } from './heikin.ts';

const all: Candle[] = Array.from({ length: 400 }, (_, i) => { const open = 100 + Math.sin(i / 7) * 9, close = open + Math.cos(i * 3) * 2; return { time: i, open, close, high: Math.max(open, close) + 1, low: Math.min(open, close) - 1, volume: i }; });
const page = (from: number, to: number) => ({ candles: all.slice(from, to), hasMore: from > 0 });

it('公式：按定义手算三根', () => {
  const list = [[10, 14, 8, 12], [12, 13, 11, 11], [11, 20, 10, 19]].map(([open, high, low, close], time) => ({ time, open: open!, high: high!, low: low!, close: close!, volume: 1 })), [a, b, c] = heikin(list);
  expect(a).toMatchObject({ open: 11, close: 11, high: 14, low: 8 }); expect(b).toMatchObject({ open: 11, close: 11.75, high: 13, low: 11 }); expect(c).toMatchObject({ open: 11.375, close: 15, high: 20, low: 10 });
});
it('分几次往前加载，和一次算完的结果一样，中间没有断口', () => {
  const b = new Bars('average'), shown = [b.older(page(250, 400)), b.older(page(100, 250)), b.older(page(0, 100))].reverse().flat(), want = heikin(all);
  expect(shown.map(c => c.time)).toEqual(all.map(c => c.time)); shown.forEach((c, i) => { expect(c.open).toBeCloseTo(want[i]!.open, 9); expect(c.high).toBeCloseTo(want[i]!.high, 9); });
  expect(b.real()).toEqual(all);
});
it('还有更早的历史时左边留一段；一页太短就返回空，要接着取', () => {
  const b = new Bars('average'); expect(b.older(page(380, 400))).toEqual([]); expect(b.first).toBe(380); expect(b.older(page(300, 380))).toHaveLength(100 - HOLD); expect(b.real()).toEqual(all.slice(360));
});
it('实时更新：改最后一根和接新的一根', () => {
  const b = new Bars('average'); b.older({ candles: all.slice(0, 300), hasMore: false }); const want = heikin(all);
  b.next({ ...all[299]!, close: 1 }); expect(b.next(all[299]!)).toEqual([want[299]]); expect(b.next(all[300]!)).toEqual([want[300]]); expect(b.real()).toHaveLength(301);
});
it('普通图形原样显示', () => { const b = new Bars('real'); expect(b.older(page(10, 20))).toEqual(all.slice(10, 20)); expect(b.next(all[20]!)).toEqual([all[20]]); });

const flat = (close: number, time = 0): Candle => ({ time, open: close, high: close, low: close, close, volume: 1 });
/** 每块都接着上一块：同方向从顶或底往外加，反方向隔一块 */
const joined = (list: Candle[], size: number) => list.every((b, i) => { const p = list[i - 1]; return Math.abs(b.high - b.low - size) < 1e-9 && (!p || b.time > p.time && Math.abs(Math.abs(b.low - p.low) - size) < 1e-9); });
it('砖形图：涨满一块加一块，掉头要走两块', () => {
  const b = new Bricks(10); expect(b.add(flat(105))).toEqual([]); expect(b.add(flat(119, 1))).toEqual([]);
  expect(b.add(flat(131, 2)).map(x => [x.time, x.open, x.close])).toEqual([[2, 110, 120], [3, 120, 130]]);
  expect(b.add(flat(111, 3000))).toEqual([]); expect(b.add(flat(110, 4000)).map(x => [x.open, x.close])).toEqual([[120, 110]]); expect(b.add(flat(95, 5000)).map(x => [x.open, x.close])).toEqual([[110, 100]]);
});
it('砖块大小取整，不小于最小变动价', () => {
  const list = Array.from({ length: 30 }, (_, i) => ({ time: i, open: 100, close: 100, high: 101.1, low: 99, volume: 1 })); expect(brickSize(list, 0.01)).toBe(2); expect(brickSize([flat(5)], 0.01)).toBe(0.01); expect(brickSize(list, 5)).toBe(5);
});
it('砖形图往前补历史，中间没有断口；时间一直往后', () => {
  let price = 100, seed = 7; const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647 - 0.5;
  const walk = Array.from({ length: 3000 }, (_, i) => { const open = price; price += rand() * 3; return { time: i * 60_000, open, close: price, high: Math.max(open, price) + 0.3, low: Math.min(open, price) - 0.3, volume: 1 }; });
  const b = new Bars('bricks'), parts = [[2000, 3000], [1300, 2000], [600, 1300], [0, 600]].map(([a, z]) => b.older({ candles: walk.slice(a, z), hasMore: a! > 0 })), all = parts.reverse().flat();
  expect(all.length).toBeGreaterThan(100); expect(joined(all, b.brick)).toBe(true); expect(b.real()).toEqual(walk);
});
it('砖形图实时：没走完的那根不算，走完了才加', () => {
  const b = new Bars('bricks', 1, c => c.time < 100); b.older({ candles: [flat(10, 1), flat(10, 2), flat(10, 100)], hasMore: false }); expect(b.brick).toBe(1);
  expect(b.next(flat(15, 100))).toEqual([]); expect(b.next(flat(12, 100))).toEqual([]); expect(b.next(flat(12, 200)).map(x => x.close)).toEqual([12]); expect(b.next(flat(20, 200))).toEqual([]);
});
