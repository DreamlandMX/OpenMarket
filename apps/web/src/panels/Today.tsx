import { useEffect, useMemo, useRef, useState } from 'react';
import { COUNTRIES, type AlertEvent, type Earning, type Instrument, type SymbolId, type WatchList } from '@om/shared';
import { getEarnings } from '../lib/api.ts';
import { awayText, calendarOf, companiesIn } from '../lib/calendar.ts';
import { showClock, useZone, day } from '../lib/dates.ts';
import { useEcon } from '../lib/econ.ts';
import { feed, useQuote } from '../lib/feed.ts';
import { dayMove, fixed, percentOf, sourceOf, tone } from '../lib/labels.ts';
import { bigOnes, movers } from '../lib/today.ts';
import { say } from '../lib/words.ts';
import { Badge, Icon } from '../ui/Icon.tsx';
import { Spark } from '../ui/Spark.tsx';

interface Props { instruments: readonly Instrument[]; byId: ReadonlyMap<SymbolId, Instrument>; list: WatchList | undefined; events: readonly AlertEvent[]; onPick: (id: SymbolId) => void; onClose: () => void }
/** 今日概览：大盘、自选里动得最多的、今天的大事，还有响过的提醒 */
export function Today({ instruments, byId, list, events, onPick, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null), end = () => dialog.current!.close(), go = (id: SymbolId) => { onPick(id); end(); }; useZone();
  useEffect(() => { dialog.current!.showModal(); /* 不让焦点框落在关闭按钮上 */ dialog.current!.focus(); }, []);
  const [now, setNow] = useState(Date.now), ids = list?.items ?? []; useEffect(() => { const t = setInterval(() => setNow(Date.now()), 3000); return () => clearInterval(t); }, []);
  const big = useMemo(() => bigOnes(instruments, ids), [instruments, list]), { up, down } = movers(ids, byId, id => feed.quotes.get(id)), today = day(now, false);
  const econ = useEcon(), main = econ.events.filter(e => e.impact >= 2 && day(e.time, false) === today).slice(0, 8);
  const { stocks } = useMemo(() => companiesIn(ids, byId), [list, byId]), [rows, setRows] = useState<Record<SymbolId, Earning | null>>({});
  useEffect(() => { if (!stocks.length) return; const gone = new AbortController(); let timer = 0; const load = () => getEarnings(stocks.slice(0, 100).map(i => i.id), gone.signal).then(r => { setRows(o => ({ ...o, ...r.rows })); if (r.left) timer = window.setTimeout(load, 2000); }, () => {}); void load(); return () => { gone.abort(); clearTimeout(timer); }; }, [stocks]);
  const dues = calendarOf(stocks, rows, now).groups.flatMap(g => g.rows).filter(d => d.away !== undefined && d.away >= 0 && d.away <= 7).slice(0, 6), rang = events.filter(e => day(e.time, false) === today).slice(0, 6);
  return <dialog ref={dialog} tabIndex={-1} className="today" aria-label="今日概览" onClose={onClose} onClick={e => { if (e.target === dialog.current) end(); }}>
    <div className="dh"><h2>今日概览</h2><button className="b ic" aria-label="关闭" title="关闭" onClick={end}><Icon name="close" /></button></div>
    <div className="tbody">
      {big.length > 0 && <section><h3>大盘</h3><div className="tbig">{big.map(({ name, i }) => <Big key={i.id} name={name} i={i} onPick={() => go(i.id)} />)}</div></section>}
      {/* 关着自选表时这里也要有行情 */}{ids.filter(id => byId.has(id)).map(id => <Listen key={id} id={id} />)}
      <div className="tcols">
        <section><h3>自选里涨得最多</h3>{up.length ? up.map(m => <Row key={m.i.id} i={m.i} onPick={() => go(m.i.id)} />) : <p className="note">自选里现在没有上涨的</p>}</section>
        <section><h3>自选里跌得最多</h3>{down.length ? down.map(m => <Row key={m.i.id} i={m.i} onPick={() => go(m.i.id)} />) : <p className="note">自选里现在没有下跌的</p>}</section>
        <section><h3>今天的经济数据</h3>{main.length ? main.map(e => <div key={e.id} className={`tline ${e.time < now ? 'over' : ''}`}><time>{showClock(e.time)}</time><span>{say(e.name)}<small>{COUNTRIES[e.country] ?? e.country}{e.parts?.[0]?.actual ? `，实际 ${e.parts[0].actual}` : e.parts?.[0]?.forecast ? `，预测 ${e.parts[0].forecast}` : ''}</small></span></div>) : <p className="note" role="status">{!econ.ready || econ.loading && !econ.events.length ? econ.error || '正在读取' : '今天没有重要的经济数据'}</p>}</section>
        <section><h3>七天内的财报</h3>{dues.length ? dues.map(d => <button key={d.i.id} className="tline" onClick={() => go(d.i.id)}><time>{awayText(d.away!)}</time><span>{d.i.code}<small>{d.i.name}{d.guess && '，按去年推算'}</small></span></button>) : <p className="note">自选里的公司七天内没有财报</p>}</section>
        <section><h3>今天响过的提醒</h3>{rang.length ? rang.map(e => <button key={e.id} className="tline" onClick={() => go(e.symbol)}><time>{showClock(e.time)}</time><span>{e.title}</span></button>) : <p className="note">今天还没有提醒响过</p>}</section>
      </div>
    </div>
  </dialog>;
}
function Listen({ id }: { id: SymbolId }) { useQuote(id); return null; }
function Big({ name, i, onPick }: { name: string; i: Instrument; onPick: () => void }) {
  const q = useQuote(i.id), d = dayMove(i, q), t = tone(d ?? 0); return <button className="tcard" onClick={onPick}><small>{name} · {sourceOf(i.id)}</small><b>{q ? q.last.toLocaleString('en-US', { minimumFractionDigits: i.pricePrecision, maximumFractionDigits: i.pricePrecision }) : '—'}</b><span className={t}>{d === undefined ? '—' : percentOf(i, d, q!.prev)}</span><Spark id={i.id} last={q?.last} tone={t} /></button>;
}
function Row({ i, onPick }: { i: Instrument; onPick: () => void }) {
  const q = useQuote(i.id), d = dayMove(i, q), t = tone(d ?? 0); return <button className="trow" onClick={onPick}><span><Badge code={i.code} id={i.id} />{i.code}<small>{sourceOf(i.id)}</small></span><Spark id={i.id} last={q?.last} tone={t} /><span>{q ? fixed(q.last, i.pricePrecision) : '—'}</span><b className={t}>{d === undefined ? '—' : percentOf(i, d, q!.prev)}</b></button>;
}
