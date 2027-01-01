import { kitOf, titleOf } from '../pine/library.ts';
import type { CSSProperties, MouseEvent, ReactNode } from 'react';
import type { Chart } from 'klinecharts';
import { indicatorOf } from '@om/shared';
import type { EngineState, ScriptEngine } from '../pine/engine.ts';
import { paneId } from '../pine/layer.ts';
import { linesOf, lostPine, pineWait } from '../pine/looks.ts';
import type { ChartLook } from './look.ts';
import type { Stacking } from './stack.ts';
import { Icon } from '../ui/Icon.tsx';
import { IndicatorMenu, tablesOf, useMenuAt, type PaneSpot } from './IndicatorMenu.tsx';
import { canBell, canHost, fullName, isOverlay, isSub, nameOf, paneOf, pineOf, readings, usesVolume, type Added } from './indicators.ts';
import { still } from '../pine/still.ts';

export interface LegendActions { edit: (id: string) => void; hide: (id: string) => void; remove: (id: string) => void; fold: () => void; /** 再加一个一样的 */ copy: (id: string) => void; /** 在它上面加指标 */ onto: (id: string) => void; /** 给它建提醒 */ alert: (id: string) => void; /** 把脚本从图上拿掉，套在它上面的一起走。forever 是整个删掉，不能撤销 */ dropScript: (id: string, forever?: boolean) => void; frames: (id: string, v: string | undefined) => void; stack: (s: Stacking) => void; /** 脚本的表格移到下方面板，或者放回图上 */ dock: (id: string, on: boolean) => void; /** 收藏或取消收藏一种指标 */ star: (code: string) => void; starred: (code: string) => boolean; /** 还有几张图没有它，单张图时是 0 */ elsewhere: (id: string) => number; everywhere: (id: string) => void; /** 打开图上内容 */ tree: () => void }
/** 脚本多一个看代码的按钮 */
export interface ScriptActions { inputs: (id: string) => void; code: (id: string) => void; /** 改它画的某一个图形 */ art: (id: string, mark: string) => void }
interface Props { actions: LegendActions; chart: Chart | null; items: Added[]; at: number; price: number; /** 合成的图没有成交量 */ ratio: boolean; sub: boolean; /** 有几个对比品种，它们那几行跟着一起收 */ versus?: number; folded: boolean; engine: ScriptEngine; scripts: EngineState; script: ScriptActions; show: ChartLook; frames: Readonly<Record<string, string>> | undefined; /** 全部先隐藏了 */ veil: boolean; /** 这个周期不显示的 */ quiet: ReadonlySet<string>; /** 并进别处的格子画在哪 */ homes: ReadonlyMap<string, string>; /** 它自己的格子 */ spotOf: (pane: string) => PaneSpot; /** 数值从别处取的，写明从哪来或者为什么没有 */ about?: (a: Added) => string }
interface RowProps { show: ChartLook; title: string; name: string; hint: string; hidden: boolean; top: number | undefined; onEdit: () => void; onHide: () => void; onRemove: () => void; onMenu: (e: MouseEvent) => void; onMore: (e: MouseEvent) => void; /** 它的菜单开着 */ open: boolean; extra?: ReactNode; values: { key: string; label: string; text: string; color: string }[]; note?: ReactNode }

function Row({ show, title, name, hint, hidden, top, onEdit, onHide, onRemove, onMenu, onMore, open, extra, values, note }: RowProps) {
  const read = show.indValues && !hidden && values.length > 0;
  if (!show.indName && !read && !note) return null;
  return <div className={`ind ${top !== undefined ? 'sub' : ''} ${hidden ? 'off' : ''} ${open ? 'open' : ''}`} style={top !== undefined ? { top: top + 2 } : undefined} role="group" aria-label={name} onContextMenu={onMenu}>
    {(show.indName || !!note) && <button className="iname" title={hint} onClick={onEdit}>{title}</button>}
    <span className="iacts">
      <button aria-label={`${hidden ? '显示' : '隐藏'} ${name}`} title={hidden ? '显示' : '隐藏'} aria-pressed={hidden} onClick={onHide}><Icon name={hidden ? 'eyeoff' : 'eye'} /></button>
      <button aria-label={`设置 ${name}`} title="设置" onClick={onEdit}><Icon name="gear" /></button>
      {extra}
      <button aria-label={`删除 ${name}`} title={extra ? '从图表移除' : '删除'} onClick={onRemove}><Icon name="trash" /></button>
      <button aria-label={`更多 ${name}`} title="更多" aria-haspopup="menu" aria-expanded={open} onClick={onMore}><Icon name="dots" /></button>
    </span>
    {note}
    {read && <span className="ivals">{values.map(v => <span key={v.key} style={{ color: v.color }}>{v.label && <i>{v.label}</i>}{v.text}</span>)}</span>}
  </div>;
}

