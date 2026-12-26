import { expect, it, vi } from 'vitest';
vi.mock('klinecharts', () => ({ registerIndicator() {}, registerYAxis() {} }));
import { compute, indicatorOf, type Candle, type Instrument } from '@om/shared';
import { canBell, canEvery, create, everyOf, foreign, isOutside, nameOf, parse, type Added } from './indicators.ts';
import { correlation, endsOf, latest, oiPeriod, Outside, settled, stretched, type Sources } from './outside.ts';

const M = 6e4, H = 36e5, D = 864e5, T = Date.UTC(2026, 0, 5), bars = (n: number, ms: number, f: (i: number) => number = i => 100 + Math.sin(i / 5) * 9 + i / 7): Candle[] => Array.from({ length: n }, (_, i) => ({ time: T + i * ms, open: f(i) - 1, high: f(i) + 2, low: f(i) - 2, close: f(i), volume: 1 }));
const own = (b: Candle[]) => b.map(({ time: timestamp, ...x }) => ({ ...x, timestamp }));
it('日线均线放到小时图上：只用已经收盘的日线，不提前露出当天的', () => {
  const days = bars(60, D), hours = Array.from({ length: 60 * 24 }, (_, i) => ({ timestamp: T + i * H })), a = { ...create('MA', []), params: [5], every: '1d' } as Added, want = compute(indicatorOf('MA')!, own(days), [5]);
  const rows = stretched(a, [a], '1d', days, endsOf(hours, '1h'), T + 60 * D); for (const i of [0, 22, 23, 24, 200, 215, 1439]) { const day = Math.floor((i + 1) / 24) - 1; expect(rows[i]!.v, String(i)).toEqual(day < 0 ? undefined : want[day]!.v); }
  // 最后一天还没收完时，收盘的只到前一天
  expect(stretched(a, [a], '1d', days, endsOf(hours, '1h'), T + 59 * D + 5 * H).at(-1)!.v).toBe(want[58]!.v);
});
it('相关性：和逐段直接算的一样，同涨同跌是 1，反着来是 -1，缺的根跳过', () => {
  let s = 5; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647 - 0.5, x = [100], y = [50]; for (let i = 1; i < 80; i++) { x.push(x[i - 1]! * (1 + rnd() / 20)); y.push(y[i - 1]! * (1 + rnd() / 20)); }
  const b = x.map((close, i) => ({ timestamp: T + i * M, close })), at = (v: number[]) => (t: number) => v[(t - T) / M], got = correlation(b, at(y), 10), rate = (v: number[], i: number) => v[i]! / v[i - 1]! - 1;
  expect(got[9]).toBeUndefined(); for (const i of [10, 33, 79]) { const p = Array.from({ length: 10 }, (_, k) => rate(x, i - k)), q = Array.from({ length: 10 }, (_, k) => rate(y, i - k)), m = (v: number[]) => v.reduce((a, c) => a + c) / 10, a = m(p), c = m(q); expect(got[i]).toBeCloseTo(m(p.map((v, k) => (v - a) * (q[k]! - c))) / Math.sqrt(m(p.map(v => (v - a) ** 2)) * m(q.map(v => (v - c) ** 2))), 8); }
  expect(correlation(b, at(x.map(v => v * 3)), 10).at(-1)).toBeCloseTo(1); const back = [100]; for (let i = 1; i < 80; i++) back.push(back[i - 1]! * (1 - rate(x, i))); expect(correlation(b, at(back), 10).at(-1)).toBeCloseTo(-1); expect(correlation(b, () => 5, 10).at(-1)).toBeUndefined();
  const holes = correlation(b, t => (t - T) / M % 7 === 3 ? undefined : at(x)(t), 10); expect(holes[3]).toBeUndefined(); expect(holes.at(-1)).toBeCloseTo(1);
});
it('资金费率：一根里结算几次取平均，没结算的接着用上次的', () => { expect(settled([[10, 1], [20, 3], [30, 5]], [5, 10, 15, 30, 40])).toEqual([undefined, 1, 1, 4, 5]); expect(settled([], [1])).toEqual([undefined]); expect(latest([1, 5, 9], [2, 5, 6])).toEqual([-1, 1, 2]); expect([M, H, 4 * H, D].map(oiPeriod)).toEqual(['5m', '1H', '1H', '4H']); });
it('周期跟着来源走，存了能读回来，坏的不要', () => {
  const rsi = { ...create('RSI', []), every: '1d' } as Added, ma = create('MA', [rsi], rsi), items = [rsi, ma]; expect(canEvery(rsi, items)).toBe(true); expect(canEvery(ma, items)).toBe(false); expect(everyOf(ma, items)).toBe('1d'); expect(isOutside(ma, items, '15m')).toBe(true); expect(isOutside(ma, items, '1d')).toBe(false); expect(nameOf(rsi, items)).toContain('日线');
  const corr = create('CORR', []); expect(corr.with).toBeDefined(); expect(nameOf(corr, [corr])).toContain('BTC'); expect(canBell(corr)).toBe(false); expect(canEvery(corr, [corr])).toBe(false); expect(isOutside(corr, [corr], '1h')).toBe(true);
  const back = parse(JSON.stringify({ items: [rsi, corr, { ...create('MA', []), every: '乱写' }], favorites: ['CORR', '没有'] })); expect(back.items[0]!.every).toBe('1d'); expect(back.items[1]!.with).toEqual(corr.with); expect(back.items[2]!.every).toBeUndefined(); expect(back.favorites).toEqual(['CORR']);
});
it('取数：一直取到图的最左边再多一段，换图时停掉，取不到时说明原因', async () => {
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => { queueMicrotask(f); return 1; }); vi.stubGlobal('cancelAnimationFrame', () => {});
  const days = bars(900, D), asked: (number | undefined)[] = []; let stopped = 0;
  const source: Sources = { page: async (_id, _i, to) => { asked.push(to); const list = days.filter(b => to === undefined || b.time < to).slice(-200); return { candles: list, hasMore: list[0]!.time > T }; }, follow: () => () => { stopped++; }, points: async () => ({ points: [], hasMore: false, none: '现货没有资金费率' }), reports: async () => [{ end: '2026-03-31', at: '2026-04-20', eps: 2 }] };
  const o = new Outside(source, () => {}, () => T + 900 * D), a = { ...create('MA', []), every: '1d' } as Added, fund = create('FUNDING', [a]), eps = create('EPS', [a, fund]), i = { id: 'hl:BTC', kind: 'crypto-perp' } as unknown as Instrument, off = o.attach({ getIndicators: () => [], overrideIndicator() {} } as never);
  o.set([a, fund, eps], i, '1h'); expect(o.note(fund)).toBe('正在取数据'); o.reach(T + 650 * D); await vi.waitFor(() => { expect(asked).toHaveLength(3); expect(o.note(fund)).toBe('现货没有资金费率'); expect(o.note(eps)).toBe(''); });
  const rows = (x: Added, t: number) => foreign.get(o.remote(x)!.key)!([{ timestamp: t, open: 1, high: 1, low: 1, close: 1 }] as never) as Record<string, number>[]; expect(rows(eps, Date.UTC(2026, 3, 20, 20))[0]!.v).toBe(2); expect(rows(eps, Date.UTC(2026, 3, 19))[0]!.v).toBeUndefined(); expect(rows(a, T + 700 * D)[0]!.v).toBeTypeOf('number');
  off(); expect(stopped).toBe(1); expect(o.remote(a)).toBeUndefined(); vi.unstubAllGlobals();
});
