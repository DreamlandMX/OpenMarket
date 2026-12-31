import { isInterval, type Interval, type SymbolId } from '@om/shared';
import { parseCompared, without, type Compared } from './compared.ts';
import { SCALES, type Scale } from '../chart/axis.ts';
import { framesOf, isSide, type Side, type Stacking } from '../chart/stack.ts';
import { parse, type Added, type IndicatorSettings } from '../chart/indicators.ts';
import { CHART_TYPES, type ChartType } from '../chart/styles.ts';
import type { Uses } from '../pine/engine.ts';

/** 一格从第几列第几行开始，占几列几行 */
export type Area = readonly [col: number, row: number, wide: number, tall: number];
export interface Plan { count: number; name: string; cols: number; rows: number; areas: readonly Area[] }
const plan = (name: string, cols: number, rows: number, areas: Area[] = Array.from({ length: cols * rows }, (_, i): Area => [i % cols, Math.floor(i / cols), 1, 1])): Plan => ({ count: areas.length, name, cols, rows, areas });
export const LAYOUTS = {
  one: plan('一张图', 1, 1), cols: plan('左右两张', 2, 1), rows: plan('上下两张', 1, 2),
  three: plan('左一右二', 2, 2, [[0, 0, 1, 2], [1, 0, 1, 1], [1, 1, 1, 1]]), right3: plan('左二右一', 2, 2, [[0, 0, 1, 1], [0, 1, 1, 1], [1, 0, 1, 2]]), top3: plan('上一下二', 2, 2, [[0, 0, 2, 1], [0, 1, 1, 1], [1, 1, 1, 1]]), low3: plan('上二下一', 2, 2, [[0, 0, 1, 1], [1, 0, 1, 1], [0, 1, 2, 1]]), cols3: plan('三列', 3, 1), rows3: plan('三行', 1, 3),
  four: plan('两列两行', 2, 2), left4: plan('左一右三', 2, 3, [[0, 0, 1, 3], [1, 0, 1, 1], [1, 1, 1, 1], [1, 2, 1, 1]]), top4: plan('上一下三', 3, 2, [[0, 0, 3, 1], [0, 1, 1, 1], [1, 1, 1, 1], [2, 1, 1, 1]]), cols4: plan('四列', 4, 1), rows4: plan('四行', 1, 4),
  five: plan('上二下三', 6, 2, [[0, 0, 3, 1], [3, 0, 3, 1], [0, 1, 2, 1], [2, 1, 2, 1], [4, 1, 2, 1]]), left5: plan('左一右四', 3, 2, [[0, 0, 1, 2], [1, 0, 1, 1], [2, 0, 1, 1], [1, 1, 1, 1], [2, 1, 1, 1]]),
  six: plan('三列两行', 3, 2), tall6: plan('两列三行', 2, 3), seven: plan('上三下四', 12, 2, [[0, 0, 4, 1], [4, 0, 4, 1], [8, 0, 4, 1], [0, 1, 3, 1], [3, 1, 3, 1], [6, 1, 3, 1], [9, 1, 3, 1]]), eight: plan('四列两行', 4, 2), tall8: plan('两列四行', 2, 4),
  nine: plan('三列三行', 3, 3), ten: plan('五列两行', 5, 2), tall10: plan('两列五行', 2, 5), twelve: plan('四列三行', 4, 3), tall12: plan('三列四行', 3, 4), fourteen: plan('七列两行', 7, 2), fifteen: plan('五列三行', 5, 3), sixteen: plan('四列四行', 4, 4), wide16: plan('八列两行', 8, 2),
} as const satisfies Record<string, Plan>;
export type Layout = keyof typeof LAYOUTS;
export const MAX_CHARTS = 16;

/** 一格图自己的设置 */
export interface PaneView { symbol: SymbolId; interval: Interval; type: ChartType; scale: Scale; /** 价格轴上下翻转 */ flip: boolean; /** 价格轴只按 K 线留地方 */ only: boolean; /** 锁定的价格和时间比例 */ lock: number | null }
export interface Pane extends PaneView { items: Added[]; folded: boolean; compare: Compared[]; /** 开着的脚本。null 是升级前只有一格时的，开关存在后台 */ scripts: Uses | null; /** 图上的指标全部先不显示 */ veil?: true; /** 指标和脚本只在哪些周期显示，没列的都显示 */ frames?: Readonly<Record<string, string>>; /** 格子的次序、收起和并进 K 线图的 */ stack?: Stacking; /** 用的是哪个存好的指标布局，改了一起变 */ set?: string }
export interface Sync { cross: boolean; symbol: boolean; interval: boolean; /** 跳到某一天时几张图一起跳 */ date: boolean; /** 左右移动和缩放 */ time: boolean; /** 一起回放 */ replay: boolean; /** 用同一套指标和脚本 */ items: boolean }
/** 换成格子少的布局时，多出来的格子留着，换回来还在 */
export interface Grid { layout: Layout; active: number; panes: Pane[]; sync: Sync; /** 左边和上边占几成 */ x: number; y: number; /** 三列（行）以上时每列（行）占几成，没调过就平分 */ xs?: number[]; ys?: number[] }

