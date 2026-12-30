import { titleOf } from '../pine/library.ts';
import { useEffect, useState } from 'react';
import { ContextMenu, type ContextItem, type MenuEntry } from '../ui/ContextMenu.tsx';
import { Icon } from '../ui/Icon.tsx';
import { type Script } from '@om/shared';
import { nameOf, MAIN, type Added } from './indicators.ts';
import type { Chart } from 'klinecharts';
import type { LegendActions } from './IndicatorLegend.tsx';
import type { Result } from '../pine/result.ts';
import { FRAMES, homesOf, layersWith, pinAxis, relayer, shiftPane, toggleFrame, type Frame, type Stacking } from './stack.ts';

/** 一排周期，选中的才显示这个指标 */
export function FramePick({ value, onPick }: { value: string | undefined; onPick: (v: string | undefined) => void }) {
  const all = Object.keys(FRAMES) as Frame[], on = value ?? all.join('');
  return <div className="frames" role="group" aria-label="在哪些周期显示">{all.map(f => <button key={f} type="button" className={on.includes(f) ? 'on' : ''} aria-pressed={on.includes(f)} title={on === f ? '至少留一个' : undefined} onClick={() => onPick(toggleFrame(value, f))}>{FRAMES[f]}</button>)}</div>;
}
/** 指标自己有格子时，格子能做的事 */
export interface PaneSpot { pane: string; /** 从上到下的全部格子，K 线那一格也在里面 */ all: readonly string[]; /** 一格叫什么名字 */ name: (pane: string) => string; stack: Stacking; onStack: (s: Stacking) => void; /** 占满整张图。不给就没有这一项 */ big?: { on: boolean; turn: () => void } }
export const folding = ({ pane, stack }: PaneSpot): Stacking => ({ ...stack, shut: stack.shut.includes(pane) ? stack.shut.filter(x => x !== pane) : [...stack.shut, pane] });
const moving = ({ pane, all, stack }: PaneSpot, d: -1 | 1): Stacking => ({ ...stack, order: shiftPane(all, pane, d) });
/** 格子的名字就是它主人的名字 */
export const paneName = (items: readonly Added[], scripts: readonly Script[]) => (pane: string) => { const a = items.find(x => `ind_${x.id}` === pane), s = scripts.find(x => `pine_${x.id}` === pane); return a ? nameOf(a, items) : s ? titleOf(s.source) : ''; };
/** 去掉一些格子并进别处的记录 */
const loose = ({ into: old = {}, ...s }: Stacking, gone: readonly string[]): Stacking => { const into = Object.entries(old).filter(([id]) => !gone.includes(id)); const { apart = [], ...rest } = s, own = apart.filter(x => !gone.includes(x)); return { ...rest, ...(own.length && { apart: own }), merged: (s.merged ?? []).filter(x => !gone.includes(x)), ...(into.length && { into: Object.fromEntries(into) }) }; };
/** 并进 K 线图或者别的指标那一格。收起的也一起展开，已经并进来的跟着一起走 */
export function joining(p: PaneSpot, to: string = MAIN): Stacking {
  const all = [p.pane, ...Object.entries(p.stack.into ?? {}).filter(([, home]) => home === p.pane).map(([id]) => id)], s = loose(p.stack, all), shut = s.shut.filter(x => x !== p.pane && x !== to);
  return to === MAIN ? { ...s, shut, merged: [...s.merged!, ...all] } : { ...s, shut, into: { ...s.into, ...Object.fromEntries(all.map(id => [id, to])) } };
}
/** 从并进的那一格分出来，单独占一格，紧挨在那一格的上面或下面 */
export function parting(p: PaneSpot, up = false): Stacking {
  const s = loose(p.stack, [p.pane]), rest = p.all.filter(id => id !== p.pane), all = rest.includes(MAIN) ? rest : [MAIN, ...rest], at = Math.max(0, all.indexOf(homeOf(p) ?? MAIN)) + (up ? 0 : 1);
  return { ...s, apart: [...s.apart ?? [], p.pane], order: [...all.slice(0, at), p.pane, ...all.slice(at), ...s.order.filter(id => id !== p.pane && !all.includes(id))] };
}
const homeOf = (p: PaneSpot) => homesOf(p.stack, id => p.all.includes(id)).get(p.pane);
/** 还能并进哪些格子。K 线图那一项平时就在 paneItems 里 */
export function intoItems(p: PaneSpot): ContextItem[] {
  const home = homeOf(p); if (p.big?.on) return [];
  return [...(home && home !== MAIN ? [{ icon: 'join', label: '并进 K 线图', run: () => p.onStack(joining(p)) }] as const : []), ...p.all.filter(id => id !== MAIN && id !== p.pane && id !== home).map(id => ({ icon: 'join' as const, label: `并进 ${p.name(id)} 那一格`, run: () => p.onStack(joining(p, id)) }))];
}
export function paneItems(p: PaneSpot): ContextItem[] {
  if (homeOf(p)) return [{ icon: 'higher', label: '移到上面新的一格', run: () => p.onStack(parting(p, true)) }, { icon: 'lower', label: '移到下面新的一格', run: () => p.onStack(parting(p)) }];
  const i = p.all.indexOf(p.pane), shut = p.stack.shut.includes(p.pane);
  return [
    { icon: 'higher', label: '上移一格', off: i <= 0, run: () => p.onStack(moving(p, -1)) }, { icon: 'lower', label: '下移一格', off: i < 0 || i === p.all.length - 1, run: () => p.onStack(moving(p, 1)) },
    { icon: shut ? 'unfold' : 'fold', label: shut ? '展开这一格' : '收起这一格', off: !!p.big?.on, run: () => p.onStack(folding(p)) },
    ...(p.big ? [{ icon: p.big.on ? 'shrink' : 'grow', label: p.big.on ? '恢复大小' : '放大到整张图', keys: '双击', run: p.big.turn }] as const : []),
    { icon: 'join', label: '并进 K 线图', off: !!p.big?.on, run: () => p.onStack(joining(p)) },
  ];
}
/** 坐标轴放在哪一边。并进别处的，平时没有自己的轴 */
export function axisItems(p: PaneSpot): ContextItem[] {
  const now = p.stack.axes?.[p.pane], guest = !!homeOf(p), pick = (to?: 'left' | 'right') => () => p.onStack(pinAxis(p.stack, p.pane, to));
  return ([[undefined, guest ? '不显示自己的坐标轴' : '跟价格轴同一边'], ['left', '固定在左边'], ['right', '固定在右边']] as const).map(([to, label]) => ({ icon: now === to ? 'check' as const : 'blank' as const, label, on: now === to, run: pick(to) }));
}
interface MenuProps {
  x: number; y: number; id: string; name: string; hidden: boolean; legend: LegendActions; chart: Chart | null; stack: Stacking; frames: string | undefined; onEdit: () => void; onHide: () => void;
  /** 内置指标的代号，脚本没有 */ code?: string | undefined; /** 能不能在它上面加指标 */ host: boolean; /** 能不能给它建提醒 */ bell: boolean; /** 脚本才有 */ onCode?: (() => void) | undefined; /** 只有内置指标能再加一个 */ twin: boolean; onRemove: () => void; remove: string; spot?: PaneSpot | undefined; /** 脚本画了表格才有 */ tables?: { on: boolean; turn: () => void } | undefined; /** 已经在图上内容里了就不用再列 */ tree?: boolean; onClose: () => void;
}
const lineOn = (items: MenuEntry[]): MenuEntry[] => items.map((i, n) => n ? i : { ...i, line: true });
/** 在指标名称上点右键，或者点它的“更多” */
export function IndicatorMenu({ x, y, id, name, hidden, legend, chart, stack, frames, onEdit, onHide, code, host, bell, onCode, twin, onRemove, remove, spot, tables, tree = true, onClose }: MenuProps) {
  const key = code ? `ind_${id}` : `pine_${id}`, near = chart ? layersWith(chart, key) : [key], at = near.indexOf(key), layer = (to: Parameters<typeof relayer>[3]) => () => legend.stack(relayer(stack, near, key, to));
  const own = spot ? paneItems(spot) : [], isMove = (i: ContextItem) => ['higher', 'lower', 'join'].includes(i.icon), more = legend.elsewhere(id), like = code ?? `pine:${id}`, starred = legend.starred(like), all = Object.keys(FRAMES) as Frame[];
  return <ContextMenu x={x} y={y} label={name} onClose={onClose} items={[
    ...(bell ? [{ icon: 'bell', label: `给 ${name} 建提醒`, run: () => legend.alert(id) }] as const : []),
    ...(more ? [{ icon: 'allcharts', label: more > 1 ? `也加到另外 ${more} 张图` : '也加到另一张图', run: () => legend.everywhere(id) }] as const : []),
    ...(host ? [{ icon: 'indicator', label: '在它上面加指标', run: () => legend.onto(id) }] as const : []),
    { icon: 'star', label: starred ? '取消收藏这个指标' : '收藏这个指标', run: () => legend.star(like) },
    ...lineOn([
      { icon: 'order', label: '上下层次', off: near.length < 2, sub: [{ icon: 'above', label: '移到最上层', off: at === near.length - 1, run: layer('top') }, { icon: 'higher', label: '上移一层', off: at === near.length - 1, run: layer('up') }, { icon: 'lower', label: '下移一层', off: at <= 0, run: layer('down') }, { icon: 'below', label: '移到最下层', off: at <= 0, run: layer('bottom') }] },
      { icon: 'calendar', label: '在哪些周期显示', sub: [{ icon: frames ? 'blank' : 'check', label: '全部周期', on: !frames, stay: true, run: () => legend.frames(id, undefined) }, ...all.map((f, n) => { const on = !frames || frames.includes(f); return { icon: on ? 'check' as const : 'blank' as const, label: FRAMES[f], line: !n, on, off: frames === f, stay: true, run: () => legend.frames(id, toggleFrame(frames, f)) }; })] },
      ...(spot ? [{ icon: 'moveto' as const, label: '移动到', off: !!spot.big?.on, sub: [...own.filter(isMove), ...intoItems(spot)] }, { icon: 'scale_normal' as const, label: homeOf(spot) ? '自己的坐标轴' : '坐标轴', sub: axisItems(spot) }, ...own.filter(i => !isMove(i))] : []),
      ...(tables ? [{ icon: 'table' as const, label: tables.on ? '表格放回图上' : '表格移到下方面板', run: tables.turn }] : []),
    ]),
    ...(onCode ? [{ icon: 'braces', label: '查看代码', line: true, run: onCode }] as const : []),
    ...lineOn([...(twin ? [{ icon: 'copy' as const, label: '复制一个', run: () => legend.copy(id) }] : []), { icon: hidden ? 'eye' : 'eyeoff', label: hidden ? '显示' : '隐藏', run: onHide }, { icon: 'trash', label: remove, run: onRemove }]),
    ...(tree ? [{ icon: 'layers', label: '图上内容', line: true, run: legend.tree }] as const : []),
    { icon: 'gear', label: '设置', line: true, run: onEdit },
  ]} />;
}

