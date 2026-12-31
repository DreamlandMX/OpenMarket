import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

interface Drag { from: number; over: number }
/** 按住小点上下拖来排顺序，鼠标和手指都行，靠近边上会自己滚。每一行要写 data-n，外面能滚的那层要写 data-rows */
export function useGrip(count: number, onMove: (from: number, to: number) => void) {
  const [drag, setDrag] = useState<Drag | null>(null), now = useRef<Drag | null>(null), timer = useRef(0), put = (d: Drag | null) => { now.current = d; setDrag(d); };
  useEffect(() => () => clearInterval(timer.current), []);
  const stop = () => { clearInterval(timer.current); put(null); };
  return {
    drag, /** 拖到这一行时，线画在上面还是下面 */ mark: (n: number) => drag && drag.over === n && drag.from !== n ? drag.from < n ? 'after' : 'before' : '',
    grip: (n: number) => ({
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        if (e.button) return; e.preventDefault(); e.stopPropagation(); const el = e.currentTarget, box = el.closest<HTMLElement>('[data-rows]'); el.focus(); el.setPointerCapture(e.pointerId); put({ from: n, over: n }); if (!box) return;
        let y = e.clientY; const look = () => { const r = box.getBoundingClientRect(), row = document.elementFromPoint(r.left + r.width / 2, Math.max(r.top + 2, Math.min(r.bottom - 2, y)))?.closest<HTMLElement>('[data-n]'); if (row && box.contains(row) && now.current && now.current.over !== +row.dataset.n!) put({ ...now.current, over: +row.dataset.n! }); };
        const move = (m: globalThis.PointerEvent) => { y = m.clientY; look(); }; el.addEventListener('pointermove', move);
        clearInterval(timer.current); timer.current = window.setInterval(() => { const r = box.getBoundingClientRect(), d = y < r.top + 28 ? -14 : y > r.bottom - 28 ? 14 : 0; if (d) { box.scrollTop += d; look(); } }, 30);
        el.addEventListener('lostpointercapture', () => { el.removeEventListener('pointermove', move); }, { once: true });
      },
      onPointerUp: () => { const d = now.current; stop(); if (d && d.from !== d.over) onMove(d.from, d.over); },
      onPointerCancel: stop, onLostPointerCapture: () => { if (now.current) stop(); },
      onClick: (e: { stopPropagation: () => void }) => e.stopPropagation(),
      onKeyDown: (e: KeyboardEvent<HTMLElement>) => { const to = n + ({ ArrowUp: -1, ArrowDown: 1 }[e.key] ?? 0); if (to === n) return; e.preventDefault(); e.stopPropagation(); if (to >= 0 && to < count) onMove(n, to); },
    }),
  };
}
