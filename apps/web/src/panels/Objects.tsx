import { titleOf } from '../pine/library.ts';
import { Fragment, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react';
import { indicatorOf, type Drawing, type Instrument, type Interval, type Script, type SymbolId } from '@om/shared';
import { guestsOf, inkOf } from '../lib/compared.ts';
import type { DrawingLayer } from '../chart/drawings.ts';
import type { ScriptActions } from '../chart/IndicatorLegend.tsx';
import { IndicatorMenu, paneName, tablesOf, useMenuAt } from '../chart/IndicatorMenu.tsx';
import { arranged, homesOf, inFrame, lineup, tucked } from '../chart/stack.ts';
import { paneId } from '../pine/layer.ts';
import { canBell, canHost, isOverlay, isSub, MAIN, nameOf, paneOf, pineOf, quietOf, readings, usesVolume, type Added } from '../chart/indicators.ts';
import type { Readout } from '../chart/readout.ts';
import { moveOf, usesPrev } from '../chart/look.ts';
import { isWhole, showClock, showDay } from '../lib/dates.ts';
import { changeText, compact, fixed, intervalLabel, KIND_LABEL, sourceOf, tone } from '../lib/labels.ts';
import { kindNote } from '../chart/styles.ts';
import type { Pane } from '../lib/panes.ts';
import type { EngineState, ScriptEngine } from '../pine/engine.ts';
import { linesOf, lostPine, pineWait } from '../pine/looks.ts';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { Tabs, useTab } from '../ui/Tabs.tsx';
import type { PaneActions } from './ChartGrid.tsx';
import { useDrawingRows } from './DrawingList.tsx';

interface Props { pane: Pane; instrument: Instrument; instruments: Map<SymbolId, Instrument>; layer: DrawingLayer; engine: ScriptEngine; scripts: EngineState; readout: Readout; actions: PaneActions; script: ScriptActions; onGo: (d: Drawing) => void; belled: ReadonlySet<string>; onAlert: (id: string) => void }
const PAGES = ['tree', 'data'] as const;
/** 主图的指标，加上对比品种上单独一格的 */
const allOf = (pane: Pane, instruments: Map<SymbolId, Instrument>) => [...pane.items, ...guestsOf(pane.compare, id => ({ code: instruments.get(id)?.code ?? id, digits: instruments.get(id)?.pricePrecision ?? 2 }))];
const fullOf = (a: Added, items: readonly Added[]) => a.from ? nameOf(a, items) : `${nameOf(a, items)} · ${indicatorOf(a.code)!.name}`;

/** 选中的那张图上有什么，以及光标那根 K 线的全部数值 */
export function ObjectPanel(p: Props) {
  const [tab, pick] = useTab('om.objects', PAGES);
  return <section className="panel objects" aria-label="图上内容和数据窗口">
    <Tabs label="切换" value={tab} onPick={pick} items={[{ id: 'tree', name: '图上内容' }, { id: 'data', name: '数据窗口' }]} />
    {tab === 'tree' ? <Tree {...p} /> : <DataWindow {...p} />}
  </section>;
}

interface RowProps { icon: IconName; color?: string; name: string; note?: ReactNode; hidden?: boolean; onOpen?: () => void; onHide?: () => void; onRemove?: () => void; remove?: string; onMenu?: (e: MouseEvent) => void }
/** 平时只显示名称，鼠标移上来才出现按钮；隐藏的变灰，眼睛一直在 */
const Row = ({ icon, color, name, note, hidden = false, onOpen, onHide, onRemove, remove = '删除', onMenu }: RowProps) => <li className={`drow one ${hidden ? 'off' : ''}`} onContextMenu={onMenu}>
  {onOpen ? <button className="dmain" title={`${name}\n点一下改参数`} onClick={onOpen}><span style={{ color }}><Icon name={icon} /></span><span className="dname">{name}</span></button> : <span className="dmain" title={name}><span style={{ color }}><Icon name={icon} /></span><span className="dname">{name}</span></span>}{note}
  {onHide && <button className={`dact ${hidden ? 'keep' : ''}`} aria-pressed={hidden} aria-label={`隐藏 ${name}`} title={hidden ? '显示' : '隐藏'} onClick={onHide}><Icon name={hidden ? 'eyeoff' : 'eye'} /></button>}
  {onRemove && <button className="dact" aria-label={`${remove} ${name}`} title={remove} onClick={onRemove}><Icon name="trash" /></button>}
</li>;

const nameIn = (instruments: Map<SymbolId, Instrument>, id: SymbolId) => `${instruments.get(id)?.code ?? id} · ${sourceOf(id)}`;
function Tree({ pane, instrument: i, instruments, layer, engine, scripts, readout, actions, script, onGo, belled, onAlert }: Props) {
  const lines = useDrawingRows({ layer, digits: i.pricePrecision, whole: isWhole(pane.interval), belled, onGo, onAlert });
  const items = allOf(pane, instruments), menu = useMenuAt(), { chart } = useSyncExternalStore(readout.subscribe, readout.state), off = (id: string) => !inFrame(pane.frames?.[id], pane.interval), away = new Set(quietOf(items, off)), quiet = (id: string) => away.has(id) || off(id), rest = (id: string) => quiet(id) && <small className="mute" title="点右键可以改成在这个周期也显示">这个周期不显示</small>;
  const held = (a: Added) => { const f = pineOf(a, items), why = f && pineWait(f, scripts); return why && <small className="mute">{why}</small>; };
  const own = (a: Added) => <Row key={a.id} icon="indicator" name={fullOf(a, items)} hidden={a.hidden || quiet(a.id)} note={rest(a.id) || held(a)} onMenu={menu.open(a.id)} onOpen={() => actions.legend.edit(a.id)} onHide={() => actions.legend.hide(a.id)} onRemove={() => actions.legend.remove(a.id)} />;
  const pine = (s: Script) => <Row key={s.id} icon="code" name={titleOf(s.source)} hidden={s.hidden || quiet(s.id)} onMenu={menu.open(s.id)} onOpen={() => script.inputs(s.id)} onHide={() => engine.put({ ...s, hidden: !s.hidden })} onRemove={() => actions.legend.dropScript(s.id)} remove="从图表移除"
    note={!scripts.runs[s.id]?.error ? rest(s.id) : <button className="ierr" title={scripts.runs[s.id]!.error!.text} onClick={() => script.code(s.id)}>运行出错</button>} />;
  const on = scripts.scripts.filter(s => s.on), below = (s: Script) => !!scripts.runs[s.id]?.pane, subs = items.filter(isSub), low = on.filter(below);
  const under = [...subs.map(a => ({ id: paneOf(a, items), node: <Fragment key={a.id}>{own(a)}{items.filter(x => x !== a && paneOf(x, items) === paneOf(a, items)).map(own)}</Fragment> })), ...low.map(s => ({ id: paneId(s.id), node: <Fragment key={s.id}>{pine(s)}{items.filter(a => paneOf(a, items) === paneId(s.id)).map(own)}</Fragment> }))], homes = homesOf(tucked(pane.stack, pane.items), id => under.some(u => u.id === id)), order = arranged([MAIN, ...under.map(u => u.id).filter(id => !homes.has(id))], pane.stack?.order ?? []), at = order.indexOf(MAIN), guests = (home: string) => under.filter(u => homes.get(u.id) === home), list = (ids: readonly string[]) => ids.flatMap(x => [...under.filter(u => u.id === x), ...guests(x)].map(u => u.node));
  const mine = items.find(a => a.id === menu.at?.id), code = on.find(s => s.id === menu.at?.id), id = mine?.id ?? code?.id, box = mine ? isSub(mine) ? paneOf(mine, items) : undefined : code && below(code) ? paneId(code.id) : undefined;
  return <>{lines.bar}<div className="scroll">
    {lines.tail}{menu.at && id && <IndicatorMenu x={menu.at.x} y={menu.at.y} id={id} name={mine ? nameOf(mine, items) : titleOf(code!.source)} hidden={(mine ?? code)!.hidden} legend={actions.legend} chart={chart} stack={tucked(pane.stack, pane.items)} tree={false} frames={pane.frames?.[id]} code={mine?.code} twin={!!mine} onEdit={() => mine ? actions.legend.edit(id) : script.inputs(id)} onHide={() => mine ? actions.legend.hide(id) : engine.put({ ...code!, hidden: !code!.hidden })} host={mine ? canHost(mine, items) : linesOf([code!], scripts.runs).length > 0} bell={!(mine && !canBell(mine)) && !(mine && i.legs && !mine.of && usesVolume(mine, items)) && !(mine && lostPine(mine, items, scripts))} onCode={code && (() => script.code(id))} onRemove={() => mine ? actions.legend.remove(id) : actions.legend.dropScript(id)} remove={mine ? '删除' : '从图表移除'} spot={box && chart ? { pane: box, all: lineup(chart), name: paneName(items, scripts.scripts), stack: tucked(pane.stack, pane.items), onStack: actions.legend.stack } : undefined} tables={code && tablesOf(code.id, paneId(code.id), scripts.runs[code.id], tucked(pane.stack, pane.items), actions.legend)} onClose={menu.close} />}
    {order.slice(0, at).map(id => <ul key={id} aria-label="上方的格子">{list([id])}</ul>)}
    <ul aria-label="K 线图上">
      <Row icon="candle_solid" name={`${i.code} · ${sourceOf(i.id)}，${intervalLabel(pane.interval)}`} />
      {pane.compare.map(c => <Row key={c.id} icon="compare" color={inkOf(c)} onOpen={() => actions.compare.edit(c.id)} name={`对比 ${nameIn(instruments, c.id)}`} hidden={c.hidden} onHide={() => actions.compare.hide(c.id)} onRemove={() => actions.compare.remove(c.id)} />)}
      {items.filter(a => { if (isOverlay(a, items)) return false; const at = paneOf(a, items); return at === MAIN || !under.some(u => u.id === at); }).map(own)}{on.filter(s => !below(s)).map(pine)}{guests(MAIN).map(u => u.node)}{lines.rows}
    </ul>
    {order.slice(at + 1).map(id => <ul key={id} aria-label="下方的格子">{list([id])}</ul>)}
  </div></>;
}

type Line = { key: string; label: string; text: string; color?: string; tone?: string };
const Lines = ({ rows }: { rows: Line[] }) => <dl>{rows.map(r => <div key={r.key}><dt>{r.label}</dt><dd className={r.tone} style={{ color: r.color }}>{r.text}</dd></div>)}</dl>;
function DataWindow({ pane, instrument: i, instruments, engine, scripts, readout }: Props) {
  const items = allOf(pane, instruments), { chart, compare, bar: b, prev, at } = useSyncExternalStore(readout.subscribe, readout.state), digits = i.pricePrecision, away = new Set(quietOf(items, id => !inFrame(pane.frames?.[id], pane.interval)));
  if (!chart || !b) return <div className="scroll"><p className="note" role="status">正在等 K 线</p></div>;
  const whole = isWhole(pane.interval as Interval), change = prev && b.close - prev.close, up = tone(moveOf(b, prev, usesPrev(chart))), price = (v: number) => fixed(v, digits);
  const rows = compare && pane.compare.length ? compare.readings(at).rows.filter(r => !r.item.hidden) : [], group = (key: string, icon: IconName, name: string, values: Line[]) => values.length > 0 && <section key={key}><h3><Icon name={icon} /><span title={name}>{name}</span></h3><Lines rows={values} /></section>;
  return <div className="scroll data">
    <Lines rows={[{ key: 'd', label: '日期', text: showDay(b.timestamp, whole) }, ...(whole ? [] : [{ key: 't', label: '时间', text: showClock(b.timestamp) }])]} />
    {group('main', 'candle_solid', `${i.code} · ${sourceOf(i.id)}，${intervalLabel(pane.interval)}${kindNote(pane.type)}`, [
      ...([['开', b.open], ['高', b.high], ['低', b.low], ['收', b.close]] as const).map(([label, v]) => ({ key: label, label, text: price(v), tone: up })),
      ...(change === undefined ? [] : [{ key: 'c', label: '涨跌', text: changeText(i, change, prev!.close), tone: tone(change) }]),
      ...(i.legs ? [{ key: 'v', label: '成交量', text: `${KIND_LABEL[i.kind]}没有` }] : b.volume === undefined ? [] : [{ key: 'v', label: '成交量', text: b.volume >= 1e4 ? compact(b.volume) : fixed(b.volume, Math.min(2, i.volumePrecision)), tone: up }])])}
    {group('cmp', 'compare', '对比，从画面最左边算起', rows.map(r => ({ key: r.item.id, label: nameIn(instruments, r.item.id), text: r.text || '—', tone: tone(r.value ?? 0) })))}
    {items.filter(a => !a.hidden && !away.has(a.id) && !isOverlay(a, items)).map(a => group(a.id, 'indicator', fullOf(a, items), readings(chart, a, at, digits, items).map(v => ({ ...v, label: v.label || '数值' }))))}
    {scripts.scripts.filter(s => s.on && !s.hidden && inFrame(pane.frames?.[s.id], pane.interval)).map(s => group(s.id, 'code', titleOf(s.source), engine.readings(s.id, at, digits).map(v => ({ ...v, label: v.label || '数值' }))))}
  </div>;
}
