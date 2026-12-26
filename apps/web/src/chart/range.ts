import type { Drawing, Interval } from '@om/shared';

const DAY = 864e5;
/** 快捷范围。周期按“一屏大约 250 到 500 根”挑选。 */
export const RANGES = [
  { label: '1天', title: '最近 1 天', interval: '5m', from: (t: number) => t - DAY },
  { label: '5天', title: '最近 5 天', interval: '15m', from: (t: number) => t - 5 * DAY },
  { label: '1月', title: '最近 1 个月', interval: '2h', from: (t: number) => t - 30 * DAY },
  { label: '3月', title: '最近 3 个月', interval: '8h', from: (t: number) => t - 91 * DAY },
  { label: '6月', title: '最近 6 个月', interval: '12h', from: (t: number) => t - 182 * DAY },
  { label: '今年', title: '今年以来', interval: '1d', from: (t: number) => Date.UTC(new Date(t).getUTCFullYear(), 0, 1) },
  { label: '1年', title: '最近 1 年', interval: '1d', from: (t: number) => t - 365 * DAY },
  { label: '5年', title: '最近 5 年', interval: '1w', from: (t: number) => t - 1826 * DAY },
  { label: '全部', title: '全部历史', interval: '1M', from: () => 0 },
] as const satisfies readonly { label: string; title: string; interval: Interval; from: (now: number) => number }[];
export type RangeRequest = { from: number; id: number };
/** jump 是用户选的日期：限制往回取多少根，跳到后标亮。drawing 是在画线列表里点的那条，已经看得到就不动 */
export type SeekRequest = RangeRequest & { jump?: boolean; drawing?: Drawing };

/** 剩余时间，例如 01:32:26 或 6 天 03:20:11 */
export function countdown(ms: number): string {
  if (ms <= 0) return '';
  const s = Math.floor(ms / 1000), p = (n: number) => String(n).padStart(2, '0'), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600);
  const tail = `${p(Math.floor(s % 3600 / 60))}:${p(s % 60)}`;
  return d ? `${d}天 ${p(h)}:${tail}` : h ? `${p(h)}:${tail}` : tail;
}
