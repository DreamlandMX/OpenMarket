/** 隔一段时间记一次的数值：资金费率、持仓量。按时间从旧到新 */
export type Point = [time: number, value: number];
export interface PointPage { points: Point[]; /** 前面还有更早的 */ hasMore: boolean; /** 用的是哪一家的数据 */ from?: string; /** 为什么没有 */ none?: string }
/** 持仓量多久记一次。长的往前留得久，短的够新 */
export const OI_PERIODS = { '5m': 3e5, '1H': 36e5, '4H': 144e5, '1D': 864e5 } as const;
export type OiPeriod = keyof typeof OI_PERIODS;
/** 资金费率结算的间隔各家各时段不一样，统一换算成每 8 小时百分之几。间隔从前后两次的时间看出来 */
export function perEight(points: readonly Point[]): Point[] {
  return points.map(([t, v], i) => {
    const gap = i ? t - points[i - 1]![0] : points[1] ? points[1][0] - t : 288e5, hours = [1, 2, 4, 8].find(h => gap < h * 36e5 * 1.25) ?? 8;
    return [t, v * 100 * 8 / hours];
  });
}
