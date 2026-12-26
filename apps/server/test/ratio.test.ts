import { expect, it, vi } from 'vitest';
import type { Candle, Instrument, Pair, Quote } from '@om/shared';
import { Ratio, type Legwork } from '../src/market/ratio.ts';

const M = 60_000, bar = (time: number, open: number, high: number, low: number, close: number): Candle => ({ time, open, high, low, close, volume: 1 });
const flat = (time: number, v: number) => bar(time, v, v, v, v);
class Work implements Legwork {
  data = new Map<string, Candle[]>(); clock = 100 * M; on = new Map<string, (c: Candle) => void>(); quotes = new Map<string, (q: Quote) => void>(); lost = new Set<(p: string) => void>(); live = new Set(['a', 'b']); calls: string[] = []; fail = false;
  async page(id: string, i: string, to = Infinity, limit = 10) { const all = (this.data.get(`${id} ${i}`) ?? []).filter(c => c.time < to), candles = all.slice(-limit); return { candles, hasMore: candles.length > 0 }; }
  async range(id: string, i: string, from: number, to: number) { this.calls.push(`${id} ${i}`); if (this.fail) throw new Error('断网'); return (this.data.get(`${id} ${i}`) ?? []).filter(c => c.time >= from && c.time < to); }
  subscribeCandle(id: string, _i: string, f: (c: Candle) => void) { this.on.set(id, f); return () => { this.on.delete(id); }; }
  subscribeQuote(id: string, f: (q: Quote) => void) { this.quotes.set(id, f); return () => { this.quotes.delete(id); }; }
  fresh(p: string) { return this.live.has(p); }
  onResync(f: (p: string) => void) { this.lost.add(f); return () => { this.lost.delete(f); }; }
  now() { return this.clock; }
}
const legs = ['a:X', 'b:Y'] as const, pair: Pair = { op: 'ratio', legs: [...legs] }, settle = () => vi.waitFor(async () => { await new Promise(r => setTimeout(r, 5)); });

