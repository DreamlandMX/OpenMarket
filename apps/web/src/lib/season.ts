import type { Candle } from '@om/shared';

const DAY = 864e5;
export interface Season { year: number; /** 年中才有数据，从这一天算起 */ from?: number; /** 在一年里的位置 0 到 1，和比年初涨跌百分之几 */ points: { x: number; pct: number; time: number }[] }
/** 每年从年初算起的涨跌。年中才有数据的那年从第一天算起。最新的一年在最前 */
export function seasons(bars: readonly Candle[], count = 3): Season[] {
  const years = new Map<number, Candle[]>(); for (const b of bars) { const y = new Date(b.time).getUTCFullYear(); (years.get(y) ?? years.set(y, []).get(y)!).push(b); }
  return [...years].sort((a, b) => b[0] - a[0]).slice(0, count).flatMap(([year, list]) => {
    const start = Date.UTC(year, 0, 1), size = Date.UTC(year + 1, 0, 1) - start, before = years.get(year - 1)?.at(-1), base = before && start - before.time <= 5 * DAY ? before.close : list[0]!.open, late = !(before && start - before.time <= 5 * DAY) && list[0]!.time - start > 7 * DAY;
    // 只有几天的看不出什么
    if (late && list.length < 20) return [];
    return base > 0 ? [{ year, ...(late && { from: list[0]!.time }), points: [...(late ? [] : [{ x: 0, pct: 0, time: start }]), ...list.map(b => ({ x: (b.time - start) / size, pct: (b.close / base - 1) * 100, time: b.time }))] }] : [];
  });
}
