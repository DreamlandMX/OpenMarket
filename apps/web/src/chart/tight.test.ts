import { expect, it } from 'vitest';
import type { Chart } from 'klinecharts';
import { tighten } from './tight.ts';

/** 和图表库一样的算法：位置取整，每根的宽度可以带小数 */
function fake(bar: number) {
  const store = { _barSpace: bar, _gapBarSpace: 0, _calcOptimalBarSpace() {}, coordinateToFloatIndex: (x: number) => 100 - (1000 - x) / bar, dataIndexToCoordinate: (i: number) => Math.floor(1000 - (100 - i - 0.5) * bar + 0.5) };
  const draw = (x: number) => [{ attrs: { x } }, { attrs: { x: 0, width: 0, y: 5 } }], view = { _createSolidBar: draw, _createStrokeBar: draw }; tighten({ getChartStore: () => store, _candlePane: { getMainWidget: () => ({ _candleBarView: view }) } } as unknown as Chart);
  const space = { bar, gapBar: store._gapBarSpace, halfGapBar: Math.floor(store._gapBarSpace / 2) }; return { store, at: (i: number) => { const x = store.dataIndexToCoordinate(i); const made = (view._createSolidBar as unknown as (...a: unknown[]) => { attrs: { x: number; width: number; y: number } }[])(x, [], space, [], 0); return { wick: made[0]!.attrs.x, box: made.at(-1)!.attrs }; } };
}
it('放多大都只有 1 点的细缝，影线在中间', () => {
  for (const bar of [3, 3.7, 5.5, 7.25, 10, 13.4, 22.3, 50, 121.9]) { const f = fake(bar); for (let i = 60; i < 99; i++) { const { wick, box } = f.at(i), next = f.at(i + 1).box; expect(next.x - box.x - box.width, `${bar} ${i}`).toBe(1); expect(Math.abs(box.x + box.width / 2 - wick - 0.5)).toBeLessThanOrEqual(0.5); expect(box.y).toBe(5); } }
});
it('缩到很小时交给图表库画；成交量柱也留细缝', () => { expect(fake(2).at(80).box.width).toBe(0); expect([1, 2.5, 8, 22.3].map(b => fake(b).store._gapBarSpace)).toEqual([1, 1, 7, 21]); });
