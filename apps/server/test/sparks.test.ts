import { expect, it } from 'vitest';
import { Sparks } from '../src/market/sparks.ts';

const H = 3600_000, wait = () => new Promise(r => setTimeout(r, 5));
const make = (over: Partial<{ fail: boolean }> = {}) => { const s = { now: 1000 * H, calls: [] as string[], most: 0, live: 0, fail: false, ...over }; const market = { has: (id: string) => id.startsWith('a:'), page: async (id: string) => { s.calls.push(id); s.live++; s.most = Math.max(s.most, s.live); await new Promise(r => setTimeout(r, 1)); s.live--; if (s.fail) throw new Error('断网'); return { candles: [40, 3, 2, 1].map((n, i) => ({ time: s.now - n * H, open: 1, high: 1, low: 1, close: i, volume: 1 })), hasMore: true }; } }; return { s, k: new Sparks(market as never, () => s.now) }; };

it('先说还在取，取到后给最近 24 小时的，十五分钟内不再取', async () => {
  const { s, k } = make(); expect(k.get(['a:1', 'b:9'])).toEqual({ 'a:1': null, 'b:9': [] }); expect(k.get(['a:1'])['a:1']).toBeNull(); await wait(); expect(k.get(['a:1'])['a:1']).toEqual([1, 2, 3]); expect(s.calls).toEqual(['a:1']);
  s.now += 16 * 60_000; expect(k.get(['a:1'])['a:1']).toEqual([1, 2, 3]); await wait(); expect(s.calls).toHaveLength(2);
});
it('一次问很多个，同时只取三个，每个只取一次', async () => { const { s, k } = make(), ids = Array.from({ length: 40 }, (_, i) => `a:${i}`); k.get(ids); k.get(ids); await new Promise(r => setTimeout(r, 400)); expect(s.most).toBe(3); expect(s.calls).toHaveLength(40); });
it('取不到时隔一分钟才再取，一直问也不会一直取', async () => { const { s, k } = make({ fail: true }); for (let i = 0; i < 20; i++) { expect(k.get(['a:1'])['a:1']).toBeNull(); await wait(); } expect(s.calls).toHaveLength(1); s.now += 61_000; k.get(['a:1']); expect(s.calls).toHaveLength(2); });
it('刚问的先取：滑到下面时，不用等上面滑过去的', async () => { const { s, k } = make(), ids = Array.from({ length: 30 }, (_, i) => `a:${i}`); k.get(ids); k.get(['a:28', 'a:29']); await new Promise(r => setTimeout(r, 300)); expect(s.calls.slice(3, 5)).toEqual(['a:28', 'a:29']); expect(new Set(s.calls).size).toBe(30); expect(s.calls).toHaveLength(30); });
