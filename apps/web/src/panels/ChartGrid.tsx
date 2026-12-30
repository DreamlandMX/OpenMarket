import { memo, useRef, useSyncExternalStore, type PointerEvent, type ReactNode } from 'react';
import { tucked } from '../chart/stack.ts';
import { isSpread, type Alert, type FeedStatus, type Instrument, type SymbolId } from '@om/shared';
import { Chart, type Marks } from '../chart/Chart.tsx';
import type { CompareActions } from '../chart/CompareLegend.tsx';
import type { DrawingLayer } from '../chart/drawings.ts';
import type { LegendActions, ScriptActions } from '../chart/IndicatorLegend.tsx';
import type { RangeRequest, SeekRequest } from '../chart/range.ts';
import { useZone } from '../lib/dates.ts';
import { LAYOUTS, resize, splits, tracks, type Grid, type Plan, type Split, type Pane, type PaneView } from '../lib/panes.ts';
import type { Skin } from '../chart/look.ts';
import type { Readout } from '../chart/readout.ts';
import type { Replay } from '../chart/replay.ts';
import { ReplayBar } from './ReplayBar.tsx';
import type { ScriptEngine } from '../pine/engine.ts';

interface GridProps { grid: Grid; /** 选中的那张放大到占满，别的在后面照常更新 */ solo: boolean; onActive: (n: number) => void; onSize: (v: Partial<Grid>) => void; children: (n: number) => ReactNode }
/** 把几张图排成格子。换布局时原来的图不重新加载 */
export function ChartGrid({ grid, solo, onActive, onSize, children }: GridProps) {
  const box = useRef<HTMLDivElement>(null), { layout, active } = grid, { count, areas } = LAYOUTS[layout] as Plan, size = { x: tracks(grid, 'x'), y: tracks(grid, 'y') };
  const sum = (key: 'x' | 'y', i: number) => size[key].slice(0, i).reduce((a, b) => a + b, 0);
  /** 第 i 条分界线的位置，每条缝 4 像素 */
  const edge = (key: 'x' | 'y', i: number) => `(${sum(key, i)} * (100% - ${(size[key].length - 1) * 4}px) + ${(i - 1) * 4}px)`, begin = (key: 'x' | 'y', i: number) => i ? `calc(${edge(key, i)} + 4px)` : 0, end = (key: 'x' | 'y', i: number) => i === size[key].length ? 0 : `calc(100% - ${edge(key, i)})`;
  const drag = ({ key, i }: Split) => (e: PointerEvent) => {
    const el = e.currentTarget, r = box.current!.getBoundingClientRect(); el.setPointerCapture(e.pointerId);
    const move = (m: Event) => { const p = m as globalThis.PointerEvent; onSize(resize(grid, key, i, key === 'x' ? (p.clientX - r.left) / r.width : (p.clientY - r.top) / r.height)); };
    const stop = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', stop); el.removeEventListener('pointercancel', stop); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', stop); el.addEventListener('pointercancel', stop);
  };
  const line = (s: Split) => { const { key, i, from, to } = s; return <div key={`${key} ${i} ${from}`} className={`divide ${key}`} style={key === 'x' ? { left: `calc${edge('x', i)}`, top: begin('y', from), bottom: end('y', to) } : { top: `calc${edge('y', i)}`, left: begin('x', from), right: end('x', to) }}
    role="separator" aria-orientation={key === 'x' ? 'vertical' : 'horizontal'} aria-label="调整图的大小，双击平分" title="拖动调整大小，双击平分" tabIndex={0} onPointerDown={drag(s)} onDoubleClick={() => onSize(size[key].length === 2 ? { [key]: 0.5 } : { [`${key}s`]: undefined })}
    onKeyDown={e => { const d = (key === 'x' ? { ArrowLeft: -0.02, ArrowRight: 0.02 } : { ArrowUp: -0.02, ArrowDown: 0.02 } as Record<string, number>)[e.key as 'ArrowLeft']; if (d) { e.preventDefault(); e.stopPropagation(); onSize(resize(grid, key, i, sum(key, i) + d)); } }} />; };
  return <div ref={box} className={`charts ${count > 4 ? 'many' : ''} ${count > 8 ? 'crowd' : ''}`} style={{ gridTemplateColumns: size.x.map(v => `minmax(0,${v}fr)`).join(' '), gridTemplateRows: size.y.map(v => `minmax(0,${v}fr)`).join(' ') }}>
    {Array.from({ length: count }, (_, n) => { const [c, r, w, h] = areas[n]!; return <section key={n} style={{ gridArea: solo && n === active && count > 1 ? 'auto' : `${r + 1} / ${c + 1} / span ${h} / span ${w}` /* 铺满时不能再写在哪一格，不然只会铺满那一格 */ }} className={`pane ${count > 1 && n === active ? solo ? 'full' : 'on' : ''}`} inert={solo && n !== active} aria-label={count > 1 ? `第 ${n + 1} 张图${n === active ? '，已选中' : ''}` : undefined} onPointerDownCapture={() => { if (n !== active) onActive(n); }}>{children(n)}</section>; })}
    {!solo && splits(layout).map(line)}
  </div>;
}

export interface PaneActions { legend: LegendActions; axis: (v: Partial<PaneView>) => void; compare: CompareActions; /** 比值和价差的两边对调 */ swap: (id: SymbolId) => void }
interface PaneProps { pane: Pane; instrument: Instrument; instruments: Map<SymbolId, Instrument>; layer: DrawingLayer; engine: ScriptEngine; replay: Replay; readout: Readout; actions: PaneActions; script: ScriptActions; skin: Skin; range: RangeRequest | null; seek: SeekRequest | null; status: FeedStatus; warning: string; onLast: (id: SymbolId, price: number) => void; alerts: Alert[]; marks: Marks; solo: boolean | undefined; onSolo: () => void }
export const PaneChart = memo(function PaneChart({ pane, engine, actions, warning, ...rest }: PaneProps) {
  useZone(); const playing = useSyncExternalStore(rest.replay.subscribe, rest.replay.state), scripts = useSyncExternalStore(engine.subscribe, engine.state);
  return <>
    {warning && <div className="warn" role="status">{warning}</div>}
    {playing.following && playing.error && <div className="warn" role="status">这张图没有跟着回放：{playing.error}。显示的还是实时行情。</div>}
    <Chart {...rest} interval={pane.interval} type={pane.type} scale={isSpread(rest.instrument.id) ? 'normal' : pane.compare.length ? 'percent' : pane.scale} compared={pane.compare} comparing={actions.compare} veil={pane.veil === true} flip={pane.flip} only={pane.only} lock={pane.compare.length ? null : pane.lock} onAxis={actions.axis} onSwap={actions.swap} indicators={pane.items} frames={pane.frames} stack={tucked(pane.stack, pane.items)} folded={pane.folded} legend={actions.legend} engine={engine} scripts={scripts} />
    {!playing.following && (playing.on || playing.picking || playing.loading) && <ReplayBar replay={rest.replay} state={playing} interval={pane.interval} digits={rest.instrument.pricePrecision} />}
  </>;
});
