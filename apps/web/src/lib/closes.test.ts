import { expect, it } from 'vitest';
import { extName, spell } from './closes.ts';

it('盘外那一列按时段改名，剩下的时间写成几天几小时几分', () => {
  expect((['pre', 'regular', 'post', 'night', 'closed'] as const).map(extName)).toEqual(['盘前', '盘前', '盘后', '夜盘', '盘外']);
  expect([1, 59 * 6e4, 36e5, 114 * 6e4, 24 * 36e5, 74 * 36e5].map(spell)).toEqual(['1 分钟', '59 分钟', '1 小时', '1 小时 54 分', '1 天', '3 天 2 小时']);
});
