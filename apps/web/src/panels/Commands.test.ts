import { expect, test } from 'vitest';
import { rank } from './Commands.tsx';

const c = (name: string, group = '', alias = '') => ({ id: name, name, group, alias, run() {} });
test('完全一样的最前，其次开头，再是名字里有，最后是别的叫法', () => {
  expect([rank(c('趋势线'), '趋势线'), rank(c('趋势线'), '趋势'), rank(c('自动趋势线'), '趋势'), rank(c('射线', '', '看趋势'), '趋势'), rank(c('射线'), '趋势')]).toEqual([0, 1, 2, 3, -1]);
  expect(rank(c('指数移动平均', '添加指标', 'EMA 均线'), 'ema 指标')).toBe(3); expect(rank(c('任何'), '  ')).toBe(0);
});
