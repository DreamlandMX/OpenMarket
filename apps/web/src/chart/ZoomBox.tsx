import { useState, type PointerEvent } from 'react';
import type { Chart } from 'klinecharts';
import { frameOf, plotOf } from './axis.ts';
import { zoom } from './zoom.ts';

type Point = { x: number; y: number };
/** 盖在图上等着拖框 */
export function ZoomBox({ chart }: { chart: Chart }) {
  const [box, setBox] = useState<[Point, Point] | null>(null), { left, width } = plotOf(chart), { top, height } = frameOf(chart);
  const at = (e: PointerEvent): Point => { const r = e.currentTarget.getBoundingClientRect(); return { x: Math.min(width, Math.max(0, e.clientX - r.left)), y: Math.min(height, Math.max(0, e.clientY - r.top)) }; };
  return <div className="zoomer" style={{ left, top, width, height }} onContextMenu={e => { e.preventDefault(); zoom.turn(false); }}
    onPointerDown={e => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); const p = at(e); setBox([p, p]); }} onPointerMove={e => { if (box) setBox([box[0], at(e)]); }} onPointerCancel={() => setBox(null)}
    onPointerUp={e => { if (!box) return; const p = at(e), [a] = box; setBox(null); /* 只点了一下，不算框 */ if (Math.abs(p.x - a.x) > 8 && Math.abs(p.y - a.y) > 8) zoom.into(chart, a, p); }}>
    {box && <i style={{ left: Math.min(box[0].x, box[1].x), top: Math.min(box[0].y, box[1].y), width: Math.abs(box[0].x - box[1].x), height: Math.abs(box[0].y - box[1].y) }} />}
    {!box && <div className="hint" role="status">按住拖出一个框，放大这一段。按 Esc 取消。</div>}
  </div>;
}
