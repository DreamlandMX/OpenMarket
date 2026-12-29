/* 图上的手感：按住看价时，光标每走过一根 K 线轻轻震一下；画线吸到开高低收时也震一下。换了品种或周期，新图淡入 */
import type { Chart, Overlay } from 'klinecharts';
import { snapping } from '../../web/src/chart/overlays.ts';
import { pictures } from '../../web/src/chart/snapshot.ts';
import { caught } from './spans.ts';
import { buzz, buzzing, cover, crossing } from './haptics.ts';

/** 光标走得快时一秒要过几十根，最多这么密 */
const GAP = 45;
/** 正在画的那一点，或者正在拖的那一点 */
function moving(chart: Chart, was: Map<string, string>) {
  for (const o of chart.getOverlays() as Overlay[]) {
    const live = o.currentStep !== -1, points = o.points; if (live) return points.at(-1); if (!snapping.drag) continue;
    const at = points.findIndex((p, i) => { const k = `${o.id} ${i}`, v = `${p.dataIndex} ${p.value}`, old = was.get(k); was.set(k, v); return old !== undefined && old !== v; }); if (at >= 0) return points[at];
  } return undefined;
}
export function feelChart() {
  let off = () => {}; const covered = new WeakSet<Element>();
  addEventListener('touchstart', e => {
    off(); const box = (e.target as Element).closest?.('.canvas'), chart = box && pictures.get(box); if (!chart || !buzzing.get() || !crossing.get()) return; const dom = chart.getDom();
    // 苹果上要先盖好，下一次按住才会震
    if (dom && !covered.has(dom)) { const bare = cover(dom, true); if (bare) { covered.add(dom); const o = crossing.on(() => { bare(); covered.delete(dom); o(); }); } }
    let bar: number | undefined, at = 0, stuck = '', drawing = false; const was = new Map<string, string>();
    const cross = (c: unknown) => { const x = (c as { x?: number } | undefined)?.x; if (x === undefined || drawing) return; const p = chart.convertFromPixel([{ x }], { paneId: 'candle_pane' }), n = (Array.isArray(p) ? p[0] : p)?.dataIndex, t = performance.now(); if (n === undefined || n === bar) return; const first = bar === undefined; bar = n; if (first || t - at < GAP) return; at = t; buzz(true); };
    const move = () => { const p = moving(chart, was); drawing = !!p; const now = caught(chart.getDataList(), p); if (now && now !== stuck) buzz(true); stuck = now; };
    const end = (e: TouchEvent) => { if (!e.touches.length) off(); };
    chart.subscribeAction('onCrosshairChange', cross); addEventListener('touchmove', move, { passive: true }); addEventListener('touchend', end); addEventListener('touchcancel', end);
    off = () => { off = () => {}; chart.unsubscribeAction('onCrosshairChange', cross); removeEventListener('touchmove', move); removeEventListener('touchend', end); removeEventListener('touchcancel', end); };
  }, { capture: true, passive: true });
}

let run = 0;
/** 新图的 K 线到了再淡入 */
export function fadeIn() {
  cancelAnimationFrame(run); if (matchMedia('(prefers-reduced-motion:reduce)').matches) return; const from = performance.now(); let frames = 0;
  const look = () => { const cell = document.querySelector('.cell.on') ?? document.querySelector('.cell') ?? document.querySelector('.stage'), box = cell?.querySelector('.canvas'), bars = box && pictures.get(box)?.getDataList().length;
    if (++frames > 2 && box && bars && !cell?.querySelector('.cover')) { box.animate({ opacity: [0.2, 1] }, { duration: 240, easing: 'cubic-bezier(.2,.8,.2,1)' }); return; } if (performance.now() - from < 8000) run = requestAnimationFrame(look); };
  run = requestAnimationFrame(look);
}
