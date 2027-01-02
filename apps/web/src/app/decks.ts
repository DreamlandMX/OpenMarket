import type { Drawing, Instrument } from '@om/shared';
import { CrossSync, TimeSync } from '../chart/crossSync.ts';
import { DrawingLayer } from '../chart/drawings.ts';
import { cleanKeep, DrawingStore } from '../chart/drawingStore.ts';
import { loadIndicators } from '../chart/indicators.ts';
import { recent as charts } from '../lib/recent.ts';
import { Readout } from '../chart/readout.ts';
import { Replay } from '../chart/replay.ts';
import { Together } from '../chart/together.ts';
import { getCompany, deleteScript, getDrawings, getPage, getScripts, patchDrawings, putScript } from '../lib/api.ts';
import { MAX_CHARTS, parseGrid, type Grid } from '../lib/panes.ts';
import { loadView } from '../lib/view.ts';
import { parseTabs, put as putTab, TABS, tabsText, type Tabs } from '../lib/tabs.ts';
import type { Deck as AnyDeck } from '../lib/deck.ts';
import type { PaneActions } from '../panels/ChartGrid.tsx';
import { TOOLS } from '../panels/tools.ts';
import { Timeline } from '../lib/timeline.ts';
import { readTabText, writeTabText } from '../lib/ownWindow.ts';
import { ScriptEngine, spawnWorker } from '../pine/engine.ts';
import { browserKeeper } from '../pine/keep.ts';
import { ScriptShelf } from '../pine/shelf.ts';

/* 标签页里正在运行的图、脚本、画线和撤销记录。界面在 App.tsx */
/** 新画的线用哪些设置 */
export const DRAWN = 'om.drawn';
export const css = (name: string) => getComputedStyle(document.querySelector('.canvas') ?? document.documentElement).getPropertyValue(name).trim();
// 画线和脚本的数据几格共用，显示和运行每格一份
export const drawings = new DrawingStore({ load: getDrawings, save: patchDrawings }), shelf = new ScriptShelf({ load: getScripts, save: putScript, remove: deleteScript, page: getPage, shares: async s => (await getCompany(s))?.shares }, browserKeeper(), import.meta.url);
export const readDeals = () => shelf.showDeals(localStorage.getItem('om.deals') !== 'off'); readDeals();
/** 自动保存开没开。以前只有一套图时，打开的是哪个布局也在这里 */
export const OPENED = 'om.layout', readOpened = () => { try { const v = JSON.parse(localStorage.getItem(OPENED) ?? '{}'); return { id: typeof v.id === 'string' ? v.id as string : null, auto: v.auto !== false }; } catch { return { id: null, auto: true }; } };
export const PANES = 'om.panes', firstView = loadView();
export type Deck = AnyDeck<PaneActions>;
/** 软件窗口和网页都从这里读 */
export const readTabs = (view = loadView()): Tabs => parseTabs(readTabText(TABS), view, () => parseGrid(localStorage.getItem(PANES), view, loadIndicators()), readOpened().id), gridIn = (t: Tabs) => t.all.find(x => x.id === t.at)!.grid;
export const first = readTabs(firstView), firstGrid = gridIn(first);
// 图还没画出来就先去拿存着的 K 线
for (const p of firstGrid.panes) void charts.prime(p.symbol, p.interval);
/** 正在运行的标签页。选中的那个，加上最近看过、在后面照常更新的几个 */
export const decks = new Map<string, Deck>(); export let market: Instrument[] = []; let started = false;
/** 换上新的品种名单 */
export const setMarket = (all: Instrument[]) => { market = all; for (const p of everyPart()) p.engine.market(all); };
/** 可以开始取脚本了。以后新开的标签页自己取 */
export const startAll = () => { started = true; for (const p of everyPart()) void p.engine.load(); };
/** 品种名单可能同时在取两份，先要的后到时不能盖掉新的 */
export const nameRoll = { asked: 0, shown: 0 }, newest = (n: number) => n > nameRoll.shown && (nameRoll.shown = n, true);
export const deckOf = (id: string, grid: Grid): Deck => {
  const had = decks.get(id); if (had) return had; const group = {};
  const parts = Array.from({ length: MAX_CHARTS }, (_, i) => { const engine = new ScriptEngine(shelf, css, spawnWorker, group), pane = grid.panes[i]; engine.restore(pane ? pane.scripts : {}); return { layer: new DrawingLayer(drawings, css), engine, replay: new Replay(), readout: new Readout() }; });
  parts[0]!.layer.subscribe(() => localStorage.setItem('om.draw', JSON.stringify(drawings.prefs)));
  const made: Deck = { id, parts, together: new Together(parts.map(p => p.replay)), timeline: new Timeline(), cross: new CrossSync(), time: new TimeSync(), close: () => { decks.delete(id); for (const p of parts) { p.replay.exit(); p.engine.quit(); p.layer.quit(); } } };
  decks.set(id, made); if (started) for (const p of parts) { void p.engine.load(); p.engine.market(market); } return made;
};
/** 选中的标签页。下面几个名字都是它的，切换标签页时一起换 */
export let deck = deckOf(first.at, firstGrid), { parts, together, timeline } = deck;
/** 没在看的标签页先不算脚本。换过去时先放着上次的图，马上接着算 */
export const awake = () => { for (const d of decks.values()) for (const p of d.parts) p.engine.away(d !== deck); };
export const useDeck = (d: Deck) => { deck = d; ({ parts, together, timeline } = d); awake(); };
export const everyPart = () => [...decks.values()].flatMap(d => d.parts);
drawings.onCommit = (symbol, before, after) => {
  const added = after.filter(d => !before.some(x => x.id === d.id)), gone = before.filter(d => !after.some(x => x.id === d.id)), edited = added.length || gone.length ? [] : after.filter((d, i) => d !== before[i]), word = (n: number, d: Drawing | undefined) => n === 1 ? TOOLS[d!.tool].name : `${n} 条画线`;
  timeline.push({ text: added.length ? `画 ${word(added.length, added[0])}` : gone.length ? `删除 ${word(gone.length, gone[0])}` : `改 ${word(edited.length, edited[0])}`, key: edited.length ? `draw:${edited.map(d => d.id).join()}` : undefined, back: () => drawings.restore(symbol, after, before), again: () => drawings.restore(symbol, before, after) });
};
/** 脚本的开关在引擎里，存的时候合进来 */
export const withUses = (g: Grid): Grid => ({ ...g, panes: g.panes.map((p, i) => ({ ...p, scripts: parts[i]!.engine.uses() })) });
export const saveTabs = (t: Tabs, g: Grid) => writeTabText(TABS, tabsText(putTab(t, deck.id, { grid: withUses(g) })));
addEventListener('pagehide', () => shelf.flush());

export const readPrefs = () => { try { const p = JSON.parse(localStorage.getItem('om.draw') ?? '{}'); drawings.set({ magnet: p.magnet === true, strong: p.strong === true, snap: p.snap === true, keep: p.keep === true, locked: p.locked === true }); } catch { /* 存的内容坏了就用默认的 */ } }, readOptions = () => { try { drawings.options = cleanKeep(JSON.parse(localStorage.getItem(DRAWN) ?? '{}')); } catch { /* 存的内容坏了就用默认的 */ } };
readPrefs(); readOptions();
drawings.onOptions = all => localStorage.setItem(DRAWN, JSON.stringify(all));
export const syncs = new WeakMap<Deck, { cross: CrossSync; time: TimeSync }>(), syncOf = (d: Deck) => { let v = syncs.get(d); if (!v) syncs.set(d, v = { cross: d.cross, time: d.time }); return v; };
