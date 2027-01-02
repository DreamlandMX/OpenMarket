import { useState, type PointerEvent } from 'react';

/** 面板多高，记在 save 里。again 是别的窗口改了以后重新读 */
export function useHeight(save: string, usual: number, least = 160) {
  const read = () => Number(localStorage.getItem(save)) || usual, [height, setHeight] = useState(read);
  return { height, least, set: (h: number) => { localStorage.setItem(save, String(h)); setHeight(h); }, again: () => setHeight(read()) };
}
/** 图下面那几块面板的上边，拖它或按上下键改高矮。要直接放在面板里面 */
export function Grip({ label, at: { height, least, set } }: { label: string; at: { height: number; least: number; set: (h: number) => void } }) {
  const resize = (v: number) => set(Math.round(Math.max(least, Math.min(v, innerHeight * 0.7))));
  const drag = (e: PointerEvent) => {
    const el = e.currentTarget, from = e.clientY, start = el.parentElement!.offsetHeight; el.setPointerCapture(e.pointerId);
    const move = (m: Event) => resize(start + from - (m as globalThis.PointerEvent).clientY), stop = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', stop); el.removeEventListener('pointercancel', stop); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', stop); el.addEventListener('pointercancel', stop);
  };
  return <div className="grip" role="separator" aria-orientation="horizontal" aria-label={label} aria-valuenow={height} tabIndex={0} onPointerDown={drag} onKeyDown={e => { const d = { ArrowUp: 20, ArrowDown: -20 }[e.key]; if (d) { e.preventDefault(); resize(height + d); } }} />;
}
