/** 每种工具保存几个点。画笔、荧光笔、路径、多边形和虚拟 K 线的点数不固定，这里是最少的点数 */
export const DRAWING_POINTS = {
  trend: 2, ray: 2, hline: 1, channel: 3, rect: 2, text: 1,
  fib: 2, fibext: 3, fibchan: 3, fibtime: 2, fibfan: 2, fibttime: 3, fibcirc: 2, fibspiral: 2, fibarcs: 2, fibwedge: 3, pitchfan: 3,
  info: 2, extended: 2, angle: 2, hray: 1, vline: 1, cross: 1, regress: 2, flat: 3, disjoint: 3, pitchfork: 3, schiff: 3, mschiff: 3,
  rrect: 3, path: 2, circle: 2, ellipse: 2, poly: 3, triangle: 3, arc: 3, curve: 3, dcurve: 4,
  xabcd: 5, butterfly: 4, cypher: 5, hs: 7, abcd: 4, tri: 4, drives: 7, ew5: 6, ew3: 4, ewt: 6, ewx: 4, ewz: 6, cyclic: 2, tcycle: 2, sine: 2,
  gannbox: 2, gannsqf: 2, gannsq: 2, gannfan: 2,
  forecast: 2, barspat: 3, ghost: 2, sector: 3, avwap: 1, frvp: 2, avp: 1, prange: 2, drange: 2, dprange: 2,
  lcall: 2, sput: 2, lput: 2, scall: 2,
  note: 1, pnote: 2, pin: 1, table: 1, callout: 2, comment: 1, plabel: 1, sign: 1, flag: 1, image: 2,
  long: 3, short: 3, brush: 2, marker: 2, arrow: 2, arrowm: 2, aup: 1, adown: 1,
} as const;
export type DrawingTool = keyof typeof DRAWING_POINTS;

export const isFree = (tool: string | null | undefined) => tool === 'brush' || tool === 'marker';
/** 一笔最多保存几个点，画完会自动精简到这个数以内 */
export const MAX_STROKE = 300;
/** 逐点单击、双击结束的工具 */
export const isOpen = (tool: string | null | undefined) => tool === 'path' || tool === 'poly' || tool === 'ghost';
export const MAX_VERTICES = 100;
/** 带文字的工具，文字不能为空 */
const WITH_TEXT = new Set<string>(['text', 'note', 'pin', 'table', 'callout', 'comment', 'sign']);
export const hasText = (tool: string | null | undefined) => WITH_TEXT.has(tool ?? '');
/** 能改档位的斐波那契工具 */
export const LEVEL_TOOLS = ['fib', 'fibext', 'fibchan', 'fibtime', 'fibttime', 'fibfan', 'fibcirc', 'fibarcs', 'fibwedge', 'pitchfan'] as const satisfies DrawingTool[];
/** 能延长、能在旁边写数值的线 */
export const LINE_TOOLS = ['trend', 'ray', 'info', 'extended', 'angle'] as const satisfies DrawingTool[];
const CAPTIONS = [...LINE_TOOLS, 'hline', 'hray', 'vline'] as const satisfies DrawingTool[];
const among = (all: readonly DrawingTool[]) => { const set = new Set<string>(all); return (tool: string | null | undefined) => set.has(tool ?? ''); };
export const hasLevels = among(LEVEL_TOOLS), isLine = among(LINE_TOOLS), isSized = among(['long', 'short']);
/** 线上可以写字，也可以不写 */
export const hasCaption = among(CAPTIONS);
export interface DrawLevel { at: number; on: boolean; color: string }
/** 仓位按什么算。risk 是最多亏多少，pct 是本金的百分之几，sum 是多少钱 */
export interface Sizing { cash: number; risk: number; unit: 'pct' | 'sum' }
export const EXTENDS = ['none', 'left', 'right', 'both'] as const;
export type Extend = (typeof EXTENDS)[number];
export const MAX_LEVELS = 24, MAX_CAPTION = 60;
const COLOR = /^#[0-9a-f]{6}$/i;
const levelsOk = (v: unknown): v is DrawLevel[] => Array.isArray(v) && v.length > 0 && v.length <= MAX_LEVELS && v.every((l: DrawLevel) => typeof l === 'object' && l !== null && Number.isFinite(l.at) && Math.abs(l.at) <= 1000 && typeof l.on === 'boolean' && typeof l.color === 'string' && COLOR.test(l.color));
const sizingOk = (v: unknown): v is Sizing => { const s = v as Sizing; return typeof s === 'object' && s !== null && Number.isFinite(s.cash) && s.cash > 0 && s.cash <= 1e12 && Number.isFinite(s.risk) && s.risk > 0 && (s.unit === 'pct' ? s.risk <= 100 : s.unit === 'sum' && s.risk <= s.cash); };
/** 只有某些工具才有的设置。没有的就是照平时的画 */
export type DrawingOptions = Pick<Drawing, 'levels' | 'size' | 'extend' | 'stats'>;
/** 只留这个工具用得上、内容也对的 */
export function cleanOptions(tool: DrawingTool, v: unknown): DrawingOptions {
  const o = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>;
  return { ...(hasLevels(tool) && levelsOk(o.levels) && { levels: o.levels.map(({ at, on, color }) => ({ at, on, color })) }), ...(isSized(tool) && sizingOk(o.size) && { size: { cash: o.size.cash, risk: o.size.risk, unit: o.size.unit } }),
    ...(isLine(tool) && EXTENDS.includes(o.extend as Extend) && { extend: o.extend as Extend }), ...(isLine(tool) && typeof o.stats === 'string' && /^p?b?a?$/.test(o.stats) && { stats: o.stats }) };
}
const countOk = (tool: DrawingTool, n: number) => isFree(tool) || isOpen(tool) ? n >= DRAWING_POINTS[tool] && n <= (isFree(tool) ? MAX_STROKE : MAX_VERTICES) : n === DRAWING_POINTS[tool];

