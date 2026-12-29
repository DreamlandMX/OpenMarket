import { useEffect, useLayoutEffect, useRef, type ComponentProps, type PointerEvent } from 'react';
import { FavoriteBar as Desktop, type Spot } from '../../../web/src/panels/FavoriteBar.tsx';
import { useDrawings } from '../../../web/src/panels/DrawBar.tsx';
import { TOOLS } from '../../../web/src/panels/tools.ts';
import { Icon, ToolIcon } from '../../../web/src/ui/Icon.tsx';
import { layer as open } from './state.ts';
export * from '../../../web/src/panels/FavoriteBar.tsx';

/** 竖着放在图上的收藏工具。拖上面的点挪地方，工具多时上下滚 */
export function FavoriteBar({ layer, tools, at, onMove, onClose }: ComponentProps<typeof Desktop>) {
  const s = useDrawings(layer), box = useRef<HTMLDivElement>(null);
  const limit = (p: Spot): Spot => { const el = box.current!, area = el.parentElement!; return { x: Math.round(Math.max(4, Math.min(p.x, area.clientWidth - el.offsetWidth - 4))), y: Math.round(Math.max(4, Math.min(p.y, area.clientHeight - el.offsetHeight - 4))) }; };
  useLayoutEffect(() => { const el = box.current!, fit = () => { const p = limit(at ?? { x: 8, y: Math.max(116, (el.parentElement!.clientHeight - el.offsetHeight) / 2) }); el.style.left = `${p.x}px`; el.style.top = `${p.y}px`; /* 挨着左上角时，图例要让开 */ el.toggleAttribute('data-near', p.x < 56 && p.y < 220); }; fit(); const ro = new ResizeObserver(fit); ro.observe(el.parentElement!); ro.observe(el); return () => ro.disconnect(); }, [at, tools.length]);
  // 下方格子的名称被它盖住时也让开。格子的高度图表画完才定，所以晚一帧再量
  useEffect(() => { const id = requestAnimationFrame(() => { const el = box.current; if (!el) return; const r = el.getBoundingClientRect(); el.toggleAttribute('data-low', el.offsetLeft < 56 && [...el.parentElement!.querySelectorAll('.ind.sub, .fold.sub')].some(n => { const b = n.getBoundingClientRect(); return b.height > 0 && b.top < r.bottom && b.bottom > r.top; })); }); return () => cancelAnimationFrame(id); });
  const drag = (e: PointerEvent) => {
    const el = e.currentTarget, x = e.clientX - box.current!.offsetLeft, y = e.clientY - box.current!.offsetTop; el.setPointerCapture(e.pointerId);
    const move = (m: Event) => { const p = m as globalThis.PointerEvent; onMove(limit({ x: p.clientX - x, y: p.clientY - y })); }, stop = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', stop); el.removeEventListener('pointercancel', stop); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', stop); el.addEventListener('pointercancel', stop);
  };
  return <div ref={box} className="ph-favs" role="toolbar" aria-label="收藏的画图工具">
    <button type="button" className="ph-hold" aria-label="移动收藏栏" onPointerDown={drag}><i /><i /><i /><i /><i /><i /></button>
    <div>{tools.map(t => <button key={t} type="button" className={s.tool === t ? 'on' : ''} aria-pressed={s.tool === t} aria-label={TOOLS[t].name} disabled={!s.ready} onClick={() => layer.pick(s.tool === t ? null : t)}><ToolIcon name={t} /></button>)}
      {!tools.length && <button type="button" aria-label="添加收藏的工具" onClick={() => open.set('draw')}><Icon name="plus" /></button>}</div>
    <button type="button" className="ph-favoff" aria-label="隐藏收藏栏" onClick={onClose}><Icon name="close" /></button></div>;
}
