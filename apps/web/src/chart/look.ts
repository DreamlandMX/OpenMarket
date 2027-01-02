import { DESK } from '../lib/desk.ts';
import type { Cursor } from './cursor.ts';
import type { Chart } from 'klinecharts';
import { AREAS, BLOCKS, ROWS, SPANS, type Span } from './tpo.ts';
import { DATE_FORMATS, USUAL_DATES, type DateFormat } from '../lib/dates.ts';

/** 图表设置。颜色按深浅主题各存一套，开关两个主题共用；没单独选过的颜色不存，跟着主题走 */
export const LOOK_COLORS = ['up', 'down', 'upBorder', 'downBorder', 'upWick', 'downWick', 'area', 'bg', 'bg2', 'hgrid', 'vgrid', 'cross', 'text', 'volUp', 'volDown', 'sep', 'mark', 'axis', 'alert', 'day', 'prev', 'usClose', 'edge', 'bid', 'ask'] as const;
export type LookColor = typeof LOOK_COLORS[number];
export type Colors = Partial<Record<LookColor, string>>;
export const TEXT_SIZES = [11, 12, 13, 14, 16] as const;
/** 左上角文字的底色有多深，百分比 */
export const BACKINGS = { 0: '没有', 40: '浅', 78: '默认', 100: '不透明' } as const;
/** K 线离上边、下边多远，占高度的百分比。null 是自动 */
export const PADS = [0, 5, 10, 15, 20, 25, 30] as const;
/** 价格写几位小数，最后一根 K 线右边最多空几根 */
export const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8] as const, MAX_RIGHT = 200;
/** 足迹图一格多高，占价格的百分比，0 是跟着缩放走。格子里写什么 */
export const FOOT_ROWS = [0, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1] as const;
export const FOOT_SHOWS = { split: '卖出和买入分开', delta: '买卖差额', total: '总成交量' } as const;
export type FootShow = keyof typeof FOOT_SHOWS;
/** 左上角的品种写名称还是代码 */
export const TITLES = { name: '名称', code: '代码', both: '代码和名称' } as const;
export type Title = keyof typeof TITLES;
/** 足迹图和 TPO 图的设置 */
export interface FlowLook { footRow: number; footShow: FootShow; tpoSpan: Span | null; /** 一个字母几分钟，0 是自动 */ tpoBlock: number; /** 一段分成几格 */ tpoRows: number; /** 价值区包住百分之几的时间 */ tpoArea: number }
export const USUAL_FLOW: FlowLook = { footRow: 0, footShow: 'split', tpoSpan: null, tpoBlock: 0, tpoRows: 24, tpoArea: 70 };
export const SWITCHES = { footPeak: true, footSum: true, prevColor: false, bidAsk: false, hour12: false, weekday: false, body: true, border: true, wick: true, gradient: false, hgrid: true, vgrid: true, crossDash: true, lastLine: true, lastTag: true, lastName: false, countdown: true, highLow: true, /* 每样分线和标签两个开关 */ prevClose: false, prevTag: false, usLine: false, usTag: false, edgeLines: false, edgeTags: false, bidAskTags: false, valueTags: false, valueNames: false, /** 标签挤在一起时错开 */ spreadTags: true, /** 价格轴下边的自动和对数按钮 */ axisBtns: true, plus: true, mark: true, axisLeft: false, keepLeft: false, phases: true, dayLines: false, reports: true, /** 除息日和拆股日 */ payouts: true, /** 美国的重要经济数据 */ econ: true,
  // 图上的提醒线，角上的提醒卡片，图上的按钮
  alertLines: true, alertOff: false, popStay: false, paneBtns: true, /** 左上角的模拟卖出和买入 */ tradeBtns: true, navBtns: true, navStay: false, toolNotes: true, tabs: true, shades: true,
  // 左上角的文字
  legPhase: true, legIcon: true, legName: true, legKind: true, legOhlc: true, legChange: true, legVolume: false, legDay: false, indName: true, indParams: true, indValues: true } as const;
export type Switch = keyof typeof SWITCHES;
export type ChartLook = Record<Switch, boolean> & FlowLook & { legTitle: Title; textSize: number; legBack: number; padTop: number | null; padBottom: number | null; /** 价格的小数位，null 是照品种自己的 */ digits: number | null; /** 右边留几根的空，null 是自动 */ rightBars: number | null; date: DateFormat; colors: Record<Theme, Colors> };
type Theme = 'dark' | 'light';
/** 图表要的全部外观 */
export interface Skin { theme: Theme; updown: 'green' | 'red'; look: ChartLook; /** 鼠标在图上的样子，不写就是十字 */ cursor?: Cursor }
export const USUAL: ChartLook = { ...SWITCHES, ...USUAL_FLOW, legTitle: 'name', textSize: 12, legBack: 78, padTop: null, padBottom: null, digits: null, rightBars: null, date: USUAL_DATES.date, colors: { dark: {}, light: {} } };

