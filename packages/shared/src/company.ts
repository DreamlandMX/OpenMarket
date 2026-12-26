/** 一个季度的财报。end 是季度最后一天，没公布的项目没有 */
export interface Quarter { end: string; eps?: number; revenue?: number; income?: number; /** 每股分红 */ dividend?: number; /** 实际付出的分红总额 */ paid?: number }
/** 画在图上的历史财报。at 是公布那天 */
export interface Past { end: string; at: string; eps?: number; revenue?: number; income?: number }
/** 公司资料。没有的项目空着 */
export interface Profile { /** 证监会的行业编号 */ sic?: string; exchange?: string; city?: string; /** 财年在几月结束 */ yearEnd?: number; /** 最近几次发布财报的日期，从新到旧 */ reports: string[] }
export interface Company { name: string; profile?: Profile; /** 从旧到新，最多 5 个。没有能用的数据时是空的 */ quarters: Quarter[]; shares?: number; /** 能查到的全部季度，从旧到新 */ history?: Past[]; /** 最近一次财报的提交日期 */ filed: string }
/** 最近四个季度加起来。缺一个季度就不算，免得算少 */
export function lastYear(c: Company, key: 'eps' | 'dividend' | 'income' | 'paid'): number | undefined {
  const q = c.quarters.slice(-4); if (q.length < 4 || Date.parse(q[3]!.end) - Date.parse(q[0]!.end) > 290 * 864e5) return undefined;
  if (q.some(x => x[key] === undefined)) return undefined;
  return q.reduce((s, x) => s + (x[key] ?? 0), 0);
}
/** 下次发财报大概在哪天：去年同一季的日期往后推 52 周，星期几不变。推不出来或者已经过了就没有 */
export function nextReport(p: Profile, now: number): string | undefined {
  const [last, , , year] = p.reports.map(d => Date.parse(d)); if (last === undefined || year === undefined || last - year < 230 * 864e5 || last - year > 310 * 864e5) return undefined;
  const at = year + 364 * 864e5; return at > last + 45 * 864e5 && at >= Math.floor(now / 864e5) * 864e5 ? new Date(at).toISOString().slice(0, 10) : undefined;
}
/** 财报日历里的一家公司。last 是最近发过的日期，从新到旧 */
export interface Earning { name: string; reports: string[] }
/** 一家公司和今天有关的两个日期：下一次（推算的）和上一次 */
export function earningDates(e: Pick<Earning, 'reports'>, now: number): { next: string | undefined; last: string | undefined } { return { next: nextReport({ reports: e.reports }, now), last: e.reports[0] }; }
/** 近一年每股分红。逐季的数不全时，用实付总额除以股数 */
export function dividendOf(c: Company): number | undefined {
  const own = lastYear(c, 'dividend'), paid = lastYear(c, 'paid'), v = own ?? (paid !== undefined && c.shares ? paid / c.shares : undefined);
  return v !== undefined && v > 0 ? v : undefined;
}
