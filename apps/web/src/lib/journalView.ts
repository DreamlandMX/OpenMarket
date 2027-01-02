import { useEffect, useMemo, useState } from 'react';
import { filterCount, pickTrades, type Instrument, type JournalFilter, type PaperTrade, type SymbolId } from '@om/shared';
import { useZone, ZONES } from './dates.ts';
import { journal, useDayOf, useJournal } from './journal.ts';
import { notesOf, shiftDay } from './journalStats.ts';
import { handsOf, useDeals, usePaper } from './paper.ts';
import { namesOf } from './paperText.ts';

/** 交易日记看的是哪天、哪个月、哪几笔。电脑和手机共用，只是排法不同。onTrade 是要先看某一笔时换到交易那页 */
export function useJournalView(ask: { trade?: string }, instruments: ReadonlyMap<SymbolId, Instrument>, onTrade: () => void) {
  const { entries, zones, ready, error } = useJournal(), { book, veiled } = usePaper(true), deals = useDeals(), dayOf = useDayOf(), names = useMemo(() => namesOf(instruments), [instruments]), hide = (v: string) => veiled ? '••••' : v; useZone();
  const today = dayOf(Date.now()), /** 空的是跟着今天走 */ [picked, setDate] = useState(''), date = picked || today, [monthly, setMonth] = useState(''), month = monthly || today.slice(0, 7), [filter, setFilter] = useState<JournalFilter>({}), [open, setOpen] = useState<string>();
  useEffect(() => { if (!ask.trade) return; setFilter({}); setOpen(ask.trade); onTrade(); }, [ask]);
  const notes = useMemo(() => notesOf(entries, dayOf), [entries, dayOf]), all = deals?.trades ?? [], trades = useMemo(() => pickTrades(all, filter, notes.trade, dayOf), [all, filter, notes, dayOf]);
  return { entries, zones, ready, error, book, deals, dayOf, names, hide, today, date, setDate, month, setMonth, filter, setFilter, open, setOpen, notes, all, trades, /** 用了几个筛选 */ used: filterCount(filter), hands: handsOf(book) };
}
export const RANGES: [string, (today: string) => Pick<JournalFilter, 'from' | 'to'>][] = [['全部', () => ({})], ['最近 7 天', t => ({ from: shiftDay(t, -6), to: t })], ['最近 30 天', t => ({ from: shiftDay(t, -29), to: t })], ['这个月', t => ({ from: `${t.slice(0, 7)}-01`, to: t })], ['今年', t => ({ from: `${t.slice(0, 4)}-01-01`, to: t })]];
/** 去掉空的几项 */
const clean = (f: JournalFilter): JournalFilter => Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined && v !== '' && (!Array.isArray(v) || v.length))) as JournalFilter;
/** 改一项筛选，和能选的账户、品种 */
export function useSieve(f: JournalFilter, onFilter: (f: JournalFilter) => void, trades: readonly PaperTrade[], names: Record<string, string>, symbol: (s: SymbolId) => string) {
  const put = (p: Partial<Record<keyof JournalFilter, unknown>>) => onFilter(clean({ ...f, ...p } as JournalFilter)), flip = <T,>(list: readonly T[] | undefined, v: T) => list?.includes(v) ? list.filter(x => x !== v) : [...list ?? [], v], roots = useMemo(() => { const m = new Map<string, string>(); for (const t of trades) m.set(t.root, names[t.root] ?? names[t.account] ?? t.root); return [...m]; }, [trades, names]), symbols = useMemo(() => [...new Set(trades.map(t => t.symbol))].sort((a, b) => symbol(a) < symbol(b) ? -1 : 1), [trades, symbol]);
  return { put, flip, roots, symbols };
}
/** 选一天按哪里的时间算 */
export function useZonePick() {
  const { zones } = useJournal(), [bad, setBad] = useState(''), last = zones.at(-1)!, now = zones.filter(z => z.from <= Date.now()).at(-1) ?? last, ids = useMemo(() => [...new Set([...zones.map(z => z.zone), Intl.DateTimeFormat().resolvedOptions().timeZone, ...Object.values(ZONES).map(z => z.id)])].filter(Boolean), [zones]), name = (id: string) => Object.values(ZONES).find(z => z.id === id)?.name ?? id.replaceAll('_', ' ');
  return { bad, last, now, ids, name, pick: (id: string) => { setBad(''); journal.zone(id).catch((x: Error) => setBad(x.message)); } };
}