/** 脚本画的表格能不能移到下方面板。没画表格就没有这一项 */
export const tablesOf = (id: string, pane: string, run: { result?: Result | undefined } | undefined, stack: Stacking, legend: Pick<LegendActions, 'dock'>): MenuProps['tables'] => {
  const on = !!stack.tables?.includes(pane), d = run?.result?.drawings; return on || d && d.main.tables.length + d.sub.tables.length ? { on, turn: () => legend.dock(id, !on) } : undefined;
};

/** 下方格子右上角的按钮，鼠标移到那一格才出现 */
export function PaneButtons({ spot, name, top, right, onRemove }: { spot: PaneSpot; name: string; top: number; right: number; onRemove: () => void }) {
  return <div className="pacts" role="group" aria-label={`${name}这一格`} style={{ top: spot.big?.on ? top + 48 : top + 2, right: right + 6 }}>
    {paneItems(spot).filter(i => !i.off && !(spot.big?.on && (i.icon === 'higher' || i.icon === 'lower'))).map(i => <button key={i.label} aria-label={i.label} title={i.label} onClick={i.run}><Icon name={i.icon} /></button>)}
    {!spot.big?.on && <button aria-label="移除这一格" title="移除" onClick={onRemove}><Icon name="close" /></button>}
  </div>;
}
/** 右键菜单开在哪里、给谁开的 */
export function useMenuAt() {
  const [at, setAt] = useState<{ id: string; x: number; y: number } | null>(null); useEffect(() => () => setAt(null), []);
  return { at, open: (id: string) => (e: { preventDefault: () => void; stopPropagation: () => void; clientX: number; clientY: number }) => { e.preventDefault(); e.stopPropagation(); setAt({ id, x: e.clientX, y: e.clientY }); }, /** 点按钮打开的，开在按钮下面 */ under: (id: string) => (e: { currentTarget: Element }) => { const r = e.currentTarget.getBoundingClientRect(); setAt({ id, x: r.left, y: r.bottom + 4 }); }, close: () => setAt(null) };
}
