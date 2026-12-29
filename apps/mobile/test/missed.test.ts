import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Alert, AlertInput, Candle } from '@om/shared';
import { catchMissed } from '../src/missed.ts';

const A: AlertInput = { id: 'a', symbol: 'binance:BTCUSDT', interval: '1m', rule: { kind: 'price', cross: 'any', value: 100 }, when: 'once', note: '', sound: true, on: true };
const bar = (close: number): Candle => ({ time: 0, open: close, high: close, low: close, close, volume: 1 });
const make = (from: number, now: () => Alert | undefined = () => A as Alert) => { let push = (_: number) => {}; const stop = vi.fn(), fire = vi.fn(); catchMissed({ subscribeCandle: (_, __, f) => { push = p => f(bar(p)); return stop; }, get: now, fire }, A, from); return { push: (p: number) => push(p), stop, fire }; };
beforeEach(() => { vi.useFakeTimers(); }); afterEach(() => { vi.useRealTimers(); });

it('引擎没响时补响一次', () => { const t = make(102); t.push(101); vi.advanceTimersByTime(2000); expect(t.fire).not.toHaveBeenCalled(); t.push(99); t.push(98); vi.advanceTimersByTime(2000); expect(t.fire).toHaveBeenCalledTimes(1); expect(t.fire.mock.calls[0]![1]).toBe(99); expect(t.stop).toHaveBeenCalled(); });
it('往上越过也算', () => { const t = make(98); t.push(100); vi.advanceTimersByTime(2000); expect(t.fire).toHaveBeenCalledTimes(1); });
it('引擎已经响过、提醒删了或停用了，都不再响', () => { for (const now of [{ ...A, on: false, hit: 5 } as Alert, { ...A, on: false } as Alert, undefined]) { const t = make(102, () => now); t.push(99); vi.advanceTimersByTime(2000); expect(t.fire).not.toHaveBeenCalled(); } });
it('一分钟后交还给引擎', () => { const t = make(102); vi.advanceTimersByTime(61_000); expect(t.stop).toHaveBeenCalled(); t.push(99); vi.advanceTimersByTime(2000); expect(t.fire).not.toHaveBeenCalled(); });
