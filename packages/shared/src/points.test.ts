import { expect, it } from 'vitest';
import { isAlertInput, isOrders, needsScript, pieceOf, ruleText, signalsOf, type AlertRule } from './alerts.ts';
import { earningDates } from './company.ts';
import { DATA_INDICATORS, indicatorOf, INDICATORS } from './indicators.ts';
import { perEight, type Point } from './points.ts';
import { techOf } from './tech.ts';

const H = 36e5;
it('资金费率换算成每 8 小时，间隔中途变了也对', () => {
  const got = perEight([[0, 0.0001], [8 * H, 0.0001], [12 * H, 0.0001], [13 * H, 0.0001], [14 * H + 5, 0.0001]] as Point[]).map(p => +p[1].toFixed(6)); expect(got).toEqual([0.01, 0.01, 0.02, 0.08, 0.08]); expect(perEight([[5, 0.0002]])[0]![1]).toBeCloseTo(0.02);
});
it('要另外取数的指标查得到，但不能拿来建提醒', () => {
  expect(DATA_INDICATORS.map(d => d.code)).toEqual(['CORR', 'FUNDING', 'OI', 'FIN', 'EPS']); for (const d of DATA_INDICATORS) { expect(indicatorOf(d.code)).toBe(d); expect(INDICATORS).not.toContain(d); expect(isAlertInput({ id: 'a', symbol: 'hl:BTC', interval: '1h', when: 'once', note: '', sound: true, on: true, rule: { kind: 'indicator', code: d.code, params: d.params.map(p => p.min), line: d.lines[0]!.key, cross: 'up', value: 1 } })).toBe(false); }
});
it('策略脚本能盯买卖信号，普通指标没有', () => {
  expect(signalsOf('//@version=6\nstrategy("a")\nstrategy.entry("L", strategy.long)').orders).toBe(true); expect(signalsOf('indicator("a")\n// strategy("x")\nplot(strategy.equity)').orders).toBe(false);
  const rule: AlertRule = { kind: 'script', name: 'S', source: 'strategy("a")', inputs: {}, signal: '@buy' }; expect(isOrders('@buy')).toBe(true); expect(isOrders('')).toBe(false); expect(pieceOf(rule)!.orders).toBe(true); expect(pieceOf({ ...rule, signal: 'Buy' })!.orders).toBeUndefined(); expect(needsScript({ rule })).toBe(true); expect(ruleText(rule)).toBe('S：策略只看买入（开多、平空）');
});
it('下次财报按去年同一季推算', () => { expect(earningDates({ reports: ['2026-10-21', '2026-07-22', '2026-04-22', '2026-01-28'] }, Date.parse('2026-12-25'))).toEqual({ next: '2027-01-27', last: '2026-10-21' }); expect(earningDates({ reports: [] }, 0)).toEqual({ next: undefined, last: undefined }); });

const bar = (close: number, i: number, volume = 10, high = close + 1, low = close - 1) => ({ time: i * 6e4, open: close, high, low, close, volume });
it('筛选用的新高新低、放量、布林位置和 MACD', () => {
  const flat = Array.from({ length: 100 }, (_, i) => bar(100 + Math.sin(i) * 2, i)), end = (b: ReturnType<typeof bar>) => techOf([...flat, b])!;
  expect(end(bar(110, 100))).toMatchObject({ high: 60, macd: 'up' }); expect(end(bar(110, 100)).low).toBeUndefined(); expect(end(bar(90, 100))).toMatchObject({ low: 60, macd: 'down' }); expect(end(bar(100, 100)).high).toBeUndefined(); expect(end(bar(110, 100)).band).toBeGreaterThan(100); expect(end(bar(90, 100)).band).toBeLessThan(0);
  expect(end(bar(100, 100, 30)).surge).toBeCloseTo(3); expect(techOf([...flat, bar(100, 100, 50), bar(100, 101, 1)])!.surge).toBeCloseTo(5); expect(techOf([...flat, bar(100, 100, 50), bar(100, 101, 1), bar(100, 102, 1)])!.surge).toBeLessThan(1);
  const long = Array.from({ length: 250 }, (_, i) => bar(100, i)); expect(techOf([...long, bar(101.5, 250)])!.high).toBe(250); expect(techOf([bar(500, 0), ...long.slice(0, 200).map((b, i) => ({ ...b, time: (i + 1) * 6e4 })), bar(102, 201)])!.high).toBe(60);
});
