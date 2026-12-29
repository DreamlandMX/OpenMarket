import { expect, it } from 'vitest';
import type { Instrument } from '@om/shared';
import { bigOnes, movers } from './today.ts';
const inst = (id: string, underlying: string) => ({ id, code: underlying, underlying, name: underlying, kind: 'stock-perp' }) as unknown as Instrument;
it('大盘按叫法的先后找，没有的不显示', () => { expect(bigOnes([inst('a:1', 'US500'), inst('b:1', 'SP500'), inst('b:2', 'BTC'), inst('c:1', 'BTC')]).map(x => [x.name, x.i.id])).toEqual([['标普 500', 'b:1'], ['比特币', 'b:2']]); expect(bigOnes([])).toEqual([]); });
it('涨跌最多的各几个，没有行情的、重复的、没动的不算', () => {
  const all = [['a:1', 'A', 110], ['a:2', 'B', 90], ['a:3', 'C', 120], ['a:4', 'D', 100], ['b:1', 'A', 150], ['a:5', 'E', 80]] as const, byId = new Map(all.map(([id, u]) => [id as string, inst(id, u)])), quote = (id: string) => { const x = all.find(a => a[0] === id); return x && id !== 'a:3' ? { last: x[2], prev: 100, turnover: 1 } : undefined; };
  const m = movers(['#组', ...byId.keys(), '没有'], byId, quote, 1); expect(m.up.map(x => x.i.id)).toEqual(['a:1']); expect(m.down.map(x => x.i.id)).toEqual(['a:5']); expect(movers([...byId.keys()], byId, quote).down).toHaveLength(2);
});
