import type { Chart } from 'klinecharts';

interface Space { bar: number; gapBar: number; halfGapBar: number }
interface Store { _barSpace: number; _gapBarSpace: number; _calcOptimalBarSpace(): void; coordinateToFloatIndex(x: number): number; dataIndexToCoordinate(i: number): number }
type Draw = (x: number, prices: number[], space: Space, colors: string[], correction: number) => { attrs: unknown }[];
interface View { _createSolidBar: Draw; _createStrokeBar: Draw }

/** 两根之间只留 1 点的细缝。left 和 next 是这一根和下一根的左边 */
export const bodyOf = (left: number, next: number) => ({ x: left, width: Math.max(1, next - left - 1) });
/** 图表库按比例留空，放大以后空得很宽。这里改成一直只有一条细缝，成交量柱也一样。用到了它没公开的东西，升级 klinecharts 时要检查 */
export function tighten(k: Chart) {
  const inner = k as unknown as { getChartStore?(): Store; _candlePane?: { getMainWidget(): { _candleBarView?: View } } }, store = inner.getChartStore?.(), view = inner._candlePane?.getMainWidget()._candleBarView; if (!store?._calcOptimalBarSpace || !view?._createSolidBar || !view._createStrokeBar) { console.warn('图表库换了写法，K 线间距没有改'); return; }
  store._calcOptimalBarSpace = function () { this._gapBarSpace = Math.max(1, Math.floor(this._barSpace) - 1); }; store._calcOptimalBarSpace();
  /** 每根占的地方不是整数，左右两边各自取整，细缝才一样宽 */
  const body = (x: number, space: Space) => { const i = Math.round(store.coordinateToFloatIndex(x) - 0.5), n = [i, i - 1, i + 1].find(j => store.dataIndexToCoordinate(j) === x) ?? i; return space.bar < 3 ? undefined : bodyOf(store.dataIndexToCoordinate(n - 0.5), store.dataIndexToCoordinate(n + 0.5)); };
  for (const name of ['_createSolidBar', '_createStrokeBar'] as const) { const draw = view[name]; view[name] = function (x, prices, space, colors, correction) { const made = draw.call(this, x, prices, space, colors, correction), at = body(x, space), box = made.at(-1)!; if (!at) return made; Object.assign(box.attrs as object, at); /* 影线跟着实体居中 */ for (const wick of [made[0]!.attrs].flat() as { x: number }[]) if (made[0] !== box) wick.x = at.x + ((at.width - 1) >> 1); return made; }; }
}
