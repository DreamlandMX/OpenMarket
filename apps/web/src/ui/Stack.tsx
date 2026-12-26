import { Fragment, useRef, useState, type PointerEvent, type ReactNode } from 'react';

const KEY = 'om.sideheights', MIN = 110;
export type Weights = Record<string, number>;
/** 拖动分隔条：上面多的就是下面少的，两边都不小于最小高度 */
export function shift(above: number, below: number, by: number, min = MIN): [number, number] {
  const total = above + below, low = Math.min(min, total / 2), a = Math.max(low, Math.min(total - low, above + by)); return [a, total - a];
}
const load = (): Weights => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return Object.fromEntries(Object.entries(v ?? {}).filter((e): e is [string, number] => typeof e[1] === 'number' && e[1] > 0)); } catch { return {}; } };

/** 上下排列的面板，中间可以拖。高度按比例记住，窗口变大变小时一起变 */
export function Stack({ items }: { items: { id: string; weight: number; node: ReactNode }[] }) {
  const box = useRef<HTMLElement>(null), [weights, setWeights] = useState(load);
  const slots = () => [...box.current!.querySelectorAll<HTMLElement>(':scope > .slot')];
  // 拖的时候把所有面板都换成现在的实际高度，比例才对得上
  const resize = (at: number, start: number[], by: number) => {
    const next = [...start]; [next[at], next[at + 1]] = shift(start[at]!, start[at + 1]!, by);
    setWeights(w => { const sum = next.reduce((a, b) => a + b, 0), all = { ...w, ...Object.fromEntries(items.map((x, i) => [x.id, next[i]! / sum * items.reduce((n, y) => n + y.weight, 0)])) }; localStorage.setItem(KEY, JSON.stringify(all)); return all; });
  };
  const drag = (at: number) => (e: PointerEvent) => {
    const el = e.currentTarget, from = e.clientY, start = slots().map(s => s.offsetHeight); el.setPointerCapture(e.pointerId);
    const move = (m: Event) => resize(at, start, (m as globalThis.PointerEvent).clientY - from), stop = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', stop); el.removeEventListener('pointercancel', stop); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', stop); el.addEventListener('pointercancel', stop);
  };
  const reset = () => { localStorage.removeItem(KEY); setWeights({}); };
  return <aside className="side" ref={box}>{items.map((x, i) => <Fragment key={x.id}>
    <div className="slot" style={{ flexGrow: weights[x.id] ?? x.weight }}>{x.node}</div>
    {i < items.length - 1 && <div className="split" role="separator" aria-orientation="horizontal" aria-label="调整面板高度，双击恢复默认" title="拖动调整高度，双击恢复默认" tabIndex={0} onPointerDown={drag(i)} onDoubleClick={reset}
      onKeyDown={e => { const d = { ArrowUp: -20, ArrowDown: 20 }[e.key]; if (d) { e.preventDefault(); e.nativeEvent.stopImmediatePropagation(); resize(i, slots().map(s => s.offsetHeight), d); } }} />}
  </Fragment>)}</aside>;
}
