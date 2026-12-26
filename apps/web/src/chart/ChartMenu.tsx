import { keyText } from '../lib/keys.ts';
import { canAlert, hasText, MAX_TEMPLATES, type Alert } from '@om/shared';
import { controls, TOOLS, widthName, widthText } from '../panels/tools.ts';
import { useDrawings } from '../panels/DrawBar.tsx';
import { Swatches } from '../ui/ColorMenu.tsx';
import { useContext } from 'react';
import { ContextMenu, type ContextBranch, type ContextItem, type MenuEntry } from '../ui/ContextMenu.tsx';
import { QuickTemplates, Shelf } from '../panels/TemplateMenu.tsx';
import { same } from '../lib/templates.ts';
import type { PaneView } from '../lib/panes.ts';
import type { Marks } from './Chart.tsx';
import { FramePick } from './IndicatorMenu.tsx';
import { SCALES, type Scale } from './axis.ts';
import { defaultColor, type DrawingLayer } from './drawings.ts';
import { toEdge } from './drawOrder.ts';
import type { ChartLook, Switch } from './look.ts';
import { setZone, useZone, ZONES, type Zone } from '../lib/dates.ts';
import { FONT_SIZES } from './overlays.ts';
import { ARTS, type Art } from '../pine/looks.ts';

/** 右键点的地方。price 只在 K 线那一格有；scaled 是纵轴手动缩放过 */
export interface Spot { x: number; y: number; price: number | undefined; drawing: string | undefined; alert: Alert | undefined; scaled: boolean; away: boolean; /** 点在价格轴上 */ axis: boolean; /** 从价格轴旁的加号打开 */ plus?: boolean; /** 点在哪一根 K 线上 */ time?: number; /** 点在时间轴上 */ foot?: boolean; /** 点在左上角的品种名称和价格上 */ title?: boolean; /** 点中了脚本画的哪些图形 */ arts?: { id: string; art: Art; mark: string }[] }
interface Props { spot: Spot; layer: DrawingLayer; digits: number; marks: Marks; onLatest: () => void; onScale: () => void; scale: Scale; /** 对比品种时只能用百分比 */ fixed: boolean; flip: boolean; only: boolean; lock: number | null; /** 价差只能用普通坐标 */ spread: boolean; /** 价格轴在左边 */ left: boolean; /** 竖线锁住了 */ pinned: boolean; onPin: (time: number | null) => void; /** 图上现在的比例 */ ratio: () => number | null; onAxis: (v: Partial<PaneView>) => void; onSpot: (s: Spot) => void; look: ChartLook; onReset: () => void; /** 能标时段的：美股、1 小时以内 */ phased: boolean; /** 不到一天的周期 */ intraday: boolean; /** 改脚本画的某一个图形 */ onArt: (id: string, mark: string) => void; /** 是美股，能标收盘价 */ us: boolean; /** 有实时盘口 */ quoted: boolean; /** 比值和价差没有成交量 */ mixed: boolean; /** 回放中 */ past: boolean; onClose: () => void }

/** 价格轴菜单里“标签”和“线”各有哪些。need 是要有什么才能用 */
type Part = readonly [key: Switch, name: string, need?: 'us' | 'quoted' | 'now' | 'tag'];
const LABELS: readonly Part[] = [['lastName', '品种代码', 'tag'], ['lastTag', '现价'], ['prevTag', '昨收价', 'now'], ['usTag', '美股收盘价', 'us'], ['edgeTags', '画面内的最高价和最低价'], ['bidAskTags', '买一价和卖一价', 'quoted'], ['valueNames', '指标名称'], ['valueTags', '指标数值'], ['countdown', '收线倒计时', 'tag'], ['spreadTags', '标签不重叠']];
const LINES: readonly Part[] = [['lastLine', '现价'], ['prevClose', '昨收价', 'now'], ['usLine', '美股收盘价', 'us'], ['edgeLines', '画面内的最高价和最低价'], ['bidAsk', '买一价和卖一价', 'quoted']];
/** 点了不关菜单，可以接着勾 */
export const axisParts = (parts: readonly Part[], look: ChartLook, has: { us: boolean; quoted: boolean; past: boolean }, flip: (k: Switch) => void): ContextItem[] => parts.map(([k, label, need]) => ({ icon: look[k] ? 'check' : 'blank', label, on: look[k], stay: true, line: k === 'spreadTags', off: need === 'tag' ? !look.lastTag : need === 'us' ? !has.us : need === 'quoted' ? !has.quoted : need === 'now' && has.past, run: () => flip(k) }));

