import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => vi.unstubAllGlobals());
it('量文字的画布用一阵就换新的，图表库量文字也走这里，不会越攒越多', async () => {
  vi.stubGlobal('window', { navigator: { userAgent: '' } }); const { utils } = await import('klinecharts'), { lendRuler, widthOf } = await import('./measure.ts');
  let made = 0, asked = 0; const createElement = () => { made++; return { getContext: () => ({ font: '', measureText(t: string) { asked++; return { width: t.length * (parseInt(this.font.split(' ')[1]!) / 2) }; } }) }; }, page = { createElement, defaultView: { devicePixelRatio: 2 } };
  vi.stubGlobal('document', page); lendRuler(); expect(page.createElement).toBe(createElement);
  expect(widthOf('12.50', 'normal 12px x')).toBe(30); expect(widthOf('12.50', 'normal 20px x')).toBe(50); const before = asked; widthOf('12.50', 'normal 12px x'); expect(asked).toBe(before);
  expect(utils.calcTextWidth('12.50', 12, 'normal', 'x')).toBe(30); expect(asked).toBe(before);
  const had = made; for (let i = 0; i < 10_000; i++) utils.calcTextWidth(`${i}.5`, 12, 'normal', 'x'); expect(made - had).toBe(5); expect(widthOf('9999.5', 'normal 12px x')).toBe(36);
});
