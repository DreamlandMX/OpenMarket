import { cellOf, niceStep, valueArea } from '@om/shared';

interface Bar { timestamp: number; high: number; low: number }
/** 一段时间的分布。rows 从最低那一格往上，每格写着哪几个时间块到过这个价 */
export interface Session { from: number; to: number; /** 最低那一格是第几格 */ low: number; rows: number[][]; /** 时间块最多的那一格 */ peak: number; /** 价值区：大部分时间所在的价位，从第几格到第几格 */ area: [number, number] }
export interface Tpo { step: number; sessions: Session[]; /** 一块是多长时间 */ block: number }
const HOUR = 36e5, DAY = 864e5;
/** 按什么分段 */
export const SPANS = { day: '每天', week: '每周', month: '每月', year: '每年' } as const;
export type Span = keyof typeof SPANS;
/** 一个字母几分钟，一段分成几格，价值区包住百分之几。0 是自动 */
export const BLOCKS = [0, 15, 30, 60, 120, 240] as const, ROWS = [12, 24, 48, 96] as const, AREAS = [50, 60, 68, 70, 75, 80, 90] as const;
export const SPAN_MS: Record<Span, number> = { day: DAY, week: 7 * DAY, month: 30 * DAY, year: 365 * DAY };
/** 自动：1 小时以下按天，再到日线以下按周，日线按月，周线以上按年。选的比一根 K 线还短时也用自动 */
export const spanOf = (ms: number, pick: Span | null = null): Span => pick && SPAN_MS[pick] > ms ? pick : ms <= HOUR ? 'day' : ms < DAY ? 'week' : ms < 7 * DAY ? 'month' : 'year';
export const sessionKey = (span: Span) => (t: number): number => { if (span === 'day') return Math.floor(t / DAY); /* 1970 年 1 月 1 日是星期四 */ if (span === 'week') return Math.floor((t / DAY + 3) / 7); const d = new Date(t); return span === 'month' ? d.getUTCFullYear() * 12 + d.getUTCMonth() : d.getUTCFullYear(); };
/** 一块多长。自动时 30 分钟以下的几根合成半小时一块，再大就一根一块。选的要是 K 线周期的整数倍，不是就一根一块 */
export const blockOf = (ms: number, minutes = 0) => minutes ? minutes * 6e4 > ms && minutes * 6e4 % ms === 0 ? minutes * 6e4 : ms : ms <= HOUR / 2 ? HOUR / 2 : ms;
export interface TpoLook { span: Span | null; minutes: number; rows: number; share: number }
export function tpo(bars: readonly Bar[], ms: number, tick: number, o: TpoLook = { span: null, minutes: 0, rows: 24, share: 0.7 }): Tpo {
  const key = sessionKey(spanOf(ms, o.span)), block = blockOf(ms, o.minutes), spans: { from: number; to: number; low: number; high: number }[] = []; let last = NaN;
  bars.forEach((b, i) => { const k = key(b.timestamp), s = spans.at(-1); if (k === last && s) { s.to = i; s.low = Math.min(s.low, b.low); s.high = Math.max(s.high, b.high); } else { spans.push({ from: i, to: i, low: b.low, high: b.high }); last = k; } });
  // 正在走的这一段还没走完，不拿来定格子多高
  const near = (spans.length > 1 ? spans.slice(-21, -1) : spans), tall = near.reduce((a, s) => a + s.high - s.low, 0) / Math.max(1, near.length), step = Math.max(tick, niceStep(Math.max(tick, tall / o.rows)));
  return { step, block, sessions: spans.map((s): Session => {
    const low = cellOf(s.low, step), rows: number[][] = Array.from({ length: Math.max(1, cellOf(s.high, step) - low + 1) }, () => []), start = Math.floor(bars[s.from]!.timestamp / block);
    for (let i = s.from; i <= s.to; i++) { const b = bars[i]!, n = ms <= HOUR || block > ms ? Math.floor(b.timestamp / block) - start : i - s.from; for (let r = cellOf(b.low, step) - low, end = cellOf(b.high, step) - low; r <= end; r++) if (rows[r]!.at(-1) !== n) rows[r]!.push(n); }
    // 一样多的有好几格时，取最靠中间的
    const most = Math.max(...rows.map(r => r.length)), mid = (rows.length - 1) / 2, peak = rows.reduce((best, r, i) => r.length === most && (best < 0 || Math.abs(i - mid) < Math.abs(best - mid)) ? i : best, -1);
    const area = valueArea({ low: 0, high: rows.length, up: rows.map(r => r.length), down: rows.map(() => 0), peak, price: 0 }, o.share); return { from: s.from, to: s.to, low, rows, peak, area: [area.from, area.to] };
  }) };
}
/** 第几块写什么字母：A 到 Z，再 a 到 z，用完了从头来 */
export const letterOf = (n: number) => { const i = n % 52; return String.fromCharCode(i < 26 ? 65 + i : 71 + i); };
