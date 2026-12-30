import { useEffect, useRef, useState } from 'react';
import { TERMS, YIELD_AREAS, YIELD_FROM, type YieldArea, type YieldDay } from '@om/shared';
import { getYields } from '../lib/api.ts';
import { linesOf } from '../lib/yields.ts';
import { showDay } from '../lib/dates.ts';
import { DatePick } from '../ui/DatePick.tsx';
import { Icon } from '../ui/Icon.tsx';

const NAMES = ['1 个月', '3 个月', '6 个月', '1 年', '2 年', '3 年', '5 年', '7 年', '10 年', '20 年', '30 年'], W = 760, H = 300, L = 46, R = 16, T = 14, B = 30;
const at = (d: YieldDay, term: typeof TERMS[number]) => d.y[TERMS.indexOf(term)] ?? null, gap = (d: YieldDay, a: typeof TERMS[number], b: typeof TERMS[number]) => { const x = at(d, a), y = at(d, b); return x === null || y === null ? null : Math.round((x - y) * 100); };
const AREAS = Object.keys(YIELD_AREAS) as YieldArea[];
/** 国债从 1 个月到 30 年的收益率 */
export function Yields({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), [got, setGot] = useState<Partial<Record<string, YieldDay[]>>>({}), [errors, setErrors] = useState<Record<string, string>>({}), [over, setOver] = useState<number | null>(null), [areas, setAreas] = useState<YieldArea[]>(['us']), [day, setDay] = useState(''), asked = useRef(new Set<string>());
  useEffect(() => { dialog.current!.showModal(); }, []);
  const today = new Date().toISOString().slice(0, 10), first = `${Math.min(...areas.map(a => YIELD_FROM[a]))}-01-01`, good = !!day && day >= first && day <= today, want = areas.flatMap(a => [...(good && (areas.length > 1 || a !== 'us') ? [] : [a]), ...(good ? [`${a} ${day}`] : [])]).join(',');
  useEffect(() => { for (const key of want.split(',')) { if (asked.current.has(key)) continue; asked.current.add(key); const [a, d] = key.split(' ') as [YieldArea, string?]; getYields(a, d).then(v => { setGot(o => ({ ...o, [key]: v })); setErrors(({ [key]: _, ...o }) => o); }, e => { asked.current.delete(key); setErrors(o => ({ ...o, [key]: (e as Error).message })); }); } }, [want]);
  const lines = linesOf(got, areas, good ? day : ''), busy = want.split(',').some(k => !got[k] && !errors[k]), error = [...new Set(want.split(',').flatMap(k => errors[k] ?? []))].join('。'), many = areas.length > 1 || areas[0] !== 'us', chosen = good ? lines.filter(l => many || l.name === '选的那天') : [], moved = chosen.filter(l => l.d.day !== day), missing = good && !busy ? areas.filter(a => !chosen.some(l => l.name === (many ? YIELD_AREAS[a] : '选的那天'))) : [];
  const values = lines.flatMap(l => l.d.y).filter(v => v !== null), step = Math.max(...values) - Math.min(...values) > 2.4 ? 0.5 : 0.25, low = Math.floor(Math.min(...values) / step) * step, high = Math.ceil(Math.max(...values) / step) * step;
  const x = (i: number) => L + i * (W - L - R) / (TERMS.length - 1), y = (v: number) => T + (high - v) / (high - low || 1) * (H - T - B), now = lines[0]?.d, spread = now ? [['10 年减 2 年', gap(now, '10 Yr', '2 Yr')], ['10 年减 3 个月', gap(now, '10 Yr', '3 Mo')]] as const : [];
  return <dialog ref={dialog} className="yields" aria-label="国债收益率曲线" onClose={onClose} onClick={e => { if (e.target === dialog.current) dialog.current.close(); }}>
    <div className="dh"><h2>国债收益率曲线</h2><button className="b ic" aria-label="关闭" title="关闭" onClick={() => dialog.current!.close()}><Icon name="close" /></button></div>
    <div className="ybody">
      <div className="ypick"><div className="seg" role="group" aria-label="国家">{AREAS.map(a => { const on = areas.includes(a); return <button key={a} className={on ? 'on' : ''} aria-pressed={on} disabled={on && areas.length === 1} title={on && areas.length === 1 ? '至少留一个' : undefined} onClick={() => setAreas(AREAS.filter(x => x === a ? !on : areas.includes(x)))}>{YIELD_AREAS[a]}</button>; })}</div>
        <label>看哪天<DatePick whole label="看哪天" value={day} {...(first && { min: first })} max={today} onChange={setDay} /></label>{day && <button className="b text" onClick={() => setDay('')}>回到最新</button>}{busy && <span className="mute" role="status">正在取数据</span>}</div>
      {day && !good && <p className="note bad" role="alert">日期要在 {first} 到 {today} 之间</p>}{error && <p className="note bad" role="alert">{error}</p>}
      {moved.length > 0 && <p className="note" role="status">选的那天没有数据，用的是前面最近的一天：{moved.map(l => many ? `${l.name} ${l.d.day}` : l.d.day).join('、')}</p>}{missing.length > 0 && <p className="note bad" role="status">这一天没有数据：{missing.map(a => YIELD_AREAS[a]).join('、')}</p>}
      {!now ? !busy && !error && <p className="note" role="status">没有数据</p> : <>
      <div className="ylegend">{lines.map((l, n) => <span key={l.name}><i className={`l${n}`} />{l.name}<small>{showDay(Date.parse(l.d.day), true, false)}</small></span>)}<span className="grow" />{spread.map(([name, v]) => v !== null && <span key={name}>{name}<b className={v < 0 ? 'bad' : ''}>{v > 0 ? '+' : ''}{(v / 100).toFixed(2)}%</b></span>)}</div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="收益率曲线图，数值在下面的表里" onPointerMove={e => { const r = e.currentTarget.getBoundingClientRect(), px = (e.clientX - r.left) / r.width * W; setOver(Math.max(0, Math.min(TERMS.length - 1, Math.round((px - L) / (W - L - R) * (TERMS.length - 1))))); }} onPointerLeave={() => setOver(null)}>
        {Array.from({ length: Math.round((high - low) / step) + 1 }, (_, i) => low + i * step).map(v => <g key={v}><line className="g" x1={L} x2={W - R} y1={y(v)} y2={y(v)} /><text x={L - 8} y={y(v) + 4} textAnchor="end">{v.toFixed(2)}</text></g>)}
        {NAMES.map((n, i) => <text key={n} x={x(i)} y={H - 8} textAnchor={i === TERMS.length - 1 ? 'end' : 'middle'}>{n}</text>)}{over !== null && <line className="c" x1={x(over)} x2={x(over)} y1={T} y2={H - B} />}
        {[...lines].reverse().map(l => { const n = lines.indexOf(l), pts = l.d.y.flatMap((v, i) => v === null ? [] : [[x(i), y(v), i] as const]); return <g key={l.name} className={`l${n}`}><polyline points={pts.map(p => `${p[0]},${p[1]}`).join(' ')} />{pts.filter(p => !n || p[2] === over).map(p => <circle key={p[2]} cx={p[0]} cy={p[1]} r="4" />)}</g>; })}
      </svg>
      <div className="scroll"><table><thead><tr><th scope="col">日期</th>{NAMES.map((n, i) => <th key={n} scope="col" className={i === over ? 'on' : ''}>{n}</th>)}</tr></thead><tbody>{lines.map(l => <tr key={l.name}><th scope="row">{l.name}</th>{l.d.y.map((v, i) => <td key={i} className={i === over ? 'on' : ''}>{v === null ? '' : v.toFixed(2)}</td>)}</tr>)}</tbody></table></div>
      <p className="note">单位是百分之几。美国来自财政部；欧元区来自欧洲央行，是按 AAA 级国债算的；日本来自财务省，最短 1 年。每个交易日更新一次。右上角的利差看的是第一条线，长期减短期是负数时叫倒挂。</p></>}
    </div>
  </dialog>;
}
