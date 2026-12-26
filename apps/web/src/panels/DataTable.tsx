import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent } from 'react';
import type { Instrument, SymbolId } from '@om/shared';
import type { Readout } from '../chart/readout.ts';
import { added, columnId, csvOf, groupsOf, lengthOf, orderOf, showColumns, TIME, windowOf, type TableSort } from '../chart/table.ts';
import { guestsOf, nameOf } from '../lib/compared.ts';
import { kindNote } from '../chart/styles.ts';
import { intervalLabel, sourceOf } from '../lib/labels.ts';
import type { Pane } from '../lib/panes.ts';
import type { EngineState, ScriptEngine } from '../pine/engine.ts';
import { saveFile } from '../lib/listFile.ts';
import { day } from '../lib/dates.ts';
import { Check } from '../ui/Check.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Menu } from '../ui/Menu.tsx';

const HEIGHT = 'om.tableheight', HIDDEN = 'om.tablehidden', ROW = 28;
const loadHidden = (): string[] => { try { const v = JSON.parse(localStorage.getItem(HIDDEN) ?? '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string').slice(-300) : []; } catch { return []; } };
interface Props { pane: Pane; instrument: Instrument; instruments: Map<SymbolId, Instrument>; engine: ScriptEngine; scripts: EngineState; readout: Readout; onSeek: (time: number) => void; onClose: () => void }
/** 选中的那张图的数值，一行一根 K 线，最新的在最上面。只画看得见的那些行 */
export function DataTable({ pane, instrument: i, instruments, engine, scripts, readout, onSeek, onClose }: Props) {
  const { chart, compare } = useSyncExternalStore(readout.subscribe, readout.state), [height, setHeight] = useState(() => Number(localStorage.getItem(HEIGHT)) || 300), panel = useRef<HTMLElement>(null);
  const resize = (v: number) => { const h = Math.round(Math.max(160, Math.min(v, innerHeight * 0.7))); localStorage.setItem(HEIGHT, String(h)); setHeight(h); };
  const drag = (e: PointerEvent) => {
    const from = e.clientY, start = panel.current!.offsetHeight, el = e.currentTarget; el.setPointerCapture(e.pointerId);
    const move = (m: Event) => resize(start + from - (m as globalThis.PointerEvent).clientY), stop = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', stop); el.removeEventListener('pointercancel', stop); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', stop); el.addEventListener('pointercancel', stop);
  };
  const box = useRef<HTMLDivElement>(null), [top, setTop] = useState(0), bars = chart?.getDataList() ?? [], n = bars.length, key = `${i.id} ${pane.interval} ${pane.type}`;
  const [hidden, setHidden] = useState(loadHidden), [sort, setSort] = useState<TableSort | null>(null), usual = !sort || sort.id === TIME && sort.down;
  const hide = (next: string[]) => { setHidden(next); localStorage.setItem(HIDDEN, JSON.stringify(next.slice(-300))); };
  // 换了品种、周期或图形就回到最上面；往下看旧的时，上面多出新的一行也不让画面动
  const seen = useRef({ key, newest: 0 });
  useLayoutEffect(() => {
    const el = box.current, was = seen.current, newest = bars.at(-1)?.timestamp ?? 0; if (!el || !newest) return;
    if (was.key !== key) el.scrollTop = 0; else if (was.newest && newest > was.newest && el.scrollTop > 0 && usual) el.scrollTop += added(bars, was.newest) * ROW;
    seen.current = { key, newest };
  });
  const kind = kindNote(pane.type), name = `${i.code} · ${intervalLabel(pane.interval)}${kind}`;
  const guests = guestsOf(pane.compare, id => ({ code: nameOf(id, [i.id, ...pane.compare.map(c => c.id)], x => instruments.get(x)?.code ?? x, sourceOf), digits: instruments.get(id)?.pricePrecision ?? 2 }));
  const all = chart && n ? groupsOf({ chart, instrument: i, interval: pane.interval, name, items: guests.length ? [...pane.items, ...guests] : pane.items, compared: compare ? pane.compare : [], changes: compare?.table() ?? (() => new Map()), nameOf: id => nameOf(id, [i.id, ...pane.compare.map(c => c.id)], x => instruments.get(x)?.code ?? x, sourceOf),
    scripts: scripts.paused ? [] : scripts.scripts, result: id => scripts.runs[id]?.result, script: (id, at) => engine.readings(id, at, i.pricePrecision, Infinity) }) : [];
  const groups = showColumns(all, new Set(hidden)), sorted = sort && sort.id !== TIME ? groups.find(g => g.columns.some(c => columnId(g, c) === sort.id)) : undefined;
  // 上千行重算一遍不便宜，多了新的一根或改了设置才重排，正在走的那根几秒钟跟一次
  const held = useRef<{ key: string; order: number[] }>({ key: '', order: [] }), stamp5 = `${key} ${sort?.id} ${sort?.down} ${n} ${bars.at(-1)?.timestamp} ${bars[0]?.timestamp} ${sorted?.key} ${JSON.stringify(pane.items)} ${Math.floor(Date.now() / 5000)}`;
  if (sorted && held.current.key !== stamp5) { const col = sort!.id.slice(sorted.key.length + 1); held.current = { key: stamp5, order: orderOf(n, sort!.down, at => sorted.row(at).get(col)?.value) }; }
  const rowAt = (r: number) => sorted ? held.current.order[r]! : sort?.id === TIME && !sort.down ? r : n - 1 - r;
  const pickSort = (id: string) => { setSort(s => s?.id !== id && !(id === TIME && !s) ? { id, down: true } : s?.down !== false ? { id, down: false } : null); box.current!.scrollTop = 0; };
  const save = () => { saveFile(csvOf(groups, Array.from({ length: n }, (_, r) => rowAt(r))), `${name} ${day(Date.now(), false)}.csv`, 'text/csv;charset=utf-8'); };
  const view = windowOf(n, top, height, ROW), rows = Array.from({ length: view.to - view.from }, (_, r) => { const at = rowAt(view.from + r); return { at, r: view.from + r, time: bars[at]!.timestamp, cells: groups.map(g => g.row(at)) }; });
  // 列宽只变宽不变窄，滚动时才不会来回跳
  const layout = `${key} ${groups.map(g => `${g.key}:${g.columns.map(c => c.key).join()}`).join(' ')}`, wide = useMemo(() => new Map<string, number>(), [layout]);
  const columns = groups.flatMap((g, x) => g.columns.map((c, y) => {
    const id = columnId(g, c), need = Math.max(8, lengthOf(c.name) + 2, g.columns.length === 1 ? Math.min(18, lengthOf(g.name)) : 0, ...rows.map(r => lengthOf(r.cells[x]!.get(c.key)?.text ?? ''))), w = Math.max(wide.get(id) ?? 0, need * 8 + 20); wide.set(id, w);
    return { ...c, id, x, w, first: !y };
  }));
  return <section className="pine table" ref={panel} style={{ height }} aria-label="数据表格">
    <div className="grip" role="separator" aria-orientation="horizontal" aria-label="调整表格高度" aria-valuenow={height} tabIndex={0} onPointerDown={drag} onKeyDown={e => { const d = { ArrowUp: 20, ArrowDown: -20 }[e.key]; if (d) { e.preventDefault(); resize(height + d); } }} />
    <div className="ph"><h2>{name}</h2><span className="mute">{n ? `已加载 ${n.toLocaleString('en-US')} 根，把图往左拖会加载更早的` : ''}</span><span className="grow" />
      <Menu label="显示哪几列" width={248} className="ic" trigger={<Icon name="settings" />}>{() => <div className="colpick">
        {all.map((g, x) => { const ids = g.columns.map(c => columnId(g, c)).filter(id => id !== TIME); return <section key={g.key}><h4>{x ? g.name : 'K 线'}</h4>{g.columns.filter(c => columnId(g, c) !== TIME).map(c => { const id = columnId(g, c), off = hidden.includes(id); return <Check key={id} on={!off} name={c.name} onClick={() => hide(off ? hidden.filter(v => v !== id) : [...hidden, id])} />; })}{ids.length > 1 && <div className="item"><button onClick={() => hide(ids.every(id => hidden.includes(id)) ? hidden.filter(v => !ids.includes(v)) : [...new Set([...hidden, ...ids])])}><i className="ckb none" /><span>{ids.every(id => hidden.includes(id)) ? '这一组全显示' : '这一组全不显示'}</span></button></div>}</section>; })}
      </div>}</Menu>
      <button className="b text" disabled={!n} title="把已加载的全部行存成表格文件，Excel 能打开。只含显示着的列，顺序和现在一样" onClick={save}><Icon name="exportfile" />导出</button>
      <button className="b ic" aria-label="关闭表格" title="关闭表格" onClick={onClose}><Icon name="close" /></button></div>
    <div className="scroll" ref={box} tabIndex={0} role="region" aria-label="表格内容" onScroll={e => setTop(e.currentTarget.scrollTop)}>
      {!groups.length ? <p className="note" role="status">正在等 K 线</p> : <table className="bars" aria-rowcount={n + 2} style={{ width: columns.reduce((s, c) => s + c.w, 0) }}>
        <colgroup>{columns.map(c => <col key={c.id} style={{ width: c.w }} />)}</colgroup>
        <thead>
          <tr><td className="pin" />{groups.map((g, x) => { const span = g.columns.length - (x ? 0 : 1); return <th key={g.key} scope="colgroup" colSpan={span} className={x ? 'lead' : ''} title={g.title}><span>{x ? g.name : 'K 线'}</span></th>; })}</tr>
          <tr>{columns.map((c, x) => <th key={c.id} scope="col" className={!x ? 'pin' : c.first ? 'lead' : ''} aria-sort={(sort?.id ?? TIME) !== c.id ? undefined : sort?.down === false ? 'ascending' : 'descending'}><button className="sorter" title={`${c.name}\n点一下从大到小排，再点反过来，第三下恢复按时间`} onClick={() => pickSort(c.id)}><span>{c.name}</span>{(sort?.id ?? TIME) === c.id && <Icon name={sort?.down === false ? 'up' : 'down'} />}</button></th>)}</tr>
        </thead>
        <tbody>
          {view.from > 0 && <tr className="gap" aria-hidden="true"><td colSpan={columns.length} style={{ height: view.from * ROW }} /></tr>}
          {rows.map(r => <tr key={r.time} aria-rowindex={r.r + 3} onClick={() => onSeek(r.time)}>{columns.map((c, x) => { const v = r.cells[c.x]!.get(c.key); return !x ? <th key={c.id} scope="row" className="pin"><button title="在图上看这一根">{v?.text}</button></th> : <td key={c.id} className={`${c.first ? 'lead ' : ''}${v?.tone ?? ''}`} style={{ color: v?.color }}>{v?.text ?? <span className="mute">—</span>}</td>; })}</tr>)}
          {view.to < n && <tr className="gap" aria-hidden="true"><td colSpan={columns.length} style={{ height: (n - view.to) * ROW }} /></tr>}
        </tbody>
      </table>}
    </div>
  </section>;
}
