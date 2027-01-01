import { monthOf } from './dates.ts';
import { type Dividend, earningDates, isUsShare, type Earning, type Instrument, type SymbolId } from '@om/shared';

const DAY = 864e5, monday = (t: number) => { const d = Math.floor(t / DAY); return (d - (d + 3) % 7) * DAY; };
/** 同一家公司在几个市场都有时只留第一个。不是美股的没有财报 */
export function companiesIn(items: readonly SymbolId[], byId: ReadonlyMap<SymbolId, Instrument>): { stocks: Instrument[]; others: number } {
  const seen = new Set<string>(), stocks: Instrument[] = []; let others = 0;
  for (const id of items) { if (id.startsWith('#')) continue; const i = byId.get(id); if (!i || !isUsShare(i)) { others++; continue; } if (seen.has(i.underlying)) continue; seen.add(i.underlying); stocks.push(i); }
  return { stocks, others };
}
export interface Due { i: Instrument; e: Earning; /** 年-月-日 */ day?: string; /** 几天以后，过去的是负数 */ away?: number; /** 按去年推算的 */ guess: boolean; /** 上次是哪天 */ last?: string }
export interface DueGroup { name: string; rows: Due[] }
/** 按时间分组：最近两周发过的、本周、下周、再往后按月，最后是推不出来的 */
export function calendarOf(stocks: readonly Instrument[], rows: Readonly<Record<SymbolId, Earning | null>>, now: number): { groups: DueGroup[]; /** 查过了，没有财报的 */ none: number } {
  const today = Math.floor(now / DAY) * DAY, week = monday(now), past: Due[] = [], soon: Due[] = [], unknown: Due[] = []; let none = 0;
  for (const i of stocks) {
    const e = rows[i.id]; if (e === undefined) continue; if (!e?.reports.length) { none++; continue; }
    const { next, last } = earningDates(e, now), away = (d: string) => Math.round((Date.parse(d) - today) / DAY), had = last !== undefined && { last };
    if (last !== undefined && away(last) >= -14) past.push({ i, e, day: last, away: away(last), guess: false });
    if (next) soon.push({ i, e, day: next, away: away(next), guess: true, ...had }); else if (!past.some(d => d.i === i)) unknown.push({ i, e, guess: false, ...had });
  }
  const order = (a: Due, b: Due) => a.day!.localeCompare(b.day!) || a.i.code.localeCompare(b.i.code), groups = new Map<string, Due[]>(); if (past.length) groups.set('最近两周发过', past.sort(order).reverse());
  for (const d of soon.sort(order)) { const t = monday(Date.parse(d.day!)), name = t <= week ? '本周' : t === week + 7 * DAY ? '下周' : monthOf(d.day!.slice(0, 4), d.day!.slice(5, 7)); groups.set(name, [...groups.get(name) ?? [], d]); }
  if (unknown.length) groups.set('推算不出下次', unknown); return { groups: [...groups].map(([name, rows]) => ({ name, rows })), none };
}
export interface Payday { i: Instrument; day: string; away: number; amount: number; times: number; /** 按去年推算的 */ guess: boolean }
/** 除息日按时间分组：最近一个月除过的、本周、下周、再往后按月 */
export function dividendGroups(stocks: readonly Instrument[], rows: Readonly<Record<SymbolId, Dividend | null>>, now: number): { groups: { name: string; rows: Payday[] }[]; none: number } {
  const today = Math.floor(now / DAY) * DAY, week = monday(now), away = (d: string) => Math.round((Date.parse(d) - today) / DAY), all: Payday[] = []; let none = 0;
  for (const i of stocks) { const d = rows[i.id]; if (d === undefined) continue; if (!d) { none++; continue; } const { times } = d; if (away(d.last.day) >= -31) all.push({ i, ...d.last, away: away(d.last.day), times, guess: false }); if (d.next) all.push({ i, ...d.next, away: away(d.next.day), times, guess: true }); if (!d.next && away(d.last.day) < -31) none++; }
  const order = (a: Payday, b: Payday) => a.day.localeCompare(b.day) || a.i.code.localeCompare(b.i.code), groups = new Map<string, Payday[]>(), past = all.filter(d => d.away < 0).sort(order).reverse();
  for (const d of all.filter(d => d.away >= 0).sort(order)) { const t = monday(Date.parse(d.day)), name = t <= week ? '本周' : t === week + 7 * DAY ? '下周' : monthOf(d.day.slice(0, 4), d.day.slice(5, 7)); groups.set(name, [...groups.get(name) ?? [], d]); }
  if (past.length) groups.set('最近一个月除过', past); return { groups: [...groups].map(([name, rows]) => ({ name, rows })), none };
}
export const awayText = (n: number) => n === 0 ? '今天' : n === 1 ? '明天' : n === -1 ? '昨天' : n > 0 ? `${n} 天后` : `${-n} 天前`;
