import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { INTERVALS, intervalMs, intervalOf, MAX_SPAN, sortIntervals, type Interval, type Unit } from '@om/shared';
import { RANGES } from '../../../web/src/chart/range.ts';
import { intervalLabel } from '../../../web/src/lib/labels.ts';
import type { TopBar } from '../../../web/src/panels/TopBar.tsx';
import { Icon } from '../../../web/src/ui/Icon.tsx';
import { useBox } from '../box.ts';
import { buzz, buzzing, cover } from '../haptics.ts';
import { about, at, ruler } from '../spans.ts';
import { desk, layer, then } from './state.ts';
import { Sheet } from './ui.tsx';

const UNITS: [Unit, string][] = [['m', '分钟'], ['h', '小时'], ['d', '天'], ['w', '周'], ['M', '月']], GROUPS: [string, RegExp][] = [['分钟', /m$/], ['小时', /h$/], ['天、周、月', /[dwM]$/]];
const close = () => layer.set(null);
/** 时间页：上面用刻度尺调出任意周期，下面是收藏、看哪一段和全部周期 */
export function Times({ view, set }: ComponentProps<typeof TopBar>) {
  const [unit, setUnit] = useState<Unit>(view.interval.at(-1) as Unit), [n, setN] = useState(parseInt(view.interval)), [text, setText] = useState<string | null>(null), [pin, setPin] = useState(false);
  const all = sortIntervals([...new Set<Interval>([...INTERVALS, ...view.custom])]), made = intervalOf(n, unit), most = MAX_SPAN[unit], { step, mark } = ruler(most), rule = useRef<HTMLDivElement>(null), idle = useRef(0), size = useRef({ step, most }), /** 自己挪的尺子，不用再读回来 */ still = useRef(false);
  size.current = { step, most };
  const slide = (v: number, smooth = false) => { still.current = !smooth; rule.current?.scrollTo({ left: (v - 1) * step, behavior: smooth ? 'smooth' : 'instant' }); };
  // 等那一层真的显示出来，尺子才滚得动
  useEffect(() => { slide(n); return () => clearTimeout(idle.current); }, [unit]);
  const mine = useRef<HTMLDivElement>(null); useEffect(() => { const e = mine.current, on = e?.querySelector('.on'); if (e && on) e.scrollLeft += on.getBoundingClientRect().left + on.clientWidth / 2 - innerWidth / 2; }, [pin]);
  const scrolled = () => { const el = rule.current!; clearTimeout(idle.current); if (!held.current) idle.current = window.setTimeout(() => { const v = at(el.scrollLeft, step, most); if (Math.abs(el.scrollLeft - (v - 1) * step) > 1) slide(v, true); }, 140);
    if (still.current) { still.current = false; return; } const v = at(el.scrollLeft, step, most); if (v !== n) { setN(v); setText(null); buzz(); } };
  // 苹果上要震动就得自己接手势：跟手，松手带一点惯性
  const frame = useRef<HTMLDivElement>(null), held = useRef(false), feel = useBox(buzzing);
  useEffect(() => { const box = frame.current, bare = box && cover(box); if (!box || !bare) return; let x = 0, left = 0, run = 0, track: [number, number][] = []; const where = (e: TouchEvent) => e.changedTouches[0]!.clientX;
    const start = (e: TouchEvent) => { cancelAnimationFrame(run); clearTimeout(idle.current); held.current = true; x = where(e); left = rule.current!.scrollLeft; track = [[e.timeStamp, x]]; }, move = (e: TouchEvent) => { if (!held.current) return; const now = where(e); track = [...track.filter(p => e.timeStamp - p[0] < 90), [e.timeStamp, now]]; rule.current!.scrollLeft = left - (now - x); };
    const end = (e: TouchEvent) => { if (!held.current) return; const a = track[0]!, b = track.at(-1)!, v = e.timeStamp - b[0] > 80 || b[0] === a[0] ? 0 : (a[1] - b[1]) / (b[0] - a[0]), el = rule.current!, { step, most } = size.current, to = (at(el.scrollLeft + v * 260, step, most) - 1) * step; let pos = el.scrollLeft, t = performance.now(); const go = (n: number) => { pos = to + (pos - to) * Math.exp(-Math.min(40, n - t) / 120); t = n; if (Math.abs(pos - to) < 0.6) { el.scrollLeft = to; held.current = false; return; } el.scrollLeft = pos; run = requestAnimationFrame(go); }; run = requestAnimationFrame(go); };
    box.addEventListener('touchstart', start, { passive: true }); box.addEventListener('touchmove', move, { passive: true }); box.addEventListener('touchend', end); box.addEventListener('touchcancel', end);
    return () => { bare(); cancelAnimationFrame(run); held.current = false; box.removeEventListener('touchstart', start); box.removeEventListener('touchmove', move); box.removeEventListener('touchend', end); box.removeEventListener('touchcancel', end); }; }, [feel, pin]);
  const open = (i: Interval) => { set({ interval: i, ...(!all.includes(i) && { custom: sortIntervals([...view.custom, i]) }) }); close(); };
  const liked = all.filter(i => view.favorites.includes(i) || view.custom.includes(i)), flip = (i: Interval) => view.custom.includes(i) ? set({ custom: view.custom.filter(x => x !== i), favorites: view.favorites.filter(x => x !== i) }) : set({ favorites: view.favorites.includes(i) ? view.favorites.filter(x => x !== i) : sortIntervals([...view.favorites, i]) });
  const cell = (i: Interval, pick: boolean) => { const own = view.custom.includes(i), on = own || view.favorites.includes(i); return <button key={i} type="button" className={`ph-time ${i === view.interval && !pick ? 'on' : ''}`} aria-pressed={pick ? on : i === view.interval} aria-label={pick ? `${own ? '删除' : on ? '取消收藏' : '收藏'}${intervalLabel(i)}` : intervalLabel(i)} onClick={() => pick ? flip(i) : open(i)}>{intervalLabel(i)}{pick && <Icon name={own ? 'close' : 'star'} />}</button>; };
  const bars = Math.round((Math.min(innerWidth, 1200) - 62) / 5.5);
  return <Sheet title="时间周期" onClose={close} tall left={<button type="button" className={`ph-round ph-pin ${pin ? 'on' : ''}`} aria-pressed={pin} aria-label={pin ? '选好了' : '选收藏的周期'} onClick={() => setPin(!pin)}><Icon name={pin ? 'check' : 'star'} /></button>}><div className="ph-scroll">
    {!pin && <section className="ph-dial" aria-label="自己定周期">
      <div className="ph-big"><input inputMode="numeric" aria-label="数字" value={text ?? String(n)} onFocus={e => e.target.select()} onChange={e => { const s = e.target.value.replace(/\D/g, '').slice(0, 4), v = Number(s); setText(s); if (v >= 1 && v <= most) { setN(v); slide(v); } }} onBlur={() => setText(null)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} style={{ width: `${Math.max(1, (text ?? String(n)).length) + 0.3}ch` }} /><b>{UNITS.find(u => u[0] === unit)![1]}</b></div>
      <p>{made && `一屏大约看 ${about(bars * intervalMs(made))}`}</p>
      <div className="ph-rule" ref={frame}><div ref={rule} onScroll={scrolled} role="slider" tabIndex={0} aria-label="左右滑动改数字" aria-valuemin={1} aria-valuemax={most} aria-valuenow={n} onKeyDown={e => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0, v = n + d; if (!d) return; e.preventDefault(); if (v >= 1 && v <= most) { setN(v); slide(v); } }}>
        <div style={{ width: (most - 1) * step }}><i style={{ backgroundSize: `${step}px 100%`, left: -step / 2, right: -step / 2 }} />{Array.from({ length: Math.floor(most / mark) + (mark > 1 ? 1 : 0) }, (_, k) => mark > 1 ? k * mark || 1 : k + 1).map(v => <span key={v} style={{ left: (v - 1) * step }}>{v}</span>)}</div></div></div>
      <div className="ph-seg ph-units" role="group" aria-label="单位">{UNITS.map(([u, name]) => <button key={u} type="button" aria-pressed={u === unit} onClick={() => { setN(Math.min(n, MAX_SPAN[u])); setText(null); setUnit(u); }}>{name}</button>)}</div>
      <button type="button" className="ph-main" disabled={!made || made === view.interval} onClick={() => made && open(made)}>{made === view.interval ? '正在看这个周期' : `换成 ${n} ${UNITS.find(u => u[0] === unit)![1]}`}</button></section>}
    {pin ? <p className="ph-note">点亮星标的会放进收藏，在左下角上下滑就能换到。自己加的，点叉删除。</p> : <>
      {liked.length > 0 && <><h3>收藏</h3><div className="ph-liked" ref={mine}>{liked.map(i => cell(i, false))}</div></>}
      <h3>看哪一段</h3><div className="ph-ranges">{RANGES.map(r => <button key={r.label} type="button" onClick={then(() => desk.foot?.onRange(r.interval, r.from(Date.now())))}><b>{r.label}</b><small>{intervalLabel(r.interval)}</small></button>)}<button type="button" onClick={then(() => desk.foot?.onGoTo())}><Icon name="calendar" /><small>选日期</small></button></div></>}
    {GROUPS.map(([name, re]) => <section key={name}><h3>{name}</h3><div className="ph-times">{all.filter(i => re.test(i)).map(i => cell(i, pin))}</div></section>)}
  </div></Sheet>;
}
