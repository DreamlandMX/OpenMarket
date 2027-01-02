import { expect, it } from 'vitest';
import { capture } from './capture.ts';

it('存档能把数组、Map、Set 和对象里的内容都还原，多出来的属性去掉', () => {
  const inner = { n: 1, list: [1, 2, 3] }, root: Record<string, any> = { inner, twin: { n: 5, list: ['a'] }, map: new Map([['k', inner]]), set: new Set([1, 2]), deep: [[1], [2]], nan: NaN }, skipped = { n: 1 }; root.skipped = skipped;
  Object.defineProperty(root, 'fixed', { value: 7, enumerable: true, writable: false }); Object.defineProperty(root, 'calc', { get: () => inner.n, enumerable: true, configurable: true });
  const back = capture(root, [skipped]);
  for (let round = 0; round < 2; round++) {
    inner.n = 9; inner.list.push(4); inner.list[0] = 0; root.twin.extra = 1; delete root.twin.n; root.map.set('x', 1); root.map.delete('k'); root.set.clear(); root.deep[0].length = 0; root.deep = []; root.more = 1; skipped.n = 2; back();
    expect(root.inner).toBe(inner); expect(inner).toEqual({ n: 1, list: [1, 2, 3] }); expect(root.twin).toEqual({ n: 5, list: ['a'] }); expect([...root.map]).toEqual([['k', inner]]); expect([...root.set]).toEqual([1, 2]); expect(root.deep).toEqual([[1], [2]]); expect(root.nan).toBeNaN(); expect('more' in root).toBe(false); expect(root.fixed).toBe(7); expect(root.calc).toBe(1); expect(skipped.n).toBe(2);
  }
});
