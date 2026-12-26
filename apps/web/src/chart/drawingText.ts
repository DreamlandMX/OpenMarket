import { hasText, type Drawing, type DrawingTool } from '@om/shared';
import { day } from '../lib/dates.ts';
import { fixed } from '../lib/labels.ts';

const TIME_ONLY = new Set<DrawingTool>(['vline', 'fibtime', 'fibttime', 'cyclic', 'tcycle', 'drange']);
/** 第三个点只用来定宽度，终点是第二个点 */
const WIDTH_LAST = new Set<DrawingTool>(['channel', 'fibchan', 'flat', 'disjoint', 'rrect']);
/** 横着穿过整张图，不用跳就能看到 */
const ACROSS = new Set<DrawingTool>(['hline', 'extended']);
/** 从第一个点一直画到最右边 */
const ONWARD = new Set<DrawingTool>(['hray', 'avwap', 'avp']);

/** 列表里的一行说明：带文字的写文字，其他写价格和日期。whole 是日线以上，日期按 UTC 算 */
export function describe(d: Drawing, digits: number, whole: boolean, now = Date.now()): string {
  const year = day(now, whole).slice(0, 4), date = (t: number) => { const s = day(t, whole); return s.startsWith(year) ? s.slice(5) : s; }, price = (v: number) => fixed(v, digits);
  const [a, b, c] = d.points as [Drawing['points'][number], ...Drawing['points']], z = WIDTH_LAST.has(d.tool) ? b! : d.points.at(-1)!, words = d.text ? d.text.replace(/\s+/g, ' ').trim() : '';
  if (words) return words;
  if (d.tool === 'hline') return price(a.value);
  if (d.tool === 'long' || d.tool === 'short') return `${price(a.value)} → ${price(b!.value)}，止损 ${price(c!.value)}`;
  const from = date(a.time), to = date(z.time);
  if (TIME_ONLY.has(d.tool)) return from === to ? from : `${from} → ${to}`;
  return d.points.length === 1 ? `${price(a.value)}，${from}` : `${price(a.value)} → ${price(z.value)}，${from}`;
}

/** 画线占了哪段时间，at 是跳过去时放在中间的位置。null 是横穿整张图 */
export function spanOf(d: Drawing): { from: number; to: number; at: number } | null {
  if (ACROSS.has(d.tool)) return null;
  const times = d.points.map(p => p.time), from = Math.min(...times), to = Math.max(...times), first = times[0]!;
  if (ONWARD.has(d.tool)) return { from: first, to: Infinity, at: first };
  if (d.tool === 'ray') return times[1]! >= first ? { from: first, to: Infinity, at: first } : { from: -Infinity, to: first, at: first };
  return { from, to, at: (from + to) / 2 };
}

/** 画线全在画面上面或下面时说一声。时间类的和斜着延伸的不看 */
export function offScreen(d: Drawing, ys: (number | undefined)[], height: number): '' | '上面' | '下面' {
  if (TIME_ONLY.has(d.tool) || d.tool === 'cross' || d.tool === 'ray' || d.tool === 'extended' || !ys.length) return '';
  return ys.every(y => y !== undefined && y < 0) ? '上面' : ys.every(y => y !== undefined && y > height) ? '下面' : '';
}
