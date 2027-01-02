import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useBox } from '../box.ts';
import { buzz, buzzing, cover, shakes } from '../haptics.ts';

/* 上下滑动换一个。在胶囊上直接滑，或者点开以后在滚轮上滑。
   跟手、松手有惯性、落在整格上。首尾相连，最后一个再往后就是第一个。手指用原生的触摸事件，并且不让浏览器接手：
   苹果的 Safari 会把 pointer 事件中途收走，滑到一半就断了 */
const ROW = 46, /** 在胶囊上滑多远走一格 */ CAP = 36, SHOWN = 3, /** 离中间一格转多少度 */ TURN = 19, FAST = 110, SLOW = 60;
/** 少于三个就不转圈，到头有回弹 */
export const loops = (n: number) => n > 2;
/** 转圈时位置可以一直加下去，这里换回是第几个 */
export const wrap = (i: number, n: number) => ((i % n) + n) % n;
export const inside = (i: number, n: number) => loops(n) ? i : Math.max(0, Math.min(n - 1, i));
/** 拉过头时越拉越紧 */
export const bound = (p: number, n: number) => loops(n) ? p : p < 0 ? -Math.min(0.9, -p * 0.35) : p > n - 1 ? n - 1 + Math.min(0.9, (p - n + 1) * 0.35) : p;
/** 松手时在 p，每毫秒走 v 格，会停在第几个。惯性最多再走 most 格 */
export const landing = (p: number, v: number, n: number, most: number) => inside(Math.round(p + (Math.abs(v) < 0.0008 ? 0 : Math.max(-most, Math.min(most, v * 160)))), n);
const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;

