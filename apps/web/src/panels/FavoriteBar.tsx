import { useLayoutEffect, useRef, type PointerEvent } from 'react';
import type { DrawingTool } from '@om/shared';
import type { DrawingLayer } from '../chart/drawings.ts';
import { Icon } from '../ui/Icon.tsx';
import { keyText, useKeys } from '../lib/keys.ts';
import { useDrawings } from './DrawBar.tsx';
import { TOOLS } from './tools.ts';
import { ToolTip } from '../ui/ToolTip.tsx';

export type Spot = { x: number; y: number };
interface Props { /** 鼠标停上去时写出用途 */ notes: boolean; layer: DrawingLayer; tools: DrawingTool[]; at: Spot | null; onMove: (at: Spot | null) => void; onClose: () => void }

/** 浮在图上的常用画图工具。没拖过时在右上角，避开左上角的名称和价格 */
export function FavoriteBar({ notes, layer, tools, at, onMove, onClose }: Props) {
  useKeys(); const s = useDrawings(layer), box = useRef<HTMLDivElement>(null);
  const limit = (p: Spot): Spot => { const el = box.current!, area = el.parentElement!; return { x: Math.round(Math.max(4, Math.min(p.x, area.clientWidth - el.offsetWidth - 4))), y: Math.round(Math.max(4, Math.min(p.y, area.clientHeight - el.offsetHeight - 4))) }; };
  // 窗口变小或工具变多时，保证整条都在图里
  useLayoutEffect(() => {
    const el = box.current!, fit = () => { if (!at) { el.style.left = el.style.top = ''; return; } const p = limit(at); el.style.left = `${p.x}px`; el.style.top = `${p.y}px`; };
    fit(); const ro = new ResizeObserver(fit); ro.observe(el.parentElement!); ro.observe(el); return () => ro.disconnect();
  }, [at]);
  const here = (): Spot => ({ x: box.current!.offsetLeft, y: box.current!.offsetTop });
  const drag = (e: PointerEvent) => {
    if (e.button) return;
    const el = e.currentTarget, from = here(), x = e.clientX, y = e.clientY; el.setPointerCapture(e.pointerId);
    const move = (m: Event) => { const p = m as globalThis.PointerEvent; onMove(limit({ x: from.x + p.clientX - x, y: from.y + p.clientY - y })); };
    const stop = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', stop); el.removeEventListener('pointercancel', stop); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', stop); el.addEventListener('pointercancel', stop);
  };
  return <div ref={box} className={`favs ${at ? '' : 'home'}`} role="toolbar" aria-label="收藏的画图工具"><ToolTip box={box} notes={notes} />
    <button className="hold" aria-label="移动收藏栏，双击放回右上角" title="拖动移动，双击放回右上角" onPointerDown={drag} onDoubleClick={() => onMove(null)}
      onKeyDown={e => { const d = ({ ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] } as Record<string, [number, number]>)[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); const p = here(); onMove(limit({ x: p.x + d[0], y: p.y + d[1] })); } }}><Icon name="grip" /></button>
    {tools.map(t => <button key={t} className={`b ic ${s.tool === t ? 'on' : ''}`} aria-pressed={s.tool === t} aria-label={TOOLS[t].name} data-key={keyText(t)} data-use={TOOLS[t].use} disabled={!s.ready} onClick={() => layer.pick(s.tool === t ? null : t)}><Icon name={t} /></button>)}
    {!tools.length && <span className="mute">在左边的画图菜单里点星标，工具就会放到这里</span>}
    <button className="b ic" aria-label="收起收藏栏" title="收起，左侧栏底部的星标可以再打开" onClick={onClose}><Icon name="close" /></button>
  </div>;
}
