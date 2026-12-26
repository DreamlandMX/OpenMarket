import { expect, it } from 'vitest';
import { isBackupId, isPageSettings } from './backup.ts';
import { compute, indicatorOf } from './indicators.ts';
import { techOf } from './tech.ts';

const bars = (closes: number[]) => closes.map((close, i) => ({ time: i * 60_000, open: close, high: close + 1, low: close - 1, close, volume: 10 })), wave = Array.from({ length: 260 }, (_, i) => 100 + 20 * Math.sin(i / 9) + i / 10);
it('和图上的指标算得一样', () => {
  const b = bars(wave), t = techOf(b)!, list = b.map(({ time, ...x }) => ({ ...x, timestamp: time })), at = (code: string, n: number) => compute(indicatorOf(code)!, list, [n]).at(-1)!.v!;
  expect(t.rsi).toBe(at('RSI', 14)); for (const n of [20, 50, 200] as const) expect(t[`off${n}`]).toBeCloseTo((wave.at(-1)! / at('MA', n) - 1) * 100, 10); expect(t.grade).toBeTypeOf('number');
});
it('刚站上、刚跌破只看最近几根，历史短的就没有那一项', () => {
  const down = Array.from({ length: 60 }, (_, i) => 200 - i); expect(techOf(bars([...down, 200]))!.cross20).toBe('up'); expect(techOf(bars([...down, 200, 200, 200, 200, 200]))!.cross20).toBeUndefined(); expect(techOf(bars([...down.toReversed(), 100]))!.cross20).toBe('down');
  const short = techOf(bars(down))!; expect(short.off200).toBeUndefined(); expect(short.gold).toBeUndefined(); expect(techOf(bars(down.slice(0, 10)))).toBeNull();
  const v = [...Array.from({ length: 220 }, (_, i) => 400 - i), ...Array.from({ length: 200 }, (_, i) => 180 + 3 * i)]; let golds = 0; for (let n = 230; n < v.length; n++) if (techOf(bars(v.slice(0, n)))!.gold === 'up') golds++; expect(golds).toBe(5);
});
it('备份的编号和页面设置检查', () => { expect(['day-2026-12-24', 'before-1782000000000'].every(isBackupId)).toBe(true); expect(['../x', 'day-1', 'day-2026-12-24/..', 3].some(isBackupId)).toBe(false); expect(isPageSettings({ 'om.view': '1' })).toBe(true); expect(isPageSettings({ view: '1' })).toBe(false); expect(isPageSettings({ 'om.a': 1 })).toBe(false); });
