import { dayKey, MOODS, splitTrades, tradeKey, usSession, type JournalEntry, type Mood, type PaperStats, type PaperTrade, type SymbolId } from '@om/shared';
import { EN } from './words.ts';

/* 日记页面要用的算法，电脑、网页和手机用同一份 */

/** 日期往前往后挪几天 */
export const shiftDay = (date: string, by: number) => new Date(Date.parse(`${date}T00:00Z`) + by * 864e5).toISOString().slice(0, 10);
export const shiftMonth = (month: string, by: number) => { const [y = 0, m = 1] = month.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7); };
/** 一个月的每一天，从周一排起。前面空几格是 null */
export function monthCells(month: string): (string | null)[] { const first = new Date(`${month}-01T00:00Z`), lead = (first.getUTCDay() + 6) % 7, [y = 0, m = 1] = month.split('-').map(Number), n = new Date(Date.UTC(y, m, 0)).getUTCDate(); return [...Array<null>(lead).fill(null), ...Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)]; }
export const WEEK = EN ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] : ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const weekAt = (date: string) => (new Date(`${date}T00:00Z`).getUTCDay() + 6) % 7;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthTitle = (month: string) => { const [y, m] = month.split('-') as [string, string]; return EN ? `${MONTHS[+m - 1]} ${y}` : `${y}年${+m}月`; };
export const dayTitle = (date: string) => { const [y, m, d] = date.split('-') as [string, string, string]; return EN ? `${WEEK[weekAt(date)]}, ${MONTHS[+m - 1]!.slice(0, 3)} ${+d}, ${y}` : `${y}年${+m}月${+d}日，${WEEK[weekAt(date)]}`; };

/** 一天从哪一刻到哪一刻。夏令时那天是 23 或 25 小时 */
export function dayBounds(date: string, dayOf: (at: number) => string): [number, number] {
  const STEP = 9e5, mid = Date.parse(`${date}T00:00Z`), edge = (want: (d: string) => boolean) => { let lo = mid - 26 * 36e5, hi = mid + 52 * 36e5; while (hi - lo > STEP) { const m = Math.floor((lo + hi) / 2 / STEP) * STEP; if (want(dayOf(m))) hi = m; else lo = m; } return hi; };
  return [edge(d => d >= date), edge(d => d > date)];
}
/** 美股盘中是一天里的哪一段。这天不开市就是空的 */
export function usHours(from: number, to: number): [number, number][] { const out: [number, number][] = []; let start: number | undefined; for (let t = from; t <= to; t += 9e5) { const on = t < to && usSession(t).phase === 'regular'; if (on && start === undefined) start = t; if (!on && start !== undefined) { out.push([start, t]); start = undefined; } } return out; }
/** 时间线上的字会挤在一起，挤不下的往下排一行。给每一个在第几行 */
export function stack(at: readonly number[], widths: readonly number[], total: number): number[] { const ends: number[] = []; return at.map((x, i) => { const from = Math.min(x, total - widths[i]!), row = ends.findIndex(e => e <= from); const r = row < 0 ? ends.length : row; ends[r] = from + widths[i]! + 4; return r; }); }

export const SPLITS = { tag: '标签', score: '评分', symbol: '品种', side: '多空', week: '星期几', mood: '心情', sleep: '睡了多久' } as const; export type Split = keyof typeof SPLITS;
export interface Notes { trade: (group: string) => JournalEntry | undefined; day: (date: string) => JournalEntry | undefined; dayOf: (at: number) => string }
export const notesOf = (entries: Readonly<Record<string, JournalEntry>>, dayOf: (at: number) => string): Notes => { const live = (k: string) => { const e = entries[k]; return e?.gone === undefined ? e : undefined; }; return { trade: g => live(tradeKey(g)), day: d => live(dayKey(d)), dayOf }; };
/** 按某一样分开看。key 是存着的样子，名字另外写 */
export const splitBy = (trades: readonly PaperTrade[], by: Split, n: Notes): { key: string; stats: PaperStats }[] => {
  const out = splitTrades(trades, t => { const d = by === 'week' || by === 'mood' || by === 'sleep' ? n.dayOf(t.to) : ''; switch (by) { case 'tag': return n.trade(t.group)?.tags ?? []; case 'score': return [String(n.trade(t.group)?.score ?? '')].filter(Boolean); case 'symbol': return [t.symbol]; case 'side': return [String(t.side)]; case 'week': return [String(weekAt(d))]; case 'mood': return [n.day(d)?.mood ?? ''].filter(Boolean); case 'sleep': return [String(n.day(d)?.sleep ?? '')].filter(Boolean); } });
  return by === 'week' || by === 'score' || by === 'sleep' ? out.sort((a, b) => +a.key - +b.key) : out;
};
export const splitName = (by: Split, key: string, name: (s: SymbolId) => string): string => by === 'symbol' ? name(key) : by === 'side' ? key === '1' ? '做多' : '做空' : by === 'week' ? WEEK[+key]! : by === 'mood' ? MOODS[key as Mood] ?? key : by === 'score' ? `${key} 分` : by === 'sleep' ? `${key}小时` : key;
/** 用过的标签，用得多的在前 */
export function usedTags(entries: Readonly<Record<string, JournalEntry>>): string[] { const n = new Map<string, number>(); for (const e of Object.values(entries)) if (e.gone === undefined) for (const t of e.tags ?? []) n.set(t, (n.get(t) ?? 0) + 1); return [...n].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(x => x[0]); }
export const DAY_STATES = { plan: '计划中', live: '进行中', done: '已复盘' } as const;
/** 新的一天空着时可以插进去的几个小标题 */
export const template = () => ['### 计划', '- **看法和关键价位：**', '- **要做的：**', '- **不做的：**', '', '### 复盘', '- **做对的：**', '- **要改的：**', '- **明天做什么：**'].join('\n');
