import { expect, it } from 'vitest';
import type { Candle } from '@om/shared';
import { Scanner } from '../src/market/scan.ts';

const bars = Array.from({ length: 260 }, (_, i): Candle => ({ time: i * 60_000, open: 100, high: 101 + i, low: 99, close: 100 + i, volume: 1 })), settle = () => new Promise(r => setTimeout(r, 5));
it('每个数据源最多四个一起取，算好的留着，没人问就停', async () => {
  let now = 0, open: { id: string; done: (v?: unknown) => void }[] = [], calls = 0; const s = new Scanner({ has: () => true, page: (id: string) => { calls++; return new Promise((ok, no) => open.push({ id, done: e => e ? no(e) : ok({ candles: bars, hasMore: true } as never) })); } } as never, () => now), ids = [...Array.from({ length: 6 }, (_, i) => `a:${i}`), 'b:0'];
  expect(s.ask(ids, '1d')).toEqual({ rows: {}, left: 7 }); expect(open.map(o => o.id).sort()).toEqual(['a:0', 'a:1', 'a:2', 'a:3', 'b:0']);
  open.splice(0).forEach(o => o.done()); await settle(); const mid = s.ask(ids, '1d'); expect(mid.left).toBe(2); expect(mid.rows['a:0']!.rsi).toBe(100); open.splice(0).forEach((o, i) => o.done(i ? new Error('断网') : undefined)); await settle();
  const end = s.ask(ids, '1d'); expect(end.left).toBe(0); expect(end.rows['a:5']).toBeNull(); expect(calls).toBe(7); now = 61_000; expect(s.ask(ids, '1d').left).toBe(1); open.splice(0).forEach(o => o.done()); await settle(); expect(s.ask(ids, '1d').rows['a:5']).not.toBeNull();
  now = 11 * 60_000 + 5000; const before = calls; expect(s.ask(ids, '1d').left).toBeGreaterThan(0); now += 20_000; open.splice(0).forEach(o => o.done()); await settle(); expect(calls - before).toBeLessThanOrEqual(5);
});