export const isColor = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/.test(v);
/** 自己输入的色号：可以不写 #，可以是三位。认不出来时是 null */
export function readColor(text: string): string | null {
  const t = text.trim().toLowerCase().replace(/^#/, ''), full = /^[0-9a-f]{3}$/.test(t) ? t.replace(/./g, '$&$&') : t;
  return isColor(`#${full}`) ? `#${full}` : null;
}
/** 以前线和标签是一个开关，没存过标签的跟着线 */
const PAIRED = { prevTag: 'prevClose', edgeTags: 'edgeLines', bidAskTags: 'bidAsk' } as const;
export function parseChartLook(raw: unknown): ChartLook {
  const v = { ...(typeof raw === 'object' && raw ? raw : {}) } as Record<string, unknown>; for (const [tag, line] of Object.entries(PAIRED)) v[tag] ??= v[line];
  const all = (v.colors ?? {}) as Record<Theme, unknown>;
  const colors = (t: Theme): Colors => { const c = (all[t] ?? {}) as Record<string, unknown>; return Object.fromEntries(LOOK_COLORS.filter(k => isColor(c[k])).map(k => [k, c[k]])); };
  const among = <T,>(all: readonly T[], n: unknown, usual: T) => all.includes(n as T) ? n as T : usual;
  const pad = (n: unknown) => PADS.includes(n as 0) ? n as number : null;
  return {
    ...Object.fromEntries(Object.entries(SWITCHES).map(([k, usual]) => [k, typeof v[k] === 'boolean' ? v[k] : usual])) as Record<Switch, boolean>,
    footRow: among<number>(FOOT_ROWS, v.footRow, USUAL.footRow), footShow: among(Object.keys(FOOT_SHOWS) as FootShow[], v.footShow, USUAL.footShow), tpoSpan: among<Span | null>(Object.keys(SPANS) as Span[], v.tpoSpan, null), tpoBlock: among<number>(BLOCKS, v.tpoBlock, USUAL.tpoBlock), tpoRows: among<number>(ROWS, v.tpoRows, USUAL.tpoRows), tpoArea: among<number>(AREAS, v.tpoArea, USUAL.tpoArea),
    legTitle: among(Object.keys(TITLES) as Title[], v.legTitle, USUAL.legTitle), textSize: TEXT_SIZES.includes(v.textSize as 12) ? v.textSize as number : USUAL.textSize, padTop: pad(v.padTop), padBottom: pad(v.padBottom), legBack: typeof v.legBack === 'number' && v.legBack in BACKINGS ? v.legBack : USUAL.legBack, digits: DIGITS.includes(v.digits as 0) ? v.digits as number : null, rightBars: typeof v.rightBars === 'number' && Number.isInteger(v.rightBars) && v.rightBars >= 0 && v.rightBars <= MAX_RIGHT ? v.rightBars : null, date: typeof v.date === 'string' && Object.hasOwn(DATE_FORMATS, v.date) ? v.date as DateFormat : USUAL.date, colors: { dark: colors('dark'), light: colors('light') },
  };
}
export function withColor(look: ChartLook, theme: Theme, key: LookColor, color: string | null): ChartLook {
  const { [key]: _, ...rest } = look.colors[theme]; return { ...look, colors: { ...look.colors, [theme]: color ? { ...rest, [key]: color } : rest } };
}

/** 没单独选过时用什么颜色：边框和影线跟着实体，其他跟着主题 */
const OWN: Record<LookColor, string> = { up: '--up', down: '--down', upBorder: 'up', downBorder: 'down', upWick: 'up', downWick: 'down', area: '--accent', bg: '--panel', bg2: '--bg', hgrid: '--grid', vgrid: '--grid', cross: '--mute', text: '--mute', volUp: '--up', volDown: '--down', sep: '--line', mark: '--ink', axis: '--line', alert: '--line2', day: '--mute', prev: '--mute', usClose: '--mute', edge: '--mute', bid: '--up', ask: '--down' };
/** 返回色值，或 -- 开头的主题色名 */
export const colorIn = (c: Colors, key: LookColor): string => c[key] ?? ownColor(c, key);
export const ownColor = (c: Colors, key: LookColor): string => { const own = OWN[key]; return own.startsWith('--') ? own : colorIn(c, own as LookColor); };

/** 这根 K 线算涨还是跌：大于零是涨。默认和自己的开盘价比，byPrev 是和前一根的收盘价比，没有前一根时算没变 */
export const moveOf = (now: { open: number; close: number }, prev: { close: number } | null | undefined, byPrev: boolean) => now.close - (byPrev ? prev?.close ?? now.close : now.open);
/** 图上现在用的是哪种 */
export const usesPrev = (k: Chart) => (k.getStyles().candle.bar as { compareRule?: string }).compareRule === 'previous_close';
/** 亮度，0 是黑，1 是白 */
export function brightness(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** 深色字和浅色字在这个亮度上一样清楚 */
const MIDDLE = 0.184;
const BASE = DESK ? { dark: { bg: '#0b0c0d', bg2: '#151617' }, light: { bg: '#ffffff', bg2: '#f2f3f4' } } : { dark: { bg: '#15181a', bg2: '#0f1113' }, light: { bg: '#fafbf9', bg2: '#eceeeb' } };
/** 背景。没改过时是 null；tone 是和主题明暗相反时，图上的字要换成哪一套颜色 */
export function backdrop({ theme, look }: Skin): { from: string; to: string; tone: Theme | null } | null {
  const c = look.colors[theme], from = c.bg ?? BASE[theme].bg, to = look.gradient ? c.bg2 ?? BASE[theme].bg2 : from; if (!c.bg && !look.gradient) return null;
  const tone = (brightness(from) + brightness(to)) / 2 > MIDDLE ? 'light' : 'dark'; return { from, to, tone: tone === theme ? null : tone };
}
/** 标签上的字。没改过底色时一直是白字 */
export const inkOn = (color: string, custom: boolean) => custom && brightness(color) > 0.4 ? '#15181a' : '#ffffff';
/** 图上直接用的色值 */
export const paintIn = ({ theme, look }: Skin, key: LookColor, css: (name: string) => string) => { const c = colorIn(look.colors[theme], key); return c.startsWith('--') ? css(c) : c; };
