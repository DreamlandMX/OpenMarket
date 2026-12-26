import type { Alert, AlertEvent, SymbolId } from '@om/shared';

export const ALERT_SORTS = { new: '新建的在前', old: '早建的在前', code: '按品种', hit: '刚触发的在前', state: '运行中的在前' } as const;
export type AlertSort = keyof typeof ALERT_SORTS;
export const isAlertSort = (v: unknown): v is AlertSort => typeof v === 'string' && Object.hasOwn(ALERT_SORTS, v);
export interface AlertView { text: string; sort: AlertSort; /** 只看这个品种的，空的是全部 */ only: SymbolId | '' }
/** 搜索、筛选、排序。words 是这条提醒里能搜到的字，who 是品种或自选表的名字，covers 是盯整张表时表里有没有这个品种 */
export function arrangeAlerts(all: readonly Alert[], v: AlertView, words: (a: Alert) => string, who: (a: Alert) => string, covers: (a: Alert, id: SymbolId) => boolean): Alert[] {
  const parts = v.text.toLowerCase().split(/\s+/).filter(Boolean), at = new Map(all.map((a, i) => [a, i])), later = (a: Alert, b: Alert) => at.get(b)! - at.get(a)!;
  const kept = all.filter(a => (!v.only || (a.list ? covers(a, v.only) : a.symbol === v.only)) && (!parts.length || (w => parts.every(p => w.includes(p)))(words(a).toLowerCase())));
  const by: Record<AlertSort, (a: Alert, b: Alert) => number> = { new: later, old: (a, b) => -later(a, b), code: (a, b) => who(a).localeCompare(who(b), 'zh') || later(a, b), hit: (a, b) => (b.hit ?? 0) - (a.hit ?? 0) || later(a, b), state: (a, b) => +b.on - +a.on || later(a, b) };
  return kept.sort(by[v.sort]);
}
/** 一个一个做，都做完再说有几个没成 */
export async function forEach<T>(all: readonly T[], job: (x: T) => Promise<unknown>): Promise<string> {
  let failed = 0, why = ''; for (const x of all) try { await job(x); } catch (e) { failed++; why = (e as Error).message; } return failed ? `有 ${failed} 条没有改成：${why}` : '';
}
/** 角上最多留几条，再早的只在记录里 */
export const MAX_POPS = 200;
/** 新的在前。平时只露出最新的一条，点“显示更多”才全部列出来 */
export const popsNow = (list: readonly AlertEvent[], all: boolean) => ({ shown: all ? list : list.slice(0, 1), more: all ? 0 : Math.max(0, list.length - 1) });