export interface DrawingPoint { time: number; value: number }
export interface Drawing {
  id: string;
  tool: DrawingTool;
  /**
   * 做多和做空依次是开仓、目标、止损，后两个点的时间相同。
   * 平行通道和斐波那契通道的第三个点和第一个点时间相同，两点的价差就是通道宽度，这样换周期也不会变。
   * 平顶平底和不相交通道的第三个点只用价格，时间和第二个点相同
   */
  points: DrawingPoint[];
  /** null 表示用默认颜色，会随主题变化 */
  color: string | null;
  /** 1 到 4。线是像素，文字是字号档位 */
  width: number;
  dash: boolean;
  /** 带文字的工具必须有。线条上也可以写一行 */
  text?: string;
  /** 只有图片有，也必须有：存在本机的哪张图 */
  image?: string;
  /** 斐波那契画哪几档 */
  levels?: DrawLevel[];
  /** 做多、做空照多少本金算 */
  size?: Sizing;
  /** 线往哪边延长，按图上的左右 */
  extend?: Extend;
  /** 线旁边写什么：p 涨跌，b 根数和时间，a 角度 */
  stats?: string;
  /** 锁定后不能移动、修改和删除。没锁定时不带这一项 */
  locked?: true;
  /** 单独隐藏。没隐藏时不带这一项 */
  hidden?: true;
  /** 只在哪些周期显示，每个字母是一类。没有就是都显示 */
  frames?: string;
  /** 自己起的名字，只在列表里显示 */
  name?: string;
  /** 属于哪一组，写的是组名 */
  group?: string;
}

/** 图片按内容取名，同一张图只存一份 */
export const isImageId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{32}$/.test(v);
export const MAX_IMAGE = 4 * 1024 * 1024;

export const MAX_DRAWINGS = 500;
export const MAX_TEXT = 500, MAX_DRAWING_NAME = 40, MAX_GROUP_NAME = 20;
const nameOk = (v: unknown, most: number) => v === undefined || typeof v === 'string' && v.trim() !== '' && [...v].length <= most;

export function isDrawing(v: unknown): v is Drawing {
  const d = v as Drawing;
  return typeof d === 'object' && d !== null && typeof d.id === 'string' && /^[\w-]{1,64}$/.test(d.id)
    && Object.hasOwn(DRAWING_POINTS, d.tool) && Array.isArray(d.points) && countOk(d.tool, d.points.length)
    && d.points.every(p => Number.isFinite(p?.time) && Number.isFinite(p?.value))
    && (d.color === null || (typeof d.color === 'string' && /^#[0-9a-f]{6}$/i.test(d.color)))
    && Number.isInteger(d.width) && d.width >= 1 && d.width <= 4 && typeof d.dash === 'boolean' && (d.locked === undefined || d.locked === true) && (d.hidden === undefined || d.hidden === true) && (d.frames === undefined || typeof d.frames === 'string' && /^(?=.)m?h?d?w?M?$/.test(d.frames)) && nameOk(d.name, MAX_DRAWING_NAME) && nameOk(d.group, MAX_GROUP_NAME)
    && (hasText(d.tool) ? typeof d.text === 'string' && d.text.trim() !== '' && d.text.length <= MAX_TEXT : d.text === undefined || hasCaption(d.tool) && typeof d.text === 'string' && d.text.trim() !== '' && d.text.length <= MAX_CAPTION && !d.text.includes('\n'))
    && (['levels', 'size', 'extend', 'stats'] as const).every(k => d[k] === undefined || cleanOptions(d.tool, d)[k] !== undefined) && (d.tool === 'image' ? isImageId(d.image) : d.image === undefined);
}
