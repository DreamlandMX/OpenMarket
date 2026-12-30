import { expect, it } from 'vitest';
import { dragSpeed } from './dragScroll.ts';
it('拖到边上才滚，越靠边越快；拖到外面不远也滚，太远就停', () => {
  const v = (y: number) => dragSpeed(y, 100, 600); expect(v(350)).toBe(0); expect(v(160)).toBe(0); expect(v(540)).toBe(0);
  expect(v(150)).toBeLessThan(0); expect(v(110)).toBeLessThan(v(150)); expect(v(590)).toBeGreaterThan(v(550)); expect(v(550)).toBeGreaterThan(0); expect(v(60)).toBe(-1100); expect(v(640)).toBe(1100); expect(v(10)).toBe(0); expect(v(700)).toBe(0);
  // 很矮的列表中间也要有不滚的地方
  expect(dragSpeed(45, 0, 90)).toBe(0); expect(dragSpeed(5, 0, 90)).toBeLessThan(0);
});
