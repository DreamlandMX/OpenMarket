import { isInterval, sortIntervals, type DrawingTool, type Interval, type SymbolId } from '@om/shared';
import { isRatio } from './panes.ts';
import { SCALES, type Scale } from '../chart/axis.ts';
import { parseChartLook, USUAL, type ChartLook } from '../chart/look.ts';
import { isCursor, type Cursor } from '../chart/cursor.ts';
import { CHART_TYPES, type ChartType } from '../chart/styles.ts';
import { SIDE, sideWidth } from '../ui/SideEdge.tsx';
import { sideOf, type Side } from './side.ts';
import { needOf, parseLook, USUAL_LOOK, type WatchLook } from './watch.ts';
import { TOOLS } from '../panels/tools.ts';
import { DESK } from './desk.ts';

/** 品种详情里能选显示不显示的几块 */
export const CARDS = { range: '价格区间', note: '备注', stats: '关键数据', dates: '财报日期', eps: '每股收益', dividend: '分红', income: '利润表', moves: '涨跌表现', season: '季节走势', rating: '技术评级', about: '公司资料' } as const;
export type Card = keyof typeof CARDS;
export const cardsOf = (v: unknown): Card[] => Array.isArray(v) ? (Object.keys(CARDS) as Card[]).filter(k => v.includes(k)) : [];
/** 界面设置，存在浏览器的 localStorage */
export interface View {
  symbol: SymbolId; interval: Interval; type: ChartType; scale: Scale; /** 价格轴上下翻转 */ flip: boolean; only: boolean; lock: number | null; theme: 'dark' | 'light'; updown: 'green' | 'red';
  favorites: Interval[]; /** 自己加的周期 */ custom: Interval[]; favoriteTypes: ChartType[]; /** 左边的画图工具栏 */ rail: boolean; /** null 是收起 */ side: Side | null; sideWidth: number; /** 自选下面显示品种详情 */ showDetails: boolean; /** 品种详情里不显示的几块 */ hiddenCards: Card[]; /** 自选列表的列和名称 */ watch: WatchLook; /** 打开着哪张自选表 */ list: string; /** 图表设置 */ look: ChartLook; /** 收藏的画图工具 */ tools: DrawingTool[]; showTools: boolean; /** 收藏栏拖到了哪里，null 是默认位置 */ toolsAt: { x: number; y: number } | null; /** 鼠标在图上的样子 */ cursor: Cursor; /** 电脑和网页是 4，手机还是 3 */ version: 3 | 4;
}
export const DEFAULT: View = {
  symbol: 'bitget:NVDAUSDT', interval: '15m', type: 'candle_solid', scale: 'normal', flip: false, only: false, lock: null, theme: 'dark', updown: 'green',
  favorites: ['1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '8h', '1d', '1w', '1M'], custom: [], favoriteTypes: ['candle_solid', 'candle_stroke'], rail: true, side: 'list', showDetails: true, hiddenCards: [], watch: USUAL_LOOK, list: 'main', look: USUAL, sideWidth: SIDE.usual,
  tools: ['trend', 'hline', 'channel', 'rect', 'path', 'fib', 'long', 'short', 'prange', 'brush', 'flag', 'arrow'], showTools: false, toolsAt: null, cursor: 'cross', version: 3,
};
/** 电脑和网页换成新外观，只换一次。自己挑过的周期和拖过的宽度不动，以后自己改回去的也不再变 */
export const DESK_TIMES: Interval[] = ['5m', '15m', '1h', '4h', '1d'], DESK_SIDE = 316;
export function toDesk(old: Record<string, any>): Record<string, any> {
  if (old.version >= 4) return old;
  const watch = parseLook(old.watch), times = old.favorites, untouched = !Array.isArray(times) || times.length === DEFAULT.favorites.length && DEFAULT.favorites.every(i => times.includes(i));
  // 以前存的宽度比列表要的还窄，就从来没有用上过
  const unused = typeof old.sideWidth !== 'number' || old.sideWidth === SIDE.usual || old.sideWidth < needOf(watch.columns, watch.spark);
  return { ...old, look: { ...old.look, mark: false }, watch: { ...watch, dense: true }, ...(untouched && { favorites: DESK_TIMES }), ...(unused && { sideWidth: DESK_SIDE }), version: 4 };
}
export function loadView(desk = DESK): View {
  try {
    let old = JSON.parse(localStorage.getItem('om.view') ?? '{}');
    // 旧的默认品种换成历史更长的 Bitget，只换一次
    if (!(old.version >= 2) && old.symbol === 'hl:xyz:NVDA') old.symbol = DEFAULT.symbol;
    // 自选加了盘外一列，右边栏的默认宽度也跟着加宽。只改一次，自己关掉的不再打开
    if (!(old.version >= 3)) { if (Array.isArray(old.watch?.columns)) old.watch.columns = [...old.watch.columns, 'ext']; if (old.sideWidth === 340) delete old.sideWidth; }
    if (desk) old = toDesk(old);
    const { showList: _, showBook: __, showDrawings: ___, showAlerts: ____, ...kept } = old, v = { ...DEFAULT, ...kept, side: sideOf(old), sideWidth: sideWidth(old.sideWidth), showDetails: old.showDetails !== false, hiddenCards: cardsOf(old.hiddenCards), watch: parseLook(old.watch), list: typeof old.list === 'string' ? old.list : DEFAULT.list, look: parseChartLook(old.look), version: desk ? 4 as const : 3 as const };
    return {
      ...v, interval: isInterval(v.interval) ? v.interval : DEFAULT.interval, type: v.type in CHART_TYPES ? v.type : DEFAULT.type, scale: v.scale in SCALES ? v.scale : DEFAULT.scale, flip: v.flip === true, rail: v.rail !== false, only: v.only === true, lock: isRatio(v.lock) ? v.lock : null,
      favorites: Array.isArray(v.favorites) ? sortIntervals(v.favorites.filter(isInterval)) : DEFAULT.favorites, custom: Array.isArray(v.custom) ? sortIntervals(v.custom.filter(isInterval)) : [],
      tools: Array.isArray(v.tools) ? [...new Set<DrawingTool>(v.tools.filter((t: string) => Object.hasOwn(TOOLS, t) && t !== 'eraser' && t !== 'ruler'))] : DEFAULT.tools, showTools: v.showTools !== false, toolsAt: Number.isFinite(v.toolsAt?.x) && Number.isFinite(v.toolsAt?.y) ? { x: v.toolsAt.x, y: v.toolsAt.y } : null,
      cursor: isCursor(v.cursor) ? v.cursor : DEFAULT.cursor, favoriteTypes: Array.isArray(v.favoriteTypes) ? v.favoriteTypes.filter((t: string) => t in CHART_TYPES) : DEFAULT.favoriteTypes,
    };
  } catch { return DEFAULT; }
}
