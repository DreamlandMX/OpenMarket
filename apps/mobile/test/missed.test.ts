import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Alert, AlertInput, Candle } from '@om/shared';
import { catchMissed, missedText } from '../src/missed.ts';

const A: AlertInput = { id: 'a', symbol: 'binance:BTCUSDT', interval: '1m', rule: { kind: 'price', cross: 'any', value: 100 }, when: 'once', note: '', sound: true, on: true };
const bar = (close: number): Candle => ({ time: 0, open: close, high: close, low: close, close, volume: 1 });
const make = (from: number | undefined, now: () => Alert | undefined = () => A as Alert, a: AlertInput = A) => { let push = (_: number) => {}; const stop = vi.fn(), fire = vi.fn(); catchMissed({ subscribeCandle: (_, __, f) => { push = p => f(bar(p)); return stop; }, get: now, fire }, a, from); return { push: (p: number) => push(p), stop, fire }; };
beforeEach(() => { vi.useFakeTimers(); }); afterEach(() => { vi.useRealTimers(); });

it('引擎没响时补响一次', () => { const t = make(102); t.push(101); vi.advanceTimersByTime(2000); expect(t.fire).not.toHaveBeenCalled(); t.push(99); t.push(98); vi.advanceTimersByTime(2000); expect(t.fire).toHaveBeenCalledTimes(1); expect(t.fire.mock.calls[0]![1]).toBe(99); expect(t.stop).toHaveBeenCalled(); });
it('往上越过也算', () => { const t = make(98); t.push(100); vi.advanceTimersByTime(2000); expect(t.fire).toHaveBeenCalledTimes(1); });
it('引擎已经响过、提醒删了或停用了，都不再响', () => { for (const now of [{ ...A, on: false, hit: 5 } as Alert, { ...A, on: false } as Alert, undefined]) { const t = make(102, () => now); t.push(99); vi.advanceTimersByTime(2000); expect(t.fire).not.toHaveBeenCalled(); } });
it('一分钟后交还给引擎', () => { const t = make(102); vi.advanceTimersByTime(61_000); expect(t.stop).toHaveBeenCalled(); t.push(99); vi.advanceTimersByTime(2000); expect(t.fire).not.toHaveBeenCalled(); });
it('只看一个方向的，反方向越过不响；等收盘的交给引擎', () => {
  const say = (cross: 'up' | 'down', when: AlertInput['when'], from: number, to: number) => { const a: AlertInput = { ...A, when, rule: { kind: 'price', cross, value: 100 } }, t = make(from, () => a as Alert, a); t.push(to); vi.advanceTimersByTime(2000); return t.fire.mock.calls.length; };
  expect(say('up', 'once', 102, 99)).toBe(0); expect(say('down', 'once', 98, 101)).toBe(0); expect(say('up', 'once', 98, 101)).toBe(1); expect(say('down', 'bar', 102, 99)).toBe(1); expect(say('down', 'close', 102, 99)).toBe(0);
});
it('补响的也写清楚是什么条件', () => {
  expect(missedText('NVDA', { ...A, interval: '15m' })).toEqual({ title: 'NVDA 15m 价格 穿过 100', text: '' }); expect(missedText('NVDA', { ...A, name: '回本' })).toEqual({ title: 'NVDA 1m 回本', text: '价格 穿过 100' }); expect(missedText('NVDA', { ...A, note: '卖一半' }).text).toBe('卖一半');
});
it('记着的价格旧了就从第一根 K 线开始看，不误报', () => {
  const t = make(undefined); t.push(97); vi.advanceTimersByTime(2000); t.push(98); vi.advanceTimersByTime(2000); expect(t.fire).not.toHaveBeenCalled(); t.push(101); vi.advanceTimersByTime(2000); expect(t.fire).toHaveBeenCalledTimes(1);
  const same = make(undefined); same.push(100); vi.advanceTimersByTime(2000); expect(same.fire).not.toHaveBeenCalled(); same.push(102); same.push(100); vi.advanceTimersByTime(2000); expect(same.fire).toHaveBeenCalledTimes(1);
  const a: AlertInput = { ...A, rule: { kind: 'price', cross: 'up', value: 100 } }, above = make(undefined, () => a as Alert, a); above.push(102); expect(above.stop).toHaveBeenCalled(); above.push(99); vi.advanceTimersByTime(2000); expect(above.fire).not.toHaveBeenCalled();
});
