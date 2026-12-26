import { expect, it, vi } from 'vitest';
import type { Script } from '@om/shared';
import { USUAL, withColor } from '../chart/look.ts';

// 图表库一加载就要用 window
vi.stubGlobal('window', globalThis);
const { create } = await import('../chart/indicators.ts'), { countOf, indicatorBody, indicatorsOf, lookBody, lookOf, same, takeIndicators } = await import('./templates.ts');

const script = (id: string, name: string): Script => ({ id, source: `indicator("${name}")`, on: false, hidden: false, inputs: {} });
const wire = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
it('外观存取后一样，坏的内容退回默认', () => {
  const look = { ...withColor(withColor(USUAL, 'dark', 'down', '#112233'), 'dark', 'up', '#abcdef'), gradient: true, textSize: 14 }, body = wire(lookBody(look));
  expect(lookOf(body)).toEqual(look); expect(same('look', body, lookBody(look))).toBe(true); expect(same('look', body, lookBody(USUAL))).toBe(false); expect(lookOf({ textSize: 'x', colors: 5 })).toEqual(USUAL);
});
it('指标套用后内容一样，编号是新的，参数和颜色都在', () => {
  const ma = { ...create('MA', []), params: [33], width: 3, hidden: true }, vol = create('VOL', []), body = wire(indicatorBody([ma, vol], { b: true, a: false }, [script('a', '甲'), script('b', '乙')]));
  const got = takeIndicators(body, [script('a', '改了名'), script('b', '乙')]); expect(got.items.map(x => x.code)).toEqual(['MA', 'VOL']); expect(got.items[0]).toMatchObject({ params: [33], width: 3, hidden: true }); expect(got.items[0]!.id).not.toBe(ma.id);
  expect(got.uses).toEqual({ b: true, a: false }); expect(got.gone).toEqual([]); expect(same('indicators', body, indicatorBody(got.items, got.uses, [script('a', '改了名'), script('b', '乙')]))).toBe(true); expect(countOf(body)).toBe('2 个指标，2 个脚本');
});
it('删掉的脚本跳过并说出名字；坏的内容不报错', () => {
  const body = wire(indicatorBody([], { a: false, b: false }, [script('a', '甲'), script('b', '乙')])); expect(takeIndicators(body, [script('b', '乙')])).toEqual({ items: [], uses: { b: false }, gone: ['甲'] });
  expect(indicatorsOf({ items: [{ code: 'NOPE', id: 'x' }, 5], scripts: [null, {}] })).toEqual({ items: [], scripts: [] }); expect(countOf({})).toBe('没有指标');
});
it('套用时来源跟着换编号，还认得是同一个模板', () => {
  const rsi = create('RSI', []), ma = create('MA', [rsi], rsi), body = indicatorBody([rsi, ma], {}, []), got = takeIndicators(body, []).items;
  expect(got[1]!.from).toEqual({ id: got[0]!.id, line: (ma.from as { line: string }).line }); expect(got[0]!.id).not.toBe(rsi.id); expect(same('indicators', body, indicatorBody(got, {}, []))).toBe(true); expect(same('indicators', body, indicatorBody([rsi, { ...ma, from: 'high' }], {}, []))).toBe(false);
});
it('模板记住格子排法和脚本上的指标；脚本删了，套在上面的一起跳过', () => {
  const rsi = create('RSI', []), on = create('MA', [rsi], { pine: 'a', line: 'p', main: false, name: '甲' }), items = [rsi, on], stack = { order: [`ind_${rsi.id}`, 'candle_pane', 'pine_a', 'ind_old'], shut: ['ind_old'], merged: ['pine_a'] }, all = [script('a', '甲')], body = wire(indicatorBody(items, { a: false }, all, stack));
  const got = takeIndicators(body, all); expect(got.stack).toEqual({ order: [`ind_${got.items[0]!.id}`, 'candle_pane', 'pine_a'], shut: [], merged: ['pine_a'] }); expect(got.items[1]!.from).toEqual(on.from);
  expect(same('indicators', body, indicatorBody(got.items, got.uses, all, got.stack))).toBe(true); expect(same('indicators', body, indicatorBody(got.items, got.uses, all, { order: [], shut: [] }))).toBe(false);
  expect(takeIndicators(body, []).items).toHaveLength(1); expect(takeIndicators(wire(indicatorBody(items, { a: false }, all)), all).stack).toBeUndefined();
});
