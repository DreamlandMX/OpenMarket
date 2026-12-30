import { titleOf } from '../pine/library.ts';
import { useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { type Script } from '@om/shared';
import type { EngineState } from '../pine/engine.ts';
import { sizeOf } from '../pine/paint.ts';
import type { Cell, Table } from '../pine/result.ts';
import { Icon } from '../ui/Icon.tsx';

const HEIGHT = 'om.scripttables';
/** 库里没指定颜色时给的是纯黑，图上的文字色固定是浅灰，两种都换成跟着主题走 */
const inkOf = (c: Cell) => !c.ink || /^#0{6}(ff)?$/i.test(c.ink) && !c.fill || /^#d1d4dc/i.test(c.ink) ? undefined : c.ink;
const look = (c: Cell): CSSProperties => ({ ...(c.fill && { background: c.fill }), ...(inkOf(c) && { color: inkOf(c) }), fontSize: sizeOf(c.size), textAlign: c.align === 'left' || c.align === 'right' ? c.align : 'center' });
/** 被合并的格子是空的，那一行就少写几格 */
export const Sheet = ({ table: t }: { table: Table }) => <table className="sheet" style={{ ...(t.fill && { background: t.fill }) }}><tbody>{t.rows.map((r, i) => <tr key={i}>{r.map((c, j) => c && <td key={j} style={{ ...look(c), ...(t.width > 0 && t.border && { borderColor: t.border }) }} {...((c.cols ?? 1) > 1 && { colSpan: c.cols })} {...((c.rows ?? 1) > 1 && { rowSpan: c.rows })}>{c.ink === null ? '' : c.text}</td>)}</tr>)}</tbody></table>;

/** 从图上移到下面来的脚本表格 */
export function ScriptTables({ docked, scripts, onBack, onClose }: { docked: Script[]; scripts: EngineState; onBack: (id: string) => void; onClose: () => void }) {
  const [height, setHeight] = useState(() => Number(localStorage.getItem(HEIGHT)) || 240), panel = useRef<HTMLElement>(null);
  const resize = (v: number) => { const h = Math.round(Math.max(160, Math.min(v, innerHeight * 0.7))); localStorage.setItem(HEIGHT, String(h)); setHeight(h); };
  const drag = (e: PointerEvent) => {
    const from = e.clientY, start = panel.current!.offsetHeight, el = e.currentTarget; el.setPointerCapture(e.pointerId);
    const move = (m: Event) => resize(start + from - (m as globalThis.PointerEvent).clientY), stop = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', stop); el.removeEventListener('pointercancel', stop); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', stop); el.addEventListener('pointercancel', stop);
  };
  return <section className="pine sheets" ref={panel} style={{ height }} aria-label="脚本表格">
    <div className="grip" role="separator" aria-orientation="horizontal" aria-label="调整脚本表格高度" aria-valuenow={height} tabIndex={0} onPointerDown={drag} onKeyDown={e => { const d = { ArrowUp: 20, ArrowDown: -20 }[e.key]; if (d) { e.preventDefault(); resize(height + d); } }} />
    <div className="ph"><h2>脚本表格</h2><span className="grow" /><button className="b ic" aria-label="关闭脚本表格" title="先收起来，下面的按钮能再打开" onClick={onClose}><Icon name="close" /></button></div>
    <div className="scroll" tabIndex={0} role="region" aria-label="脚本表格内容">{docked.map(s => {
      const run = scripts.runs[s.id], d = run?.result?.drawings, tables = d ? [...d.main.tables, ...d.sub.tables] : [], name = titleOf(s.source);
      return <section key={s.id}><h3>{name}<button className="b text" onClick={() => onBack(s.id)}><Icon name="part" />放回图上</button></h3>
        {tables.length ? <div className="set">{tables.map((t, i) => <Sheet key={i} table={t} />)}</div> : <p className="note">{run?.error ? run.error.text : scripts.paused ? '这种图形上不算脚本，换回 K 线就有了' : run?.result ? '这个脚本现在没有画表格' : '计算中'}</p>}</section>;
    })}</div>
  </section>;
}
