import { useEffect, useMemo, useState } from 'react';
import { allSymbols, IPO_STATUS, type Dividend, type Instrument, type Ipo, type IpoStatus, type SymbolId, type WatchList } from '@om/shared';
import { getDividends, getIpos } from '../lib/api.ts';
import { awayText, companiesIn, dividendGroups } from '../lib/calendar.ts';
import { showDay, weekdayOf } from '../lib/dates.ts';
import { compact } from '../lib/labels.ts';
import { Badge } from '../ui/Icon.tsx';

const ALL = '*', MOST = 200, TIMES: Record<number, string> = { 1: '一年一次', 2: '半年一次', 4: '一季一次', 12: '一月一次' };
/** 自选表里的股票哪天除息。以前的日期是确认的，以后的按去年同一次推算 */
export function Dividends({ lists, list, instruments, active, onPick }: { lists: readonly WatchList[]; list: string | undefined; instruments: ReadonlyMap<SymbolId, Instrument>; active: SymbolId | undefined; onPick: (id: SymbolId) => void }) {
  const [own, setOwn] = useState<string>(), at = own === ALL || lists.some(l => l.id === own) ? own! : list ?? lists[0]?.id ?? ALL, items = useMemo(() => at === ALL ? allSymbols(lists) : lists.find(l => l.id === at)?.items ?? [], [at, lists]);
  const { stocks } = useMemo(() => companiesIn(items, instruments), [items, instruments]), ask = useMemo(() => stocks.slice(0, MOST).map(i => i.id), [stocks]), key = ask.join(' ');
  const [got, setGot] = useState<Record<SymbolId, Dividend | null>>({}), [left, setLeft] = useState<number | null>(null), [error, setError] = useState('');
  useEffect(() => {
    setLeft(null); setError(''); if (!ask.length) return; const gone = new AbortController(); let timer = 0;
    const go = () => getDividends(ask, gone.signal).then(r => { setGot(o => ({ ...o, ...r.rows })); setLeft(r.left); setError(''); timer = window.setTimeout(go, r.left ? 1500 : 30 * 60_000); }, e => { if (gone.signal.aborted) return; setError((e as Error).message); timer = window.setTimeout(go, 20_000); });
    void go(); return () => { gone.abort(); clearTimeout(timer); };
  }, [key]);
  const { groups, none } = useMemo(() => dividendGroups(stocks.slice(0, MOST), got, Date.now()), [stocks, got]);
  return <>
    <div className="ph"><h2>除息日</h2><select aria-label="看哪张自选表" value={at} onChange={e => setOwn(e.target.value)}>{lists.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}{lists.length > 1 && <option value={ALL}>全部自选表</option>}</select></div>
    <div className="scroll">
      {error && <p className="note bad" role="alert">没有取到，会自动重试：{error}</p>}
      {!stocks.length ? <p className="note">这张表里没有美股。把 AAPL、SPY 这类加进自选，这里就会列出它们的除息日。</p> : <>
        {left !== 0 && !error && <p className="note" role="status">{left ? `正在查，还剩 ${left} 家` : '正在查除息日'}</p>}
        {groups.map(g => <div key={g.name}><h3>{g.name}<small>{g.rows.length} 家</small></h3><ul>{g.rows.map(d => <li key={`${d.i.id} ${d.day}`}><button className={d.i.id === active ? 'on' : ''} onClick={() => onPick(d.i.id)} title={d.guess ? '还没公布，按去年同一次推算' : '已经除息，日期是确认的'}>
          <Badge code={d.i.code} id={d.i.id} /><span><b>{d.i.code}</b><small>{d.guess ? '上次' : '每股'} {d.amount} 美元，{TIMES[d.times]}</small></span>
          <span className="when"><b>{showDay(Date.parse(d.day), true, false)}</b><small>{weekdayOf(Date.parse(d.day), true)}，{awayText(d.away)}<em>{d.guess ? '预计' : '已确认'}</em></small></span>
        </button></li>)}</ul></div>)}
        <p className="note">已确认的除息日来自雅虎财经。以后的都标“预计”，是按去年同一次推算的，可能差几天，金额也可能变。派息日没有免费的可靠来源，所以没有列。{stocks.length > MOST && `只查前 ${MOST} 家。`}{none > 0 && left === 0 && ` 另有 ${none} 家没有分红，或者没有查到。`}</p>
      </>}
    </div>
  </>;
}

/** 美国要上市的公司 */
export function IpoList() {
  const [got, setGot] = useState<{ at: number; list: Ipo[] }>(), [error, setError] = useState('');
  useEffect(() => { let timer = 0, gone = false; const go = () => void getIpos().then(v => { if (gone) return; setGot(v); setError(''); timer = window.setTimeout(go, 3600_000); }, e => { if (gone) return; setError((e as Error).message); timer = window.setTimeout(go, 60_000); }); go(); return () => { gone = true; clearTimeout(timer); }; }, []);
  const list = got?.list ?? [];
  return <div className="scroll">
    {error && <p className="note bad" role="alert">没有取到，会自动重试：{error}</p>}{!got && !error && <p className="note" role="status">正在取上市日程</p>}
    {got && !list.length && <p className="note">现在没有排期中的上市。</p>}
    {(Object.keys(IPO_STATUS) as IpoStatus[]).map(s => { const rows = list.filter(x => x.status === s); return rows.length > 0 && <div key={s}><h3>{IPO_STATUS[s]}<small>{rows.length} 家</small></h3><ul>{rows.map(x => <li key={`${x.name} ${x.code}`} className="irow"><b>{x.name}</b><small>{[x.code, x.exchange, x.industry].filter(Boolean).join(' · ')}</small>
      <small>{x.price ? <>{s === 'priced' ? '发行价' : '定价区间'} {x.price} 美元</> : '还没有定价区间'}{x.raise > 0 && `，筹 ${compact(x.raise)} 美元`}</small><small>{x.expected ? `预计 ${x.expected}` : s === 'filed' ? `还没定日期，${x.day ? `最近一次提交文件 ${showDay(Date.parse(x.day), true, false)}` : ''}` : x.day && `${IPO_STATUS[s]} ${showDay(Date.parse(x.day), true, false)}`}</small></li>)}</ul></div>; })}
    {got && <p className="note">来自纽约证券交易所的上市日历，纳斯达克的也在里面，六小时更新一次。日期没定的不推算。</p>}
  </div>;
}