const KEYS = ['symbol', 'interval', 'type', 'scale', 'flip', 'only', 'lock'] as const satisfies (keyof PaneView)[];
export const paneOf = (v: PaneView): PaneView => ({ symbol: v.symbol, interval: v.interval, type: v.type, scale: v.scale, flip: v.flip, only: v.only, lock: v.lock });
/** 把改动分成“这一格的”和“整个软件的” */
export function split<T extends object>(v: T): [pane: Partial<PaneView>, rest: Partial<T>] {
  const pane: Record<string, unknown> = {}, rest: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) ((KEYS as readonly string[]).includes(k) ? pane : rest)[k] = x;
  return [pane, rest as Partial<T>];
}
export const share = (n: number) => Math.min(0.8, Math.max(0.2, n));
const LEAST = 0.06;
const isTracks = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every(x => typeof x === 'number' && x >= LEAST - 1e-9 && x <= 1) && Math.abs(v.reduce((a, b) => a + b, 0) - 1) < 1e-6;
/** 每列（行）占几成 */
export function tracks(g: Grid, key: 'x' | 'y'): number[] {
  const { cols, rows } = LAYOUTS[g.layout], n = key === 'x' ? cols : rows, own = key === 'x' ? g.xs : g.ys; if (n === 2) return [g[key], 1 - g[key]];
  return isTracks(own, n) ? own : Array<number>(n).fill(1 / n);
}
/** 把第 i 条分界线拖到 to（0 到 1），两边各留一点 */
export function resize(g: Grid, key: 'x' | 'y', i: number, to: number): Partial<Grid> {
  const w = tracks(g, key); if (w.length === 2) return { [key]: share(to) };
  const before = w.slice(0, i - 1).reduce((a, b) => a + b, 0), both = w[i - 1]! + w[i]!, left = Math.min(both - LEAST, Math.max(LEAST, to - before));
  return { [`${key}s`]: w.map((x, n) => n === i - 1 ? left : n === i ? both - left : x) };
}
export interface Split { key: 'x' | 'y'; /** 第几条分界线，从 1 起 */ i: number; from: number; to: number }
/** 哪些地方能拖。分界线被一张大图盖住的那一段不算 */
export function splits(layout: Layout): Split[] {
  const { cols, rows, areas } = LAYOUTS[layout] as Plan, out: Split[] = [];
  for (const key of ['x', 'y'] as const) { const a = +(key === 'y') as 0 | 1, b = (1 - a) as 0 | 1, n = key === 'x' ? cols : rows, m = key === 'x' ? rows : cols;
    for (let i = 1; i < n; i++) for (let k = 0; k < m; k++) {
      // 六等分的格子里，有些分界线两边是同一张图
      if (areas.some(x => x[b] <= k && k < x[b] + x[(b + 2) as 2 | 3] && x[a] < i && i < x[a] + x[(a + 2) as 2 | 3])) continue;
      const last = out.at(-1); if (last?.key === key && last.i === i && last.to === k) last.to = k + 1; else out.push({ key, i, from: k, to: k + 1 });
    } }
  return out;
}

/** 换了品种、周期或坐标，原来锁的比例就没有意义了 */
const unlock = (was: Pane, now: Pane): Pane => now.lock === was.lock && now.lock !== null && (now.symbol !== was.symbol || now.interval !== was.interval || now.scale !== was.scale || now.type !== was.type) ? { ...now, lock: null } : now;
/** 改一格。同步开着时，品种和周期几格一起变 */
export function change(g: Grid, at: number, v: Partial<Pane>): Grid {
  const all: Partial<PaneView> = { ...(g.sync.symbol && v.symbol !== undefined && { symbol: v.symbol }), ...(g.sync.interval && v.interval !== undefined && { interval: v.interval }) };
  return { ...g, panes: g.panes.map((p, i) => i === at ? unlock(p, { ...p, ...v, ...(v.items && v.items.length > p.items.length && { veil: undefined }) } as Pane) : i < LAYOUTS[g.layout].count && Object.entries(all).some(([k, x]) => p[k as keyof PaneView] !== x) ? unlock(p, { ...p, ...all }) : p).map(p => { const compare = without(p.compare, p.symbol); return compare === p.compare ? p : { ...p, compare }; }) };
}
/** 换布局。新的格子照着选中的那格来，只带成交量，不带脚本 */
export function arrange(g: Grid, layout: Layout): Grid {
  const { count } = LAYOUTS[layout], from = g.panes[g.active]!, panes = [...g.panes];
  while (panes.length < count) panes.push({ ...paneOf(from), items: parse(null).items, folded: false, compare: [], scripts: {}, ...(g.sync.items && from.set && { set: from.set }) });
  const { xs: _, ys: __, ...rest } = g, next: Grid = { ...rest, layout, panes, active: Math.min(g.active, count - 1) };
  // 选中的那格要被收起来时，把它换到前面
  if (g.active >= count) { [panes[next.active], panes[g.active]] = [panes[g.active]!, panes[next.active]!]; }
  return align(next);
}
/** 刚打开同步时，马上和选中的那格对齐 */
export function align(g: Grid): Grid { const p = g.panes[g.active]!, next = change(g, g.active, { symbol: p.symbol, interval: p.interval }); return g.sync.items ? putSet(next, p.set) : next; }
const withSet = ({ set: _, ...p }: Pane, set: string | undefined): Pane => ({ ...p, ...(set && { set }) });
/** 选中的那张用上一个指标布局，没有 id 是不再跟着变。几张图的指标一起变时，看得见的都换；every 是全部都换 */
export const putSet = (g: Grid, set: string | undefined, every = false): Grid => ({ ...g, panes: g.panes.map((p, n) => p.set !== set && (every || n === g.active || g.sync.items && n < LAYOUTS[g.layout].count) ? withSet(p, set) : p) });

