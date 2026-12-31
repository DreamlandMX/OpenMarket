import { expect, it } from 'vitest';
import { MAX_LISTS, type WatchList } from '@om/shared';
import { alsoElsewhere, comeBack, orderLists, readOrder, shift } from './listOrder.ts';

const list = (id: string, items: string[] = [], name = id): WatchList => ({ id, name, items }), ids = (all: readonly WatchList[]) => all.map(l => l.id).join('');
it('按自己排的先后，没排过的放最后，已经删掉的不管', () => {
  const all = [list('a'), list('b'), list('c'), list('d')]; expect(ids(orderLists(all, []))).toBe('abcd'); expect(ids(orderLists(all, ['c', '没了', 'a']))).toBe('cabd');
  expect(shift(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']); expect(shift(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
});
it('存着的先后坏了就当没排过', () => { for (const bad of [null, '{', '{"a":1}', 'null']) expect(readOrder(bad)).toEqual([]); expect(readOrder('["a","a",3,"b"]')).toEqual(['a', 'b']); });
it('撤销删除：名字被用了加序号，已经回来的不重复，放不下就不动', () => {
  const now = [list('a', [], '股票')], gone = [list('b', ['x'], '股票'), list('a')]; expect(comeBack(now, gone)).toEqual([list('b', ['x'], '股票 2')]);
  expect(comeBack(Array.from({ length: MAX_LISTS }, (_, i) => list(`n${i}`)), [list('b')])).toBeNull();
});
it('删之前算出有几个别的表里也有，分组标题不算', () => {
  const all = [list('a', ['#组', 'x', 'y']), list('b', ['#组', 'x', 'z']), list('c', ['z'])]; expect(alsoElsewhere(['a'], all)).toBe(1); expect(alsoElsewhere(['a', 'b'], all)).toBe(1); expect(alsoElsewhere(['a', 'b', 'c'], all)).toBe(0);
});