interface Props<T extends string> { label: string; all: readonly T[]; value: T; show: (v: T) => ReactNode; set: (v: T) => void; children: ReactNode; className?: string; disabled?: boolean; /** 列表上面的按钮 */ head?: (close: () => void) => ReactNode; wide?: boolean; /** 手指刚碰到时 */ onTouch?: () => void; /** 点一下做别的，不展开滚轮 */ onTap?: () => void }
export function Wheel<T extends string>({ label, all, value, show, set, children, className = '', disabled, head, wide, onTouch, onTap }: Props<T>) {
  const [open, setOpen] = useState<'drag' | 'list' | 'bye'>(), [mid, setMid] = useState(0), box = useRef<HTMLDivElement>(null), spin = useRef<HTMLButtonElement>(null), drum = useRef<HTMLDivElement>(null), grab = useRef<HTMLDivElement>(null), feel = useBox(buzzing), face = useRef<HTMLSpanElement>(null);
  /** 打开期间用同一份列表，免得换了品种后行数变了、位置跳掉 */
  const kept = useRef<readonly T[]>(all), g = useRef({ pos: 0, frame: 0, y: 0, from: 0, live: false, moved: false, last: 0, dir: 0, start: 0, track: [] as [number, number][], bye: 0 }).current;
  const now = useRef({ all, value, set, open, disabled, onTouch }); now.current = { all, value, set, open, disabled, onTouch }; const list = open ? kept.current : all;

  const paint = () => { const c = inside(Math.round(g.pos), kept.current.length); if (c !== g.last) { g.last = c; setMid(c); if (g.live || shakes) buzz(); }
    for (const el of drum.current?.querySelectorAll('.ph-row') ?? []) { const d = Number((el as HTMLElement).dataset.n) - g.pos, far = Math.abs(d), s = (el as HTMLElement).style; s.transform = `translateY(${d * ROW - Math.sign(d) * far * far * 1.6}px) rotateX(${-d * TURN}deg) scale(${1 - Math.min(0.16, far * 0.05)})`; s.opacity = String(Math.max(0, 1 - far * 0.3)); } };
  useLayoutEffect(paint);
  const halt = () => { cancelAnimationFrame(g.frame); clearTimeout(g.bye); };
  const glide = (to: number, tau: number, done: () => void) => { halt(); if (calm()) { g.pos = to; paint(); return done(); } let t = performance.now(); const step = (n: number) => { g.pos = to + (g.pos - to) * Math.exp(-Math.min(40, n - t) / tau); t = n; if (Math.abs(g.pos - to) < 0.03) { g.pos = to; paint(); return done(); } paint(); g.frame = requestAnimationFrame(step); }; g.frame = requestAnimationFrame(step); };
  const close = () => { halt(); if (!now.current.open) return; setOpen('bye'); g.bye = window.setTimeout(() => setOpen(undefined), 150); };
  const take = () => { const v = kept.current[wrap(Math.round(g.pos), kept.current.length)]; if (v !== undefined && v !== now.current.value) { g.dir = Math.sign(g.pos - g.start); g.start = g.pos; now.current.set(v); } };
  const begin = (how: 'drag' | 'list') => { halt(); kept.current = now.current.all; g.pos = g.last = g.start = Math.max(0, kept.current.indexOf(now.current.value)); setMid(g.last); setOpen(how); };

  // 手指和鼠标都走这三步
  const down = (y: number, on: 'cap' | 'drum', t: number) => { halt(); if (on === 'cap') now.current.onTouch?.(); g.y = y; g.live = true; g.moved = false; g.from = g.pos; g.track = [[t, y]]; };
  const move = (y: number, on: 'cap' | 'drum', t: number) => { if (!g.live) return false; const d = y - g.y;
    if (!g.moved) { if (Math.abs(d) < 6) return true; g.moved = true; g.y = y; if (on === 'cap' && now.current.open !== 'list') begin('drag'); g.from = g.pos; return true; }
    /* 时间用手指动的那一刻，不用现在：页面忙的时候几次会挤在一起到 */ g.track = [...g.track.filter(p => t - p[0] < 90), [t, y]]; g.pos = bound(g.from - (y - g.y) / (on === 'cap' ? CAP : ROW), kept.current.length); paint(); return true; };
  /** 返回真表示滑过，不算点 */
  const up = (on: 'cap' | 'drum', end: number, y?: number) => { if (!g.live) return true; g.live = false;
    if (!g.moved) { if (on === 'cap') { /* 还在滑时点一下是让它停在这里。不收起来的话，那一列会一直留在图上 */ if (now.current.open !== 'drag') return false; take(); close(); return true; } if (y !== undefined && drum.current) { const r = drum.current.getBoundingClientRect(), to = inside(Math.round(g.pos + (y - r.top - r.height / 2) / ROW), kept.current.length); glide(to, SLOW, () => { take(); close(); }); } return true; }
    const a = g.track[0]!, b = g.track.at(-1)!, idle = end - b[0] > 80, v = idle || b[0] === a[0] ? 0 : -(b[1] - a[1]) / (b[0] - a[0]) / (on === 'cap' ? CAP : ROW), to = /* 胶囊上惯性小，轻轻滑一下正好走一个 */ landing(g.pos, on === 'cap' ? v * 0.3 : v, kept.current.length, on === 'cap' ? 2 : 8);
    glide(to, Math.abs(to - g.pos) > 1 ? FAST : SLOW, () => { take(); if (now.current.open !== 'list') g.bye = window.setTimeout(close, 120); }); return true; };
  const tap = () => { if (onTap) onTap(); else if (open === 'list') close(); else begin('list'); };
  const acts = useRef({ down, move, up, tap }); acts.current = { down, move, up, tap };

  // 苹果上只有非被动的 touchmove 才拦得住页面接手
  useEffect(() => {
    const el: [HTMLElement | null, 'cap' | 'drum'][] = [[grab.current, 'cap'], [open === 'list' ? drum.current : null, 'drum']], off: (() => void)[] = [];
    for (const [e, on] of el) { if (!e) continue; const bare = cover(e); if (bare) off.push(bare); const y = (t: TouchEvent) => t.changedTouches[0]!.clientY, s = (t: TouchEvent) => { if (t.touches.length === 1 && !now.current.disabled) acts.current.down(y(t), on, t.timeStamp); }, m = (t: TouchEvent) => { if (acts.current.move(y(t), on, t.timeStamp) && !bare) t.preventDefault(); }, u = (t: TouchEvent) => { if (acts.current.up(on, t.timeStamp, t.type === 'touchend' ? y(t) : undefined)) { if (t.cancelable) t.preventDefault(); } else if (bare && t.type === 'touchend') acts.current.tap(); };
      e.addEventListener('touchstart', s, { passive: true }); e.addEventListener('touchmove', m, { passive: false }); e.addEventListener('touchend', u, { passive: false }); e.addEventListener('touchcancel', u); off.push(() => { e.removeEventListener('touchstart', s); e.removeEventListener('touchmove', m); e.removeEventListener('touchend', u); e.removeEventListener('touchcancel', u); }); }
    return () => off.forEach(f => f());
  }, [open === 'list', feel]);
  useEffect(() => { if (open !== 'list') return; const out = (e: Event) => { if (!box.current?.contains(e.target as Node)) close(); }, key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); }; addEventListener('pointerdown', out, true); addEventListener('keydown', key); return () => { removeEventListener('pointerdown', out, true); removeEventListener('keydown', key); }; }, [open]);
  useEffect(() => () => halt(), []);

  // 换好以后，胶囊里的字也从滑动的方向滚进来
  const was = useRef(value); useLayoutEffect(() => { if (was.current === value) return; const way = g.dir || all.indexOf(value) - all.indexOf(was.current); was.current = value; g.dir = 0; if (!calm()) face.current?.animate([{ transform: `translateY(${way >= 0 ? 70 : -70}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 200, easing: 'cubic-bezier(.2,.8,.2,1)' }); }, [value]);

  // 手指和手写笔都会发触摸事件，在上面处理过了，这里只管鼠标
  const mouse = (on: 'cap' | 'drum') => ({
    onPointerDown: (e: React.PointerEvent) => { if (e.pointerType !== 'mouse' || disabled) return; e.currentTarget.setPointerCapture(e.pointerId); down(e.clientY, on, e.timeStamp); }, onPointerMove: (e: React.PointerEvent) => { if (e.pointerType === 'mouse') move(e.clientY, on, e.timeStamp); },
    onPointerUp: (e: React.PointerEvent) => { if (e.pointerType === 'mouse') up(on, e.timeStamp, e.clientY); }, onPointerCancel: (e: React.PointerEvent) => { if (e.pointerType === 'mouse') up(on, e.timeStamp); },
    onWheel: (e: React.WheelEvent) => { if (on !== 'drum') return; halt(); g.pos = loops(kept.current.length) ? g.pos + e.deltaY / 100 : Math.max(0, Math.min(kept.current.length - 1, g.pos + e.deltaY / 100)); paint(); g.bye = window.setTimeout(() => glide(Math.round(g.pos), SLOW, take), 120); },
  });
  const rows = Array.from({ length: SHOWN * 2 + 3 }, (_, i) => mid - SHOWN - 1 + i).filter(i => loops(list.length) || i >= 0 && i < list.length);
  return <div className={`ph-wheel ${className}`} ref={box}>
    <div ref={grab} className="ph-grab"><button type="button" ref={spin} className="ph-spin" disabled={disabled} aria-haspopup={onTap ? 'dialog' : 'listbox'} aria-expanded={open === 'list'} aria-label={label} {...mouse('cap')}
      onClick={() => { if (g.moved) { g.moved = false; return; } tap(); }}
      onKeyDown={e => { const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (d) { e.preventDefault(); const v = all[wrap(inside(Math.max(0, all.indexOf(value)) + d, all.length), all.length)]; if (v !== undefined && v !== value) set(v); } }}><span ref={face} className="ph-face">{children}</span></button></div>
    {open && <div className={`ph-spinlist ${wide ? 'ph-wide' : ''} ${open === 'bye' ? 'ph-bye' : ''}`}>{open === 'list' && head?.(close)}<div className="ph-spinbox"><div ref={drum} className="ph-drum" role="listbox" aria-label={label} {...mouse('drum')}>{rows.map(i => <div key={i} data-n={i} className="ph-row" role="option" aria-selected={i === mid}>{show(list[wrap(i, list.length)]!)}</div>)}</div></div></div>}
  </div>;
}