/** 指标名称、数值和按钮。每一格只写自己格子里的。收起时几格一起收，各留一个小按钮，点哪个都一起展开 */
export function IndicatorLegend({ chart, items, at, price, ratio, sub, versus = 0, folded, actions, engine, scripts, script, show, frames, veil, quiet, homes, spotOf, about }: Props) {
  const { edit, hide, remove, fold } = actions;
  const menu = useMenuAt(); if (!chart) return null;
  // 别的格子占满整张图时，这一格高度是 0，名称也不写
  const home = (pane: string) => homes.get(pane) ?? pane, topOf = (pane: string) => { const s = chart.getSize(pane); return s && s.height > 0 ? s.top : undefined; };
  /** 下方格子的名称各写在哪个高度 */ const rows: ReactNode[] = [], tops = new Set<number>(); let others = 0, asleep = 0; const away = veil ? <span className="mute" title="在左边工具栏的眼睛菜单里显示回来">已隐藏</span> : <span className="mute" title="在名称上点右键，可以改成在这个周期也显示">这个周期不显示</span>;
  /** 同一格里有几个时一行一个往下排，格子收起来或太矮时只写得下前几个 */
  const used = new Map<string, number>(), nextTop = (pane: string) => { const s = chart.getSize(pane), n = used.get(pane) ?? 0; used.set(pane, n + 1); return s && s.height > 0 && (!n || (n + 1) * 24 < s.height) ? s.top + n * 24 : undefined; };
  // 脚本自己那一行先占住，套在它上面的往下排
  if (sub) for (const s of scripts.scripts) if (s.on && !homes.has(paneId(s.id)) && topOf(paneId(s.id)) !== undefined) used.set(paneId(s.id), 1);
  // 格子的主人写在最前面，并进来的在后面
  const rank = (a: Added) => +homes.has(paneOf(a, items)) * 2 + +!isSub(a);
  for (const a of items.toSorted((x, y) => rank(x) - rank(y))) {
    if (isOverlay(a, items)) continue; const pane = home(paneOf(a, items)), own = pane !== 'candle_pane'; if (sub && !own) continue; if (own && !sub) { others++; continue; }
    const d = indicatorOf(a.code)!, title = nameOf(a, items, show.indParams), name = fullName(a, items);
    const top = sub ? nextTop(pane) : undefined;
    if (sub && top === undefined) continue;
    const f = pineOf(a, items), wait = f && pineWait(f, scripts), said = about?.(a);
    if (top !== undefined && !homes.has(paneOf(a, items)) && isSub(a)) tops.add(top);
    if (a.hidden || quiet.has(a.id)) asleep++;
    rows.push(<Row key={a.id} show={show} title={title} name={name} hint={`${d.name}：点一下改参数`} hidden={a.hidden || quiet.has(a.id)} top={top} onMenu={menu.open(a.id)} onMore={menu.under(a.id)} open={menu.at?.id === a.id} onEdit={() => edit(a.id)} onHide={() => hide(a.id)} onRemove={() => remove(a.id)} {...(quiet.has(a.id) ? { values: [], note: away } : wait ? { values: [], note: <span className="mute">{wait}</span> } : ratio && !a.of && usesVolume(a, items) ? { values: [], note: <span className="mute">合成的图没有成交量</span> } : { values: readings(chart, a, at, price, items), ...(said && { note: <span className="mute">{said}</span> }) })} />);
  }
  for (const s of scripts.scripts) {
    const run = scripts.runs[s.id], pane = home(paneId(s.id)), guest = pane !== paneId(s.id), own = !!run?.pane && pane !== 'candle_pane' && !!chart.getSize(pane), place = own ? guest && sub && s.on ? nextTop(pane) : topOf(pane) : undefined, top = sub ? place : undefined;
    // 还没算完或者出错的没有自己的格子，先列在 K 线上
    if (!s.on || (sub && place === undefined)) continue; if (own && !sub) { others++; continue; } if (top !== undefined && !guest) tops.add(top);
    const name = titleOf(s.source), code = () => script.code(s.id);
    if (s.hidden || quiet.has(s.id)) asleep++;
    rows.push(<Row key={s.id} show={show} title={/* 自带的脚本跟着界面语言写名字 */ run?.result?.short && !(kitOf(s.source) && /[\u4e00-\u9fff]/.test(run.result.short)) ? run.result.short : name} name={name} hint={`${name}：点一下改参数`} hidden={s.hidden || quiet.has(s.id)} top={top} onMenu={menu.open(s.id)} onMore={menu.under(s.id)} open={menu.at?.id === s.id} onEdit={() => script.inputs(s.id)} onHide={() => engine.put({ ...s, hidden: !s.hidden })} onRemove={() => actions.dropScript(s.id)}
      extra={<><button aria-label={`查看代码 ${name}`} title="查看代码" onClick={code}><Icon name="braces" /></button>{(t => t && <button className={t.on ? 'on' : ''} aria-pressed={t.on} aria-label={t.on ? '把表格放回图上' : '把表格移到图下面'} title={t.on ? '把表格放回图上' : '把表格移到图下面，不挡 K 线'} onClick={t.turn}><Icon name="table" /></button>)(tablesOf(s.id, paneId(s.id), run, spotOf('candle_pane').stack, actions))}</>}
      note={run?.error ? <button className="ierr" title={run.error.text} onClick={code}>运行出错</button> : quiet.has(s.id) ? away : scripts.paused ? <span className="mute" title="脚本是按正常 K 线写的，用现在的图形算会误导人。换回别的图形就会接着算">这种图形上不算</span> : /* 隐藏的先不算，点开眼睛才开始 */ s.hidden && !run?.busy ? undefined : still.on() && !run?.result ? <span className="mute">没有运行</span> : !run?.result || run.old || run.done ? <span className="mute" title={run?.old ? '先显示上次的图，算完自动换成最新的' : undefined}>{run?.old ? '更新中' : '计算中'}{run?.done ? ` ${Math.floor(run.done * 100)}%` : ''}</span> : undefined} values={quiet.has(s.id) ? [] : engine.readings(s.id, at, price)} />);
  }
  const own = items.find(a => a.id === menu.at?.id), pine = scripts.scripts.find(s => s.on && s.id === menu.at?.id), id = own?.id ?? pine?.id, pane = own ? isSub(own) ? paneOf(own, items) : undefined : pine && scripts.runs[pine.id]?.pane ? paneId(pine.id) : undefined;
  const popup = menu.at && id && <IndicatorMenu x={menu.at.x} y={menu.at.y} id={id} name={own ? nameOf(own, items) : titleOf(pine!.source)} hidden={(own ?? pine)!.hidden} legend={actions} chart={chart} stack={spotOf('candle_pane').stack} frames={frames?.[id]} code={own?.code} twin={!!own} onEdit={() => own ? edit(id) : script.inputs(id)} onHide={() => own ? hide(id) : engine.put({ ...pine!, hidden: !pine!.hidden })} host={own ? canHost(own, items) : linesOf([pine!], scripts.runs).length > 0} bell={!(own && !canBell(own)) && !(own && ratio && !own.of && usesVolume(own, items)) && !(own && lostPine(own, items, scripts))} onCode={pine && (() => script.code(id))} onRemove={() => own ? remove(id) : actions.dropScript(id)} remove={own ? '删除' : '从图表移除'} spot={pane ? spotOf(pane) : undefined} tables={pine && tablesOf(pine.id, paneId(pine.id), scripts.runs[pine.id], spotOf('candle_pane').stack, actions)} onClose={menu.close} />;
  const named = show.indName || show.indValues, toggle = (key: string | number, n: number, top?: number) => <button key={key} className={`fold ${top !== undefined ? 'sub' : ''}`} style={top !== undefined ? { top: top + 2 } : undefined} aria-expanded={!folded} aria-label={folded ? '展开指标名称' : '收起指标名称'} title={folded ? '展开指标名称' : '收起指标名称，下方几格的也一起收'} onClick={fold}><Icon name={folded ? 'unfold' : 'fold'} />{folded && n > 0 && n}</button>;
  if (sub) return <>{folded ? named && [...tops].map(t => toggle(t, 0, t)) : rows}{popup}</>;
  // 指标全在下方时也要有这个按钮，不然没法收
  if (!rows.length && !others && !versus) return popup || null;
  // 名称多到放不下时在里面滚动，不盖住下方的格子
  return <>
    {!folded && rows.length > 0 && <div className="inds" style={{ '--room': `${Math.max(24, (chart.getSize('candle_pane')?.height ?? 0) - 84)}px` } as CSSProperties}>{rows}</div>}
    {/* 手机上隐藏的不一行行列出来，合成这一个，点开到图上内容里显示回来 */}
    <div className="feet">{!folded && named && asleep > 0 && <button className="asleep" title="打开图上内容" onClick={actions.tree}><Icon name="eyeoff" />已隐藏 {asleep} 个</button>}
    {(named || versus > 0) && toggle('main', rows.length + versus)}</div>
    {popup}
  </>;
}