export const isRatio = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
const isUses = (v: unknown): v is Uses => !!v && typeof v === 'object' && !Array.isArray(v) && Object.values(v).every(x => typeof x === 'boolean');
const pairs = (v: unknown): Record<string, string> => Object.fromEntries(Object.entries(v && typeof v === 'object' && !Array.isArray(v) ? v : {}).filter(e => typeof e[1] === 'string').slice(0, 40));
const texts = (v: unknown): string[] => Array.isArray(v) ? v.filter(x => typeof x === 'string').slice(0, 40) : [];
function extras(p: any): Pick<Pane, 'frames' | 'stack'> {
  const frames = Object.fromEntries(Object.entries(p?.frames && typeof p.frames === 'object' ? p.frames : {}).flatMap(([id, v]) => { const f = framesOf(v); return f ? [[id, f]] : []; })), order = texts(p?.stack?.order), shut = texts(p?.stack?.shut), merged = texts(p?.stack?.merged), apart = texts(p?.stack?.apart), into = pairs(p?.stack?.into), layers = texts(p?.stack?.layers), tables = texts(p?.stack?.tables), axes = Object.fromEntries(Object.entries(pairs(p?.stack?.axes)).filter((e): e is [string, Side] => isSide(e[1]))), sided = Object.keys(axes).length > 0, joined = Object.keys(into).length > 0;
  return { ...(Object.keys(frames).length && { frames }), ...((order.length || shut.length || merged.length || apart.length || layers.length || tables.length || sided || joined) && { stack: { order, shut, ...(merged.length && { merged }), ...(apart.length && { apart }), ...(joined && { into }), ...(layers.length && { layers }), ...(sided && { axes }), ...(tables.length && { tables }) } }) };
}
/** 没存过时，原来的单图设置就是第一格 */
export function parseGrid(raw: string | null, view: PaneView, old: IndicatorSettings): Grid {
  const first: Grid = { layout: 'one', active: 0, panes: [{ ...paneOf(view), items: old.items, folded: old.folded, compare: [], scripts: null }], sync: { cross: true, symbol: false, interval: false, date: false, time: false, replay: true, items: false }, x: 0.5, y: 0.5 };
  try {
    const v = JSON.parse(raw ?? 'null'); if (!Array.isArray(v?.panes) || !v.panes.length) return first;
    const panes = v.panes.slice(0, MAX_CHARTS).map((p: any): Pane => {
      const { items, folded } = parse(JSON.stringify({ items: p?.items, folded: p?.folded }));
      const symbol = typeof p?.symbol === 'string' ? p.symbol : view.symbol;
      return { symbol, interval: isInterval(p?.interval) ? p.interval : view.interval, type: Object.hasOwn(CHART_TYPES, p?.type) ? p.type : view.type, scale: Object.hasOwn(SCALES, p?.scale) ? p.scale : 'normal', flip: p?.flip === true, only: p?.only === true, lock: isRatio(p?.lock) ? p.lock : null, items, folded, compare: parseCompared(p?.compare, symbol), ...(p?.veil === true && { veil: true as const }), scripts: isUses(p?.scripts) ? p.scripts : p?.scripts === null ? null : {}, ...extras(p), ...(typeof p?.set === 'string' && p.set && { set: p.set }) };
    });
    const layout: Layout = Object.hasOwn(LAYOUTS, v.layout) && LAYOUTS[v.layout as Layout].count <= panes.length ? v.layout : 'one', size = (n: unknown) => typeof n === 'number' && Number.isFinite(n) ? share(n) : 0.5;
    return { layout, panes, active: Number.isInteger(v.active) && v.active >= 0 && v.active < LAYOUTS[layout].count ? v.active : 0, sync: { cross: v.sync?.cross !== false, symbol: v.sync?.symbol === true, interval: v.sync?.interval === true, date: v.sync?.date === true, time: v.sync?.time === true, replay: v.sync?.replay !== false, items: v.sync?.items === true }, x: size(v.x), y: size(v.y), ...(isTracks(v.xs, LAYOUTS[layout].cols) && { xs: v.xs }), ...(isTracks(v.ys, LAYOUTS[layout].rows) && { ys: v.ys }) };
  } catch { return first; }
}
