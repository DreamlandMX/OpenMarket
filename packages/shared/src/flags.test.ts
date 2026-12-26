import { expect, test } from 'vitest';
import { isFlags, keepFlags } from './flags.ts';

test('只认得固定的几种颜色', () => {
  expect(isFlags({})).toBe(true); expect(isFlags({ 'hl:BTC': 'red' })).toBe(true);
  for (const v of [null, [], 'red', { a: 'url(x)' }, { a: null }, { a: 1 }]) expect(isFlags(v)).toBe(false);
});
test('移出自选的品种不再有颜色', () => expect(keepFlags({ a: 'red', b: 'blue', '#组': 'pink' }, ['#组', 'b'])).toEqual({ b: 'blue' }));
