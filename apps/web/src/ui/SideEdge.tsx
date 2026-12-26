import type { PointerEvent } from 'react';
import { Icon } from './Icon.tsx';

export const SIDE = { usual: 386, min: 280, max: 640 };
export const sideWidth = (v: unknown, screen = Infinity) => typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.max(SIDE.min, Math.min(SIDE.max, screen / 2, v))) : SIDE.usual;

/** 右边栏的左边缘：拖动改宽度，小箭头收起和展开 */
export function SideEdge({ open, width, onWidth, onToggle }: { open: boolean; width: number; onWidth: (w: number) => void; onToggle: () => void }) {
  const drag = (e: PointerEvent) => {
    const el = e.currentTarget, from = e.clientX; el.setPointerCapture(e.pointerId);
    const move = (m: Event) => onWidth(sideWidth(width + from - (m as globalThis.PointerEvent).clientX, innerWidth)), stop = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', stop); el.removeEventListener('pointercancel', stop); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', stop); el.addEventListener('pointercancel', stop);
  };
  return <div className={`edge ${open ? '' : 'shut'}`}>
    {open && <div className="widen" role="separator" aria-orientation="vertical" aria-label="调整右边栏宽度，双击恢复默认" title="拖动调整宽度，双击恢复默认" tabIndex={0} onPointerDown={drag} onDoubleClick={() => onWidth(SIDE.usual)}
      onKeyDown={e => { const d = { ArrowLeft: 20, ArrowRight: -20 }[e.key]; if (d) { e.preventDefault(); e.nativeEvent.stopImmediatePropagation(); onWidth(sideWidth(width + d, innerWidth)); } }} />}
    <button className="tuck" aria-label={open ? '收起右边栏' : '展开右边栏'} title={open ? '收起右边栏' : '展开右边栏'} onClick={e => { onToggle(); if (e.detail) e.currentTarget.blur(); }}><Icon name="right" /></button>
  </div>;
}
