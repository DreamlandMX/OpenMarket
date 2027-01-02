import { useEffect, useMemo, useState } from 'react';
import { allSymbols, type Instrument, type SymbolId, type WatchList } from '@om/shared';
import { companiesIn } from '../lib/calendar.ts';

const ALL = '*'; export const MOST = 200;
export interface ListProps { lists: readonly WatchList[]; /** 自选里正在看的那张 */ list: string | undefined; instruments: ReadonlyMap<SymbolId, Instrument>; active: SymbolId | undefined; onPick: (id: SymbolId) => void }
/** 自选表里每家公司的一样东西，例如财报日、除息日。一批一批取，没取完接着取 */
export function useListRows<T>({ lists, list, instruments }: ListProps, get: (ids: SymbolId[], signal: AbortSignal) => Promise<{ rows: Record<SymbolId, T | null>; left: number }>) {
  const [own, setOwn] = useState<string>(), at = own === ALL || lists.some(l => l.id === own) ? own! : list ?? lists[0]?.id ?? ALL, items = useMemo(() => at === ALL ? allSymbols(lists) : lists.find(l => l.id === at)?.items ?? [], [at, lists]);
  const { stocks, others } = useMemo(() => companiesIn(items, instruments), [items, instruments]), ask = useMemo(() => stocks.slice(0, MOST).map(i => i.id), [stocks]), key = ask.join(' ');
  const [got, setGot] = useState<Record<SymbolId, T | null>>({}), [left, setLeft] = useState<number | null>(null), [error, setError] = useState('');
  useEffect(() => {
    setLeft(null); setError(''); if (!ask.length) return; const gone = new AbortController(); let timer = 0;
    const go = () => get(ask, gone.signal).then(r => { setGot(o => ({ ...o, ...r.rows })); setLeft(r.left); setError(''); timer = window.setTimeout(go, r.left ? 1500 : 30 * 60_000); }, e => { if (gone.signal.aborted) return; setError((e as Error).message); timer = window.setTimeout(go, 20_000); });
    void go(); return () => { gone.abort(); clearTimeout(timer); };
    // 同一批品种不重新取
  }, [key]);
  return { stocks, others, got, left, error, pick: <select aria-label="看哪张自选表" value={at} onChange={e => setOwn(e.target.value)}>{lists.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}{lists.length > 1 && <option value={ALL}>全部自选表</option>}</select> };
}
