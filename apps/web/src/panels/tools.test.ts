import { expect, it } from 'vitest';
import { DRAWING_POINTS } from '@om/shared';
import { GROUPS, TOOLS } from './tools.ts';

it('每个画图工具都在菜单里，用途简短且不重复', () => {
  const listed = GROUPS.flatMap(g => g.sections.flatMap(([, tools]) => tools));
  expect([...listed].sort()).toEqual(Object.keys(DRAWING_POINTS).sort()); expect(listed).toHaveLength(89);
  const uses = Object.values(TOOLS).map(t => t.use);
  expect(new Set(uses).size).toBe(uses.length); expect(uses.filter(u => u.length < 6 || u.length > 30)).toEqual([]);
});
it('填写位置：没动过的保持原样，不四舍五入', async () => {
  const { readPoints, askTime, askPrice, pointName } = await import('./DrawPoints.ts'), t = Date.UTC(2026, 11, 25), d = { id: 'a', tool: 'trend', color: '#ffffff', width: 1, points: [{ time: t + 1, value: 1.23456 }, { time: t, value: 2 }] } as never, first = [{ price: '1.23', time: '2026-12-25' }, { price: '2', time: '2026-12-25' }];
  expect(readPoints(d, first, first, true)).toEqual([{ time: t + 1, value: 1.23456 }, { time: t, value: 2 }]); expect(readPoints(d, [{ price: '3', time: '2026-12-24' }, { price: ' ', time: '2026-12-25' }], first, true)).toEqual([{ time: t - 864e5, value: 3 }, { time: t, value: NaN }]);
  expect([askTime('hline', 0), askPrice('hline'), askTime('vline', 0), askPrice('vline'), askTime('long', 2)]).toEqual([false, true, true, false, false]); expect(pointName(d, 1)).toBe('终点');
});
