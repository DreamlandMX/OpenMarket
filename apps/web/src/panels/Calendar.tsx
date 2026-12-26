import { useEffect, useMemo, useState } from 'react';
import { allSymbols, type Earning, type Instrument, type SymbolId, type WatchList } from '@om/shared';
import { getEarnings } from '../lib/api.ts';
import { awayText, calendarOf, companiesIn } from '../lib/calendar.ts';
import { showDay, weekdayOf } from '../lib/dates.ts';
import { Badge } from '../ui/Icon.tsx';
import { Tabs, useTab } from '../ui/Tabs.tsx';
import { Dividends, IpoList } from './Dividends.tsx';
import { EconList } from './EconList.tsx';

const ALL = '*', MOST = 200;
/** 自选表里的公司哪天出财报。日期来自证监会，还没公布的按去年同一季推算 */
interface Props { lists: readonly WatchList[]; /** 自选里正在看的那张 */ list: string | undefined; instruments: ReadonlyMap<SymbolId, Instrument>; active: SymbolId | undefined; onPick: (id: SymbolId) => void }
function Earnings({ lists, list, instruments, active, onPick }: Props) {

  const [own, setOwn] = useState<string>(), at = own === ALL || lists.some(l => l.id === own) ? own! : list ?? lists[0]?.id ?? ALL, items = useMemo(() => at === ALL ? allSymbols(lists) : lists.find(l => l.id === at)?.items ?? [], [at, lists]);
  const { stocks, others } = useMemo(() => companiesIn(items, instruments), [items, instruments]), ask = useMemo(() => stocks.slice(0, MOST).map(i => i.id), [stocks]), key = ask.join(' ');
  const [got, setGot] = useState<Record<SymbolId, Earning | null>>({}), [left, setLeft] = useState<number | null>(null), [error, setError] = useState('');
  useEffect(() => {
    setLeft(null); setError(''); if (!ask.length) return; const gone = new AbortController(); let timer = 0;
    const go = () => getEarnings(ask, gone.signal).then(r => { setGot(o => ({ ...o, ...r.rows })); setLeft(r.left); setError(''); timer = window.setTimeout(go, r.left ? 1500 : 30 * 60_000); }, e => { if (gone.signal.aborted) return; setError((e as Error).message); timer = window.setTimeout(go, 20_000); });
    void go(); return () => { gone.abort(); clearTimeout(timer); };
    // 同一批品种不重新取
  }, [key]);
  const { groups, none } = useMemo(() => calendarOf(stocks.slice(0, MOST), got, Date.now()), [stocks, got]), skipped = others + none;
  return <>
    <div className="ph"><h2>财报</h2><select aria-label="看哪张自选表" value={at} onChange={e => setOwn(e.target.value)}>{lists.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}{lists.length > 1 && <option value={ALL}>全部自选表</option>}</select></div>
    <div className="scroll">
      {error && <p className="note bad" role="alert">没有取到，会自动重试：{error}</p>}
      {!stocks.length ? <p className="note">这张表里没有美股。把 NVDA、AAPL 这类加进自选，这里就会列出它们的财报日。</p> : <>
        {left !== 0 && !error && <p className="note" role="status">{left ? `正在查，还剩 ${left} 家` : '正在查财报日'}</p>}
        {groups.map(g => <div key={g.name}><h3>{g.name}<small>{g.rows.length} 家</small></h3><ul>{g.rows.map(d => <li key={d.i.id}><button className={d.i.id === active ? 'on' : ''} title={`${d.e.name}${d.last ? `\n上次发布 ${d.last}` : ''}${d.guess ? '\n还没公布日期，按去年同一季推算' : ''}`} onClick={() => onPick(d.i.id)}>
          <Badge code={d.i.code} id={d.i.id} /><span><b>{d.i.code}</b><small>{d.i.name === d.i.code ? d.e.name : d.i.name}</small></span>
          {d.day ? <span className="when"><b>{showDay(Date.parse(d.day), true, false)}</b><small>{weekdayOf(Date.parse(d.day), true)}，{awayText(d.away!)}{d.guess && <em>预计</em>}</small></span> : <span className="when"><small>{d.last ? `上次 ${d.last}` : '没有记录'}</small></span>}
        </button></li>)}</ul></div>)}
        <p className="note">标着“预计”的还没公布日期，是按去年同一季推算的，可能差几天到一两周。已经发过的日期来自美国证监会。{stocks.length > MOST && `只查前 ${MOST} 家。`}{skipped > 0 && left === 0 && ` 另有 ${skipped} 个没有列出：币、指数、基金，或者不在证监会按季报财报的公司。`}</p>
      </>}
    </div>
  </>;
}

const TABS = ['dues', 'pays', 'ipo', 'econ'] as const;
/** 右边的日历：自选公司的财报，和经济数据 */
export function CalendarPanel({ onAway, ...rest }: Props & { /** 去设置外部通知 */ onAway: () => void }) {
  const [tab, setTab] = useTab('om.calendar', TABS);
  return <section className="panel dues" aria-label="财报和经济日历"><Tabs label="切换" value={tab} onPick={setTab} items={[{ id: 'dues', name: '财报' }, { id: 'pays', name: '分红' }, { id: 'ipo', name: '上市' }, { id: 'econ', name: '经济数据' }]} />{tab === 'dues' ? <Earnings {...rest} /> : tab === 'pays' ? <Dividends {...rest} /> : tab === 'ipo' ? <IpoList /> : <EconList onAway={onAway} />}</section>;
}
