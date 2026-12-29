import { afterEach, expect, it, vi } from 'vitest';
import { Store } from '../src/db/store.ts';
import { Market } from '../src/market/market.ts';
import { Fake } from './fake.ts';

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });
it('品种名单第一次没取到，几秒后就再试；一直不行时越隔越久', async () => {
  vi.useFakeTimers(); vi.spyOn(console, 'warn').mockImplementation(() => {});
  const p = new Fake(), real = p.listInstruments.bind(p), at: number[] = [], t0 = Date.now(); let down = 5;
  p.listInstruments = async () => { at.push((Date.now() - t0) / 1000); if (down-- > 0) throw new Error('断网'); return real(); };
  const m = new Market(new Store(':memory:'), [p]); let told = 0; m.onInstruments(() => told++); m.start();
  await vi.advanceTimersByTimeAsync(4_000); expect(at).toEqual([0, 3]); expect(m.has('hl:BTC')).toBe(false);
  await vi.advanceTimersByTimeAsync(200_000); expect(at).toEqual([0, 3, 13, 43, 103, 163]); expect(m.has('hl:BTC')).toBe(true); expect(told).toBe(1); m.stop();
});
