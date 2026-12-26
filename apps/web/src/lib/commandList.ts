import { DATA_INDICATORS, INDICATORS, scriptName, type Script, type Template } from '@om/shared';
import { SCALES, type Scale } from '../chart/axis.ts';
import type { DrawingLayer } from '../chart/drawings.ts';
import type { Switch } from '../chart/look.ts';
import { CHART_TYPES, type ChartType } from '../chart/styles.ts';
import type { Command } from '../panels/Commands.tsx';
import { SYNCS } from '../panels/LayoutMenu.tsx';
import { TOOLS } from '../panels/tools.ts';
import { LIBRARY, type LibraryItem } from '../pine/library.ts';
import { keyText } from './keys.ts';
import { intervalLabel, shortInterval } from './labels.ts';
import { LAYOUTS, type Grid, type Layout, type Sync } from './panes.ts';
import type { View } from './view.ts';

const LOOKS: [Switch, string][] = [['lastLine', '现价线'], ['lastTag', '现价标签'], ['countdown', '收线倒计时'], ['prevClose', '昨收线'], ['prevTag', '昨收标签'], ['usLine', '美股收盘线'], ['usTag', '美股收盘标签'], ['bidAsk', '买一卖一线'], ['bidAskTags', '买一卖一标签'], ['valueTags', '指标数值的标签'], ['valueNames', '指标名称的标签'], ['spreadTags', '标签挤在一起时错开'], ['highLow', '标出画面内的最高价和最低价'], ['edgeLines', '最高价和最低价的线'], ['edgeTags', '最高价和最低价的标签'], ['plus', '价格轴旁的加号'], ['mark', '水印'], ['phases', '用底色标出盘前、盘后和夜盘'], ['dayLines', '每天之间画分隔线'], ['reports', '标出发布财报的日子'], ['hgrid', '横网格线'], ['vgrid', '竖网格线'], ['axisLeft', '价格轴放在左边'], ['legOhlc', '左上角的开高低收'], ['legVolume', '左上角的成交量'], ['legDay', '左上角的 24 小时涨跌'], ['indValues', '左上角的指标数值']];
/** 直接做的事，App 里已经有的 */
export interface Doing { id: string; name: string; alias?: string; key?: string; on?: boolean; off?: boolean; run: () => void }
interface Context {
  doing: Doing[]; layer: DrawingLayer; view: View; grid: Grid; intervals: View['interval'][]; set: (v: Partial<View>) => void; veiled: boolean; onVeil: (on: boolean) => void;
  onIndicator: (code: string) => void; scripts: readonly Script[]; onScript: (s: Script) => void; onKit: (i: LibraryItem) => void; onScale: (s: Scale) => void;
  onLayout: (l: Layout) => void; onSync: (v: Partial<Sync>) => void; templates: readonly Template[]; onTemplate: (t: Template) => void;
}
/** Ctrl + K 里能搜到的全部功能 */
export function commandList(c: Context): Command[] {
  const s = c.layer.state(), { view, grid } = c, flags: [string, string, boolean, () => void][] = [
    ['magnet', '磁吸', s.magnet, () => c.layer.toggle('magnet')], ['strong', '强磁吸', s.magnet && s.strong, () => c.layer.prefer(s.magnet && s.strong ? { strong: false } : { magnet: true, strong: true })], ['snap', '磁吸到指标线', s.magnet && s.snap, () => c.layer.prefer(s.magnet && s.snap ? { snap: false } : { magnet: true, snap: true })],
    ['keep', '连续画图', s.keep, () => c.layer.toggle('keep')], ['locked', '锁定全部画线', s.locked, () => c.layer.toggle('locked')], ['hidden', '隐藏画线', s.hidden, () => c.layer.toggle('hidden')], ['veil', '隐藏指标和脚本', c.veiled, () => c.onVeil(!c.veiled)],
  ];
  return [
    ...c.doing.map((d): Command => ({ group: '操作', ...d })),
    ...flags.map(([id, name, on, run]): Command => ({ id: `draw:${id}`, group: '画图开关', name, on, run, ...(id === 'hidden' && keyText('hide') && { key: keyText('hide')! }) })),
    ...(Object.keys(TOOLS) as (keyof typeof TOOLS)[]).map((t): Command => ({ id: `tool:${t}`, group: '画图工具', name: TOOLS[t].name, alias: TOOLS[t].use, ...(keyText(t) && { key: keyText(t)! }), run: () => c.layer.pick(t) })),
    ...[...INDICATORS, ...DATA_INDICATORS].map((d): Command => ({ id: `ind:${d.code}`, group: '添加指标', name: d.name, alias: `${d.code} ${d.alias ?? ''} ${d.about}`, run: () => c.onIndicator(d.code) })),
    ...LIBRARY.map((i): Command => ({ id: `kit:${i.name}`, group: i.group, name: i.name, alias: `${i.alias} ${i.about}`, run: () => c.onKit(i) })),
    ...c.scripts.map((x): Command => ({ id: `script:${x.id}`, group: '我的脚本', name: scriptName(x.source), on: x.on, run: () => c.onScript(x) })),
    ...(Object.keys(CHART_TYPES) as ChartType[]).map((t): Command => ({ id: `type:${t}`, group: '图形', name: CHART_TYPES[t], on: view.type === t, run: () => c.set({ type: t }) })),
    ...c.intervals.map((i): Command => ({ id: `iv:${i}`, group: '周期', name: intervalLabel(i), alias: shortInterval(i), on: view.interval === i, run: () => c.set({ interval: i }) })),
    ...(Object.keys(SCALES) as Scale[]).map((k): Command => ({ id: `scale:${k}`, group: '价格轴', name: SCALES[k], ...(keyText(k) && { key: keyText(k)! }), on: view.scale === k, run: () => c.onScale(k) })),
    ...(Object.keys(LAYOUTS) as Layout[]).map((l): Command => ({ id: `layout:${l}`, group: `${LAYOUTS[l].count} 张图`, name: LAYOUTS[l].name, alias: '布局 多图', on: grid.layout === l, run: () => c.onLayout(l) })),
    ...SYNCS.map(([k, name]): Command => ({ id: `sync:${k}`, group: '几张图一起变', name: `同步${name}`, on: grid.sync[k], run: () => c.onSync({ [k]: !grid.sync[k] }) })),
    ...c.templates.filter(t => t.kind !== 'look' && t.kind !== 'drawstyle').map((t): Command => ({ id: `tpl:${t.id}`, group: t.kind === 'layout' ? '保存的布局' : '指标模板', name: t.name, run: () => c.onTemplate(t) })),
    ...LOOKS.map(([k, name]): Command => ({ id: `look:${k}`, group: '设置', name, on: view.look[k], run: () => c.set({ look: { ...view.look, [k]: !view.look[k] } }) })),
  ];
}
