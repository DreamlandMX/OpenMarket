/** 自选表里现在从上到下显示的品种，按排序、筛选和收起后的样子。表没开着时是空的 */
export const shownRows: { ids: readonly string[] | null } = { ids: null };
/** 自选表里的下一个或上一个，到头了接着从另一头来。现在的不在表里时，往下是第一个，往上是最后一个 */
export function stepSymbol(ids: readonly string[], now: string, step: 1 | -1): string | undefined {
  const all = ids.filter(x => !x.startsWith('#') && !x.startsWith('tv-row:')), i = all.indexOf(now); if (!all.length) return undefined;
  return i < 0 ? all.at(step > 0 ? 0 : -1) : all[(i + step + all.length) % all.length];
}
