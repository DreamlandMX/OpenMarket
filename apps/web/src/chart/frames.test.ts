import { expect, it } from 'vitest';
import { framesOf, inFrame, toggleFrame } from './frames.ts';
it('没选的就是每个周期都显示，最后一个去不掉', () => {
  expect(framesOf('mhdwM')).toBeUndefined(); expect(framesOf('dh')).toBe('hd'); expect(framesOf(3)).toBeUndefined(); expect(inFrame(undefined, '1m')).toBe(true); expect(inFrame('hd', '4h')).toBe(true); expect(inFrame('hd', '15m')).toBe(false); expect(inFrame('M', '1m')).toBe(false); expect(inFrame('M', '1M')).toBe(true);
  expect(toggleFrame(undefined, 'm')).toBe('hdwM'); expect(toggleFrame('d', 'd')).toBe('d'); expect(toggleFrame('hdwM', 'm')).toBeUndefined();
});
