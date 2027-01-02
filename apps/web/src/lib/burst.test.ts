import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Burst, LastBar } from './burst.ts';

let hidden = false; beforeEach(() => { vi.useFakeTimers(); hidden = false; }); afterEach(() => { vi.useRealTimers(); });
const make = () => new Burst(() => Date.now(), () => hidden);

it('第一个马上通知，紧跟着的合成一批，只通知用到的那几行', () => {
  const b = make(), a = vi.fn(), c = vi.fn(); b.on('a', a); b.on('c', c); b.hit('a'); vi.advanceTimersByTime(0); expect(a).toHaveBeenCalledTimes(1); expect(c).not.toHaveBeenCalled();
  for (let i = 0; i < 50; i++) { b.hit('a'); b.hit('c'); b.hit('没人看'); vi.advanceTimersByTime(1); } vi.advanceTimersByTime(200); expect(a).toHaveBeenCalledTimes(2); expect(c).toHaveBeenCalledTimes(1);
});
it('最后一个价一定会通知到，取消以后不再通知', () => {
  const b = make(), seen: number[] = []; let price = 0; const off = b.on('a', () => seen.push(price));
  for (let i = 1; i <= 30; i++) { price = i; b.hit('a'); vi.advanceTimersByTime(17); } vi.advanceTimersByTime(200); expect(seen.at(-1)).toBe(30); expect(seen.length).toBeLessThan(10);
  b.hit('a'); off(); vi.advanceTimersByTime(200); expect(seen.at(-1)).toBe(30); const n = seen.length; b.hit('a'); vi.advanceTimersByTime(200); expect(seen).toHaveLength(n);
});
it('页面不在前面时一秒一次', () => { const b = make(), f = vi.fn(); b.on('a', f); hidden = true; for (let i = 0; i < 100; i++) { b.hit('a'); vi.advanceTimersByTime(50); } expect(f.mock.calls.length).toBeLessThanOrEqual(6); });
it('没走完的 K 线合成一批，换新的一根时前一根最后的样子不会少；补数据以前先送完', () => {
  const b = make(), got: string[] = [], bars = new LastBar<{ time: number; close: number }>(b, (k, c) => got.push(`${k} ${c.time} ${c.close}`)), off = bars.on('k'); bars.put('k', { time: 1, close: 1 }); vi.advanceTimersByTime(0); expect(got).toEqual(['k 1 1']);
  for (let i = 2; i <= 9; i++) bars.put('k', { time: 1, close: i }); bars.put('k', { time: 2, close: 20 }); expect(got).toEqual(['k 1 1', 'k 1 9']); vi.advanceTimersByTime(200); expect(got.at(-1)).toBe('k 2 20');
  bars.put('k', { time: 2, close: 21 }); bars.flush(); expect(got.at(-1)).toBe('k 2 21'); const n = got.length; vi.advanceTimersByTime(300); expect(got).toHaveLength(n); bars.put('k', { time: 2, close: 22 }); off(); vi.advanceTimersByTime(300); expect(got).toHaveLength(n);
});
