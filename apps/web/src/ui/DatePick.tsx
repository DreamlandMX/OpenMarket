import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from './Icon.tsx';

const two = (n: number) => String(n).padStart(2, '0');
/** 2026-12-30 或 2026-12-30 09:30。斜杠、点、少写的零都认 */
export function readDate(text: string, whole: boolean): string | undefined {
  const m = /^\s*(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?(?:[\sT]+(\d{1,2})[:：](\d{1,2}))?\s*$/.exec(text); if (!m) return undefined; const [, y, mo, d, h, mi] = m.map(Number) as [number, number, number, number, number, number];
  const t = new Date(Date.UTC(y, mo - 1, d)); if (t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d || y < 1970) return undefined; const day = `${y}-${two(mo)}-${two(d)}`; if (whole) return day;
  if (m[4] === undefined) return `${day}T00:00`; return h > 23 || mi > 59 ? undefined : `${day}T${two(h)}:${two(mi)}`;
}
const shown = (v: string) => v.replace('T', ' ');
interface Props { /** 只要日期，还是也要时间 */ whole: boolean; label: string; value: string; min?: string; max?: string; autoFocus?: boolean; onChange: (v: string) => void }
/** 选日期。不用浏览器自带的，那个的写法跟着系统语言走。值的写法和原来一样 */
export function DatePick({ whole, label, value, min, max, autoFocus, onChange }: Props) {
  const id = useId(), pop = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null), [text, setText] = useState(shown(value)), [month, setMonth] = useState((value || max || new Date().toISOString()).slice(0, 7));
  useEffect(() => { setText(t => readDate(t, whole) === value ? t : shown(value)); if (value) setMonth(value.slice(0, 7)); }, [value, whole]);
  const bad = !!text.trim() && !readDate(text, whole), type = (t: string) => { setText(t); const v = readDate(t, whole); onChange(v ?? ''); if (v) setMonth(v.slice(0, 7)); };
  const [y, m] = month.split('-').map(Number) as [number, number], first = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7, days = new Date(Date.UTC(y, m, 0)).getUTCDate(), turn = (by: number) => { const d = new Date(Date.UTC(y, m - 1 + by, 1)); setMonth(`${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}`); };
  const pick = (d: string) => { const v = whole ? d : `${d}T${value.slice(11) || '00:00'}`; setText(shown(v)); onChange(v); pop.current!.hidePopover(); };
  return <span className={`datepick ${bad ? 'bad' : ''}`}>
    <input type="text" inputMode="numeric" autoFocus={autoFocus} autoComplete="off" spellCheck={false} aria-label={label} aria-invalid={bad} title={bad ? '日期没有写对' : undefined} placeholder={whole ? '2026-01-31' : '2026-01-31 09:30'} value={text} onChange={e => type(e.target.value)} />
    <button ref={button} type="button" className="b ic" aria-label={`打开日历，${label}`} title="打开日历" popoverTarget={id}><Icon name="calendar" /></button>
    <div ref={pop} id={id} popover="auto" className="menu dates" role="group" aria-label="日历" onBeforeToggle={e => { if (e.newState !== 'open') return; const r = button.current!.getBoundingClientRect(), p = pop.current!; p.style.left = `${Math.max(4, Math.min(r.right - 260, innerWidth - 264))}px`; p.style.top = `${r.bottom + 330 > innerHeight ? Math.max(4, r.top - 326) : r.bottom + 4}px`; }}>
      <div className="dhead"><button type="button" className="b ic" aria-label="上一年" title="上一年" onClick={() => turn(-12)}><Icon name="farback" /></button><button type="button" className="b ic back" aria-label="上个月" title="上个月" onClick={() => turn(-1)}><Icon name="right" /></button><b>{y} 年 {m} 月</b><button type="button" className="b ic" aria-label="下个月" title="下个月" onClick={() => turn(1)}><Icon name="right" /></button><button type="button" className="b ic back" aria-label="下一年" title="下一年" onClick={() => turn(12)}><Icon name="farback" /></button></div>
      <div className="cal">{['一', '二', '三', '四', '五', '六', '日'].map(d => <small key={d}>{d}</small>)}{Array.from({ length: first }, (_, i) => <span key={`x${i}`} />)}{Array.from({ length: days }, (_, i) => { const d = `${month}-${two(i + 1)}`; return <button key={d} type="button" disabled={!!max && d > max.slice(0, 10) || !!min && d < min.slice(0, 10)} className={d === value.slice(0, 10) ? 'on' : ''} aria-label={d} onClick={() => pick(d)}>{i + 1}</button>; })}</div>
    </div>
  </span>;
}
