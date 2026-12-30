import { parse } from '../chart/indicators.ts';
import { MAX_WARM } from './shell.ts';
import { LAYOUTS, parseGrid, type Grid, type PaneView } from './panes.ts';

/** 顶上的一个标签页，是一整套图。选中的那个，图的内容在换走时才记回来 */
export interface Tab { id: string; /** 打开的是哪个存好的布局 */ layout: string | null; grid: Grid; /** 自己起的名字 */ name?: string }
export interface Tabs { /** 选中的是哪个 */ at: string; all: readonly Tab[] }
export const TABS = 'om.tabs', MAX_TABS = 20;
/** 一开始只有一个。编号是固定的，软件窗口和网页同时第一次打开时才不会各写各的 */
export const FIRST = 'first';
const isId = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{1,60}$/.test(v), blank = () => parse(null);

export const chartsOf = (g: Grid) => LAYOUTS[g.layout].count;

/** old 是以前只有一套图时存的，layout 是那时打开的布局 */
export function parseTabs(raw: string | null, view: PaneView, old: () => Grid, layout: string | null = null): Tabs {
  const all: Tab[] = []; let at: unknown;
  try {
    const v = JSON.parse(raw ?? '{}'); at = v?.at;
    for (const t of Array.isArray(v?.all) ? v.all : []) {
      if (all.length >= MAX_TABS || !isId(t?.id) || all.some(x => x.id === t.id)) continue;
      if (!(Array.isArray(t.grid?.panes) && t.grid.panes.length)) continue;
      all.push({ id: t.id, layout: typeof t.layout === 'string' ? t.layout : null, grid: parseGrid(JSON.stringify(t.grid), view, blank()), ...(typeof t.name === 'string' && t.name.trim() && { name: t.name.trim().slice(0, 20) }) });
    }
  } catch { /* 存的内容坏了就只留现在这一套图 */ }
  if (!all.some(t => t.id === at)) { if (!all.length) all.push({ id: FIRST, layout, grid: old() }); at = all[0]!.id; }
  return { at: at as string, all };
}
/** 固定先后，两个窗口写出来才一个字不差，不会互相改来改去 */
const even = <T extends object>(v: T): T => Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : 1)) as T, texts = new WeakMap<Grid, string>();
/** 只有正在看的那套图常常变，别的写过一次就记着 */
const textOf = (g: Grid) => { let v = texts.get(g); if (v === undefined) texts.set(g, v = JSON.stringify(even({ ...g, panes: g.panes.map(even) }))); return v; };
/** 全部放在一项里。分成几项的话，两个窗口同时改时会对不上 */
export const tabsText = (t: Tabs) => `{"at":${JSON.stringify(t.at)},"all":[${t.all.map(x => `{"id":${JSON.stringify(x.id)},"layout":${JSON.stringify(x.layout)}${x.name ? `,"name":${JSON.stringify(x.name)}` : ''},"grid":${textOf(x.grid)}}`).join()}]}`;

export const put = (t: Tabs, id: string, v: Partial<Tab>): Tabs => ({ ...t, all: t.all.map(x => x.id === id ? { ...x, ...v } : x) });
/** 关掉选中的，就换到右边那个，没有就左边 */
export function drop(t: Tabs, id: string): Tabs {
  const i = t.all.findIndex(x => x.id === id); if (i < 0 || t.all.length < 2) return t; const all = t.all.filter(x => x.id !== id);
  return { all, at: t.at === id ? all[Math.min(i, all.length - 1)]!.id : t.at };
}
/** 放在第几个 */
export function insert(t: Tabs, tab: Tab, i: number): Tabs { if (t.all.length >= MAX_TABS || t.all.some(x => x.id === tab.id)) return t; const all = [...t.all]; all.splice(Math.max(0, i), 0, tab); return { ...t, all }; }
export function move(t: Tabs, id: string, to: number): Tabs {
  const i = t.all.findIndex(x => x.id === id), n = Math.min(t.all.length - 1, Math.max(0, to)); if (i < 0 || i === n) return t;
  const all = [...t.all]; all.splice(n, 0, ...all.splice(i, 1)); return { ...t, all };
}
/** 哪几个没看着的标签页一直开着，切回去不用等。最近看过的先算，放不下的就先收起来 */
export function warmOf(t: Tabs, recent: readonly string[], most = MAX_WARM): string[] {
  const rank = (id: string) => { const i = recent.indexOf(id); return i < 0 ? recent.length : i; }; let left = most;
  return t.all.filter(x => x.id !== t.at).map((x, i) => ({ x, i })).sort((a, b) => rank(a.x.id) - rank(b.x.id) || a.i - b.i).flatMap(({ x }) => { const n = chartsOf(x.grid); if (n > left) return []; left -= n; return [x.id]; });
}
