import { expect, it, vi } from 'vitest';
const made = vi.hoisted(() => ({ axis: null as any }));
vi.mock('klinecharts', () => ({ registerYAxis: (a: any) => { if (a.name === 'om_log') made.axis = a; } }));
import { applyAxis, candleRange, gapsOf, roomFor, percentRange, fromLog, isFlipped, logRange, logTicks, straight, toLog } from './axis.ts';

it('对数：来回换算不变，零和负数不出错', () => {
  for (const v of [0.0000123, 1, 188.1, 120_000]) expect(fromLog(toLog(v)) / v).toBeCloseTo(1, 10);
  expect(Number.isFinite(toLog(0)) && Number.isFinite(toLog(-5))).toBe(true);
  const r = made.axis.createRange({ defaultRange: { from: -3, to: 100, range: 103 } });
  expect(r.from).toBe(0.1); expect(r.realTo).toBe(2); expect(r.realRange).toBeCloseTo(3);
});
it.each([[0.00002, 0.002], [3, 90], [20_000, 126_000]])('对数刻度 %d 到 %d：均匀、取整、位置和数字对得上', (from, to) => {
  const a = toLog(from), b = toLog(to), h = 500, ticks = logTicks(a, b, h), gaps = ticks.slice(1).map((t, i) => ticks[i]!.coord - t.coord);
  expect(ticks.length).toBeGreaterThan(6); expect(Math.min(...gaps.map(Math.abs))).toBeGreaterThan(30); expect(Math.max(...gaps.map(Math.abs))).toBeLessThan(80);
  for (const t of ticks) { expect(Math.abs((1 - (toLog(+t.value) - a) / (b - a)) * h - t.coord)).toBeLessThan(1); expect(t.text.replaceAll(',', '')).toBe(t.value); }
  const flipped = logTicks(a, b, h, true); expect(+flipped[0]!.value).toBeLessThan(+flipped.at(-1)!.value);
});
it('翻转时留白对调，对数坐标上斜线按比例走', () => {
  const k = { overrideYAxis: vi.fn(), getYAxes: () => [{ name: 'om_log', reverse: true }] } as any;
  applyAxis(k, 'log', true, 120); expect(k.overrideYAxis).toHaveBeenCalledWith({ paneId: 'candle_pane', name: 'om_log', reverse: true, position: 'right', gap: { top: 0.1, bottom: 120 } });
  expect(isFlipped(k)).toBe(true); expect(isFlipped(null)).toBe(false);
  const s = straight(k); expect(s.from((s.to(10) + s.to(1000)) / 2)).toBeCloseTo(100);
  const n = straight(null); expect(n.from((n.to(10) + n.to(1000)) / 2)).toBe(505);
});
it('拖动和缩放对数轴：范围始终大于零，平移不改变倍数', () => {
  const base = made.axis.createRange({ defaultRange: { from: 10, to: 1000 } });
  const wide = logRange(base, { from: 10 - 495, to: 1000 + 495 }); expect([wide.from, wide.to].map(v => +v.toFixed(3))).toEqual([1, 10000]);
  const up = logRange(base, { from: 505, to: 1495 }); expect(up.to / up.from).toBeCloseTo(100); expect(up.from).toBeCloseTo(100);
});
it('只按 K 线留地方：不管指标给的范围；只看收盘价的图形用收盘价', () => {
  const d = { from: 0, to: 500, range: 500, realFrom: 0, realTo: 500, realRange: 500, displayFrom: 0, displayTo: 500, displayRange: 500 }, bars = [{ high: 12, low: 8, close: 10 }, { high: 15, low: 9, close: 14 }];
  expect(candleRange(bars, false, d)).toMatchObject({ from: 8, to: 15 }); expect(candleRange(bars, true, d)).toMatchObject({ from: 10, to: 14 }); expect(candleRange([], false, d)).toBe(d);
});
it('指数坐标：最左边那根是 100', () => { expect(percentRange({ from: 90, to: 120 }, 100, null, 100)).toMatchObject({ realFrom: expect.closeTo(90, 9), realTo: expect.closeTo(120, 9) }); expect(percentRange({ from: 90, to: 120 }, 100, null)).toMatchObject({ realTo: expect.closeTo(20, 9) }); });
it('上下留白：选了百分之几，屏幕上就占百分之几', () => {
  const share = (g: { top: number; bottom: number }, h: number) => { const [t, b] = [g.top, g.bottom].map(n => n >= 1 ? n / h : n) as [number, number], all = 1 + t + b; return [t / all * 100, b / all * 100]; };
  for (const T of [0, 5, 30]) for (const B of [0, 10, 30]) { const g = gapsOf({ padTop: T, padBottom: B }, 120, 600), [t, b] = share(g, 600); expect(t).toBeCloseTo(T); expect(b).toBeCloseTo(B); expect(Math.max(g.top, g.bottom)).toBeLessThan(1); }
  expect(share(gapsOf({ padTop: 25, padBottom: null }, 120, 600), 600)[0]).toBeCloseTo(25); const usual = share(gapsOf({ padTop: null, padBottom: null }, 120, 600), 600), low = share(gapsOf({ padTop: null, padBottom: 25 }, 120, 600), 600); expect(low[1]).toBeCloseTo(25); expect(low[0]).toBeCloseTo(usual[0]!);
  expect(gapsOf({ padTop: null, padBottom: null }, 120, 600)).toEqual({ top: 120, bottom: 0.1 }); expect(gapsOf({ padTop: null, padBottom: null }, 0, 600)).toEqual({ top: 0.2, bottom: 0.1 });
});
it('自动留白：矮的图也让得开文字，高的图和原来一样', () => {
  const free = (text: number, h: number) => { const t = roomFor(text, h) / h; return t / (1.1 + t) * h; };
  expect(free(74, 262)).toBeGreaterThan(73); expect(roomFor(74, 650)).toBe(130); expect(free(500, 262)).toBeLessThan(262 * 0.32);
});
