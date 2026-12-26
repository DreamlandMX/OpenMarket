import { YIELD_AREAS, type YieldArea, type YieldDay } from '@om/shared';

/** 最新一天，和它以前几天的那一天。那天没有就往前找最近的 */
export const pickDays = (all: readonly YieldDay[]): { name: string; d: YieldDay }[] => { const last = all.at(-1); if (!last) return []; const back = (n: number) => { const day = new Date(Date.parse(last.day) - n * 864e5).toISOString().slice(0, 10); return all.findLast(d => d.day <= day); }; return [{ name: '最新', d: last }, { name: '一个月前', d: back(30) }, { name: '一年前', d: back(365) }].filter((x): x is { name: string; d: YieldDay } => !!x.d); };
/** 选的那天，那天没有就用前面最近的一天。超过十天没有的不算 */
export const dayAt = (all: readonly YieldDay[], day: string): YieldDay | undefined => { const d = all.findLast(x => x.day <= day); return d && Date.parse(day) - Date.parse(d.day) <= 10 * 864e5 ? d : undefined; };
export interface Line { name: string; d: YieldDay }
/** 要画哪几条。只看美国时是最新和以前几天，加上选的那天；选了几个国家就画同一天的 */
export function linesOf(got: Readonly<Partial<Record<string, readonly YieldDay[]>>>, areas: readonly YieldArea[], day: string): Line[] {
  const pick = (a: YieldArea) => day ? dayAt(got[`${a} ${day}`] ?? [], day) : got[a]?.at(-1);
  if (areas.length > 1 || areas[0] !== 'us') return areas.flatMap(a => { const d = pick(a); return d ? [{ name: YIELD_AREAS[a], d }] : []; });
  const chosen = day ? pick('us') : undefined; return [...pickDays(got.us ?? []), ...(chosen ? [{ name: '选的那天', d: chosen }] : [])];
}