/** 左上角显示哪些，在品种名称上点右键 */
export const titleParts = (look: ChartLook, has: { us: boolean; mixed: boolean }, flip: (k: Switch) => void): ContextItem[] => ([['legIcon', '图标'], ['legName', '名称和周期'], ['legKind', '品种类型'], ['legPhase', '开市状态', !has.us], ['legDay', '24 小时涨跌'],
  ['legOhlc', '开高低收', false, true], ['legChange', '这一根的涨跌'], ['legVolume', '成交量', has.mixed], ['indName', '指标名称', false, true], ['indParams', '指标参数', !look.indName], ['indValues', '指标数值']] as [Switch, string, boolean?, boolean?][])
  .map(([k, label, off, line]) => ({ icon: look[k] ? 'check' : 'blank', label, on: look[k], stay: true, off: !!off, line: !!line, run: () => flip(k) }));
/** 加号的菜单 */
export function plusItems(price: number, digits: number, run: { alert: (price: number) => void; line: (price: number) => void; copy: (text: string) => void }): ContextItem[] {
  const text = price.toFixed(digits);
  return [{ icon: 'bell', label: `在 ${text} 建提醒`, run: () => run.alert(price) }, { icon: 'hline', label: `在 ${text} 画水平线`, run: () => run.line(price) }, { icon: 'copy', label: `复制价格 ${text}`, run: () => run.copy(text) }];
}
/** 右键点在空白处时的菜单 */
export function chartItems(s: Pick<Spot, 'price' | 'scaled' | 'away' | 'time'>, digits: number, run: { latest: () => void; axis: () => void; scale: () => void; copy: (text: string) => void; alert: (price: number) => void; setup: () => void; table: () => void; pin: (time: number | null) => void; reset: () => void; /** 没有复制过画线时不能粘贴 */ paste: (() => void) | null; tree: () => void; clear: (() => void) | null }, pinned = false): ContextItem[] {
  const { price } = s, text = price?.toFixed(digits) ?? '';
  return [
    { icon: 'undo', label: '重置图表', keys: keyText('reset'), run: run.reset },
    { icon: 'latest', label: '回到最新', off: !s.away, run: run.latest },
    { icon: 'fit', label: '恢复自动缩放', off: !s.scaled, run: run.scale },
    { icon: 'scale_log', label: '价格坐标', run: run.axis },
    ...(price === undefined ? [] : [{ icon: 'copy', label: `复制价格 ${text}`, run: () => run.copy(text) }, { icon: 'bell', label: `在 ${text} 建提醒`, run: () => run.alert(price) }] as const),
    ...(pinned ? [{ icon: 'unlock', label: '解锁竖线', run: () => run.pin(null) }] as const : s.time === undefined ? [] : [{ icon: 'vlock', label: '把竖线锁在这一根', run: () => run.pin(s.time!) }] as const),
    { icon: 'paste', label: '粘贴画线', keys: 'Ctrl + V', off: !run.paste, run: () => run.paste?.() },
    { icon: 'table', label: '用表格看数据', run: run.table },
    { icon: 'layers', label: '图上内容', run: run.tree },
    { icon: 'trash', label: '去掉全部指标', off: !run.clear, run: () => run.clear?.() },
    { icon: 'settings', label: '设置', run: run.setup },
  ];
}

