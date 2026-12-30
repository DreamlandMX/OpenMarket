import { useEffect, useState } from 'react';
import { alertText, type Alert, type EconEvent, type Payouts } from '@om/shared';
import { getPayouts } from '../lib/api.ts';
import { showClock } from '../lib/dates.ts';
import { say, word } from '../lib/words.ts';
import { gain, type Paper, type Trade } from './paper.ts';
import { reportTime } from './Sessions.tsx';

export type MarkKind = 'report' | 'dividend' | 'split' | 'econ' | 'bell' | 'buy' | 'sell' | 'flat';
/** 时间轴上方的一个小圆圈。写哪个字由种类决定，text 是鼠标停上去看到的 */
export interface DayMark { kind: MarkKind; time: number; text: string }
export const MARK_SIGNS: Record<MarkKind, string> = { report: '财', dividend: '息', split: '拆', econ: '宏', bell: '响', buy: '买', sell: '卖', flat: '平' };

/** 一只股票的分红和拆股 */
export function usePayouts(id: string, want: boolean): Payouts | null {
  const [got, setGot] = useState<{ id: string; v: Payouts | null }>();
  useEffect(() => { if (!want) return; const gone = new AbortController(); let timer = window.setTimeout(function go() { getPayouts(id, gone.signal).then(r => setGot({ id, v: r.payouts }), () => { if (!gone.signal.aborted) timer = window.setTimeout(go, 11 * 60_000); }); }, 400); return () => { gone.abort(); clearTimeout(timer); }; }, [id, want]);
  return want && got?.id === id ? got.v : null;
}
const money = (n: number) => String(+n.toFixed(4));
export const splitText = ({ a, b }: { a: number; b: number }) => a >= b ? `1 股拆成 ${money(a / b)} 股` : `${money(b / a)} 股合成 1 股`;
/** 公司的事按纽约那天的中午算在哪一根里 */
export const companyMarks = (reports: readonly string[], payouts: Payouts | null): DayMark[] => [
  ...reports.map(d => ({ kind: 'report' as const, time: reportTime(d), text: `${d} 提交财报` })),
  ...(payouts?.dividends ?? []).map(d => ({ kind: 'dividend' as const, time: reportTime(d.day), text: `${d.day} 除息，每股分红 ${money(d.amount)} 美元` })),
  ...(payouts?.splits ?? []).map(s => ({ kind: 'split' as const, time: reportTime(s.day), text: `${s.day} 拆股，${splitText(s)}` })),
];
/** 图上只标美国的重要数据 */
export const econMarks = (events: readonly EconEvent[]): DayMark[] => events.filter(e => e.impact === 3 && e.country === 'USD').map(e => ({ kind: 'econ', time: e.time, text: [`${showClock(e.time)} ${say(e.name)}`, ...(e.parts ?? []).filter(p => p.forecast || p.previous).map(p => `${word(p.name)}：预测 ${p.forecast || '无'}，上次 ${p.previous || '无'}`)].join('\n') }));

/** 回放里模拟买卖的地方。时间是那根走完的时刻，往前一点才落在那一根里 */
export const paperMarks = (p: Paper): DayMark[] => [...p.done, ...p.open ? [p.open] : []].flatMap((t: Trade | NonNullable<Paper['open']>) => [{ kind: t.side === 'long' ? 'buy' as const : 'sell' as const, time: t.from - 1, text: `模拟${t.side === 'long' ? '买入' : '卖出'} ${t.entry}` }, ...'exit' in t ? [{ kind: 'flat' as const, time: t.to - 1, text: `模拟平仓 ${t.exit}，${gain(t.side, t.entry, t.exit).toFixed(2)}%` }] : []]);

/** 提醒最近一次在哪根 K 线响的 */
export const bellMarks = (alerts: readonly Alert[], id: string): DayMark[] => alerts.flatMap(a => { const time = a.list ? a.marks?.[id]?.[0] : a.symbol === id ? a.hit : undefined; return time ? [{ kind: 'bell' as const, time, text: `${showClock(time)} 提醒响过：${say(a.name || alertText(a))}` }] : []; });

export interface Placed { kind: MarkKind; at: number; text: string; /** 从下往上第几个 */ up: number }
const ORDER: MarkKind[] = ['report', 'dividend', 'split', 'econ', 'bell', 'buy', 'sell', 'flat'];
/** 落在同一根的往上叠，同一种的并成一个。at 是第几根，还没到的可以比最后一根大 */
export function placeMarks(marks: readonly DayMark[], atOf: (time: number) => number | undefined): Placed[] {
  const out = new Map<string, Placed>(), high = new Map<number, number>();
  for (const m of [...marks].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.time - b.time)) {
    const at = atOf(m.time); if (at === undefined) continue; const key = `${m.kind} ${at}`, had = out.get(key); if (had) { had.text += `\n${m.text}`; continue; }
    const spot = Math.round(at), up = high.get(spot) ?? 0; high.set(spot, up + 1); out.set(key, { kind: m.kind, at, text: m.text, up });
  }
  return [...out.values()];
}
