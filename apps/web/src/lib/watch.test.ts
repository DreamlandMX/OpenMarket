import { expect, test } from 'vitest';
import { groupList, gridOf, parseLook, pickRows, putInto, toggleColumn, USUAL_LOOK } from './watch.ts';

test('没存过或存坏了时用默认', () => { for (const v of [undefined, null, 3, {}, { columns: 'x', label: 1 }]) expect(parseLook(v)).toEqual(USUAL_LOOK); });
test('去掉不认识的列，按固定顺序', () => expect(parseLook({ columns: ['turnover', 'no', 'last', 'last'], label: 'name', logo: false })).toEqual({ columns: ['last', 'turnover'], label: 'name', logo: false, spark: true, sort: null }));
test('开关一列', () => { expect(toggleColumn(['last', 'pct'], 'diff')).toEqual(['last', 'diff', 'pct']); expect(toggleColumn(['last'], 'last')).toEqual([]); });
test('列宽跟着显示的列', () => expect(gridOf(['pct'])).toBe('minmax(0,1fr) 58px'));
test('自动分组：人多的在前，规定放最后的放最后，自己写的标题先不用', () => {
  const heads: Record<string, string> = { a: '甲', b: '乙', c: '乙', d: '其他', e: '其他', f: '其他' }; expect(groupList(['#我的', 'a', 'b', '#二', 'c', 'd', 'e', 'f'], id => heads[id]!, new Set(['其他']))).toEqual(['#乙', 'b', 'c', '#甲', 'a', '#其他', 'd', 'e', 'f']);
  expect(parseLook({ group: 'industry' }).group).toBe('industry'); expect(parseLook({ group: 'toString' })).toEqual(USUAL_LOOK);
});
test('加品种：放进分组的最后，放在品种下面，或者放在整张表最后', () => {
  const l = ['a', '#一', 'b', 'c', '#二', 'd']; expect(putInto(l, ['x', 'y'], '#一')).toEqual(['a', '#一', 'b', 'c', 'x', 'y', '#二', 'd']); expect(putInto(l, ['x'], '#二')).toEqual([...l, 'x']);
  expect(putInto(l, ['x'], 'b')).toEqual(['a', '#一', 'b', 'x', 'c', '#二', 'd']); expect(putInto(l, ['x', 'a', 'x'], null)).toEqual([...l, 'x']); expect(putInto(l, ['x'], '没有了')).toEqual([...l, 'x']);
});
test('多选：Ctrl 加上或去掉一个，Shift 选中间一段', () => {
  const rows = ['a', 'b', 'c', 'd'], pick = (now: string[], id: string, last: string, range: boolean) => [...pickRows(rows, new Set(now), id, last, range)].sort();
  expect(pick([], 'b', '', false)).toEqual(['b']); expect(pick(['a', 'b'], 'b', 'a', false)).toEqual(['a']); expect(pick(['d'], 'b', 'd', true)).toEqual(['b', 'c', 'd']); expect(pick([], 'c', '没有了', true)).toEqual(['c']);
});
test('移到最上面、最下面：分了组的另有本组的，几个一起移时先后不变', async () => {
  const { moveTo } = await import('./watch.ts'), l = ['#甲', 'a', 'b', 'c', '#乙', 'd', 'e', 'f'], go = (ids: string[], e: Parameters<typeof moveTo>[2], from = l) => moveTo(from, ids, e).join('');
  expect(go(['e'], 'top')).toBe('#甲eabc#乙df'); expect(go(['b'], 'bottom')).toBe('#甲ac#乙defb'); expect(go(['e'], 'groupTop')).toBe('#甲abc#乙edf'); expect(go(['a'], 'groupBottom')).toBe('#甲bca#乙def'); expect(go(['d'], 'groupBottom')).toBe('#甲abc#乙efd');
  expect(go(['f', 'b'], 'top')).toBe('#甲bfac#乙de'); expect(go(['a', 'd'], 'groupTop')).toBe(l.join('')); expect(go(['f', 'e'], 'groupTop')).toBe('#甲abc#乙efd');
  const plain = ['x', 'y', '#乙', 'z']; expect(go(['z'], 'top', plain)).toBe('zxy#乙'); expect(go(['y'], 'groupTop', plain)).toBe('yx#乙z'); expect(go(['x'], 'groupBottom', plain)).toBe('yx#乙z'); expect(go(['x', 'y', 'z'], 'top', plain)).toBe('#乙xyz'); expect(go(['没有'], 'top', plain)).toBe(plain.join(''));
});
