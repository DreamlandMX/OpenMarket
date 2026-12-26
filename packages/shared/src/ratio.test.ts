import { expect, it } from 'vitest';
import { combine, finerOf, joinInstruments, isSpread, legsOf, merge, pairId, pairInstrument, pairOf, providersOf, ratioDigits, refine, swapped } from './ratio.ts';
import type { Candle, Instrument } from './types.ts';

const M = 60_000, bar = (time: number, open: number, high: number, low: number, close: number): Candle => ({ time, open, high, low, close, volume: 5 });
it('编号：能拆开和对调，不完整、除自己、套两层的不认', () => {
  const id = pairId('ratio', 'hl:xyz:NVDA', 'bitget:BTCUSDT'); expect(legsOf(id)).toEqual(['hl:xyz:NVDA', 'bitget:BTCUSDT']); expect(swapped(id)).toBe('ratio:bitget:BTCUSDT|hl:xyz:NVDA'); expect(providersOf(id)).toEqual(['hl', 'bitget']);
  for (const bad of ['hl:BTC', 'ratio:', 'ratio:hl:BTC', 'ratio:hl:BTC|', 'ratio:hl:BTC|hl:BTC', 'ratio:a:B|c:D|a:B', 'ratio:a:A|a:B|a:C|a:D|a:E', `ratio:hl:BTC|${id}`]) expect(legsOf(bad)).toBeUndefined();
  expect(providersOf('hl:BTC')).toEqual(['hl']); expect(providersOf(pairId('ratio', 'hl:A', 'hl:B'))).toEqual(['hl']);
});
it('小数位至少留 5 位有效数字，太小的也不会变成 0', () => {
  expect([0.41497, 1.001, 0.0318967, 3e-10, 25000].map(ratioDigits)).toEqual([5, 4, 6, 14, 2]); expect(ratioDigits(NaN)).toBe(5); expect(ratioDigits(Infinity)).toBe(5);
  const i = (code: string) => ({ id: `x:${code}`, code, name: code }) as Instrument, r = pairInstrument('ratio', i('BTC/USDT'), i('NVDA'), 0.03); expect(r).toMatchObject({ code: 'BTC/NVDA', pricePrecision: 6, priceTick: 1e-6, kind: 'ratio' });
});
it('相除：只留两边都有的，高低价总包住开收价，坏数据不要', () => {
  const out = merge('ratio', [bar(0, 10, 12, 9, 11), bar(M, 11, 11, 11, 11), bar(2 * M, 10, 20, 10, 20)], [bar(0, 5, 8, 4, 5), bar(2 * M, 10, 20, 10, 10), bar(3 * M, 1, 1, 1, 1)]);
  expect(out.map(c => c.time)).toEqual([0, 2 * M]); expect(out[0]).toEqual({ time: 0, open: 2, high: 2.25, low: 1.5, close: 2.2, volume: 0 }); expect(out[1]).toMatchObject({ high: 2, low: 1 });
  expect(merge('ratio', [bar(0, 1, 1, 1, 1)], [bar(0, 0, 1, 0, 1)])).toEqual([]);
});
it('小周期只换最高和最低，缺太多时不换，正在走的那根按走过的时间算', () => {
  const whole = [{ time: 0, open: 1, high: 1.1, low: 0.9, close: 1, volume: 0 }, { time: 5 * M, open: 1, high: 1.1, low: 0.9, close: 1.05, volume: 0 }], part = (n: number, high: number) => ({ time: n * M, open: 1, high, low: 0.95, close: 1, volume: 0 });
  const got = refine(whole, [part(0, 1.3), part(5, 1.02), part(6, 1.03)], '5m', '1m', 7.5 * M);
  expect(got[0]).toEqual(whole[0]); expect(got[1]).toEqual({ ...whole[1], high: 1.05, low: 0.95 });
});
it('每个周期用多小的来找高低', () => { expect((['1m', '3m', '5m', '1h', '4h', '7m', '1d', '3d', '10d', '1w', '1M'] as const).map(finerOf)).toEqual([undefined, '1m', '1m', '15m', '1h', '1m', '1h', '1h', '1d', '1d', '1d']); });
it('价差：编号、代码、小数位取更细的，能是零和负数', () => {
  const id = pairId('spread', 'hl:A', 'hl:B'); expect(pairOf(id)).toEqual({ op: 'spread', legs: ['hl:A', 'hl:B'] }); expect(isSpread(id)).toBe(true); expect(isSpread('ratio:hl:A|hl:B')).toBe(false); expect(swapped(id)).toBe('spread:hl:B|hl:A'); expect(legsOf(`spread:hl:C|${id}`)).toBeUndefined();
  const i = (code: string, pricePrecision: number) => ({ id: `x:${code}`, code, name: code, pricePrecision }) as Instrument; expect(pairInstrument('spread', i('BTC/USDT', 1), i('NVDA', 2))).toMatchObject({ code: 'BTC-NVDA', pricePrecision: 2, kind: 'spread' });
  expect(merge('spread', [bar(0, 1, 3, 1, 2.3), bar(M, 1, 1, 1, 1)], [bar(0, 2, 2.5, 2, 2.2), bar(M, 1, 1, 1, 1)])).toEqual([{ time: 0, open: -1, high: 0.5, low: -1, close: 0.1, volume: 0 }, { time: M, open: 0, high: 0, low: 0, close: 0, volume: 0 }]);
});
it('三个以上：从左往右依次算，倒过来也行', () => {
  const id = pairId('ratio', 'hl:A', 'hl:B', 'bitget:C'); expect(legsOf(id)).toEqual(['hl:A', 'hl:B', 'bitget:C']); expect(swapped(id)).toBe('ratio:bitget:C|hl:B|hl:A'); expect(providersOf(id)).toEqual(['hl', 'bitget']);
  expect(combine('ratio', 24, 3, 2)).toBe(4); expect(combine('spread', 1, 0.7, 0.2)).toBe(0.1);
  const i = (code: string) => ({ id: `x:${code}`, code, name: code, pricePrecision: 1 }) as Instrument; expect(joinInstruments('spread', [i('A/USDT'), i('B'), i('C')])).toMatchObject({ id: 'spread:x:A/USDT|x:B|x:C', code: 'A-B-C', name: 'A/USDT − B − C' });
  expect(merge('ratio', [bar(0, 8, 8, 8, 8), bar(M, 8, 8, 8, 8)], [bar(0, 2, 2, 2, 2), bar(M, 2, 2, 2, 2)], [bar(M, 4, 4, 4, 2)])).toEqual([{ time: M, open: 1, high: 2, low: 1, close: 2, volume: 0 }]);
});