it('一页：开收按原周期，高低按 1 分钟找；某边历史短就跟短的走', async () => {
  const w = new Work(), r = new Ratio(w); w.data.set('a:X 5m', [flat(85 * M, 5), flat(90 * M, 6), bar(95 * M, 10, 20, 10, 12)]); w.data.set('b:Y 5m', [flat(90 * M, 2), bar(95 * M, 10, 20, 5, 10)]);
  for (const id of legs) w.data.set(`${id} 1m`, [95, 96, 97, 98, 99].map(t => flat(t * M, id === 'a:X' ? (t === 97 ? 14 : 10) : 10)));
  const p = await r.page(pair, '5m', undefined, 10); expect(p.candles).toEqual([{ time: 90 * M, open: 3, high: 3, low: 3, close: 3, volume: 0 }, { time: 95 * M, open: 1, high: 1.4, low: 1, close: 1.2, volume: 0 }]);
  expect(await r.page(pair, '5m', 90 * M, 10)).toEqual({ candles: [], hasMore: false });
});
it('两边整页都错开时继续往前找', async () => {
  const w = new Work(), r = new Ratio(w); w.data.set('a:X 1m', [flat(M, 4), flat(50 * M, 1), flat(51 * M, 1)]); w.data.set('b:Y 1m', [flat(M, 2), flat(60 * M, 1), flat(61 * M, 1)]);
  expect((await r.page(pair, '1m', undefined, 2)).candles.map(c => c.close)).toEqual([2]);
});
it('实时：先补上这根走过的高低，再跟着两边变；新的一根等两边都到', async () => {
  const w = new Work(), r = new Ratio(w), out: Candle[] = []; for (const [id, v] of [['a:X', 10], ['b:Y', 5]] as const) w.data.set(`${id} 1m`, [bar(100 * M, v, v * 2, v, v)]);
  w.clock = 100.5 * M; const stop = r.subscribeCandle(pair, '1m', c => out.push(c));
  w.on.get('a:X')!(bar(100 * M, 10, 20, 10, 11)); await settle(); expect(out.at(-1)).toMatchObject({ time: 100 * M, open: 2, high: 2.2, low: 2, close: 2.2 });
  w.on.get('a:X')!(bar(100 * M, 10, 20, 10, 15)); w.on.get('b:Y')!(bar(100 * M, 5, 10, 5, 10)); expect(out.at(-1)).toMatchObject({ high: 3, low: 1.5, close: 1.5 });
  const n = out.length; w.on.get('a:X')!(flat(101 * M, 12)); w.on.get('a:X')!(flat(100 * M, 99)); expect(out).toHaveLength(n);
  w.on.get('b:Y')!(flat(101 * M, 6)); expect(out.at(-1)).toEqual({ time: 101 * M, open: 2, high: 2, low: 2, close: 2, volume: 0 });
  stop(); expect(w.on.size + w.lost.size).toBe(0);
});
it('一边断开时不推，免得拿旧价格算；重连后重新接上', async () => {
  const w = new Work(), r = new Ratio(w), out: Candle[] = []; w.clock = 100.5 * M; w.data.set('a:X 1m', [flat(100 * M, 10)]); w.data.set('b:Y 1m', [flat(100 * M, 5)]);
  r.subscribeCandle(pair, '1m', c => out.push(c)); w.on.get('a:X')!(flat(100 * M, 10)); await settle(); const n = out.length; expect(n).toBeGreaterThan(0);
  w.live.delete('b'); w.on.get('a:X')!(bar(100 * M, 10, 50, 10, 50)); expect(out).toHaveLength(n);
  w.live.add('b'); w.lost.forEach(f => f('b')); w.data.set('b:Y 1m', [bar(100 * M, 5, 25, 5, 25)]); w.on.get('a:X')!(bar(100 * M, 10, 50, 10, 50)); await settle(); expect(out.at(-1)!.close).toBe(2);
});
it('取不到时隔几秒再试，一边没成交时不反复取', async () => {
  const w = new Work(), r = new Ratio(w), quiet = vi.spyOn(console, 'warn').mockImplementation(() => {}); w.fail = true; r.subscribeCandle(pair, '1m', () => {});
  for (let i = 0; i < 5; i++) { w.on.get('a:X')!(flat(100 * M, 10)); await settle(); } expect(w.calls).toHaveLength(2); quiet.mockRestore();
  w.fail = false; w.clock += 6000; for (let i = 0; i < 5; i++) { w.on.get('a:X')!(flat(100 * M, 10)); await settle(); } expect(w.calls).toHaveLength(4);
});
it('报价：两边都有才推，昨天的价格也相除，断开时不推', () => {
  const w = new Work(), out: Quote[] = [], q = (last: number, prev: number): Quote => ({ last, prev, turnover: 9 }); new Ratio(w).subscribeQuote(pair, x => out.push(x));
  w.quotes.get('a:X')!(q(10, 8)); expect(out).toEqual([]); w.quotes.get('b:Y')!(q(5, 2)); expect(out).toEqual([{ last: 2, prev: 4, turnover: 0 }]); w.live.delete('a'); w.quotes.get('b:Y')!(q(1, 2)); expect(out).toHaveLength(1);
});
it('小数位按现在的比值定，取不到时先用默认的，下次再问', async () => {
  const w = new Work(), r = new Ratio(w), i = (id: string) => ({ id, code: id.slice(2), name: id }) as Instrument; expect((await r.instrument('ratio', i('a:X'), i('b:Y'))).pricePrecision).toBe(5);
  w.data.set('a:X 1d', [flat(0, 1)]); w.data.set('b:Y 1d', [flat(0, 1000)]); expect((await r.instrument('ratio', i('a:X'), i('b:Y'))).pricePrecision).toBe(7);
});
it('小周期取不到时照样给出 K 线，用户已经换走时才报取消', async () => {
  const w = new Work(), r = new Ratio(w), quiet = vi.spyOn(console, 'warn').mockImplementation(() => {}); w.fail = true; for (const id of legs) w.data.set(`${id} 5m`, [flat(95 * M, 5)]);
  expect((await r.page(pair, '5m', undefined, 10)).candles).toHaveLength(1); await expect(r.page(pair, '5m', undefined, 10, { signal: AbortSignal.abort() })).rejects.toThrow(); quiet.mockRestore();
});
it('价差：两边相减，能是负数；小数位不用问行情', async () => {
  const w = new Work(), r = new Ratio(w), minus: Pair = { op: 'spread', legs: [...legs] }, out: Quote[] = [], bars: Candle[] = []; w.data.set('a:X 1m', [flat(99 * M, 5), flat(100 * M, 4)]); w.data.set('b:Y 1m', [flat(99 * M, 3), flat(100 * M, 6)]);
  expect((await r.page(minus, '1m', undefined, 10)).candles.map(c => c.close)).toEqual([2, -2]);
  r.subscribeQuote(minus, q => out.push(q)); w.quotes.get('a:X')!({ last: 10, prev: 8, turnover: 0 }); w.quotes.get('b:Y')!({ last: 12.5, prev: 8, turnover: 0 }); expect(out).toEqual([{ last: -2.5, prev: 0, turnover: 0 }]);
  r.subscribeCandle(minus, '1m', c => bars.push(c)); w.on.get('a:X')!(flat(100 * M, 4)); w.on.get('b:Y')!(flat(100 * M, 6)); await settle(); w.on.get('a:X')!(bar(100 * M, 4, 9, 4, 9)); expect(bars.at(-1)).toMatchObject({ open: -2, close: 3 });
  const i = (id: string, pricePrecision: number) => ({ id, code: id.slice(2), name: id, pricePrecision }) as Instrument; w.calls = []; expect((await r.instrument('spread', i('a:X', 1), i('b:Y', 3))).pricePrecision).toBe(3); expect(w.calls).toEqual([]);
});
it('三个品种：一页、报价和正在走的一根都等三边齐了才算', async () => {
  const w = new Work(), r = new Ratio(w), three: Pair = { op: 'ratio', legs: ['a:X', 'b:Y', 'b:Z'] }, out: Quote[] = [], bars: Candle[] = [];
  for (const [id, v] of [['a:X', 24], ['b:Y', 3], ['b:Z', 2]] as const) w.data.set(`${id} 1m`, [flat(99 * M, v), flat(100 * M, v)]);
  expect((await r.page(three, '1m', undefined, 10)).candles.map(c => c.close)).toEqual([4, 4]);
  const q = (last: number): Quote => ({ last, prev: last, turnover: 1 }); r.subscribeQuote(three, x => out.push(x)); w.quotes.get('a:X')!(q(24)); w.quotes.get('b:Y')!(q(3)); expect(out).toEqual([]); w.quotes.get('b:Z')!(q(2)); expect(out.at(-1)).toMatchObject({ last: 4, prev: 4 });
  r.subscribeCandle(three, '1m', c => bars.push(c)); w.on.get('a:X')!(flat(100 * M, 30)); await settle(); expect(bars.at(-1)).toMatchObject({ time: 100 * M, close: 5 });
  w.on.get('a:X')!(flat(101 * M, 30)); w.on.get('b:Y')!(flat(101 * M, 3)); const n = bars.length; expect(bars.at(-1)!.time).toBe(100 * M); w.on.get('b:Z')!(flat(101 * M, 5)); expect(bars.length).toBe(n + 1); expect(bars.at(-1)).toMatchObject({ time: 101 * M, close: 2 });
});
