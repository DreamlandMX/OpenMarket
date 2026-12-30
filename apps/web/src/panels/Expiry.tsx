import { useState } from 'react';
import { usCloses } from '@om/shared';
import { clock, day, inputStamp, parseStamp, stamp } from '../lib/dates.ts';
import { Icon } from '../ui/Icon.tsx';
import { Menu } from '../ui/Menu.tsx';
import { readDate } from '../ui/DatePick.tsx';

const p = (n: number) => String(n).padStart(2, '0');
/** 下个月的同一天同一时刻。那个月没有这一天就用最后一天 */
export function nextMonth(now: number): number {
  const [y, m, d] = day(now, false).split('-').map(Number) as [number, number, number], last = new Date(Date.UTC(y, m + 1, 0)), to = new Date(Date.UTC(y, m, Math.min(d, last.getUTCDate())));
  return parseStamp(`${day(+to, true)}T${clock(now)}`, false);
}
/** 能直接选的到期时间。美股按交易日，别的一直在交易，按天 */
export function terms(now: number, us: boolean): { id: string; name: string; end?: number }[] {
  const [end, next] = usCloses(now);
  return [{ id: '', name: '永久有效' }, ...(us ? [{ id: 'end', name: '本交易日结束', end }, { id: 'next', name: '下个交易日结束', end: next }] : [{ id: 'day', name: '1 天', end: now + 864e5 }]), { id: 'week', name: '1 周', end: now + 7 * 864e5 }, { id: 'month', name: '1 个月', end: nextMonth(now) }];
}
const short = (t: number) => stamp(t, false);

function Custom({ value, onBack, onSet }: { value: number | undefined; onBack: () => void; onSet: (t: number) => void }) {
  const now = Date.now(), [start] = useState(() => inputStamp(value !== undefined && value > now ? value : now + 36e5)), [date, setDate] = useState(start.slice(0, 10)), [dateText, setDateText] = useState(date), [time, setTime] = useState(start.slice(11, 16));
  const [view, setView] = useState(date.slice(0, 7)), today = day(now, false), [y, m] = view.split('-').map(Number) as [number, number];
  const turn = (n: number) => setView(day(Date.UTC(y, m - 1 + n, 1), true).slice(0, 7)), first = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7, days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const hm = /^([01]?\d|2[0-3])[:：]([0-5]\d)$/.exec(time.trim()), end = date && hm ? parseStamp(`${date}T${hm[1]!.padStart(2, '0')}:${hm[2]}`, false) : NaN, ok = end > now, set = () => { if (ok) onSet(end); };
  return <div className="expiry" onKeyDown={e => { if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') { e.preventDefault(); set(); } }}>
    <div className="eh"><button type="button" className="b ic back" aria-label="返回" title="返回" onClick={onBack}><Icon name="right" /></button><b>自定义日期</b></div>
    <div className="et"><input aria-label="到期日期" autoFocus inputMode="numeric" autoComplete="off" placeholder="2026-12-30" value={dateText} onChange={e => { setDateText(e.target.value); const d = readDate(e.target.value, true) ?? ''; setDate(d); if (d) setView(d.slice(0, 7)); }} /><input aria-label="到期时刻" autoComplete="off" placeholder="16:00" value={time} onChange={e => setTime(e.target.value)} /></div>
    <div className="eh"><button type="button" className="b ic back" aria-label="上个月" disabled={view <= today.slice(0, 7)} onClick={() => turn(-1)}><Icon name="right" /></button><b className="grow" aria-live="polite">{y}年{m}月</b><button type="button" className="b ic" aria-label="下个月" onClick={() => turn(1)}><Icon name="right" /></button></div>
    <div className="cal">{[...'一二三四五六日'].map((w, i) => <small key={i}>{w}</small>)}{Array.from({ length: days }, (_, i) => { const d = `${view}-${p(i + 1)}`; return <button key={d} type="button" className={d === date ? 'on' : ''} style={i ? undefined : { gridColumnStart: first + 1 }} aria-label={`${m}月${i + 1}日`} aria-pressed={d === date} {...(d === today && { 'aria-current': 'date' as const })} disabled={d < today} onClick={() => { setDate(d); setDateText(d); }}>{i + 1}</button>; })}</div>
    {!ok && <p className="note bad" role="alert">{Number.isNaN(end) ? '写成 2026-12-30 和 16:00 这样' : '要选现在以后的时间'}</p>}
    <button type="button" className="primary" disabled={!ok} onClick={set}>{ok ? `设为 ${stamp(end, false)}` : '设为这个时间'}</button>
  </div>;
}

/** 提醒什么时候到期。没有值是永久有效 */
export function Expiry({ value, us, onChange }: { value: number | undefined; us: boolean; onChange: (t: number | undefined) => void }) {
  const [picked, setPicked] = useState(value === undefined ? '' : 'at'), [custom, setCustom] = useState(false), text = value === undefined ? '永久有效' : stamp(value, false);
  return <Menu label={`到期：${text}`} width={custom ? 280 : 300} className="totell" onClose={() => setCustom(false)} trigger={<><span>{text}</span><Icon name="down" /></>}>{close => custom ? <Custom value={value} onBack={() => setCustom(false)} onSet={t => { setPicked('at'); onChange(t); close(); }} />
    : <>{terms(Date.now(), us).map(t => <div key={t.id} className={`item ${picked === t.id ? 'on' : ''}`}><button type="button" aria-pressed={picked === t.id} onClick={() => { setPicked(t.id); onChange(t.end); close(); }}><span>{t.name}</span><small>{t.end === undefined ? '不会过期' : short(t.end)}</small></button></div>)}
      <div className={`item ${picked === 'at' ? 'on' : ''}`}><button type="button" aria-pressed={picked === 'at'} onClick={() => setCustom(true)}><span>自定义日期</span><Icon name="calendar" /></button></div></>}</Menu>;
}
