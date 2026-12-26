import { expect, it } from 'vitest';
import { flipped, formulaOf, parseFormula, spell } from './formula.ts';
import { combine, isSpread, joinInstruments, legsOf, merge, pairId, pairOf, swapped } from './ratio.ts';
import type { Instrument } from './types.ts';

it('先乘除后加减，从左往右，括号优先', () => {
  const run = (t: string, ...v: number[]) => formulaOf(t)?.run(v); expect(run('A+B*C', 1, 2, 3)).toBe(7); expect(run('A/B/C', 24, 3, 2)).toBe(4); expect(run('A-B-C', 9, 3, 2)).toBe(4); expect(run('A/(A+B)*100', 3, 1)).toBe(75); expect(run('1/A', 4)).toBe(0.25); expect(run('A*0.5', 4)).toBe(2);
});
it('写错的不收：空的、少括号、跳过字母、没有品种、别的字、太长', () => {
  for (const t of ['', 'A+', '(A', 'A)', 'A+C', '1+2', 'AB', 'A;B', 'alert(A)', '-A', 'A**B', 'A'.padEnd(130, '+A')]) expect(formulaOf(t), t).toBeNull();
});
it('写法和反过来', () => {
  expect(spell('A/(A+B)*100', ['BTC', 'ETH'])).toBe('BTC/(BTC+ETH)*100'); expect(parseFormula('btc + eth')).toEqual({ formula: 'A+B', sides: ['btc', 'eth'] });
  expect(flipped('A+B')).toBe('1/(A+B)'); expect(flipped(flipped('A+B'))).toBe('A+B'); expect(flipped(flipped('A-B*C'))).toBe('A-B*C'); expect(flipped('1/(A)*(B)')).toBe('1/(1/(A)*(B))');
});
it('编号存取一样；品种个数对不上、重复、套一层的不收；带减法的能是负数', () => {
  const id = pairId('=A/(A+B)*100', 'hl:BTC', 'hl:ETH'); expect(id).toBe('calc:A/(A+B)*100|hl:BTC|hl:ETH'); expect(pairOf(id)).toEqual({ op: '=A/(A+B)*100', legs: ['hl:BTC', 'hl:ETH'] }); expect(swapped(swapped(id))).toBe(id);
  for (const bad of ['calc:A+B|hl:BTC', 'calc:A|hl:A|hl:B', 'calc:A+B|hl:A|hl:A', 'calc:A+B|hl:A|ratio:x', 'calc:x|hl:A', 'calc:']) expect(legsOf(bad), bad).toBeUndefined();
  expect(isSpread('calc:A+B-C|hl:A|hl:B|hl:C')).toBe(true); expect(isSpread('calc:A+B|hl:A-1|hl:B')).toBe(false); expect(combine('=A-B', 0.3, 0.1)).toBe(0.2); expect(combine('=1/A', 0)).toBe(Infinity);
});
it('合成 K 线：最高最低包住开收，除以零的那根不要；小数位', () => {
  const bar = (time: number, o: number, h: number, l: number, c: number) => ({ time, open: o, high: h, low: l, close: c, volume: 1 });
  expect(merge('=A+B', [bar(0, 1, 3, 1, 2), bar(1, 1, 1, 1, 1)], [bar(0, 10, 10, 9, 9)])).toEqual([{ time: 0, open: 11, high: 13, low: 10, close: 11, volume: 0 }]); expect(merge('=1/A', [bar(0, 0, 1, 0, 1)])).toEqual([]);
  const i = (code: string) => ({ id: `x:${code}`, code, name: code, pricePrecision: 1 }) as Instrument; expect(joinInstruments('=A*2', [i('A')], 0.03).pricePrecision).toBe(6); expect(joinInstruments('=A+A-B', [i('A'), i('B')], 0.03).pricePrecision).toBe(1); expect(joinInstruments('=A/B-1', [i('A'), i('B')], -0.03).pricePrecision).toBe(6);
});
