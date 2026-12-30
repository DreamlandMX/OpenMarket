import { expect, it } from 'vitest';
import { EMPTY, gain, rewind, tally, trade } from './paper.ts';

it('回放里的模拟买卖：买、反手、平仓，往回退时跟着退', () => {
  let p = trade(EMPTY, 'long', 10, 100); expect(p.open).toEqual({ side: 'long', from: 10, entry: 100 }); expect(trade(p, 'long', 11, 120)).toBe(p); expect(trade(EMPTY, 'flat', 1, 1)).toBe(EMPTY);
  p = trade(p, 'short', 20, 110); expect(p.done).toHaveLength(1); expect(p.open).toEqual({ side: 'short', from: 20, entry: 110 }); p = trade(p, 'flat', 30, 121); expect(p.open).toBeNull();
  expect(gain('long', 100, 110)).toBeCloseTo(10); expect(gain('short', 110, 121)).toBeCloseTo(-10); expect(tally(p)).toMatchObject({ count: 2, won: 1 }); expect(tally(p).sum).toBeCloseTo(0);
  expect(rewind(p, 25)).toEqual({ done: [p.done[0]], open: { side: 'short', from: 20, entry: 110 } }); expect(rewind(p, 15)).toEqual({ done: [], open: { side: 'long', from: 10, entry: 100 } }); expect(rewind(p, 5)).toEqual(EMPTY);
});
