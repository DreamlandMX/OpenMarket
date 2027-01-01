import { describe, expect, it } from 'vitest';
import { aggregate, baseOf, floorTime, intervalOf, isInterval, isValidCandle, mergeRanges, missingRanges, nextTime, type Candle } from './index.ts';

const t = (s: string) => Date.parse(`${s}Z`), c = (time: number, open: number, high: number, low: number, close: number, volume = 1): Candle => ({ time, open, high, low, close, volume });

describe('周期对齐', () => {
  it('周线从周一开始', () => {
    expect(floorTime('1w', t('2026-12-23T18:00'))).toBe(t('2026-12-21T00:00'));
    expect(floorTime('1w', t('2026-12-21T00:00'))).toBe(t('2026-12-21T00:00'));
    expect(floorTime('1w', t('2026-12-20T23:59'))).toBe(t('2026-12-14T00:00'));
  });
  it('月线按自然月，跨年正确', () => {
    expect(floorTime('1M', t('2026-12-31T23:59'))).toBe(t('2026-12-01T00:00'));
    expect(nextTime('1M', t('2026-12-01T00:00'))).toBe(t('2027-01-01T00:00'));
    expect(nextTime('1M', t('2027-02-01T00:00'))).toBe(t('2027-03-01T00:00'));
  });
  it('日内周期', () => {
    expect(floorTime('15m', t('2026-12-23T18:44'))).toBe(t('2026-12-23T18:30'));
    expect(floorTime('4h', t('2026-12-23T18:44'))).toBe(t('2026-12-23T16:00'));
  });
});

describe('自己定的周期', () => {
  it('写法统一，乱填的不收', () => {
    expect([intervalOf(60, 'm'), intervalOf(90, 'm'), intervalOf(1440, 'm'), intervalOf(24, 'h'), intervalOf(7, 'd'), intervalOf(12, 'M')]).toEqual(['1h', '90m', '1d', '1d', '1w', '12M']);
    for (const [n, u] of [[0, 'm'], [1441, 'm'], [1.5, 'h'], [NaN, 'd'], [13, 'M'], [-2, 'm']] as const) expect(intervalOf(n, u)).toBeUndefined();
    expect(['13m', '12M', '2w', '1m'].every(isInterval)).toBe(true); for (const x of ['60m', '07m', '0m', '13', '99999m', '13M', '1y', "1m' or 1", 5, null, ['1m']]) expect(isInterval(x), String(x)).toBe(false);
  });
  it('除不尽一天的，每天 0 点重新起算，最后一根短一些', () => {
    expect(floorTime('13m', t('2026-12-23T23:59'))).toBe(t('2026-12-23T23:50')); expect(nextTime('13m', t('2026-12-23T23:50'))).toBe(t('2026-12-24T00:00'));
    expect(floorTime('13m', t('2026-12-24T00:12'))).toBe(t('2026-12-24T00:00')); expect(floorTime('5h', t('2026-12-23T21:00'))).toBe(t('2026-12-23T20:00')); expect(nextTime('5h', t('2026-12-23T20:00'))).toBe(t('2026-12-24T00:00'));
  });
  it('每根的下一根正好接上', () => { for (const i of ['2m', '13m', '26m', '45m', '7h', '3d', '10d', '2w', '5M', '12M'] as const) { let at = floorTime(i, t('2025-11-30T07:00')); for (let n = 0; n < 200; n++) { const next = nextTime(i, at); expect(floorTime(i, next), i).toBe(next); expect(floorTime(i, next - 1), i).toBe(at); at = next; } } });
  it('多个月跨年从 1 月重新起算', () => { expect(floorTime('5M', t('2026-12-20T00:00'))).toBe(t('2026-11-01T00:00')); expect(nextTime('5M', t('2026-11-01T00:00'))).toBe(t('2027-01-01T00:00')); expect(floorTime('12M', t('2026-12-20T00:00'))).toBe(t('2026-01-01T00:00')); });
  it('用能整除的最大现成周期合成', () => {
    expect((['1h', '10m', '13m', '21m', '45m', '3h', '6h', '90m', '2w', '12M'] as const).map(i => baseOf(i))).toEqual([undefined, '5m', '1m', '3m', '15m', '1h', '2h', '30m', '1d', '1d']);
    expect(baseOf('8h', ['8h', '1w'])).toBe('4h'); expect(baseOf('16h', ['8h', '1w'])).toBe('4h'); expect(baseOf('1w', ['1w'])).toBe('1d'); expect(baseOf('1d', ['8h', '12h', '1d', '1w'])).toBe('4h'); expect(baseOf('1M', ['4h', '8h', '12h', '1d', '3d', '1w', '1M'])).toBe('2h');
  });
});

describe('合成', () => {
  it('开高低收和成交量，跨月分开', () => {
    const out = aggregate([c(t('2026-11-29T00:00'), 10, 12, 9, 11, 1), c(t('2026-11-30T00:00'), 11, 15, 10, 14, 2), c(t('2026-12-01T00:00'), 14, 14, 8, 9, 4)], '1M');
    expect(out).toEqual([c(t('2026-11-01T00:00'), 10, 15, 9, 14, 3), c(t('2026-12-01T00:00'), 14, 14, 8, 9, 4)]);
  });
  it('不改动输入', () => { const a = [c(0, 1, 2, 1, 2), c(60_000, 2, 9, 1, 3)], copy = a.map(x => ({ ...x })); aggregate(a, '5m'); expect(a).toEqual(copy); });
});

describe('异常 K 线', () => {
  it.each([[c(0, 1, 2, 1, 2), true], [c(0, 1, 0.5, 1, 1), false], [c(0, 1, 2, 0, 1), false], [c(0, NaN, 2, 1, 1), false], [c(0, 1, 2, 1, 3), false], [c(0, 1, 2, 1, 1, -1), false]])('%#', (x, ok) => expect(isValidCandle(x)).toBe(ok));
});

describe('时间段', () => {
  it('找出缺口', () => {
    expect(missingRanges([0, 100], [])).toEqual([[0, 100]]);
    expect(missingRanges([0, 100], [[50, 70], [10, 20]])).toEqual([[0, 10], [20, 50], [70, 100]]);
    expect(missingRanges([20, 60], [[0, 30], [55, 90]])).toEqual([[30, 55]]);
    expect(missingRanges([20, 60], [[0, 90]])).toEqual([]);
  });
  it('合并相邻和重叠', () => expect(mergeRanges([[20, 30], [0, 10], [10, 15], [25, 40]])).toEqual([[0, 15], [20, 40]]));
});