export function ChartMenu({ spot, layer, digits, marks, onLatest, onScale, scale, fixed: compared, spread, left, pinned, onPin, flip, only, lock, ratio, onAxis, onSpot, look, onReset, phased, intraday, onArt, us, quoted, past, mixed, onClose }: Props) {
  const zone = useZone(), shelf = useContext(Shelf), quick = useContext(QuickTemplates);
  const copy = (text: string) => { navigator.clipboard.writeText(text).catch(e => marks.say(`价格没有复制成功：${(e as Error).message}`)); };
  if (spot.plus && spot.price !== undefined) return <ContextMenu x={spot.x} y={spot.y} label="这个价位" onClose={onClose} items={plusItems(spot.price, digits, { alert: marks.add, line: v => layer.level(v), copy })} />;
  if (spot.title) return <ContextMenu x={spot.x} y={spot.y} label="左上角显示什么" onClose={onClose} items={[...titleParts(look, { us, mixed }, marks.flip), { icon: 'settings', label: '更多设置', line: true, run: () => marks.setup('legend') }]}><h3>左上角显示什么</h3></ContextMenu>;
  if (spot.foot) return <ContextMenu x={spot.x} y={spot.y} label="时间轴" onClose={onClose} items={[
    { icon: 'undo', label: '重置图表', keys: keyText('reset'), run: onReset }, { icon: 'latest', label: '回到最新', off: !spot.away, run: onLatest },
    { icon: 'vline', label: '每天之间画分隔线', on: look.dayLines, off: !intraday, run: () => marks.flip('dayLines') }, { icon: 'candle_solid', label: '盘前盘后用底色标出', on: look.phases, off: !phased, run: () => marks.flip('phases') }, { icon: 'calendar', label: '标出财报日', on: look.reports, run: () => marks.flip('reports') },
    { icon: 'settings', label: '设置', run: () => marks.setup() },
  ]}><h3>时区</h3><div className="frames three" role="group" aria-label="时区">{(Object.keys(ZONES) as Zone[]).map(z => <button key={z} className={z === zone ? 'on' : ''} aria-pressed={z === zone} onClick={() => setZone(z)}>{ZONES[z].name}</button>)}</div><hr /></ContextMenu>;
  const { selected, picked, locked } = useDrawings(layer), d = spot.drawing && selected?.id === spot.drawing ? selected : null, { alert } = spot;
  if (spot.axis) { const now = lock ?? ratio(); return <ContextMenu x={spot.x} y={spot.y} label="价格坐标" onClose={onClose} items={[
    { icon: 'fit', label: '恢复自动缩放', off: !spot.scaled, run: onScale },
    { icon: lock ? 'lock' : 'unlock', label: '锁定价格比例', on: lock !== null, off: compared, ...(now && { keys: `${+now.toPrecision(4)}` }), run: () => onAxis({ lock: lock === null ? ratio() : null }) }, { icon: 'candle_solid', label: '只按 K 线缩放', on: only, run: () => onAxis({ only: !only }) },
    { icon: 'flip', label: '上下翻转', keys: keyText('flip'), on: flip, run: () => onAxis({ flip: !flip }) },
    ...(Object.keys(SCALES) as Scale[]).map((s, n) => ({ icon: `scale_${s}` as const, label: SCALES[s], keys: keyText(s), line: !n, on: s === scale, off: spread ? s !== 'normal' : compared && s !== 'percent', run: () => onAxis({ scale: s }) })),
    { icon: 'axisleft', label: '价格轴放左边', on: left, line: true, run: marks.side },
    { icon: 'tagline', label: '标签', line: true, sub: axisParts(LABELS, look, { us, quoted, past }, marks.flip) }, { icon: 'hline', label: '价格线', sub: axisParts(LINES, look, { us, quoted, past }, marks.flip) },
    { icon: 'plus', label: '加号按钮', on: look.plus, run: () => marks.flip('plus') },
    { icon: 'settings', label: '更多设置', line: true, run: () => marks.setup('axis') },
  ]}><h3>价格坐标</h3>{spread && <p className="note">价差可能是零或负数，只能用普通坐标。</p>}{compared && <p className="note">正在对比品种，只能用百分比坐标。去掉对比的品种后，会换回原来的坐标。</p>}</ContextMenu>; }
  if (d) {
    const fixed = layer.fixed(d), can = fixed ? { color: false, width: false, dash: false } : controls(d.tool), name = TOOLS[d.tool].name;
    return <ContextMenu x={spot.x} y={spot.y} label={name} onClose={onClose} items={[
      ...(hasText(d.tool) && !fixed ? [{ icon: 'pen', label: '修改文字', run: () => layer.edit(d) }] as const : []),
      ...(!picked.size ? [{ icon: 'settings', label: '设置', keys: '双击', run: () => layer.setup(d) }] as const : []),
      ...(canAlert(d.tool) ? [{ icon: 'bell', label: '建提醒', run: () => marks.add(undefined, d.id) }] as const : []),
      { icon: 'copy', label: picked.size ? '一起复制' : '复制一条', keys: 'Ctrl + C，V', run: () => layer.duplicate() },
      { icon: 'above', label: '放到最上层', run: () => layer.arrange(a => toEdge(a, new Set([d.id]), true)) }, { icon: 'below', label: '放到最下层', run: () => layer.arrange(a => toEdge(a, new Set([d.id]), false)) },
      { icon: fixed ? 'unlock' : 'lock', label: locked ? '全部解锁' : fixed ? '解锁' : '锁定', run: () => locked ? layer.toggle('locked') : layer.lock() },
      { icon: 'trash', label: '删除', keys: 'Delete', off: fixed, run: () => layer.remove() },
    ]}>
      <h3>{picked.size ? `选中的 ${picked.size} 条画线` : d.name ?? name}</h3>
      {can.color && <Swatches value={d.color} own={`var(${defaultColor(d.tool)})`} onPick={color => layer.style({ color })} />}
      {can.width && <div className="widths">{[1, 2, 3, 4].map(w => <button key={w} className={w === d.width ? 'on' : ''} aria-pressed={w === d.width} aria-label={`${widthName(d.tool)} ${widthText(d.tool, w)}`} title={`${widthName(d.tool)} ${widthText(d.tool, w)}`} onClick={() => layer.style({ width: w })}>{d.tool === 'text' ? FONT_SIZES[w - 1] : d.tool === 'image' ? widthText(d.tool, w) : <i className="stroke" style={{ height: w }} />}</button>)}
        {can.dash && <button className={d.dash ? 'on' : ''} aria-pressed={d.dash} onClick={() => layer.style({ dash: !d.dash })}>虚线</button>}</div>}
      <p className="note">在这些周期显示</p><FramePick value={d.frames} onPick={v => layer.frames(picked.size ? picked : new Set([d.id]), v)} />
      <hr />
    </ContextMenu>;
  }
  if (alert) return <ContextMenu x={spot.x} y={spot.y} label="提醒" onClose={onClose} items={[{ icon: 'edit', label: '编辑提醒', run: () => marks.edit(alert) }, { icon: 'trash', label: '删除提醒', run: () => marks.remove(alert) }]}><h3>{alert.rule.kind === 'price' ? '价格提醒' : alert.rule.kind === 'drawing' ? '画线提醒' : '指标提醒'}</h3></ContextMenu>;
  /** 存好的模板，点一下换上；最后一项把现在的存成新的一个 */
  const branch = (kind: 'look' | 'indicators', label: string, keep: string): ContextBranch[] => {
    if (!shelf || !quick) return []; const list = shelf.all.filter(t => t.kind === kind), body = quick.now(kind);
    return [{ icon: kind === 'look' ? 'style' : 'indicator', label, off: shelf.off || !body, sub: [...list.map((t): ContextItem => { const on = !!body && same(kind, t.body, body); return { icon: on ? 'check' : 'blank', label: t.name, on, run: () => { if (!on) quick.use(t); } }; }), { icon: 'save', label: keep, line: list.length > 0, off: list.length >= MAX_TEMPLATES, run: () => quick.keep(kind) }] }];
  };
  const items: MenuEntry[] = [...(spot.arts ?? []).map(({ id, art, mark }) => ({ icon: 'pen' as const, label: `改这个${ARTS[art]}的样子`, run: () => onArt(id, mark) })), ...chartItems(spot, digits, { latest: onLatest, scale: onScale, axis: () => onSpot({ ...spot, axis: true }), alert: marks.add, setup: () => marks.setup(), table: marks.table, copy, pin: onPin, reset: onReset, paste: layer.clipped ? () => layer.paste() : null, tree: marks.tree, clear: marks.clear }, pinned)];
  return <ContextMenu x={spot.x} y={spot.y} label="图表" onClose={onClose} items={items.toSpliced(-2, 0, ...branch('look', '换外观模板', '存下现在的外观'), ...branch('indicators', '换指标模板', '存下这张图的指标'))} />;
}
