import { expect, it } from 'vitest';
import type { Candle } from '@om/shared';
import { Recent } from './recent.ts';
import { Via } from './via.ts';

it('换了一家才通知，第一次知道和没有来源的都不通知', () => {
  const v = new Via(), moved: string[] = []; v.onMove((id, i) => moved.push(`${id} ${i}`)); v.note('hl:BTC', '1h', {}); v.note('us:AAPL', '1h', { via: 'alpaca' }); v.note('us:AAPL', '1h', { via: 'alpaca' }); v.note('us:AAPL', '1d', { via: 'twelve' }); expect(moved).toEqual([]); v.note('us:AAPL', '1h', { via: 'twelve', halted: '用满了' }); expect(moved).toEqual(['us:AAPL 1h']); const one = v.get('us:AAPL', '1h'); expect(one).toEqual({ id: 'twelve', halted: '用满了' }); v.note('us:AAPL', '1h', { via: 'twelve', halted: '用满了' }); expect(v.get('us:AAPL', '1h')).toBe(one); expect(v.get('hl:BTC', '1h')).toBeUndefined();
});
it('换了一家，留着的旧图不再用', async () => {
  let n = 0; const bar = (close: number): Candle[] => [{ time: 1000, open: 1, high: 1, low: 1, close, volume: 1 }], r = new Recent(async () => bar(++n), () => 2000); expect((await r.prime('us:AAPL', '1h'))[0]!.close).toBe(1); expect((await r.prime('us:AAPL', '1h'))[0]!.close).toBe(1); r.drop('us:AAPL'); expect((await r.prime('us:AAPL', '1h'))[0]!.close).toBe(2);
});
