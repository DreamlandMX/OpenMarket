import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { type Drawing, type Script, allSymbols, isScanInterval, canAlert, INTERVALS, sortIntervals, isPair, keepFlags, keepNotes, freeName, MAX_LIST_ITEMS, MAX_LISTS, indicatorOf, isSpread, isUsStock, providersOf, madeInstrument, pairOf, swapped, type Alert, type FeedStatus, type Flags, type Instrument, type Legs, type Notes, type SymbolId, type Template, type WatchList } from '@om/shared';
import { CrossSync, Syncs, TimeSync } from './chart/crossSync.ts';
import type { Chart } from 'klinecharts';
import { DrawingLayer } from './chart/drawings.ts';
import { cleanKeep, DrawingStore } from './chart/drawingStore.ts';
import { create, crowded, everyOf, familyOf, followPine, isSub, loadIndicators, MAIN, MAX_ADDED, nameOf, paneOf as slotOf, pineOf, putBack, refuse, saveIndicators, type Added, type IndicatorSettings } from './chart/indicators.ts';
import type { ChartLook, Skin, Switch } from './chart/look.ts';
import { resetView, type Scale } from './chart/axis.ts';
import { keyText, loadKeys, pressedAction, type KeyId } from './lib/keys.ts';
import { shownRows, stepSymbol } from './lib/watchStep.ts';
import { ahead } from './lib/ahead.ts';
import { recent as charts } from './lib/recent.ts';
import { later, warmUp } from './lib/later.tsx';
import { roomOf as barRoom } from './chart/styles.ts';
import { Readout } from './chart/readout.ts';
import { lackOf, missingOf, needsKey, Reach, reachOf } from './lib/reach.ts';
import { Unreached } from './panels/Unreached.tsx';
import { RecoveredBar } from './panels/Recovered.tsx';
import { Replay } from './chart/replay.ts';
import { Together } from './chart/together.ts';
import type { RangeRequest, SeekRequest } from './chart/range.ts';
import { copyPicture, fileName, savePicture, snapshot } from './chart/snapshot.ts';
import { takeBackupFile, getCompany, deleteAlert, deleteScript, deleteTemplate, deleteWatchlist, getDrawings, getFlags, getInstruments, getPage, getRatio, getScripts, getTemplates, getWatchlists, putAlert, patchDrawings, putFlags, putScript, putTemplate, putWatchlist, getNotes, putNotes, restoreBackup } from './lib/api.ts';
import { act } from './lib/update.ts';
import { UpdatePop } from './panels/Updates.tsx';
import { isStale } from './lib/fresh.ts';
import { keepSettings, pullSettings, putSettings } from './lib/pageSettings.ts';
import { useElsewhere } from './lib/elsewhere.ts';
import { settleTogether, type Held, type Member } from './lib/together.ts';
import { comeBack, LIST_ORDER, orderLists, readOrder } from './lib/listOrder.ts';
import { classNamed, classOf, drawnLook, groupFor, needOf, putInto } from './lib/watch.ts';
import { feed, useFeedState } from './lib/feed.ts';
import { LANG_KEY } from '../../../packages/shared/src/words.ts';
import { noBook, KIND_LABEL, codeOf, fixed, PROVIDER_LABEL, sourceOf } from './lib/labels.ts';
import { lineInk, MAX_COMPARED, MAX_LINES, ownerOf, returnCompared, roomOf, setLines, toggleCompared, type Compared } from './lib/compared.ts';
import { CompareEditor } from './panels/CompareEditor.tsx';
import { align, arrange, change as changePane, LAYOUTS, MAX_CHARTS, paneOf, parseGrid, putSet, split, type Grid, type Layout, type Pane } from './lib/panes.ts';
import { DEFAULT, loadView, type View } from './lib/view.ts';
import { hasTabs, tabRow } from './lib/shell.ts';
import { drop as dropTab, insert, MAX_TABS, move as moveTab, parseTabs, put as putTab, chartsOf, TABS, tabsText, warmOf, type Tab, type Tabs } from './lib/tabs.ts';
import type { Deck as AnyDeck } from './lib/deck.ts';
import { TabBar, type TabTools } from './panels/TabBar.tsx';
import { moved, useAlerts, inputOf } from './lib/alerts.ts';
import { AlertDialog, AlertPanel, AlertPopups } from './panels/Alerts.tsx';
import { isStrategy } from './pine/backtest.ts';
import { BookPanel } from './panels/Book.tsx';
import { savedZone, setDates, setExchange, setZone, useZone } from './lib/dates.ts';
import { BottomBar } from './panels/BottomBar.tsx';
import { ChartGrid, PaneChart, type PaneActions } from './panels/ChartGrid.tsx';
import { Linked, QuickTemplates, Shelf, TemplateList, TemplateMenu, type QuickActions } from './panels/TemplateMenu.tsx';
import { countOf, indicatorBody, lookBody, lookOf, markText, takeIndicators } from './lib/templates.ts';
import { aboutLayout, freshLayout, layoutBody, recentLayouts, sameLayout, takeLayout } from './lib/layouts.ts';
import { commandList, type Doing } from './lib/commandList.ts';
import type { ScreenAsk } from './lib/screen.ts';
import { MoreTools } from './panels/MoreTools.tsx';
import { titleOf, starKey, type LibraryItem } from './pine/library.ts';
import { dockTables, tucked } from './chart/stack.ts';
import { paneId } from './pine/layer.ts';
import { ScriptTables } from './panels/ScriptTables.tsx';
import { ObjectPanel } from './panels/Objects.tsx';
import { DrawBar, History } from './panels/DrawBar.tsx';
import { TOOLS } from './panels/tools.ts';
import { Timeline } from './lib/timeline.ts';
import { describe, putSight, scriptMoves, sight, type Sight } from './lib/sight.ts';
import { FavoriteBar } from './panels/FavoriteBar.tsx';
import { IntervalJump } from './panels/IntervalJump.tsx';
import { Details } from './panels/Details.tsx';
import { GoTo } from './panels/GoTo.tsx';
import { IndicatorDialog, IndicatorEditor } from './panels/Indicators.tsx';
import { UndoBar } from './ui/UndoBar.tsx';
import { isOwn, openOwn, readTabText, writeTabText } from './lib/ownWindow.ts';
import { SIZE, useSizeNow } from './lib/uiSize.ts';
import { BrowserTip } from './ui/BrowserTip.tsx';
import { app, openInBrowser } from './lib/desktop.ts';
import { MainMenu } from './panels/MainMenu.tsx';
import { ArtEditor, PineInputs } from './panels/PineInputs.tsx';
import { linesOf } from './pine/looks.ts';
import { Search } from './panels/Search.tsx';
import { NoKey } from './panels/Unreached.tsx';
import { LayoutList, LayoutName, LayoutsMenu, type LayoutAsk } from './panels/LayoutsMenu.tsx';
import { TopBar, type Shot } from './panels/TopBar.tsx';
import { makeLink, openLink, readLink } from './lib/link.ts';
import { NoteDialog, Watchlist } from './panels/Watchlist.tsx';
import type { RowActs } from './panels/WatchMenu.tsx';
import { foreignList, listText, parseList, saveFile } from './lib/listFile.ts';
import type { ImportDone } from './panels/ImportList.tsx';
import { Icon } from './ui/Icon.tsx';
import { SideEdge } from './ui/SideEdge.tsx';
import { Stack } from './ui/Stack.tsx';
import { Count } from './ui/Tabs.tsx';
import { ScriptEngine, spawnWorker, type Uses } from './pine/engine.ts';
import { browserKeeper } from './pine/keep.ts';
import { ScriptShelf } from './pine/shelf.ts';

/** 什么都没存过，是第一次用。要在存任何设置之前看 */
/** 第一次打开。欢迎窗里换了语言会重开页面，回来还要接着看到它 */
useSizeNow();
const NEW = localStorage.getItem('om.welcomed') === null && (sessionStorage.getItem('om.first') === '1' || ['om.tabs', 'om.view', 'om.grid'].every(k => localStorage.getItem(k) === null));
// 这些面板一开始用不到，图先出来，它们在后面再加载
const BacktestPanel = later(() => import('./panels/Backtest.tsx').then(m => m.BacktestPanel));
const CalendarPanel = later(() => import('./panels/Calendar.tsx').then(m => m.CalendarPanel));
const MeDialog = later(() => import('./panels/Me.tsx').then(m => m.MeDialog));
const Commands = later(() => import('./panels/Commands.tsx').then(m => m.Commands));
const Screener = later(() => import('./panels/Screener.tsx').then(m => m.Screener));
const Shortcuts = later(() => import('./panels/Shortcuts.tsx').then(m => m.Shortcuts));
const DataTable = later(() => import('./panels/DataTable.tsx').then(m => m.DataTable));
const ChartSettings = later(() => import('./panels/ChartSettings.tsx').then(m => m.ChartSettings));
const Markup = later(() => import('./panels/Markup.tsx').then(m => m.Markup));
const Lists = later(() => import('./panels/Lists.tsx').then(m => m.Lists));
const WatchPage = later(() => import('./panels/WatchPage.tsx').then(m => m.WatchPage));
const Today = later(() => import('./panels/Today.tsx').then(m => m.Today));
const Welcome = later(() => import('./panels/Welcome.tsx').then(m => m.Welcome));
const Yields = later(() => import('./panels/Yields.tsx').then(m => m.Yields));
const Options = later(() => import('./panels/Options.tsx').then(m => m.Options));
const PineEditor = later(() => import('./panels/PineEditor.tsx').then(m => m.PineEditor));

/** 新画的线用哪些设置 */
const DRAWN = 'om.drawn';
const css = (name: string) => getComputedStyle(document.querySelector('.canvas') ?? document.documentElement).getPropertyValue(name).trim();
// 画线和脚本的数据几格共用，显示和运行每格一份
const drawings = new DrawingStore({ load: getDrawings, save: patchDrawings }), shelf = new ScriptShelf({ load: getScripts, save: putScript, remove: deleteScript, page: getPage, shares: async s => (await getCompany(s))?.shares }, browserKeeper(), import.meta.url);
const readDeals = () => shelf.showDeals(localStorage.getItem('om.deals') !== 'off'); readDeals();
/** 自动保存开没开。以前只有一套图时，打开的是哪个布局也在这里 */
const OPENED = 'om.layout', readOpened = () => { try { const v = JSON.parse(localStorage.getItem(OPENED) ?? '{}'); return { id: typeof v.id === 'string' ? v.id as string : null, auto: v.auto !== false }; } catch { return { id: null, auto: true }; } };
const PANES = 'om.panes', firstView = loadView();
type Deck = AnyDeck<PaneActions>;
/** 软件窗口和网页都从这里读 */
const readTabs = (view = loadView()): Tabs => parseTabs(readTabText(TABS), view, () => parseGrid(localStorage.getItem(PANES), view, loadIndicators()), readOpened().id), gridIn = (t: Tabs) => t.all.find(x => x.id === t.at)!.grid;
const first = readTabs(firstView), firstGrid = gridIn(first);
// 图还没画出来就先去拿存着的 K 线
for (const p of firstGrid.panes) void charts.prime(p.symbol, p.interval);
/** 正在运行的标签页。选中的那个，加上最近看过、在后面照常更新的几个 */
const decks = new Map<string, Deck>(); let market: Instrument[] = [], started = false;
/** 品种名单可能同时在取两份，先要的后到时不能盖掉新的 */
const nameRoll = { asked: 0, shown: 0 }, newest = (n: number) => n > nameRoll.shown && (nameRoll.shown = n, true);
const deckOf = (id: string, grid: Grid): Deck => {
  const had = decks.get(id); if (had) return had; const group = {};
  const parts = Array.from({ length: MAX_CHARTS }, (_, i) => { const engine = new ScriptEngine(shelf, css, spawnWorker, group), pane = grid.panes[i]; engine.restore(pane ? pane.scripts : {}); return { layer: new DrawingLayer(drawings, css), engine, replay: new Replay(), readout: new Readout() }; });
  parts[0]!.layer.subscribe(() => localStorage.setItem('om.draw', JSON.stringify(drawings.prefs)));
  const made: Deck = { id, parts, together: new Together(parts.map(p => p.replay)), timeline: new Timeline(), cross: new CrossSync(), time: new TimeSync(), close: () => { decks.delete(id); for (const p of parts) { p.replay.exit(); p.engine.quit(); p.layer.quit(); } } };
  decks.set(id, made); if (started) for (const p of parts) { void p.engine.load(); p.engine.market(market); } return made;
};
/** 选中的标签页。下面几个名字都是它的，切换标签页时一起换 */
let deck = deckOf(first.at, firstGrid), { parts, together, timeline } = deck;
/** 没在看的标签页先不算脚本。换过去时先放着上次的图，马上接着算 */
const awake = () => { for (const d of decks.values()) for (const p of d.parts) p.engine.away(d !== deck); };
const useDeck = (d: Deck) => { deck = d; ({ parts, together, timeline } = d); awake(); };
const everyPart = () => [...decks.values()].flatMap(d => d.parts);
/** 按住不放时接着做的 */
const MOVES = new Set<KeyId>(['left', 'right', 'farLeft', 'farRight', 'zoomIn', 'zoomOut']);
drawings.onCommit = (symbol, before, after) => {
  const added = after.filter(d => !before.some(x => x.id === d.id)), gone = before.filter(d => !after.some(x => x.id === d.id)), edited = added.length || gone.length ? [] : after.filter((d, i) => d !== before[i]), word = (n: number, d: Drawing | undefined) => n === 1 ? TOOLS[d!.tool].name : `${n} 条画线`;
  timeline.push({ text: added.length ? `画 ${word(added.length, added[0])}` : gone.length ? `删除 ${word(gone.length, gone[0])}` : `改 ${word(edited.length, edited[0])}`, key: edited.length ? `draw:${edited.map(d => d.id).join()}` : undefined, back: () => drawings.restore(symbol, after, before), again: () => drawings.restore(symbol, before, after) });
};
/** 脚本的开关在引擎里，存的时候合进来 */
const withUses = (g: Grid): Grid => ({ ...g, panes: g.panes.map((p, i) => ({ ...p, scripts: parts[i]!.engine.uses() })) });
const saveTabs = (t: Tabs, g: Grid) => writeTabText(TABS, tabsText(putTab(t, deck.id, { grid: withUses(g) })));
addEventListener('pagehide', () => shelf.flush());

const readPrefs = () => { try { const p = JSON.parse(localStorage.getItem('om.draw') ?? '{}'); drawings.set({ magnet: p.magnet === true, strong: p.strong === true, snap: p.snap === true, keep: p.keep === true, locked: p.locked === true }); } catch { /* 存的内容坏了就用默认的 */ } }, readOptions = () => { try { drawings.options = cleanKeep(JSON.parse(localStorage.getItem(DRAWN) ?? '{}')); } catch { /* 存的内容坏了就用默认的 */ } };
readPrefs(); readOptions();
drawings.onOptions = all => localStorage.setItem(DRAWN, JSON.stringify(all));

const RECENTS = 'om.layouts', readRecents = () => { try { const v = JSON.parse(localStorage.getItem(RECENTS) ?? '[]'); return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []; } catch { return []; } };
const TEST = 'om.testing', TABLE = 'om.table', DOCK = 'om.docked', SCREEN = 'om.screening';
/** 只在面板打开时读的 */
const REOPEN = new Set(['om.closed', 'om.sideheights', 'om.alertsort', 'om.ring', 'om.booktab', 'om.booksteps', 'om.tapemin', 'om.depthrange', 'om.tableheight', 'om.tablehidden', 'om.screens', 'om.scripttables']);
/** 价差不能算涨跌幅，所以对比和这几种坐标都不能用 */
const NO_PERCENT = '价差可能是零或负数，不能算涨跌幅，所以不能对比品种，也只能用普通坐标。';

const NOTHING = () => {}, syncs = new WeakMap<Deck, { cross: CrossSync; time: TimeSync }>(), syncOf = (d: Deck) => { let v = syncs.get(d); if (!v) syncs.set(d, v = { cross: d.cross, time: d.time }); return v; };

export function App() {
  useZone();
  const [settings, setSettings] = useState(firstView), [grid, setGrid] = useState(firstGrid), latest = useRef(grid); latest.current = grid;
  /** 全部标签页。选中的那个，图的内容看 grid */
  const [tabs, setTabs] = useState(first), tabsNow = useRef(tabs); tabsNow.current = tabs; const tabList = useMemo(() => tabs.all.map(t => t.id === tabs.at ? { ...t, grid } : t), [tabs, grid]);
  useEffect(() => saveTabs(tabs, grid), [tabs, grid]);
  /** 顶栏、画图栏、指标和侧边面板都作用在选中的这一格 */
  const { active: at } = grid, pane = grid.panes[at]!, { layer, engine, replay: own } = parts[at]!, mine = useSyncExternalStore(own.subscribe, own.state), /** 跟着别的图放时，按钮和快捷键管的是带头的那张 */ replay = mine.following ? together.driver(at) : own, playing = useSyncExternalStore(replay.subscribe, replay.state);
  const view = useMemo<View>(() => ({ ...settings, ...paneOf(pane) }), [settings, pane]);
  const set = useCallback((v: Partial<View>) => { const [own, rest] = split(v); if (Object.keys(rest).length) setSettings(o => ({ ...o, ...rest })); if (own.symbol || own.interval) { const p = latest.current.panes[latest.current.active]!; void charts.prime(own.symbol ?? p.symbol, own.interval ?? p.interval); } if (Object.keys(own).length) setGrid(g => changePane(g, g.active, own)); }, []);
  const activate = useCallback((n: number) => {
    const from = latest.current.active; if (n === from) return;
    // 选好工具再点别的格子，就在那一格画
    const tool = parts[from]!.layer.leave(); if (tool) parts[n]!.layer.pick(tool);
    setGrid(g => ({ ...g, active: n }));
  }, []);
  const [instruments, setInstruments] = useState<Instrument[]>([]), [allLists, setLists] = useState<WatchList[]>([]), held = useRef(allLists), [listOrder, setListOrder] = useState(() => readOrder(localStorage.getItem(LIST_ORDER))), lists = useMemo(() => orderLists(allLists, listOrder), [allLists, listOrder]), [flags, setFlags] = useState<Flags>({}), [notes, setNotes] = useState<Notes>({});
  // 设置窗口开着时先看草稿，点确定才存
  const [meOpen, setMeOpen] = useState(false), [setup, setSetup] = useState<boolean | 'update' | 'sync' | 'net' | 'keys' | 'away' | 'backup' | 'disk' | 'flow' | 'alerts' | 'axis' | 'legend' | 'help' | 'canvas'>(false), [draft, setDraft] = useState<ChartLook | null>(null), look = draft ?? view.look, skin = useMemo((): Skin => ({ theme: view.theme, updown: view.updown, look, cursor: view.cursor }), [view.theme, view.updown, look, view.cursor]), lookNow = useRef(look); lookNow.current = look;
  const [range, setRange] = useState<RangeRequest & { pane: number } | null>(null), [search, setSearch] = useState<string | null>(null), /** 正在直接打周期 */ [typing, setTyping] = useState<string | null>(null), [comparing, setComparing] = useState(false), /** 正在给哪个品种写备注 */ [memo, setMemo] = useState<SymbolId | null>(null), [error, setError] = useState(''), [price, setPrice] = useState<{ id: SymbolId; value: number }>(), prices = useRef(new Map<SymbolId, number>());
  const [favorites, setFavorites] = useState(() => loadIndicators().favorites), indicators = useMemo<IndicatorSettings>(() => ({ items: pane.items, folded: pane.folded, favorites }), [pane.items, pane.folded, favorites]), liked = useRef(favorites), [listing, setListing] = useState(false), /** 正在给哪个指标上面加指标 */ [onto, setOnto] = useState<string | null>(null), [editing, setEditing] = useState<string | null>(null), /** 正在改哪个对比品种，line 是它的哪个指标 */ [matching, setMatching] = useState<{ id: SymbolId; line?: string; /** 从图上直接打开的，关掉就完了，不回到对比设置 */ only?: true } | null>(null);
  const scripts = useSyncExternalStore(engine.subscribe, engine.state), [tuning, setTuning] = useState<string | null>(null), /** 正在改脚本画的哪一个图形 */ [arting, setArting] = useState<{ id: string; mark: string } | null>(null);
  /** undefined 是编辑器关着，null 是新脚本 */
  const [coding, setCoding] = useState<string | null | undefined>(undefined), lastCode = useRef<string | null>(null);
  if (coding !== undefined) lastCode.current = coding;
  // 打开时接着上次的脚本，第一次打开就看列表里的第一个
  const openCode = (id?: string) => setCoding(id ?? scripts.scripts.find(s => s.id === lastCode.current)?.id ?? scripts.scripts[0]?.id ?? null);
  const script = useMemo(() => ({ inputs: setTuning, code: (id: string) => setCoding(id), art: (id: string, mark: string) => setArting({ id, mark }) }), []);
  /** 正在看哪个策略的回测。编辑器和回测面板占同一个位置，编辑器在上面 */
  const [testing, setTesting] = useState<string | null>(() => localStorage.getItem(TEST)), [seek, setSeek] = useState<SeekRequest & { pane: number; /** 几张图一起跳 */ all?: boolean } | null>(null), [going, setGoing] = useState(false);
  const strategies = scripts.scripts.filter(s => s.on && isStrategy(s.source)), tested = strategies.find(s => s.id === testing), [tabling, setTabling] = useState(() => localStorage.getItem(TABLE) === 'on'), [screening, setScreening] = useState(() => localStorage.getItem(SCREEN) === 'on'), showTable = tabling && coding === undefined, showScreen = screening && coding === undefined && !tabling, showTest = !!tested && coding === undefined && !tabling && !screening;
  /** 表格移到下方面板的脚本 */
  const docked = scripts.scripts.filter(s => s.on && pane.stack?.tables?.includes(paneId(s.id))), [docking, setDocking] = useState(() => localStorage.getItem(DOCK) !== 'off'), showDock = docking && docked.length > 0 && coding === undefined && !tabling && !screening && !showTest;
  useEffect(() => localStorage.setItem(DOCK, docking ? 'on' : 'off'), [docking]);
  const openDock = () => { setCoding(undefined); setTesting(null); setTabling(false); setScreening(false); setDocking(true); };
  useEffect(() => localStorage.setItem(TABLE, tabling ? 'on' : 'off'), [tabling]); useEffect(() => localStorage.setItem(SCREEN, screening ? 'on' : 'off'), [screening]);
  // 下方一次只开一个。关掉表格后不会又冒出回测
  const openTable = () => { setCoding(undefined); setTesting(null); setScreening(false); setTabling(true); }, openScreen = () => { setCoding(undefined); setTesting(null); setTabling(false); setScreening(true); };
  useEffect(() => { if (testing) localStorage.setItem(TEST, testing); else localStorage.removeItem(TEST); }, [testing]);
  /** 用一份脚本去筛正在看的自选表 */
  const [screenAsk, setScreenAsk] = useState<ScreenAsk>(), screenBy = (script: Script) => { setListing(false); setScreenAsk({ script, every: isScanInterval(view.interval) ? view.interval : '1d' }); openScreen(); };
  const openTest = (id: string) => { setCoding(undefined); setTabling(false); setScreening(false); setTesting(id); };
  const feedState = useFeedState();
  /** null 是新建 */
  const alerts = useAlerts(feedState.connected), [alerting, setAlerting] = useState<Alert | null | undefined>(undefined), [alertAt, setAlertAt] = useState<number>(), /** 给图上哪个指标建提醒 */ [alertOn, setAlertOn] = useState<string>(), /** 给哪个对比品种建，不写就是主图的 */ [alertOf, setAlertOf] = useState<SymbolId>(), /** 直接盯哪张自选表 */ [alertList, setAlertList] = useState<string>();
  // 过几秒自己消失的提示
  const [notice, setNotice] = useState(''); useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(''), 8000); return () => clearTimeout(t); }, [notice]);
  const newAlert = (price?: number, on?: string, of?: SymbolId, list?: string) => { setAlertList(list); setAlertAt(price); setAlertOn(on); setAlertOf(of); setAlerting(null); };
  const failed = (what: string) => (e: Error) => { setNotice(`${what}：${e.message}`); throw e; };
  const marks = useMemo(() => ({ add: newAlert, edit: setAlerting, move: (a: Alert, value: number, low?: boolean) => putAlert(moved(a, value, low)).catch(failed('提醒价格没有改成')), remove: (a: Alert) => void deleteAlert(a.id).then(() => droppedAlert.current(a), e => setNotice(`提醒没有删掉：${e.message}`)), say: setNotice, setup: (page?: 'axis' | 'legend') => setSetup(page ?? true), table: openTable, side: () => setSettings(o => ({ ...o, look: { ...o.look, axisLeft: !o.look.axisLeft } })), flip: (k: Switch) => setSettings(o => ({ ...o, look: { ...o.look, [k]: !o.look[k] } })), tree: () => set({ side: 'objects' }), clear: () => clearAll.current() }), []), /** 删错了能放回来 */ droppedAlert = useRef((_a: Alert) => {}), clearAll = useRef((_lines?: boolean) => {});
  // 比值和价差不在品种列表里。用到的先按两边拼出来，小数位等后台回答
  const [ratios, setRatios] = useState<ReadonlyMap<SymbolId, Instrument>>(new Map()), asked = useRef(new Set<SymbolId>());
  const learn = useCallback(async (ids: Iterable<SymbolId>) => {
    const got = await Promise.all([...new Set(ids)].filter(id => isPair(id) && !asked.current.has(id)).map(id => { asked.current.add(id); return getRatio(id).catch(() => { asked.current.delete(id); return null; }); }));
    const ok = got.filter(i => i !== null); if (ok.length) setRatios(old => new Map([...old, ...ok.map(i => [i.id, i] as const)]));
  }, []);
  const used = [...new Set([...tabList.flatMap(t => t.grid.panes.flatMap(p => [p.symbol, ...p.compare.map(c => c.id)])), ...allSymbols(lists), ...alerts.alerts.map(a => a.symbol), ...alerts.events.map(e => e.symbol)])].filter(isPair).sort().join(' ');
  useEffect(() => { if (instruments.length && used) void learn(used.split(' ')); }, [instruments, used, learn]);
  const byId = useMemo(() => {
    const all = new Map(instruments.map(i => [i.id, i])); if (!used) return all;
    for (const id of used.split(' ')) { const p = pairOf(id), legs = p?.legs.map(x => all.get(x)); if (p && legs!.every(i => i !== undefined)) all.set(id, ratios.get(id) ?? all.get(id) ?? madeInstrument(id, p.op, legs as Legs<Instrument>)); }
    return all;
  }, [instruments, ratios, used]);
  /** 哪几家的品种名单拿到了。没拿到的那家的图不换成别的，免得看错 */
  const reach = useMemo(() => instruments.length ? reachOf(instruments) : null, [instruments]), showOf = (id: SymbolId) => byId.get(id) ?? (reach && lackOf(id, reach) ? undefined : byId.get(DEFAULT.symbol) ?? instruments[0]);
  const active = showOf(view.symbol);
  const american = !!active && isUsStock(active); useEffect(() => setExchange(american), [american]);

  const [info, setInfo] = useState(''); useEffect(() => { if (!info) return; const t = setTimeout(() => setInfo(''), 5000); return () => clearTimeout(t); }, [info]);
  const [markup, setMarkup] = useState<{ picture: Blob; name: string } | null>(null);
  const shareLink = () => { navigator.clipboard.writeText(makeLink(latest.current, 'https://dreamlandmx.github.io/OpenMarket/')).then(() => { setNotice(''); setInfo('链接已复制，别人在电脑和手机上都能打开'); }, e => setNotice(`链接没有复制成功：${(e as Error).message}`)); };
  const copyLink = () => { navigator.clipboard.writeText(makeLink(latest.current, `${location.origin}${location.pathname}`)).then(() => { setNotice(''); setInfo('链接已复制。只能在这台电脑上打开'); }, e => setNotice(`链接没有复制成功：${(e as Error).message}`)); };
  // 从链接打开。换之前的图留着，可以撤销
  useEffect(() => {
    const open = () => {
      if (!location.hash.startsWith('#view=')) return; const link = readLink(location.hash, firstView); history.replaceState(null, '', location.pathname + location.search); if (!link) { setNotice('这个链接不完整，打不开'); return; }
      const old = latest.current; setGrid(g => openLink(g, link)); setUndo({ text: '已打开链接里的图', back: () => setGrid(old), mark: timeline.pushes });
    };
    open(); addEventListener('hashchange', open); return () => removeEventListener('hashchange', open);
  }, []);
  const shoot = (how: Shot, all: boolean) => {
    const shown = grid.panes.slice(0, LAYOUTS[grid.layout].count), names = (all ? shown : [pane]).map(p => byId.get(p.symbol)?.code ?? active?.code ?? ''), target = document.querySelector(all ? '.deck:not(.away) .charts' : `.deck:not(.away) .charts > .pane:nth-of-type(${at + 1})`); if (!target) return;
    const made = snapshot(target), name = fileName(names, pane.interval, Date.now()); setNotice(''); setInfo('正在截图');
    if (how === 'pen') { made.then(picture => { setInfo(''); setMarkup({ picture, name }); }, e => { setInfo(''); setNotice(`截图没有成功：${(e as Error).message}`); }); return; }
    keepPicture(how, made, name);
  };
  const keepPicture = (how: 'copy' | 'save', made: Promise<Blob>, name: string) => {
    (how === 'copy' ? copyPicture(made) : savePicture(made, name)).then(() => setInfo(how === 'copy' ? '图片已复制，可以直接粘贴' : '图片已保存到浏览器的下载文件夹'), e => { setInfo(''); setNotice(`截图没有成功：${(e as Error).message}`); });
  };
  const [templates, setTemplates] = useState<Template[] | null>(null), [undo, setUndo] = useState<{ text: string; back: () => void; /** 出提示时撤销记录里有几步。之后只多了这一步时，退的就是它 */ mark?: number } | null>(null), undoing = useRef({ now: undo, n: 0 }), sets = useRef(templates), /** 在这里改了、还没送到后台的指标布局 */ unsent = useRef(new Map<string, Template>()); sets.current = templates;
  /** 后台给的可能还是旧的，以这里刚改的为准 */
  const takeTemplates = (all: Template[]) => setTemplates(all.map(t => unsent.current.get(t.id) ?? t));
  // 连着删两个同名的，也要重新计时
  if (undoing.current.now !== undo) undoing.current = { now: undo, n: undoing.current.n + 1 }; /** 提示里说的就是撤销记录的最后一步 */
  const latestStep = () => { const u = undoing.current.now; return u?.mark !== undefined && timeline.pushes === u.mark + 1; }, takeBack = () => { const u = undoing.current.now; if (!u) return; if (latestStep() && timeline.state().undo) return travel(true); setUndo(null); u.back(); };
  /** 撤销和重做：和上一次看到的样子比，变了就记一步。撤销引起的变化不再记 */
  const seen = useRef<{ was: Sight | null; goal: Sight | null; until: number; timer: number }>({ was: null, goal: null, until: 0, timer: 0 });
  const track = useCallback(() => {
    const s = seen.current; if (s.timer) return;
    s.timer = window.setTimeout(() => {
      s.timer = 0; if (!parts.every(p => p.engine.state().ready)) { s.was = null; return; }
      const now = sight(latest.current, n => parts[n]!.engine.state().scripts.filter(x => x.on)), was = s.was; s.was = now;
      if (Date.now() < s.until) { if (s.goal && !describe(s.goal, now)) { s.goal = null; s.until = 0; } return; }
      const did = was && describe(was, now); if (did) timeline.push({ ...did, back: () => go(now, was), again: () => go(was, now) });
    }, 0);
  }, []);
  /** 接下来的变化不算用户做的 */
  const hush = (goal: Sight | null = null) => { Object.assign(seen.current, { goal, until: Date.now() + 1500 }); track(); };
  const go = (from: Sight, to: Sight) => {
    hush(to); const find = (n: number, id: string) => parts[n]!.engine.state().scripts.find(x => x.id === id), moves = scriptMoves(from, to); let no = '';
    for (const { id, inputs, looks } of moves.tuned) { const s = find(0, id); if (s) { const { looks: _, ...rest } = s; parts[0]!.engine.put({ ...rest, inputs, ...(looks && { looks }) }); } }
    for (const { pane, id, on, hidden } of moves.uses) { const s = find(pane, id); if (s) no ||= parts[pane]!.engine.put({ ...s, on, hidden }); else if (on) no ||= '这个脚本已经整个删掉了，不能放回图上'; }
    setGrid(g => putSight(g, from, to, id => !!find(0, id))); if (no) setNotice(no);
  };
  droppedAlert.current = a => {
    const name = byId.get(a.symbol)?.code ?? codeOf(a.symbol), bad = (e: Error) => setNotice(`提醒没有放回来：${e.message}`), back = () => { putAlert(inputOf(a)).catch(bad); };
    setUndo({ text: `已删除 ${name} 的提醒`, back, mark: timeline.pushes }); timeline.push({ text: `删除 ${name} 的提醒`, back, again: () => { deleteAlert(a.id).catch(e => setNotice(`提醒没有删掉：${e.message}`)); } });
  };
  const travel = (back: boolean) => {
    // 刚关掉标签页、还没做别的，退的就是它
    const u = undoing.current.now; if (back && u && u.back === reopenRef.current) { setNotice(''); setInfo('已重新打开标签页'); u.back(); return; }
    const last = latestStep(), did = back ? timeline.undo() : timeline.redo(), word = back ? '撤销' : '重做'; if (last && back) setUndo(null);
    setNotice(''); setInfo(did ? `已${word}：${did}` : `没有可以${word}的了`);
  };
  // 后台存好了才显示，失败时原来的还在
  const wordOf = (t: Template) => t.kind === 'layout' ? '布局' : t.kind === 'drawstyle' ? '样式' : t.kind === 'indicators' ? '指标布局' : '模板';
  const saveTemplate = (t: Template, quiet = false) => { const from = deck.id; unsent.current.delete(t.id); putTemplate(t).then(() => { setTemplates(all => all?.some(x => x.id === t.id) ? all.map(x => x.id === t.id ? t : x) : [...all ?? [], t]); setNotice(''); if (!quiet) setInfo(`${wordOf(t)}“${t.name}”已保存`);
    // 存了图的内容，以后改的就是这一个。只改名不算
    if (t.kind === 'layout' && !templates?.some(x => x.id === t.id && x.body === t.body)) { const { at } = tabsNow.current; if (from === at) setOpenedId(t.id); else setTabs(all => putTab(all, from, { layout: t.id })); }
  }, e => setNotice(`${wordOf(t)}没有保存：${e.message}`)); };
  const dropTemplate = (t: Template) => {
    const bad = (e: Error) => setNotice(`${wordOf(t)}没有删掉：${e.message}`), drop = () => { unsent.current.delete(t.id); return deleteTemplate(t.id).then(() => { setTemplates(all => all?.filter(x => x.id !== t.id) ?? all); setNotice(''); }); };
    // 名字这期间被别的用了，就加个序号
    const back = () => { const now = sets.current ?? []; if (now.some(x => x.id === t.id)) return; const again = { ...t, name: freeName(t.name, now.filter(x => x.kind === t.kind).map(x => x.name)) }; putTemplate(again).then(() => { setTemplates(all => [...all ?? [], again]); setNotice(''); }, e => setNotice(`${wordOf(t)}没有放回来：${e.message}`)); };
    drop().then(() => { setUndo({ text: `已删除${wordOf(t)}“${t.name}”`, back, mark: timeline.pushes }); timeline.push({ text: `删除${wordOf(t)}“${t.name}”`, back, again: () => { drop().catch(bad); } }); }, bad);
  };
  const shelfOf = { all: templates ?? [], off: !templates, save: (t: Template) => { const fresh = t.kind === 'indicators' && !templates?.some(x => x.id === t.id); saveTemplate(t); if (fresh) setGrid(g => putSet(g, t.id)); }, drop: dropTemplate };
  /** 现在用的是哪个指标布局。删掉了的不算 */
  const marksOf = (id: string | undefined) => id === undefined ? undefined : templates?.find(t => t.id === id && t.kind === 'indicators');
  /** 图的指标、脚本和格子，撤销时原样放回去 */
  const marksNow = () => { const g = latest.current; return g.panes.map((p, n) => ({ items: p.items, stack: p.stack, set: p.set, uses: parts[n]!.engine.uses() })); };
  const putMarks = (n: number, v: { items: Added[]; stack?: Pane['stack'] | undefined; uses: Uses | null }) => { if (v.uses) parts[n]!.engine.adopt(v.uses); setGrid(g => ({ ...g, panes: g.panes.map((p, i) => { if (i !== n) return p; const { stack: _, ...rest } = p; return { ...rest, items: v.items, ...(v.stack && { stack: v.stack }) }; }) })); };
  const undoMarks = (was: ReturnType<typeof marksNow>, sync = latest.current.sync.items) => () => { setGrid(g => ({ ...g, sync: { ...g.sync, items: sync }, panes: g.panes.map((p, n) => { const o = was[n]; if (!o) return p; const { set: _, ...rest } = p; return { ...rest, ...(o.set && { set: o.set }) }; }) })); was.forEach((o, n) => putMarks(n, o)); };
  /** 选中的这张图用上一个指标布局，之后改了一起变 */
  const applyIndicators = (t: Template) => {
    const { gone } = takeIndicators(t.body, scripts.scripts), was = marksNow(); byHand.current = true; setGrid(g => putSet(g, t.id));
    setUndo({ text: `指标已换成“${t.name}”${gone.length ? `，已经删掉的脚本跳过了：${gone.join('、')}` : ''}`, back: undoMarks(was), mark: timeline.pushes });
  };
  const stopMarks = () => { const was = marksNow(); setGrid(g => putSet(g, undefined)); setUndo({ text: '这张图的指标不再跟着变', back: undoMarks(was), mark: timeline.pushes }); };
  /** 所有标签页都用上。没看着的标签页，切过去时再换 */
  const spreadMarks = (t: Template) => {
    const was = marksNow(), old = tabsNow.current.all, here = deck.id; byHand.current = true; setGrid(g => putSet(g, t.id, true)); setTabs(all => ({ ...all, all: all.all.map(x => x.id === here ? x : { ...x, grid: putSet(x.grid, t.id, true) }) }));
    setUndo({ text: `所有标签页都用上了“${t.name}”`, back: () => {
      const g = (x: Tab): Grid => { const o = old.find(y => y.id === x.id)?.grid; return o ? { ...x.grid, panes: x.grid.panes.map((p, n) => { const v = o.panes[n]; if (!v) return p; const { set: _, stack: __, ...rest } = p; return { ...rest, items: v.items, scripts: v.scripts, ...(v.stack && { stack: v.stack }), ...(v.set && { set: v.set }) }; }) } : x.grid; };
      // 已经开着的标签页，脚本在引擎里，关掉再打开才换得回来
      for (const d of [...decks.values()]) if (d.id !== here && d !== deck) d.close(); setWarmed(n => n + 1);
      if (deck.id === here) { setTabs(all => ({ ...all, all: all.all.map(x => x.id === here ? x : { ...x, grid: g(x) }) })); undoMarks(was)(); }
      else { const at = deck.id; setTabs(all => ({ ...all, all: all.all.map(x => x.id === at ? x : { ...x, grid: x.id === here ? { ...x.grid, panes: x.grid.panes.map((p, n) => { const o = was[n]; if (!o) return p; const { set: _, stack: __, ...rest } = p; return { ...rest, items: o.items, scripts: o.uses, ...(o.stack && { stack: o.stack }), ...(o.set && { set: o.set }) }; }) } : g(x) }) })); const o = old.find(x => x.id === at)?.grid; if (o) undoMarks(o.panes.map(p => ({ items: p.items, stack: p.stack, set: p.set, uses: p.scripts })))(); }
    } });
  };
  /** 只把一套布局里选中那张图的指标搬过来，品种和周期不变 */
  const marksFrom = (t: Template) => {
    const got = takeLayout(t.body, scripts.scripts, view), from = got?.grid.panes[got.grid.active]; if (!from) return setNotice('这个布局的内容不完整，打不开'); const was = marksNow(), n = latest.current.active;
    const live = marksOf(from.set); byHand.current = true; setGrid(g => putSet(g, live?.id)); /* 它跟着一个指标布局时，用现在存着的那份 */ if (!live) putMarks(n, { items: from.items, stack: from.stack, uses: from.scripts ?? {} });
    setUndo({ text: `用上了“${t.name}”的指标${got.gone.length ? `，已经删掉的脚本跳过了：${got.gone.join('、')}` : ''}`, back: undoMarks(was), mark: timeline.pushes });
  };
  /** 用同一套指标的图：看谁改了，存好，再让别的图跟上 */
  const heldMarks = useRef(new Map<string, Held>()), deckMarks = useRef(new Map<string, string>()), fromAway = useRef(false), /** 是点出来的，要能撤销；自己跟着变的不算一步 */ byHand = useRef(false), [again, setAgain] = useState(0), sendTimer = useRef(0);
  const forgetMarks = () => { for (const k of [...heldMarks.current.keys()]) if (k.startsWith(`${deck.id}/`)) heldMarks.current.delete(k); deckMarks.current.delete(deck.id); };
  const sendSets = () => { clearTimeout(sendTimer.current); for (const [id, t] of unsent.current) putTemplate(t).then(() => { if (unsent.current.get(id) === t) unsent.current.delete(id); }, e => setNotice(`指标布局没有保存：${e.message}`)); };
  const sendNow = useRef(sendSets); sendNow.current = sendSets; useEffect(() => { const f = () => sendNow.current(); addEventListener('pagehide', f); return () => removeEventListener('pagehide', f); }, []);
  const engines = useSyncExternalStore(useCallback((f: () => void) => { const off = parts.map(p => p.engine.subscribe(f)); return () => off.forEach(x => x()); }, [deck.id]), () => parts.map(p => Object.entries(p.engine.uses() ?? {}).join()).join('|') + parts.every(p => p.engine.state().ready));
  useEffect(() => {
    const g = latest.current, away = fromAway.current; fromAway.current = false; if (!g.sync.items) deckMarks.current.delete(deck.id); if (!templates || !parts.every(p => p.engine.state().ready)) return;
    const own = shelf.scripts, bodyAt = (n: number) => { const p = g.panes[n]!; return indicatorBody(p.items, parts[n]!.engine.uses() ?? {}, own, tucked(p.stack, p.items)); }, count = LAYOUTS[g.layout].count;
    const shown = [g.active, ...Array.from({ length: count }, (_, n) => n).filter(n => n !== g.active)], truths = new Map<string, string>(), groupOf = (n: number) => { const t = marksOf(g.panes[n]!.set); if (t) { const k = `set:${t.id}`; if (!truths.has(k)) truths.set(k, markText(t.body)); return k; } return g.sync.items && count > 1 ? `deck:${deck.id}` : ''; };
    const kept = deckMarks.current.get(deck.id); if (kept !== undefined) truths.set(`deck:${deck.id}`, markText(JSON.parse(kept)));
    const members = shown.flatMap((n): (Member & { n: number })[] => { const group = groupOf(n); return group ? [{ n, key: `${deck.id}/${n}`, group, text: markText(bodyAt(n)) }] : []; }); 
    // 不跟着变的忘掉，以后再用上时重新对，不拿那时的旧样子当成改动
    for (const n of shown) if (!groupOf(n)) heldMarks.current.delete(`${deck.id}/${n}`); if (!members.length) return;
    const { push, take, later } = settleTogether(members, truths, heldMarks.current, Date.now(), away), bodies = new Map<string, Template['body']>();
    for (const [group, key] of push) {
      const body = bodyAt(members.find(m => m.key === key)!.n); bodies.set(group, body); if (group.startsWith('deck:')) { deckMarks.current.set(deck.id, JSON.stringify(body)); continue; }
      const t = marksOf(group.slice(4))!, next = { ...t, body }; unsent.current.set(t.id, next); setTemplates(all => all?.map(x => x.id === t.id ? next : x) ?? all); clearTimeout(sendTimer.current); sendTimer.current = window.setTimeout(() => sendNow.current(), 400);
    }
    if (take.length && !push.size && !byHand.current) { Object.assign(seen.current, { goal: null, until: Date.now() + 300 }); track(); } byHand.current = false;
    for (const key of take) {
      const { n, group } = members.find(m => m.key === key)!, body = bodies.get(group) ?? (group.startsWith('deck:') ? JSON.parse(deckMarks.current.get(deck.id)!) as Template['body'] : marksOf(group.slice(4))!.body), { items, uses, stack } = takeIndicators(body, own, true);
      heldMarks.current.set(key, { group, own: markText(indicatorBody(items, uses, own, tucked(stack, items))), truth: markText(body), wait: Date.now() + 1500 }); putMarks(n, { items, uses, stack });
    }
    if (later || take.length) { const t = window.setTimeout(() => setAgain(x => x + 1), 1600); return () => clearTimeout(t); } return;
  }, [grid, templates, engines, again, deck.id]);
  const quick: QuickActions = {
    now: kind => kind === 'look' ? lookBody(view.look) : scripts.ready ? indicatorBody(pane.items, engine.uses() ?? {}, scripts.scripts, tucked(pane.stack, pane.items)) : null,
    use: t => { if (t.kind === 'indicators') return applyIndicators(t); const old = view.look; set({ look: lookOf(t.body) }); setUndo({ text: `外观已换成“${t.name}”`, back: () => set({ look: old }), mark: timeline.pushes }); },
    keep: kind => { const body = quick.now(kind); if (body) saveTemplate({ id: crypto.randomUUID(), kind, name: freeName(kind === 'look' ? '新外观模板' : '新指标布局', (templates ?? []).filter(t => t.kind === kind).map(t => t.name)), body }); },
  };
  /** 正开着哪个存好的布局 */
  const [auto, setAuto] = useState(() => readOpened().auto), openedId = tabs.all.find(t => t.id === tabs.at)!.layout, opened = useMemo(() => ({ id: openedId, auto }), [openedId, auto]), setOpenedId = (id: string | null) => setTabs(t => putTab(t, t.at, { layout: id })), layoutNow = () => layoutBody(latest.current, n => parts[n]!.engine.uses(), scripts.scripts), saved = templates?.find(t => t.kind === 'layout' && t.id === opened.id);
  useEffect(() => localStorage.setItem(OPENED, JSON.stringify(opened)), [opened]);
  /** 最近打开过的布局，新的在前 */
  const [recents, setRecents] = useState(readRecents), [asking, setAsking] = useState<LayoutAsk | null>(null), layouts = useMemo(() => templates?.filter(t => t.kind === 'layout') ?? [], [templates]), aboutOf = (t: Template) => aboutLayout(t.body, id => byId.get(id)?.code);
  useEffect(() => { const { id } = opened; if (id) setRecents(all => all[0] === id ? all : [id, ...all.filter(x => x !== id)].slice(0, 50)); }, [opened.id]); useEffect(() => localStorage.setItem(RECENTS, JSON.stringify(recents)), [recents]);
  const dirty = () => !!saved && scripts.ready && !sameLayout(saved.body, layoutNow(), view), keepLayout = () => { if (saved && opened.auto && dirty()) saveTemplate({ ...saved, body: layoutNow() }, true); };
  // 停手两秒再存，拖来拖去时不会一直存
  const keeping = useRef(keepLayout), touched = useRef(() => {}), touchTimer = useRef(0); keeping.current = keepLayout; touched.current = () => { clearTimeout(touchTimer.current); touchTimer.current = window.setTimeout(() => keeping.current(), 2000); };
  useEffect(() => touched.current(), [templates, opened, scripts.ready]);
  const saveLayout = () => { if (!scripts.ready || !templates) return setInfo('正在读取，请稍等'); if (saved) saveTemplate({ ...saved, body: layoutNow() }); else setAsking('save'); };
  const applyLayout = (t: Template) => {
    const had = tabWith(t.id); if (had) return goTab(had.id);
    const got = takeLayout(t.body, scripts.scripts, view); if (!got) return setNotice('这个布局的内容不完整，打不开'); keepLayout();
    const old = { grid: latest.current, uses: parts.map(p => p.engine.uses()), id: opened.id }, put = (g: Grid, uses: (Uses | null)[], id: string | null) => {
      // 换了布局就从头记。退回上一个布局的内容会被自动保存进这一个里
      timeline.clear(); hush();
      for (const p of parts) { if (p.replay.active) p.replay.exit(); p.layer.leave(); p.engine.restore({}); }
      parts.forEach((p, i) => p.engine.restore(uses[i] ?? {})); forgetMarks(); setGrid(g); setOpenedId(id);
    };
    void learn(got.grid.panes.flatMap(p => [p.symbol, ...p.compare.map(c => c.id)])).then(() => { put(got.grid, got.grid.panes.map(p => p.scripts), t.id); setUndo({ text: `已打开布局“${t.name}”${got.gone.length ? `，已经删掉的脚本跳过了：${got.gone.join('、')}` : ''}`, back: () => put(old.grid, old.uses, old.id) }); });
  };
  /** 切到 next 里选中的那个标签页。图还开着就直接露出来，收起来的重新打开 */
  const recent = useRef<string[]>([]), [, setWarmed] = useState(0), keepOnly = (next: Tabs) => { for (const d of [...decks.values()]) if (!next.all.some(t => t.id === d.id)) d.close(); tabsNow.current = next; setTabs(next); };
  const enter = (next: Tabs, g: Grid) => {
    clearTimeout(touchTimer.current); recent.current = [deck.id, ...recent.current.filter(id => id !== deck.id && id !== next.at)];
    for (const p of parts) { p.layer.leave(); const { on, picking } = p.replay.state(); if (picking && !on) p.replay.cancel(); else p.replay.pause(); }
    useDeck(deckOf(next.at, g)); forgetMarks(); latest.current = g; keepOnly(next); setGrid(g);
    // 从新的这套图开始比，不把换标签页算成改动
    const s = seen.current; clearTimeout(s.timer); Object.assign(s, { timer: 0, goal: null, until: 0, was: parts.every(p => p.engine.state().ready) ? sight(g, n => parts[n]!.engine.state().scripts.filter(x => x.on)) : null });
    setUndo(null); setBig(false); setRange(null); setSeek(null); setEditing(null); setMatching(null); setOnto(null); setTuning(null); setArting(null);
  };
  /** 离开前把现在这套图记在它的标签页里 */
  const stash = () => { keepLayout(); return putTab(tabsNow.current, deck.id, { grid: withUses(latest.current) }); };
  const goTab = (id: string) => { const t = tabsNow.current.all.find(t => t.id === id); if (t && id !== deck.id) enter({ ...stash(), at: id }, t.grid); };
  /** 开在现在这个的右边 */
  const openTab = (grid: Grid, layout: string | null) => {
    if (tabsNow.current.all.length >= MAX_TABS) { setNotice(`最多开 ${MAX_TABS} 个标签页，先关掉几个`); return false; }
    const was = stash(), id = crypto.randomUUID(); enter({ ...insert(was, { id, layout, grid }, was.all.findIndex(t => t.id === was.at) + 1), at: id }, grid); return true;
  };
  const blankTab = () => { const g = takeLayout(freshLayout(paneOf(pane)), [], view)?.grid; if (g) openTab(g, null); };
  /** 新开一张图：品种、周期和指标照着现在这张，对比的品种不带 */
  const newTab = () => { const g = takeLayout(freshLayout(paneOf(pane)), [], view)?.grid; if (!g) return; const { items, folded, type, stack, frames, set: marks } = pane; openTab({ ...g, panes: [{ ...g.panes[0]!, items, folded, type, scripts: engine.uses() ?? {}, ...(stack && { stack }), ...(frames && { frames }), ...(marks && { set: marks }) }] }, null); };
  const copyTab = (id?: string) => { const other = id && id !== deck.id ? tabsNow.current.all.find(t => t.id === id)?.grid : undefined, from = other ?? withUses(latest.current); openTab({ ...from, panes: from.panes.map(p => ({ ...p, lock: null })) }, null); };
  /** 关掉的几个标签页，最后关的在最后。mark 是关掉那一刻撤销记录里有几步 */
  const shut = useRef<{ t: Tab; i: number; deck: string; mark: number }[]>([]), [shutCount, setShutCount] = useState(0), reopen = () => { const x = shut.current.pop(); setShutCount(shut.current.length); if (!x || tabsNow.current.all.length >= MAX_TABS || tabsNow.current.all.some(t => t.id === x.t.id)) return; setUndo(null); backTo.current(x.t, x.i); };
  const renameTab = (id: string, name: string) => setTabs(all => ({ ...all, all: all.all.map(t => { if (t.id !== id) return t; const { name: _, ...rest } = t; return name ? { ...rest, name } : rest; }) }));
  /** 这个布局已经在哪个标签页里开着 */
  const tabWith = (id: string) => tabsNow.current.all.find(t => t.id !== deck.id && t.layout === id);
  const layoutTab = (t: Template) => {
    const had = tabWith(t.id); if (had) return goTab(had.id); const got = takeLayout(t.body, scripts.scripts, view); if (!got) return setNotice('这个布局的内容不完整，打不开');
    void learn(got.grid.panes.flatMap(p => [p.symbol, ...p.compare.map(c => c.id)])).then(() => { if (openTab(got.grid, t.id) && got.gone.length) setInfo(`已经删掉的脚本跳过了：${got.gone.join('、')}`); });
  };
  const closeTab = (id: string) => {
    const was = id === deck.id ? stash() : tabsNow.current, i = was.all.findIndex(t => t.id === id), t = was.all[i]; if (!t || was.all.length < 2) return; const next = dropTab(was, id), to = next.all.find(x => x.id === next.at)!;
    if (id === deck.id) enter(next, to.grid); else keepOnly(next); const p = t.grid.panes[t.grid.active]!, name = t.name ?? templates?.find(x => x.id === t.layout)?.name ?? byId.get(p.symbol)?.code ?? codeOf(p.symbol);
    shut.current = [...shut.current.slice(-9), { t, i, deck: next.at, mark: -1 }]; setShutCount(shut.current.length);
    setUndo({ text: `已关闭标签页“${name}”`, back: reopen });
  };
  const reopenRef = useRef(reopen); reopenRef.current = undoing.current.now && shut.current.length ? undoing.current.now.back : reopen;
  const backTo = useRef((_t: Tab, _i: number) => {}); backTo.current = (t, i) => enter({ ...insert(stash(), t, i), at: t.id }, t.grid);
  const stepTab = (by: number) => () => { const { all } = tabsNow.current, i = all.findIndex(t => t.id === deck.id); goTab(all[(i + by + all.length) % all.length]!.id); }, tabKeys = useRef(goTab); tabKeys.current = goTab;
  /** 最近看过的几个标签页在后面照常更新。打开软件后也先把它们备好，一次一个 */
  const warm = warmOf({ ...tabs, all: tabList }, recent.current), warmText = warm.join();
  useEffect(() => {
    if (!instruments.length) return; const extra = [...decks.values()].filter(d => d !== deck && !warm.includes(d.id)); if (extra.length) { for (const d of extra) d.close(); setWarmed(n => n + 1); }
    let t = 0; const next = () => { const id = warm.find(id => !decks.has(id)), tab = tabsNow.current.all.find(x => x.id === id); if (!tab) return; deckOf(tab.id, tab.grid); awake(); setWarmed(n => n + 1); t = window.setTimeout(next, 800); }; t = window.setTimeout(next, 1500); return () => clearTimeout(t);
  }, [warmText, deck.id, instruments.length > 0]);
  const renameLayout = (x: Template, name: string) => { if (x.name === name) return; const t = { ...x, name }; clearTimeout(touchTimer.current); setTemplates(all => all?.map(y => y.id === t.id ? t : y) ?? all); saveTemplate(t); touched.current(); };
  const nameLayout = (what: Exclude<LayoutAsk, 'open'>, name: string) => {
    if (what === 'name') return saved && renameLayout(saved, name);
    const id = crypto.randomUUID(); if (what !== 'fresh') return saveTemplate({ id, kind: 'layout', name, body: layoutNow() });
    const t: Template = { id, kind: 'layout', name, body: freshLayout(paneOf(pane)) }; keepLayout(); putTemplate(t).then(() => { setTemplates(all => [...all ?? [], t]); setNotice(''); applyLayout(t); }, e => setNotice(`布局没有新建：${e.message}`));
  };
  /** 几张图时把选中的那张放大。不存，刷新后是原来的布局 */
  const [big, setBig] = useState(false), many = LAYOUTS[grid.layout].count > 1, solo = many && big, turnSolo = useCallback(() => setBig(on => !on), []);
  const changeLayout = (layout: Layout) => {
    setBig(false); setUndo(null); layer.leave(); const to = LAYOUTS[layout].count - 1;
    // 选中的那格换到前面时，脚本的开关跟着换
    if (at > to) { const a = parts[to]!.engine, b = engine, uses = a.uses(); a.restore(b.uses()); b.restore(uses); }
    forgetMarks(); byHand.current = true;
    setGrid(g => arrange(g, layout));
  }, changeSync = (sync: Partial<Grid['sync']>) => {
    const was = marksNow(), old = latest.current.sync.items; if (sync.items !== undefined) { forgetMarks(); byHand.current = true; } setGrid(g => align({ ...g, sync: { ...g.sync, ...sync } }));
    if (sync.items && many) setUndo({ text: '几张图用同一套指标了', back: undoMarks(was, old), mark: timeline.pushes });
  };
  /** 每张图放一个自选表里的品种，从选中的那个开始。品种就不能再一起变了 */
  const fillPanes = () => {
    const rows = (shownRows.ids ?? list).filter(id => !id.startsWith('#') && byId.has(id)), from = Math.max(0, rows.indexOf(pane.symbol)), count = LAYOUTS[grid.layout].count; if (rows.length < 2) return setNotice('自选表里的品种不够，先加几个');
    const next = [...rows.slice(from), ...rows.slice(0, from)].slice(0, count), old = latest.current; setGrid(g => ({ ...g, sync: { ...g.sync, symbol: false }, panes: g.panes.map((p, n) => next[n] ? { ...p, symbol: next[n]!, lock: null } : p) })); setUndo({ text: `已用自选表的 ${next.length} 个品种填满`, back: () => setGrid(g => ({ ...g, sync: { ...g.sync, symbol: old.sync.symbol }, panes: g.panes.map((p, n) => ({ ...p, symbol: old.panes[n]?.symbol ?? p.symbol })) })), mark: timeline.pushes });
  };
  const veil = (on: boolean) => setGrid(g => changePane(g, at, { veil: on ? true : undefined } as Partial<Pane>));
  const [finding, setFinding] = useState(false), [board, setBoard] = useState<'yields' | 'options' | 'today' | null>(null), [greeting, setGreeting] = useState(NEW), [keyList, setKeyList] = useState(false), /** 自选表放大成整页 */ [wide, setWide] = useState(false), /** 管理自选表的窗口 */ [managing, setManaging] = useState(false), saveNow = useRef(saveLayout), goBackOne = useRef(travel); saveNow.current = saveLayout; goBackOne.current = travel;
  clearAll.current = (lines = false) => {
    const mark = timeline.pushes; if (lines) { const had = layer.state().free > 0, drew = layer.state().items, old = { items: pane.items, uses: engine.uses() }, put = (items: Added[], uses: Uses | null) => { setGrid(g => changePane(g, at, { items })); engine.restore(uses); }; if (had) layer.clear(); put([], {}); setUndo({ text: '画线、指标和脚本都已从图上删除', back: () => { put(old.items, old.uses); if (had) layer.putBack(drew); }, mark }); return; }
    const old = { items: pane.items, uses: engine.uses() }, put = (items: Added[], uses: Uses | null) => { setGrid(g => changePane(g, at, { items })); engine.restore(uses); }; if (!old.items.length && !Object.keys(old.uses ?? {}).length) { setInfo('图上没有指标'); return; } put([], {}); setUndo({ text: '全部指标已从图上去掉', back: () => put(old.items, old.uses), mark }); };
  useEffect(() => setDates(look), [look]);
  const root = document.documentElement;
  // 在渲染时就写上，图表读取颜色时主题已经生效
  root.dataset.theme = view.theme; root.dataset.updown = view.updown;
  useEffect(() => localStorage.setItem('om.view', JSON.stringify(view)), [view]);

  useEffect(() => saveIndicators(indicators), [indicators]);
  const change = useCallback((f: (items: Added[]) => Added[]) => setGrid(g => changePane(g, g.active, { items: f(g.panes[g.active]!.items) })), []);
  liked.current = favorites; const star = (code: string) => setFavorites(all => all.includes(code) ? all.filter(c => c !== code) : [...all, code]);
  /** 每个标签页一份，没看着的那些改的是它自己的图 */
  const gridOf = (d: Deck) => d === deck ? latest.current : tabsNow.current.all.find(t => t.id === d.id)?.grid ?? latest.current, edit = (d: Deck, f: (g: Grid) => Grid) => { if (d === deck) setGrid(f); else setTabs(t => { const x = t.all.find(x => x.id === d.id); return x ? putTab(t, d.id, { grid: f(x.grid) }) : t; }); };
  const actionsOf = (d: Deck) => d.actions ??= Array.from({ length: MAX_CHARTS }, (_, n): PaneActions => {
    const own = (f: (p: Pane) => Partial<Pane>) => edit(d, g => changePane(g, n, f(g.panes[n]!)));
    const likeOf = (code: string) => { const s = code.startsWith('pine:') && d.parts[n]!.engine.state().scripts.find(x => `pine:${x.id}` === code); return s ? starKey(s) : code; };
    const here = () => gridOf(d).panes[n]!, pick = () => edit(d, g => ({ ...g, active: n })), theirs = (id: string) => ownerOf(here().compare, id), others = (p: Pane) => d.parts[n]!.engine.panes() + roomOf(p.compare);
    /** 别的图里还没有它的。套在别人上面的和对比品种的不能单独拿过去 */
    const lacking = (id: string) => {
      const a = here().items.find(x => x.id === id), s = a ? undefined : d.parts[n]!.engine.state().scripts.find(x => x.id === id && x.on); if (!s && (!a || typeof a.from === 'object')) return [];
      return Array.from({ length: LAYOUTS[gridOf(d).layout].count }, (_, m) => m).filter(m => m !== n && (a ? !gridOf(d).panes[m]!.items.some(x => x.code === a.code && String(x.params) === String(a.params) && x.from === a.from) : !d.parts[m]!.engine.state().scripts.some(x => x.id === id && x.on)));
    };
    const lines = (id: SymbolId, f: (l: Added[]) => Added[]) => own(p => ({ compare: p.compare.map(c => c.id === id ? setLines(c, f(c.lines ?? [])) : c) }));
    /** 图下方出一条提示，能退回去 */
    const offer = (text: string, back: () => void) => setUndo({ text, back, mark: timeline.pushes });
    return { swap: id => { const symbol = swapped(id); void learn([symbol]).then(() => own(() => ({ symbol }))); }, axis: v => own(() => v), compare: {
        edit: id => { pick(); setMatching({ id }); }, hide: id => own(p => ({ compare: p.compare.map(c => c.id === id ? { ...c, hidden: !c.hidden } : c) })),
        remove: id => {
          const { compare } = here(), i = compare.findIndex(c => c.id === id), c = compare[i], many = c?.lines?.length; if (!c) return; own(p => ({ compare: p.compare.filter(x => x.id !== id) }));
          offer(`已去掉对比 ${codeOf(id)}${many ? `，和它的 ${many} 个指标` : ''}`, () => own(p => ({ compare: returnCompared(p.compare, c, i, p.symbol) })));
        },
        clear: () => { const { compare } = here(); own(() => ({ compare: [] })); offer(`已去掉全部对比，共 ${compare.length} 个`, () => own(p => ({ compare: compare.reduce((all, c, i) => returnCompared(all, c, i, p.symbol), p.compare) }))); },
        open: id => own(() => ({ symbol: id })),
      }, legend: {
        // 对比品种上单独一格的指标也从这里改，先看是谁的
        edit: id => { const c = theirs(id); if (!c) return setEditing(id); pick(); setMatching({ id: c.id, line: id, only: true }); },
        hide: id => { const c = theirs(id); if (!c) return own(p => ({ items: p.items.map(a => a.id === id ? { ...a, hidden: !a.hidden } : a) }));
          // 整个品种藏着时点显示，品种也要一起显示才看得到
          own(p => ({ compare: p.compare.map(x => x.id === c.id ? { ...setLines(x, x.lines!.map(a => a.id === id ? { ...a, hidden: !x.hidden && !a.hidden } : a)), hidden: false } : x) })); },
        remove: id => {
          const c = theirs(id), items = c?.lines ?? here().items, a = items.find(x => x.id === id); if (!a) return; const gone = familyOf(id, items), ids = new Set([id, ...gone.map(g => g.id)]);
          const put = (f: (l: Added[]) => Added[]) => c ? lines(c.id, f) : own(p => ({ items: f(p.items) })); put(l => l.filter(x => !ids.has(x.id)));
          offer(`已删除 ${c ? `${codeOf(c.id)} ` : ''}${nameOf(a, items)}${gone.length ? `，和套在它上面的 ${gone.length} 个指标` : ''}`, () => {
            const now = here(), list = c ? now.compare.find(x => x.id === c.id)?.lines ?? [] : now.items, back = items.filter(x => ids.has(x.id)), no = list.length + back.length > (c ? MAX_LINES : MAX_ADDED) ? '指标数量已经满了，请先删除一些再撤销' : back.map(x => crowded(x.code, now.items, others(now))).find(Boolean);
            if (no) return setNotice(no); put(l => putBack(l, items, ids));
          });
        },
        dropScript: (id, forever) => {
          const e = d.parts[n]!.engine, find = () => e.state().scripts.find(x => x.id === id), s = find(), { items } = here(), gone = items.filter(a => pineOf(a, items)?.pine === id), ids = new Set(gone.map(g => g.id)); if (!s) return;
          if (forever) e.remove(id); else e.put({ ...s, on: false }); if (gone.length) own(p => ({ items: p.items.filter(x => !ids.has(x.id)) }));
          const text = `已${forever ? '删除' : '移除'} ${titleOf(s.source)}${gone.length ? `，和套在它上面的 ${gone.length} 个指标` : ''}`; if (forever) { if (gone.length) setInfo(text); return; }
          offer(text, () => { const now = find(), no = now ? now.on ? '' : e.put({ ...now, on: true }) : '这个脚本已经删掉了'; if (no) return setNotice(no); own(p => ({ items: putBack(p.items, items, ids) })); });
        },
        star: code => { const key = likeOf(code); setInfo(liked.current.includes(key) ? '已取消收藏' : '已收藏，在指标窗口的“收藏”里'); star(key); }, starred: code => liked.current.includes(likeOf(code)), tree: () => { pick(); set({ side: 'objects' }); }, elsewhere: id => lacking(id).length,
        everywhere: id => {
          const to = lacking(id), a = here().items.find(x => x.id === id), s = d.parts[n]!.engine.state().scripts.find(x => x.id === id); let done = 0, no = '';
          for (const m of to) {
            const p = gridOf(d).panes[m]!, e = d.parts[m]!.engine, full = a ? refuse(a.code, p.items, e.panes() + roomOf(p.compare)) : s ? e.put({ ...s, on: true, hidden: s.hidden }) : '没有找到'; if (full) { no ||= full; continue; }
            if (a) edit(d, g => changePane(g, m, { items: [...g.panes[m]!.items, { ...a, id: crypto.randomUUID() }] })); done++;
          }
          if (no) setNotice(`${done ? `加到了 ${done} 张图，` : ''}有 ${to.length - done} 张图没加上：${no}`); else setInfo(`已加到另外 ${done} 张图`);
        },
        onto: id => { pick(); setOnto(id); }, alert: id => { pick(); newAlert(undefined, id, theirs(id)?.id); }, fold: () => own(p => ({ folded: !p.folded })), stack: stack => own(() => ({ stack })), dock: (id, on) => { own(p => ({ stack: dockTables(p.stack ?? { order: [], shut: [] }, paneId(id), on) })); if (on) { pick(); openDock(); } }, frames: (id, v) => own(p => { const { [id]: _, ...rest } = p.frames ?? {}; return { frames: v ? { ...rest, [id]: v } : rest }; }),
        copy: id => {
          const p = here(), c = theirs(id), items = c?.lines ?? p.items, a = items.find(x => x.id === id); if (!a) return;
          const no = c ? items.length >= MAX_LINES ? `每个对比品种最多 ${MAX_LINES} 个指标` : crowded(a.code, p.items, others(p)) : refuse(a.code, p.items, others(p)); if (no) return setNotice(no);
          const twin = { ...a, id: crypto.randomUUID() }, put = (l: Added[]) => l.flatMap(x => x.id === id ? [x, twin] : [x]); if (!c) { own(q => ({ items: put(q.items) })); return setEditing(twin.id); } lines(c.id, put); pick(); setMatching({ id: c.id, line: twin.id, only: true });
        },
      } };
  }), actions = actionsOf(deck);
  useEffect(() => { const { count } = LAYOUTS[grid.layout]; together.show(count > 1 && grid.sync.replay ? Array.from({ length: count }, (_, i) => i) : []); }, [grid.layout, grid.sync.replay, deck.id]);
  deck.cross.on = grid.sync.cross; deck.time.on = LAYOUTS[grid.layout].count > 1 && grid.sync.time;
  useEffect(() => { touched.current(); track(); }, [grid]);
  // 脚本的开关记在各自的引擎里，变了也要存
  useEffect(() => { const stops = parts.map(({ engine: e }, n) => { let uses = e.uses(), list = e.state().scripts; return e.subscribe(() => {
    if (e.state().scripts !== list) { list = e.state().scripts; track(); }
    const items = latest.current.panes[n]?.items; if (items?.some(a => pineOf(a, items))) { const s = e.state(), lines = linesOf(s.scripts, s.runs).flatMap(p => p.lines); if (followPine(items, lines) !== items) { // 跟着脚本改名不是用户做的，不用记
      const { was } = seen.current; if (was?.panes[n]) seen.current.was = { ...was, panes: was.panes.map((p, i) => i === n ? { ...p, items: followPine(p.items, lines) } : p) }; setGrid(g => changePane(g, n, { items: followPine(g.panes[n]!.items, lines) })); } }
    if (e.uses() !== uses) { uses = e.uses(); saveTabs(tabsNow.current, latest.current); touched.current(); } }); }); return () => stops.forEach(f => f()); }, [deck.id]);
  const matched = pane.compare.find(c => c.id === matching?.id), matchLine = matched?.lines?.find(a => a.id === matching?.line), setMatched = (c: Compared) => setGrid(g => changePane(g, g.active, { compare: g.panes[g.active]!.compare.map(x => x.id === c.id ? c : x) }));
  const edited = indicators.items.find(a => a.id === editing), pineLines = linesOf(scripts.scripts, scripts.runs), baseCode = pineLines.find(p => p.id === onto), hostSide = onto === null ? undefined : ownerOf(pane.compare, onto), base = indicators.items.find(a => a.id === onto) ?? hostSide?.lines!.find(a => a.id === onto) ?? baseCode?.lines[0];
  const crowd = engine.panes() + roomOf(pane.compare), aside = alerting === null && alertOf ? pane.compare.find(c => c.id === alertOf) : undefined;

  // 后台还没就绪或刚恢复连接时，重新取品种和自选
  useEffect(() => {
    if (!feedState.connected) return;
    let timer: number | undefined, stop = false;
    const load = async () => {
      try {
        started = true; for (const p of everyPart()) void p.engine.load();
        const turn = ++nameRoll.asked, [all, watch, marked, said, saved] = await Promise.all([getInstruments(), getWatchlists(), getFlags(), getNotes(), getTemplates()]);
        // 图上的比值要先知道小数位，免得打开后价格轴再变一次
        if (all.length) await learn(latest.current.panes.map(p => p.symbol));
        if (stop) return;
        if (newest(turn)) { market = all; for (const p of everyPart()) p.engine.market(all); setInstruments(all); } held.current = watch; setLists(watch); setFlags(marked); setNotes(said); takeTemplates(saved); setError('');
        if (!all.length) timer = window.setTimeout(load, 5000);
      } catch (e) { if (!stop) { setError((e as Error).message); timer = window.setTimeout(load, 3000); } }
    };
    void load(); const done = keepSettings();
    return () => { stop = true; clearTimeout(timer); done(); };
  }, [feedState.connected]);
  /** 软件窗口和网页看到的一样：别处改了哪几项设置，这里跟着换。有些面板只在打开时读一次，就重新打开那块 */
  const [round, setRound] = useState(0);
  useElsewhere(async keys => {
    if (keys.has(LANG_KEY)) { location.reload(); return; } if (keys.has('om.draw')) readPrefs(); if (keys.has(DRAWN)) readOptions(); if (keys.has('om.deals')) readDeals(); if (keys.has('om.zone')) setZone(savedZone()); if (keys.has('om.keys')) loadKeys(localStorage.getItem('om.keys'));
    if (keys.has(SIZE)) useSizeNow(); if (keys.has(LIST_ORDER)) setListOrder(readOrder(localStorage.getItem(LIST_ORDER)));
    if (keys.has(TABS) && !isOwn()) {
      await learn(gridIn(readTabs()).panes.flatMap(p => [p.symbol, ...p.compare.map(c => c.id)]));
      // 等的时候可能又变了，再读一次
      const next = readTabs(), g = gridIn(next); for (const t of next.all) decks.get(t.id)?.parts.forEach((p, i) => { const uses = t.grid.panes[i]?.scripts; if (uses !== null) p.engine.adopt(uses ?? {}); });
      if (next.at !== deck.id) enter(next, g); else { latest.current = g; fromAway.current = true; hush(sight(g, n => parts[n]!.engine.state().scripts.filter(x => x.on))); setGrid(g); keepOnly(next); }
    }
    if (keys.has('om.view')) setSettings(loadView()); if (keys.has('om.indicators')) setFavorites(loadIndicators().favorites); if (keys.has(OPENED)) setAuto(readOpened().auto); if (keys.has(RECENTS)) setRecents(readRecents());
    if (keys.has(TABLE)) setTabling(localStorage.getItem(TABLE) === 'on'); if (keys.has(SCREEN)) setScreening(localStorage.getItem(SCREEN) === 'on'); if (keys.has(DOCK)) setDocking(localStorage.getItem(DOCK) !== 'off'); if (keys.has(TEST)) setTesting(localStorage.getItem(TEST));
    if ([...keys].some(k => REOPEN.has(k))) setRound(n => n + 1);
  });
  useEffect(() => feed.changed.on(({ what, symbol }) => {
    const is = (w: typeof what) => what === w || what === 'all', failed = () => { /* 重新连上时会再取 */ };
    if (is('scripts')) void shelf.refresh(); if (is('drawings')) drawings.refresh(symbol); if (is('page')) void pullSettings(); if (what === 'instruments') { const turn = ++nameRoll.asked; void getInstruments().then(all => { if (!all.length || !newest(turn)) return; market = all; for (const p of everyPart()) p.engine.market(all); setInstruments(all); feed.renew(); }, failed); } if (is('templates')) getTemplates().then(takeTemplates, failed);
    // 自己还有没存完的，等存完再取
    if (is('watchlists') || is('flags') || is('notes')) saving.current = saving.current.then(async () => { const [l, f, n] = await Promise.all([getWatchlists(), getFlags(), getNotes()]); held.current = l; setLists(l); setFlags(f); setNotes(n); }).catch(failed);
  }), []);
  /** 软件更新后重新连上，这一页还是旧的就换成新的。先等没存完的存好 */
  useEffect(() => { let t = 0; const off = feed.changed.on(({ what }) => { if (what !== 'all') return; clearTimeout(t); t = window.setTimeout(async () => { if (!await isStale()) return; shelf.flush(); await saving.current.catch(() => {}); location.reload(); }, 1500); }); return () => { off(); clearTimeout(t); }; }, []);
  /** 换回备份里的，然后整页重开 */
  const goBack = async (from: string | { file: unknown }) => { clearTimeout(touchTimer.current); shelf.flush(); await saving.current; const { page } = await (typeof from === 'string' ? restoreBackup(from) : takeBackupFile(from.file)); if (page) putSettings(page); location.reload(); };

  // 连续修改时按顺序保存，失败就退回后台里的版本
  const saving = useRef(Promise.resolve());
  const changeLists = (next: WatchList[], save: () => Promise<unknown>) => {
    const before = held.current, show = (l: WatchList[]) => { held.current = l; setLists(l); };
    show(next); setFlags(f => keepFlags(f, allSymbols(next))); setNotes(n => keepNotes(n, allSymbols(next)));
    saving.current = saving.current.then(save).then(() => setError(''), async e => { setError(`自选没有保存：${e.message}`); show(await getWatchlists().catch(() => before)); setFlags(await getFlags().catch(() => flags)); setNotes(await getNotes().catch(() => notes)); });
  };
  const watchlist = lists.find(l => l.id === view.list) ?? lists[0], list = watchlist?.items ?? [], watchSet = useMemo(() => new Set(list), [watchlist]);
  /** 新的加在最后，已有的原地换掉 */
  const saveWatch = (l: WatchList) => { const now = held.current; changeLists(now.some(x => x.id === l.id) ? now.map(x => x.id === l.id ? l : x) : [...now, l], () => putWatchlist(l)); };
  /** 记成能撤销的一步。退回去时，这期间新加的还留着；颜色和备注也一起回来 */
  const logWatch = (text: string, was: readonly WatchList[], tell: string) => {
    const now = was.map(l => held.current.find(x => x.id === l.id)!), marked = flags, said = notes, put = (to: readonly WatchList[], from: readonly WatchList[]) => {
      for (const [n, l] of to.entries()) { const cur = held.current.find(x => x.id === l.id); if (cur) saveWatch({ ...cur, items: [...l.items, ...cur.items.filter(x => !l.items.includes(x) && !from[n]!.items.includes(x))] }); }
      const all = new Set(allSymbols(held.current)), only = <T,>(v: Readonly<Record<string, T>>) => Object.fromEntries(Object.entries(v).filter(([id]) => all.has(id)));
      if (to === was) { if (Object.keys(marked).length) saveFlags({ ...only(marked) } as Flags); if (Object.keys(said).length) saveNotes({ ...only(said) } as Notes); }
    };
    if (tell) setUndo({ text: tell, back: () => put(was, now), mark: timeline.pushes }); timeline.push({ text, back: () => put(was, now), again: () => put(now, was) });
  };
  const saveList = (items: SymbolId[]) => {
    const l = held.current.find(x => x.id === watchlist?.id); if (!l) return; saveWatch({ ...l, items });
    const gone = l.items.filter(x => !items.includes(x)), fresh = items.some(x => !l.items.includes(x)), ids = gone.filter(x => !x.startsWith('#')); if (fresh || !gone.length && l.items.join() === items.join()) return;
    logWatch(!gone.length ? '自选的先后' : ids.length ? `移除 ${nameAll(ids)}` : '自选的分组', [l], ids.length ? `已移除 ${nameAll(ids)}` : gone.length ? '已去掉分组' : '');
  };
  const orderWatch = (ids: string[]) => { setListOrder(ids); localStorage.setItem(LIST_ORDER, JSON.stringify(ids)); };
  /** 撤销时要看的是那一刻的，不是删的时候的 */
  const watchNow = useRef({ lists, flags, notes, open: watchlist?.id }); watchNow.current = { lists, flags, notes, open: watchlist?.id };
  const dropWatch = (ids: readonly string[]) => {
    const { lists: was, flags: marked, notes: said, open } = watchNow.current, gone = was.filter(l => ids.includes(l.id)), name = gone.length > 1 ? `${gone.length} 张自选表` : `“${gone[0]?.name}”`; if (!gone.length || gone.length === was.length) return;
    const drop = () => {
      const { lists: now, open: at } = watchNow.current, rest = now.filter(l => !ids.includes(l.id)), here = now.findIndex(l => l.id === at), away = now.filter(l => ids.includes(l.id)); if (!rest.length || !away.length) return;
      if (at && ids.includes(at)) set({ list: (now.slice(here).find(l => !ids.includes(l.id)) ?? rest.at(-1)!).id });
      changeLists(held.current.filter(l => !ids.includes(l.id)), async () => { for (const l of away) await deleteWatchlist(l.id); });
    }, back = () => {
      const again = comeBack(held.current, gone); if (!again) return setNotice(`最多 ${MAX_LISTS} 张自选表，先删掉几张再撤销`);
      changeLists([...held.current, ...again], async () => { for (const l of again) await putWatchlist(l); });
      // 颜色和备注跟着表一起没的，也一起回来。这期间改过的以新的为准
      const mine = new Set(allSymbols(again)), { flags: f, notes: n, lists: now } = watchNow.current, own = <T,>(v: Readonly<Record<string, T>>) => Object.fromEntries(Object.entries(v).filter(([id]) => mine.has(id)));
      if (Object.keys(own(marked)).length) saveFlags({ ...own(marked), ...f } as Flags); if (Object.keys(own(said)).length) saveNotes({ ...own(said), ...n } as Notes);
      const ids2 = was.map(l => l.id); orderWatch([...ids2, ...now.map(l => l.id).filter(id => !ids2.includes(id))]); if (open && ids.includes(open)) set({ list: open });
    };
    drop(); setUndo({ text: gone.length > 1 ? `已删除 ${name}` : `已删除${name}`, back, mark: timeline.pushes }); timeline.push({ text: gone.length > 1 ? `删除 ${name}` : `删除${name}`, back, again: drop });
  };
  /** 从每一张表里拿走 */
  const wipeWatch = (ids: readonly SymbolId[]) => {
    const was = held.current.filter(l => l.items.some(x => ids.includes(x))); if (!was.length) return; for (const l of was) saveWatch({ ...l, items: l.items.filter(x => !ids.includes(x)) });
    logWatch(`移除 ${nameAll(ids)}`, was, `已从 ${was.length} 张表移除 ${nameAll(ids)}`);
  };
  const saveFlags = (next: Flags) => {
    setFlags(next);
    saving.current = saving.current.then(() => putFlags(next)).then(() => setError(''), async e => { setError(`颜色标记没有保存：${e.message}`); setFlags(await getFlags().catch(() => flags)); });
  };
  const saveNotes = (next: Notes) => {
    setNotes(next);
    saving.current = saving.current.then(() => putNotes(next)).then(() => setError(''), async e => { setError(`备注没有保存：${e.message}`); setNotes(await getNotes().catch(() => notes)); });
  };
  const nameAll = (ids: readonly SymbolId[]) => ids.length > 1 ? `${ids.length} 个品种` : byId.get(ids[0]!)?.code ?? ids[0]!;
  /** 几个品种放进另一张表，null 是新建一张。放不下就不动，返回那张表 */
  const placeWatch = (ids: readonly SymbolId[], to: string | null): WatchList | undefined => {
    const now = held.current, target = to === null ? { id: crypto.randomUUID(), name: freeName('新自选表', now.map(l => l.name)), items: [] } : now.find(l => l.id === to); if (!target) return undefined;
    const items = putInto(target.items, ids, null); if (items.length > MAX_LIST_ITEMS) return void setNotice(`“${target.name}”放不下了，一张表最多 ${MAX_LIST_ITEMS} 行`);
    if (items.length > target.items.length) saveWatch({ ...target, items }); return target;
  };
  const copyWatch = (ids: readonly SymbolId[], to: string | null) => { const l = placeWatch(ids, to); if (l) setInfo(`${nameAll(ids)} 已加到“${l.name}”`); };
  /** 先放进新表再从旧表拿走，颜色和备注才不会丢 */
  const moveWatch = (ids: readonly SymbolId[], to: string) => {
    const from = held.current.find(l => l.id === watchlist?.id), had = held.current.find(l => l.id === to), l = from && placeWatch(ids, to); if (!from || !l) return;
    saveWatch({ ...from, items: from.items.filter(x => !ids.includes(x)) }); const told = ids.every(id => l.items.includes(id)) ? `“${l.name}”里本来就有 ${nameAll(ids)}，已从这张表拿走` : `${nameAll(ids)} 已移到“${l.name}”`; if (had) logWatch(`移动 ${nameAll(ids)}`, [from, had], told); else setInfo(told);
  };
  /** 加品种时放在哪里，见 putInto */
  const [spot, setSpot] = useState<string | null>(null), [adding, setAdding] = useState(false), openAdd = (at?: string) => { setSpot(at ?? null); setAdding(true); };
  /** 没说放哪一组时，放进同一类的那一组 */
  const joined = (id: SymbolId) => putInto(list, [id], groupFor(list, classOf(byId.get(id)) ?? '', x => classOf(byId.get(x)), classNamed));
  const addWatch = (id: SymbolId) => { const next = spot === null ? joined(id) : putInto(list, [id], spot); if (next.length > MAX_LIST_ITEMS) return setNotice(`这张表放满了，最多 ${MAX_LIST_ITEMS} 行`); if (next.length === list.length) return; saveList(next); if (spot && !spot.startsWith('#')) setSpot(id); };
  /** TradingView 的“导入列表”认的格式 */
  const exportForeign = () => { if (!watchlist) return; const { text, count, lost } = foreignList(watchlist, id => byId.get(id)); if (!count) return setNotice('这张表里没有 TradingView 认得的品种'); saveFile(text, `${watchlist.name} TradingView.txt`); setInfo(`已导出 ${count} 个，在 TradingView 的自选列表菜单里选“导入列表”${lost ? `。有 ${lost} 个它没有，跳过了` : ''}`); };
  const exportWatch = () => { if (watchlist) { saveFile(listText(watchlist, flags, notes), `${watchlist.name}.txt`); setInfo('自选表已保存到浏览器的下载文件夹'); } };
  /** 返回导入的结果。没成是一句话，说明原因 */
  const importWatch = async (file: File | import('./lib/listFile.ts').LinkPreview): Promise<ImportDone | string> => {
    if (!(file instanceof File)) {
      if (held.current.length >= MAX_LISTS) return `最多 ${MAX_LISTS} 张自选表，先删掉一张`;
      if (file.items.length > MAX_LIST_ITEMS) return `这张表放满了，最多 ${MAX_LIST_ITEMS} 行`;
      const id = crypto.randomUUID(), name = freeName(file.name.trim() || '导入的自选', held.current.map(l => l.name));
      const list = { id, name, items: file.items };
      const pending = saving.current.then(async () => {
        await putWatchlist(list);
        held.current = [...held.current, list];
        setLists(held.current);
      });
      saving.current = pending.catch(() => {});
      await pending;
      const { group: _, ...manual } = view.watch;
      set({ list: id, watch: { ...manual, sort: null } });
      return { name, n: list.items.length - file.sections, unknown: [], same: 0, over: 0, sections: file.sections };
    }
    if (file.size > 1_000_000) return '这个文件太大，不像是自选表';
    if (held.current.length >= MAX_LISTS) return `最多 ${MAX_LISTS} 张自选表，先删掉一张`;
    const got = parseList(await file.text().catch(() => ''), instruments), n = got.items.filter(x => !x.startsWith('#')).length; if (!n) return '这个文件里没有认得的品种';
    const id = crypto.randomUUID(), names = held.current.map(l => l.name), name = freeName(file.name.replace(/\.[^.]*$/, '').trim() || '导入的自选', names); saveWatch({ id, name, items: got.items }); set({ list: id });
    // 已经标过的颜色和写过的备注不覆盖
    if (Object.keys(got.flags).length) saveFlags({ ...got.flags, ...flags }); if (Object.keys(got.notes).length) saveNotes({ ...got.notes, ...notes });
    return { name, n, unknown: got.unknown, same: got.same, over: got.over };
  };
  const compareWith = (id: SymbolId) => { if (pane.compare.some(c => c.id === id)) return actions[at]!.compare.remove(id); const go = () => setGrid(g => changePane(g, g.active, { compare: toggleCompared(g.panes[g.active]!.compare, id, active!.id) })); if (isPair(id)) void learn([id]).then(go); else go(); };
  /** 几个一起加，放满为止 */
  const compareAll = (ids: readonly SymbolId[]) => {
    const { compare, symbol } = pane, fresh = ids.filter(id => id !== symbol && !compare.some(c => c.id === id)), room = MAX_COMPARED - compare.length, add = fresh.slice(0, room), go = () => setGrid(g => changePane(g, g.active, { compare: add.reduce((all, id) => toggleCompared(all, id, active!.id), g.panes[g.active]!.compare) })), pairs = add.filter(isPair); if (!add.length) return;
    if (pairs.length) void learn(pairs).then(go); else go(); if (fresh.length > add.length) setNotice(`最多对比 ${MAX_COMPARED} 个品种，只加了前 ${add.length} 个`);
  };
  /** 刚从全部美股里选的，后台的名单还没送来就先放上 */
  const takeStock = (i: Instrument) => { if (market.some(x => x.id === i.id)) return; market = [...market, i]; for (const p of everyPart()) p.engine.market(market); setInstruments(market); };
  const pick = (symbol: SymbolId) => { setSearch(null); if (isPair(symbol)) void learn([symbol]).then(() => set({ symbol })); else set({ symbol }); };

  /** 按现在这一格图移动或缩放，几格同步时别的跟着动 */
  const steer = (f: (k: Chart) => void) => { const { chart: k } = parts[at]!.readout.state(); if (!k) return; deck.time.driver = k; f(k); }, slide = (bars: number) => () => steer(k => k.scrollByDistance(bars * k.getBarSpace().bar)), grow = (by: number) => () => steer(k => k.zoomAtCoordinate(by));
  // 上一个和下一个先准备好。回放时图上不是最新的，不用
  useEffect(() => { if (active && !document.hidden) return ahead(shownRows.ids ?? list, pane.symbol, pane.interval, undefined, view.favorites); }, [pane.symbol, pane.interval, !!active, list.length]);
  useEffect(() => { if (!active) return; const t = setTimeout(() => void warmUp(), 1500); return () => clearTimeout(t); }, [!!active]);
  const nextOf = (step: 1 | -1) => () => { const to = stepSymbol(shownRows.ids ?? list, pane.symbol, step); if (to) { if (to !== pane.symbol) pick(to); } else setNotice('自选表里没有能换的品种'); };
  const scaleTo = (scale: Scale) => { if (isSpread(pane.symbol)) setNotice(NO_PERCENT); else if (pane.compare.length) setNotice('正在对比品种，只能用百分比坐标。去掉对比的品种后，会换回原来的坐标'); else set({ scale: pane.scale === scale ? 'normal' : scale }); };
  const resetNow = () => steer(k => resetView(k, barRoom(pane.type, pane.interval, look))), flipReplay = () => { if (replay.active) replay.exit(); else { layer.leave(); replay.pick(); } }, startCompare = () => active && isSpread(active.id) ? setNotice(NO_PERCENT) : setComparing(true);
  const flipFull = () => { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => setNotice('现在不能全屏')); };
  /** 每个快捷键做什么。画图工具在画图栏里 */
  const doing = useRef<Partial<Record<KeyId, () => void>>>({});
  doing.current = { ...(hasTabs && { newTab, closeTab: () => closeTab(deck.id), nextTab: stepTab(1), prevTab: stepTab(-1) }), find: () => setFinding(true), save: () => saveNow.current(), open: () => setAsking('open'), indicators: () => setListing(true), keys: () => setKeyList(true), full: flipFull, nextSymbol: nextOf(1), prevSymbol: nextOf(-1), shot: () => shoot('save', false), copyShot: () => shoot('copy', false),
    watch: () => saveList(list.includes(pane.symbol) ? list.filter(x => x !== pane.symbol) : joined(pane.symbol)), memo: () => setMemo(pane.symbol), data: () => set({ side: view.side === 'objects' ? null : 'objects' }),
    nextList: () => { const i = lists.findIndex(l => l.id === watchlist?.id), next = lists[(i + 1) % lists.length]; if (!next || lists.length < 2) return setInfo('现在只有一张自选表'); set({ list: next.id, side: 'list' }); setInfo(`自选表：${next.name}`); },
    first: () => steer(k => { const r = k.getVisibleRange(); k.scrollToDataIndex(r.to - r.from - 1); }), last: () => steer(k => k.scrollToRealTime()),
    left: slide(1), right: slide(-1), farLeft: slide(10), farRight: slide(-10), zoomIn: grow(1.1), zoomOut: grow(1 / 1.1), reset: resetNow, goto: () => setGoing(true), log: () => scaleTo('log'), percent: () => scaleTo('percent'), flip: () => set({ flip: !pane.flip }), alert: () => newAlert(), replay: flipReplay, compare: startCompare, solo: () => many ? turnSolo() : setInfo('现在只有一张图，已经是最大的') };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const action = e.isComposing ? undefined : pressedAction(e), ctrl = e.ctrlKey || e.metaKey;
      // 在搜索框里也能用
      if ((action === 'find' || action === 'save') && ctrl && !(e.target as HTMLElement).closest('dialog,textarea')) { e.preventDefault(); if (!e.repeat) doing.current[action]!(); return; }
      // 在打字的地方，撤销的是打的字
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.isComposing && (e.code === 'KeyZ' || e.code === 'KeyY') && !(e.target as HTMLElement).closest('dialog,textarea,[contenteditable],input:not([type=checkbox],[type=radio],[type=range],[type=color],[type=button])')) { e.preventDefault(); goBackOne.current(e.code === 'KeyZ' && !e.shiftKey); return; }
      const el = e.target as HTMLElement, replay = together.driver(latest.current.active), { on, picking } = replay.state();
      if ((on || picking) && !e.ctrlKey && !e.metaKey && !e.altKey && !el.closest('input,select,textarea,dialog,[popover],[role=separator]')) {
        if (picking && e.key === 'Escape') { e.preventDefault(); replay.cancel(); return; }
        if (on && !picking && e.key === 'ArrowRight') { e.preventDefault(); replay.pause(); replay.step(); return; }
        if (on && !picking && e.key === 'ArrowLeft') { e.preventDefault(); replay.back(); return; }
        if (on && !picking && (e.key === ' ' && !el.closest('button') || e.shiftKey && e.key === 'ArrowDown')) { e.preventDefault(); if (!e.repeat) replay.toggle(); return; }
      }
      const nth = /^Digit([1-9])$/.exec(e.code)?.[1]; if (hasTabs && !action && nth && e.altKey && !ctrl && !e.shiftKey && !el.closest('dialog,[popover]')) { e.preventDefault(); const t = tabsNow.current.all[+nth - 1]; if (t && !e.repeat) tabKeys.current(t.id); return; }
      const run = action && !e.defaultPrevented && !el.closest('input,select,textarea,dialog,[popover],[contenteditable]') ? doing.current[action] : undefined;
      if (run) {
        // 按钮上的空格是按下它，侧栏和分隔条的方向键有自己的用处。自选表里选中的那行除外
        const plain = !ctrl && !e.altKey, space = e.code === 'Space' && plain, arrow = e.code.startsWith('Arrow'); if (space && el.closest('button,a,[role=button],[role=separator]') && !el.closest('.wrow') || arrow && el.closest('.side,.pine,[role=separator],[role=slider]')) return;
        e.preventDefault(); if (!e.repeat || MOVES.has(action!)) run(); return;
      }
      // 几张图时按 Tab 换下一张。焦点在按钮上时，Tab 还是照常移动
      // 换回一张图以后，藏着的那几张还在 panes 里，只在看得到的几张里换
      const { active, layout } = latest.current, { count } = LAYOUTS[layout], blank = el === document.body || !!el.closest('.chart') && !el.closest('button,a,[tabindex="0"]');
      if (e.code === 'Tab' && !ctrl && !e.altKey && blank && count > 1) { e.preventDefault(); setGrid(g => ({ ...g, active: (active + (e.shiftKey ? count - 1 : 1)) % count })); return; }
      if (e.key === ',' && !ctrl && !e.altKey && !e.isComposing && !el.closest('input,select,textarea,dialog,[popover],[contenteditable]')) { e.preventDefault(); setTyping(''); return; }
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || el.closest('input,select,textarea,dialog,[popover]') || !/^[a-z0-9]$/i.test(e.key)) return;
      e.preventDefault(); if (/\d/.test(e.key)) setTyping(e.key); else setSearch(e.key);
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);

  // 别的格子的报价只记下来，不让整个界面跟着刷新
  const watching = useRef<SymbolId>(undefined); watching.current = active?.id;
  const onLast = useCallback((id: SymbolId, value: number) => { prices.current.set(id, value); if (id === watching.current) setPrice({ id, value }); }, []);
  const shownPrice = active && (price?.id === active.id ? price.value : prices.current.get(active.id));
  useEffect(() => { document.title = active && shownPrice !== undefined && !playing.on ? `${fixed(shownPrice, active.pricePrecision)} ${active.code}` : playing.on && active ? `${active.code} 回放中` : 'OpenMarket'; }, [active, shownPrice, playing.on]);

  const statusOf = (i: Instrument): FeedStatus => {
    // 比值看差的那一边
    const all = providersOf(i.id).map(p => feedState.providers[p] ?? 'live'); return !feedState.connected || all.includes('offline') ? 'offline' : all.includes('stale') ? 'stale' : 'live';
  };
  const warningOf = (i: Instrument) => { const all = providersOf(i.id), p = all.find(x => feedState.providers[x] === 'offline') ?? all.find(x => feedState.providers[x] === 'stale') ?? all[0]!, name = PROVIDER_LABEL[p], s = feedState.providers[p]; return !feedState.connected ? '' : s === 'offline' ? `${name} 已断开，正在重连。图上是断开前的数据，恢复后会自动补齐。` : s === 'stale' ? `${name} 一段时间没有新数据，显示的价格可能过期。` : ''; };

  /** 相关性默认和比特币比，图上就是比特币时换成英伟达 */
  const fresh = (code: string, all: Added[]): Added => { const a = create(code, all); return a.with && active?.underlying === 'BTC' ? { ...a, with: { id: 'bitget:NVDAUSDT', code: 'NVDA' } } : a; }, [rival, setRival] = useState<string | null>(null);
  const putOn = (s: Script) => { const no = engine.put({ ...s, on: true, hidden: false }); if (!no) { if (pane.veil) veil(false); if (isStrategy(s.source)) openTest(s.id); } return no; };
  const commands = () => {
    const sideOf = (k: NonNullable<View['side']>) => ({ on: view.side === k, run: () => set({ side: view.side === k ? null : k }) }), doing: Doing[] = [
      { id: 'search', name: '搜品种', alias: '换品种 代码 股票', run: () => setSearch('') }, { id: 'screen', name: '筛选器', alias: '涨幅榜 跌幅榜 成交额 热力图 排行', on: showScreen, run: () => showScreen ? setScreening(false) : openScreen() }, { id: 'compare', name: '对比品种', alias: '叠加', run: startCompare },
      { id: 'indicators', name: '打开指标窗口', run: () => setListing(true) }, { id: 'alert', name: '新建提醒', alias: '警报 通知', run: () => newAlert() }, { id: 'replay', name: '回放', alias: '复盘', on: replay.active, run: flipReplay },
      ...(app ? [{ id: 'browser', name: '在网页上打开', alias: '浏览器', run: () => openInBrowser() }] : []), { id: 'goto', name: '跳到某一天', alias: '日期', run: () => setGoing(true) }, { id: 'reset', name: '恢复默认的缩放和位置', run: resetNow }, { id: 'flip', name: '上下翻转', on: pane.flip, run: () => set({ flip: !pane.flip }) }, ...(many ? [{ id: 'solo', name: solo ? '恢复原来的布局' : '放大选中的这张图', alias: '最大化 全屏', on: solo, run: turnSolo }] : []),
      { id: 'copy', name: '截图并复制', alias: '图片', run: () => shoot('copy', false) }, { id: 'save', name: '截图并保存', alias: '图片 下载', run: () => shoot('save', false) }, { id: 'pen', name: '截图后涂改', alias: '图片 标注', run: () => shoot('pen', false) }, { id: 'link', name: '复制链接（本机用）', alias: '分享', run: copyLink },
      ...(hasTabs ? [{ id: 'newTab', name: '新开标签页', alias: '加页 tab', off: tabs.all.length >= MAX_TABS, run: newTab }, { id: 'blankTab', name: '新开一张空图', alias: '标签页 tab', off: tabs.all.length >= MAX_TABS, run: blankTab }, { id: 'copyTab', name: '复制标签页', alias: 'tab', off: tabs.all.length >= MAX_TABS, run: () => copyTab() }, { id: 'reopenTab', name: '重新打开刚关的标签页', alias: 'tab 找回', off: !shutCount, run: reopen }, { id: 'closeTab', name: '关闭标签页', alias: 'tab', off: tabs.all.length < 2, run: () => closeTab(deck.id) }] : []), { id: 'keep', name: '保存布局', run: saveLayout }, { id: 'openlay', name: '打开布局', run: () => setAsking('open') }, { id: 'newlay', name: '新建布局', off: !templates, run: () => setAsking('fresh') }, { id: 'copylay', name: '复制一份布局', off: !saved, run: () => setAsking('copy') }, { id: 'namelay', name: '重命名布局', off: !saved, run: () => setAsking('name') }, { id: 'help', name: '怎么用', alias: '帮助 说明 教程 help 问题', run: () => setSetup('help') }, { id: 'theme', name: '深色主题', alias: '夜间 黑色 暗色 浅色 白色 主题 dark light', on: view.theme === 'dark', run: () => set({ theme: view.theme === 'dark' ? 'light' : 'dark' }) }, { id: 'fontsize', name: '界面文字大小', alias: '字体 字号 大字 放大 看不清 font', run: () => setSetup('canvas') }, { id: 'exportlist', name: '导出自选表', alias: '导出 保存 文件 export', off: !watchlist, run: exportWatch }, { id: 'exportforeign', name: '导出自选表给 TradingView 用', alias: '导出 搬走 export', off: !watchlist, run: exportForeign }, { id: 'share', name: '复制链接（发给别人）', alias: '分享 share', run: shareLink }, { id: 'ownwin', name: '新开一个窗口', alias: '两个屏幕 独立 多窗口 window', run: openOwn }, ...(many ? [{ id: 'fill', name: '用自选表的品种填满几张图', alias: '多图 填充', run: fillPanes }] : []), { id: 'setup', name: '设置', alias: '图表设置 颜色 背景 网格 外观 时区 音量 字体 夜间 语言', run: () => setSetup(true) }, { id: 'backup', name: '备份和恢复', alias: '自动备份 找回 还原 导出 导入 搬家 换电脑', run: () => setSetup('backup') }, { id: 'disk', name: '占用空间', alias: '硬盘 清理 缓存 大小 磁盘', run: () => setSetup('disk') }, { id: 'flowset', name: '足迹图和 TPO 的设置', alias: '每格 高度 字母 分段 价值区', run: () => setSetup('flow') }, { id: 'full', name: '全屏', on: !!document.fullscreenElement, run: flipFull }, { id: 'rail', name: '画图工具栏', on: view.rail, run: () => set({ rail: !view.rail }) }, { id: 'toolnotes', name: '画图工具的说明', alias: '注释 备注 用途 提示', on: look.toolNotes, run: () => set({ look: { ...view.look, toolNotes: !view.look.toolNotes } }) }, { id: 'alertset', name: '提醒音量和弹出卡片', alias: '声音 静音', run: () => setSetup('alerts') }, { id: 'keys', name: '快捷键', run: () => setKeyList(true) }, { id: 'theme', name: view.theme === 'dark' ? '换成浅色主题' : '换成深色主题', alias: '主题 黑 白', run: () => set({ theme: view.theme === 'dark' ? 'light' : 'dark' }) }, { id: 'updown', name: view.updown === 'green' ? '换成红涨绿跌' : '换成绿涨红跌', alias: '涨跌颜色', run: () => set({ updown: view.updown === 'green' ? 'red' : 'green' }) },
      { id: 'pine', name: 'Pine 脚本编辑器', alias: '代码', on: coding !== undefined, run: () => coding === undefined ? openCode() : setCoding(undefined) }, { id: 'table', name: '数据表格', on: showTable, run: () => showTable ? setTabling(false) : openTable() }, ...(strategies.length ? [{ id: 'test', name: '策略回测', on: showTest, run: () => showTest ? setTesting(null) : openTest((tested ?? strategies[0]!).id) }] : []),
      { id: 'side:list', name: '自选列表', ...sideOf('list') }, { id: 'widelist', name: '自选表放大成整页', alias: '自选 高级 全屏', off: !watchlist, run: () => setWide(true) }, { id: 'lists', name: '管理自选表', alias: '自选 删除 列表 分组 批量', off: !watchlist, run: () => setManaging(true) }, { id: 'side:alerts', name: '提醒列表', ...sideOf('alerts') }, { id: 'side:objects', name: '图上内容和数据窗口', alias: '图层', ...sideOf('objects') }, { id: 'side:book', name: '盘口和成交', alias: '深度', ...sideOf('book') }, { id: 'side:dues', name: '财报和经济日历', alias: '业绩 财报日期 earnings 议息 美联储 非农 CPI GDP 宏观', ...sideOf('dues') }, { id: 'today', name: '今日概览', alias: '大盘 今天 复盘 today', run: () => setBoard('today') }, { id: 'yields', name: '国债收益率曲线', alias: '利率 倒挂 十年期 美国 日本 欧元区', run: () => setBoard('yields') }, { id: 'options', name: '期权链（BTC、ETH）', alias: 'options 看涨 看跌 隐含波动率', run: () => setBoard('options') }, { id: 'away', name: '外部通知', alias: '邮件 手机 推送 webhook telegram discord 飞书 钉钉 企业微信', run: () => setSetup('away') },
      { id: 'undo', name: '撤销上一步', key: 'Ctrl + Z', off: !timeline.state().undo, run: () => travel(true) }, { id: 'redo', name: '重做', key: 'Ctrl + Y', off: !timeline.state().redo, run: () => travel(false) }, { id: 'clear', name: '删除全部画线', off: !layer.state().free, run: () => layer.clear() }, { id: 'clearall', name: '删除全部指标和脚本', run: () => clearAll.current() },
    ];
    const put = (s: Script) => { const no = putOn(s); if (no) setNotice(no); };
    const named: Record<string, KeyId> = { save: 'shot', copy: 'copyShot', keep: 'save', openlay: 'open' }; return commandList({ doing: doing.map(d => { const key = keyText(named[d.id] ?? d.id); return key && !d.key && (named[d.id] || !['save', 'open', 'copy'].includes(d.id)) ? { ...d, key } : d; }), layer, view, grid, set, intervals: sortIntervals([...new Set([...INTERVALS, ...view.custom])]), veiled: !!pane.veil, onVeil: veil,
      onIndicator: code => { const no = refuse(code, pane.items, crowd); if (no) setNotice(no); else { change(all => [...all, fresh(code, all)]); setInfo(`已添加${indicatorOf(code)!.name}`); } },
      scripts: scripts.scripts, onScript: s => s.on ? actions[at]!.legend.dropScript(s.id, false) : put(s), onKit: (i: LibraryItem) => { if (!scripts.ready) return setInfo('正在读取脚本，请稍等'); const source = i.source.trim(), s = scripts.scripts.find(x => x.source.trim() === source); if (s?.on) setInfo('这个脚本已经在图上'); else put(s ?? { id: crypto.randomUUID(), source, on: false, hidden: false, inputs: {} }); },
      onScale: scale => { if (isSpread(pane.symbol)) setNotice(NO_PERCENT); else if (pane.compare.length) setNotice('正在对比品种，只能用百分比坐标。去掉对比的品种后，会换回原来的坐标'); else set({ scale }); },
      onLayout: changeLayout, onSync: changeSync, templates: scripts.ready ? templates ?? [] : [], onTemplate: t => t.kind === 'layout' ? applyLayout(t) : applyIndicators(t) });
  };
  const belled = useMemo(() => new Set(alerts.alerts.flatMap(a => a.on ? [a.rule, ...a.also ?? []].flatMap(r => r.kind === 'drawing' ? [r.drawing] : []) : [])), [alerts.alerts]);
  /** 回放时先把现在的价格藏起来，不然等于看了答案 */
  const [peek, setPeek] = useState(false), secret = playing.on && !peek; useEffect(() => { if (!playing.on) setPeek(false); }, [playing.on]);
  const { side } = view, lastSide = useRef(side ?? 'list'); if (side) lastSide.current = side;
  const need = side === 'list' ? needOf(drawnLook(view.watch).columns, drawnLook(view.watch).spark) : 0, width = Math.max(view.sideWidth, need);
  const watchedBy = (ids: readonly string[]) => alerts.alerts.filter(a => a.on && a.list && ids.includes(a.list)).length;
  const rowActs: RowActs = { lists, at: watchlist?.id ?? '', instruments: byId, flags, onFlags: saveFlags, onCompare: compareWith, onCompareAll: compareAll, onAlert: symbol => { set({ symbol }); newAlert(feed.quotes.get(symbol)?.last); }, onCopy: copyWatch, onMove: moveWatch, onRemove: ids => saveList(list.filter(x => !ids.includes(x))), onOrder: saveList,
    compared: id => { const on = pane.compare.some(c => c.id === id); return { on, off: isSpread(active?.id ?? '') ? NO_PERCENT : !active || id === active.id ? '图上正在看这个品种，不能和自己对比。' : !on && pane.compare.length >= MAX_COMPARED ? `最多对比 ${MAX_COMPARED} 个品种，先去掉一个。` : '' }; } };
  /** 手机版没有顶上那一排，在自己的菜单里列出来 */
  const linkedSet = marksOf(pane.set), linkedTo = linkedSet ? { linked: linkedSet.id } : {};
  /** 正在用一个指标布局时，菜单里多出来的两件事 */
  const moreOf = (t: Template, close: () => void) => <Linked name={t.name} others={tabs.all.some(x => x.id !== tabs.at && x.grid.panes.some((p, n) => n < LAYOUTS[x.grid.layout].count && p.set !== t.id))} onAll={() => { close(); spreadMarks(t); }} onStop={() => { close(); stopMarks(); }} />;
  const tabsFor: TabTools = { list: tabList.map(t => ({ id: t.id, grid: t.grid, name: t.name ?? templates?.find(x => x.id === t.layout)?.name, own: !!t.name })), at: tabs.at, go: goTab, add: newTab, copy: () => copyTab(), close: closeTab, move: (id, to) => setTabs(t => moveTab(t, id, to)), rename: renameTab, reopen: shutCount ? reopen : undefined };
  return <Reach value={reach}><Shelf value={shelfOf}><QuickTemplates value={quick}><div className={`app ${side ? '' : 'wide'} ${view.rail ? '' : 'norail'} ${tabRow && look.tabs ? 'tabbed' : ''} ${secret ? 'secret' : ''}`} style={{ '--side': `calc(${width}px*var(--zoom,1))`, '--need': `calc(${need}px*var(--zoom,1))` } as CSSProperties}>
    {tabRow && look.tabs && <TabBar tabs={tabsFor.list} at={tabs.at} instruments={byId} onGo={goTab} onClose={closeTab} onMove={tabsFor.move} onNew={newTab} onBlank={blankTab} onCopy={copyTab} onRename={renameTab} onReopen={tabsFor.reopen} layouts={recentLayouts(layouts, recents, layouts.length).filter(t => t.id !== opened.id && !tabs.all.some(x => x.id !== tabs.at && x.layout === t.id))} about={aboutOf} onLayout={layoutTab} onAll={() => setAsking('open')} />}
    <TopBar tabs={tabsFor} menu={<MainMenu onMe={() => setMeOpen(true)} onBoard={setBoard} view={view} set={set} onFind={() => setFinding(true)} onSetup={() => setSetup(true)} onBackup={() => setSetup('backup')} onUpdate={() => { setSetup('update'); act('check'); }} onSync={() => setSetup('sync')} onFull={flipFull} onKeys={() => setKeyList(true)} onHelp={() => setSetup('help')} />} history={<History line={timeline} onUndo={() => travel(true)} onRedo={() => travel(false)} />} templates={<TemplateMenu kind="indicators" actions={{ ...shelfOf, off: shelfOf.off || !scripts.ready }} className={`text isets ${linkedSet ? 'on' : ''}`} what="这张图的指标" trigger={<><Icon name="style" />指标布局<Icon name="down" /></>} now={() => quick.now('indicators') ?? {}} detail={t => <small>{countOf(t.body)}</small>} onUse={applyIndicators} {...linkedTo} {...(linkedSet && { more: close => moreOf(linkedSet, close) })} />} onSetup={() => setSetup(true)} instrument={active} view={view} set={set} onSearch={() => setSearch('')} onIndicators={() => setListing(true)} onCompare={() => active && isSpread(active.id) ? setNotice(NO_PERCENT) : setComparing(true)} comparing={pane.compare.length} onAlert={() => newAlert()} replaying={playing.on || playing.picking || playing.loading} onReplay={() => { if (replay.active) replay.exit(); else { layer.leave(); replay.pick(); } }} grid={grid} onLayout={changeLayout} layouts={<LayoutsMenu all={layouts} current={saved} about={aboutOf} onOpen={applyLayout} off={!templates || !scripts.ready} auto={opened.auto} onAuto={setAuto} changed={dirty} recent={recents} onSave={saveLayout} onAsk={setAsking} onRename={renameLayout} onDrop={dropTemplate} onMarks={marksFrom} sets={close => <TemplateList kind="indicators" actions={{ ...shelfOf, off: shelfOf.off || !scripts.ready }} what="这张图的指标" now={() => quick.now('indicators') ?? {}} detail={t => <small>{countOf(t.body)}</small>} onUse={applyIndicators} {...linkedTo} {...(linkedSet && { more: moreOf(linkedSet, close) })} close={close} />} />} onShot={shoot} onLink={copyLink} onShare={shareLink} onFill={fillPanes} onSync={changeSync} pine={coding !== undefined} onPine={() => coding === undefined ? openCode() : setCoding(undefined)} />
    <DrawBar notes={look.toolNotes} layer={layer} tools={view.tools} onTools={tools => set({ tools })} shown={view.showTools} onShown={showTools => set({ showTools })} extras={{ count: pane.items.length + scripts.scripts.filter(s => s.on).length, veiled: !!pane.veil, onVeil: veil, onClear: lines => clearAll.current(lines) }} cursor={view.cursor} onCursor={cursor => set({ cursor })} replaying={replay.active} />
    <main className="main">
      {active ? <div className="stage">
        <RecoveredBar onBackup={() => setSetup('backup')} />
        {!feedState.connected && <div className="warn" role="status">本机服务已断开，正在重连。图上是断开前的数据。</div>}
        <div className="decks">{[...decks.values()].map(d => { const now = d === deck, g = now ? grid : tabs.all.find(t => t.id === d.id)?.grid; if (!g) return null; return <div key={d.id} className={`deck ${now ? '' : 'away'}`} inert={!now} aria-hidden={!now || undefined}><Syncs value={syncOf(d)}><ChartGrid grid={g} solo={now && solo} onActive={now ? activate : NOTHING} onSize={size => edit(d, g => ({ ...g, ...size }))}>{n => {
          const p = g.panes[n]!, i = showOf(p.symbol), own = d.parts[n]!; if (!i) return needsKey(p.symbol) && reach ? <NoKey onSetup={() => setSetup('keys')} /> : <Unreached name={missingOf(p.symbol, reach)} error="" onNet={() => setSetup('net')} />;
          return <PaneChart pane={p} instrument={i} instruments={byId} layer={own.layer} engine={own.engine} replay={own.replay} readout={own.readout} actions={actionsOf(d)[n]!} script={script} skin={skin} range={now && range?.pane === n ? range : null} seek={now && seek && (seek.pane === n || seek.all) ? seek : null} status={statusOf(i)} warning={warningOf(i)} onLast={onLast} alerts={alerts.alerts} marks={marks} solo={chartsOf(g) > 1 ? now && solo && n === g.active : undefined} onSolo={turnSolo} />;
        }}</ChartGrid></Syncs></div>; })}</div>
        {undo && <UndoBar key={undoing.current.n} text={undo.text} onUndo={takeBack} onClose={() => setUndo(null)} />}
        {view.showTools && <FavoriteBar notes={look.toolNotes} layer={layer} tools={view.tools} at={view.toolsAt} onMove={toolsAt => set({ toolsAt })} onClose={() => set({ showTools: false })} />}
      </div> : <div className="stage">{needsKey(view.symbol) && reach ? <NoKey onSetup={() => setSetup('keys')} /> : <Unreached name={missingOf(view.symbol, reach)} error={error} onNet={() => setSetup('net')} />}</div>}
      {coding !== undefined && <PineEditor engine={engine} current={coding} onCurrent={setCoding} onInputs={setTuning} onDrop={(id, forever) => actions[at]!.legend.dropScript(id, forever)} onTest={openTest} onScreen={screenBy} onClose={() => setCoding(undefined)} />}
      {showTest && <BacktestPanel key={tested.id} engine={engine} id={tested.id} all={strategies} digits={active?.pricePrecision ?? 2} ratio={!!active?.legs} onPick={openTest} onInputs={setTuning} onSeek={from => setSeek(r => ({ from, id: (r?.id ?? 0) + 1, pane: at }))} onClose={() => setTesting(null)} />}
      {showTable && active && <DataTable key={round} pane={pane} instrument={active} instruments={byId} engine={engine} scripts={scripts} readout={parts[at]!.readout} onSeek={from => setSeek(r => ({ from, id: (r?.id ?? 0) + 1, pane: at, jump: true, all: grid.sync.date }))} onClose={() => setTabling(false)} />}
      {showScreen && active && <Screener key={round} instruments={instruments} scripts={scripts.scripts} watch={watchSet} lists={lists} active={active.id} ask={screenAsk} onAsked={() => setScreenAsk(undefined)} onPick={pick} onToggle={id => saveList(list.includes(id) ? list.filter(x => x !== id) : joined(id))} onClose={() => setScreening(false)} />}
      {showDock && <ScriptTables key={round} docked={docked} scripts={scripts} onBack={id => actions[at]!.legend.dock(id, false)} onClose={() => setDocking(false)} />}
      <BottomBar docking={docked.length ? showDock : undefined} onDock={() => showDock ? setDocking(false) : openDock()} tabling={showTable} onTable={() => showTable ? setTabling(false) : openTable()} info={info} onGoTo={() => setGoing(true)} error={error || notice || scripts.error} testing={strategies.length ? showTest : undefined} onTest={() => showTest ? setTesting(null) : openTest((tested ?? strategies[0]!).id)} onRange={(interval, from) => { set({ interval }); setRange(r => ({ from, id: (r?.id ?? 0) + 1, pane: at })); }} />
    </main>
    <SideEdge open={!!side} width={width} onWidth={sideWidth => set({ sideWidth })} onToggle={() => set({ side: side ? null : lastSide.current })} />
    {side === 'list' && <Stack key={round} items={[
      { id: 'list', weight: 1.3, node: <Watchlist lists={lists} current={watchlist} onOpen={id => set({ list: id })} onSave={saveWatch} onDrop={dropWatch} onManage={() => setManaging(true)} watched={watchedBy} acts={rowActs} onExport={exportWatch} onForeign={exportForeign} onImport={importWatch} onAlertAll={id => newAlert(undefined, undefined, undefined, id)} active={active?.id ?? ''} onPick={pick} onChange={saveList} onAdd={openAdd} onWide={() => setWide(true)} details={view.showDetails} onDetails={() => set({ showDetails: !view.showDetails })}
        notes={notes} onNotes={saveNotes} look={view.watch} onLook={watch => set({ watch })} /> },
      view.showDetails && active && { id: 'details', weight: 1, node: secret ? <section className="panel hush"><p className="note">正在回放，先不显示现在的价格，免得看到后来怎么走。</p><button className="b text line" onClick={() => setPeek(true)}>还是显示</button></section> : <Details hidden={view.hiddenCards} onHidden={hiddenCards => set({ hiddenCards })} onClose={() => set({ showDetails: false })} note={notes[active.id]} instrument={active} price={shownPrice} status={statusOf(active)} /> },
    ].filter(x => !!x)} />}
    {side && side !== 'list' && <aside key={round} className="side">
      {side === 'alerts' && <AlertPanel active={active} lists={lists} onList={list => set({ side: 'list', list })} state={alerts} instruments={byId} onNew={() => newAlert()} onEdit={setAlerting} onDropped={a => droppedAlert.current(a)} onPick={(symbol, interval) => set({ symbol, interval })} />}
      {side === 'objects' && active && <ObjectPanel pane={pane} instrument={active} instruments={byId} layer={layer} engine={engine} scripts={scripts} readout={parts[at]!.readout} actions={actions[at]!} script={script} belled={belled} onAlert={id => newAlert(undefined, id)} onGo={drawing => setSeek(r => ({ from: 0, id: (r?.id ?? 0) + 1, pane: at, jump: true, drawing }))} />}
      {side === 'dues' && <CalendarPanel onAway={() => setSetup('away')} lists={lists} list={watchlist?.id} instruments={byId} active={active?.id} onPick={symbol => set({ symbol })} />}
      {side === 'book' && active?.legs && <section className="panel book" aria-label="盘口、深度和成交"><div className="ph"><h2>{active.code}</h2></div><p className="note">{KIND_LABEL[active.kind]}是算出来的，没有盘口和成交。可以分别看每一个的：</p>{active.legs.map(l => <button key={l.id} className="b text leg" onClick={() => set({ symbol: l.id })}>打开 {l.code} · {sourceOf(l.id)}</button>)}</section>}
      {side === 'book' && active?.kind === 'index' && <section className="panel book" aria-label="盘口、深度和成交"><div className="ph"><h2>{active.code}</h2></div><p className="note">这是指数本身，不能交易，所以没有盘口和成交。</p></section>}
      {side === 'book' && active && noBook(active) && <section className="panel book" aria-label="盘口、深度和成交"><div className="ph"><h2>{active.code}</h2></div><p className="note">免费的数据里没有它的盘口和成交。想看的话，可以搜同一个名字的合约。</p></section>}
      {side === 'book' && secret && <section className="panel hush"><p className="note">正在回放，先不显示现在的价格，免得看到后来怎么走。</p><button className="b text line" onClick={() => setPeek(true)}>还是显示</button></section>}
      {side === 'book' && !secret && active && !active.legs && active.kind !== 'index' && !noBook(active) && <BookPanel key={active.id} instrument={active} price={shownPrice} status={statusOf(active)} />}
    </aside>}
    <nav className="rail" aria-label="侧边面板">
      {([['list', 'list', '自选列表和品种详情'], ['alerts', 'bell', '提醒'], ['objects', 'layers', '图上内容和数据窗口'], ['book', 'book', '盘口和成交'], ['dues', 'calendar', '财报和经济日历']] as const).map(([k, icon, t]) => <button key={k} className={`b ${side === k ? 'on' : ''}`} aria-pressed={side === k} aria-label={t} title={side === k ? `收起${t}` : t}
        onClick={e => { set({ side: side === k ? null : k }); /* 用鼠标点的不留焦点框，免得像还选着 */ if (e.detail) e.currentTarget.blur(); }}><Icon name={icon} />{k === 'alerts' && alerts.fresh > 0 && <Count n={alerts.fresh} />}</button>)}
      <button className={`b ${showScreen ? 'on' : ''}`} aria-pressed={showScreen} aria-label="筛选器" title={showScreen ? '收起筛选器' : '筛选器：在图的下面打开，全部品种按涨跌和成交额排序，或者看热力图'} onClick={e => { if (showScreen) setScreening(false); else openScreen(); if (e.detail) e.currentTarget.blur(); }}><Icon name="filter" /></button>
      <MoreTools tools={[{ id: 'today', name: '今日概览', icon: 'details', run: () => setBoard('today') }, { id: 'yields', name: '国债收益率曲线', icon: 'chart', run: () => setBoard('yields') }, { id: 'options', name: '期权链（BTC、ETH）', icon: 'table', run: () => setBoard('options') }, { id: 'watch', name: '自选表放大成整页', icon: 'full', off: !watchlist, run: () => setWide(true) }, { id: 'replay', name: '回放', icon: 'replay', on: replay.active, run: flipReplay }, { id: 'compare', name: '对比品种', icon: 'compare', run: startCompare }, { id: 'shot', name: '截图并保存', icon: 'camera', run: () => shoot('save', false) }, { id: 'goto', name: '跳到某一天', icon: 'calendar', run: () => setGoing(true) }, { id: 'keys', name: '快捷键', icon: 'keys', run: () => setKeyList(true) }]} />
    </nav>
    <div className="corner"><UpdatePop />{!NEW && <BrowserTip />}
    <AlertPopups alerts={alerts.alerts} instruments={byId} toast={alerts.toast} volume={alerts.volume} hide={!look.popStay} onPick={(symbol, interval) => set({ symbol, interval })} onEdit={setAlerting} /></div>
    {listing && <IndicatorDialog onScreen={screenBy} settings={indicators} scripts={scripts} panes={crowd} onScript={putOn} onCode={id => { setListing(false); if (id === null) setCoding(null); else openCode(id); }} onDrop={id => { if (coding === id) setCoding(scripts.scripts.find(x => x.id !== id)?.id ?? null); actions[at]!.legend.dropScript(id, true); void import('./panels/PineEditor.tsx').then(m => m.forget(id)); }} onAdd={code => change(all => refuse(code, all, crowd) ? all : [...all, fresh(code, all)])} onStar={star} interval={view.interval} onTake={id => actions[at]!.legend.remove(id)} onClose={() => setListing(false)} />}
    {base && <IndicatorDialog key={onto} onScreen={screenBy} settings={hostSide ? { ...indicators, items: hostSide.lines! } : indicators} scripts={scripts} panes={hostSide ? crowd - hostSide.lines!.filter(isSub).length + pane.items.filter(isSub).length : crowd} on={baseCode ? { ...baseCode.lines[0]!, name: baseCode.name } : base} onScript={() => ''} onCode={() => {}} onDrop={() => {}} onTake={() => {}} onAdd={code => {
      setOnto(null); if (hostSide && hostSide.lines!.length >= MAX_LINES) return setNotice(`每个对比品种最多 ${MAX_LINES} 个指标`);
      const a = create(code, hostSide?.lines ?? pane.items, base); if (hostSide) { setMatched(setLines(hostSide, [...hostSide.lines!, a])); setMatching({ id: hostSide.id, line: a.id, only: true }); return; } change(all => [...all, a]); setEditing(a.id);
    }} onStar={star} onClose={() => setOnto(null)} />}
    {matched && !matching?.line && <CompareEditor key={matched.id} item={matched} name={byId.get(matched.id)?.code ?? codeOf(matched.id)} onChange={setMatched} onLine={a => setMatching({ id: matched.id, line: a.id })} onDrop={a => actions[at]!.legend.remove(a.id)} refuse={code => crowded(code, pane.items, crowd)} onClose={() => setMatching(m => m?.line ? m : null)} />}
    {matched && matchLine && <IndicatorEditor key={matchLine.id} item={matchLine} items={matched.lines!} own={lineInk(matched, matchLine)} overlay={slotOf(matchLine, matched.lines!) === MAIN} {...(slotOf(matchLine, matched.lines!) !== MAIN && { frames: pane.frames?.[matchLine.id], onFrames: (v: string | undefined) => actions[at]!.legend.frames(matchLine.id, v) })} title={`${byId.get(matched.id)?.code ?? codeOf(matched.id)} 的${indicatorOf(matchLine.code)!.name}`} onChange={a => setMatched(setLines(matched, matched.lines!.map(x => x.id === a.id ? a : x)))} onClose={() => setMatching(matching!.only ? null : { id: matched.id })} />}
    {edited && <IndicatorEditor key={edited.id} item={edited} items={indicators.items} lines={pineLines} frames={pane.frames?.[edited.id]} onFrames={v => actions[at]!.legend.frames(edited.id, v)} interval={pane.interval} custom={view.custom} onRival={() => setRival(edited.id)} onChange={a => change(all => all.map(x => x.id === a.id ? a : x))} onClose={() => setEditing(null)} />}
    {rival && <Search onFresh={takeStock} initial="" title="和哪个品种比" instruments={instruments} watch={new Set(list)} onPick={(id: SymbolId) => { const i = byId.get(id); if (isPair(id) || !i) setNotice('只能和单个品种比，不能用比值和价差'); else change(all => all.map(x => x.id === rival ? { ...x, with: { id, code: i.code } } : x)); setRival(null); }} onToggle={id => saveList(list.includes(id) ? list.filter(x => x !== id) : joined(id))} onClose={() => setRival(null)} />}
    {tuning && scripts.scripts.some(s => s.id === tuning) && <PineInputs key={tuning} engine={engine} id={tuning} frames={pane.frames?.[tuning]} onFrames={v => actions[at]!.legend.frames(tuning, v)} onArt={mark => { setTuning(null); setArting({ id: tuning, mark }); }} nameOf={id => byId.get(id)?.code ?? codeOf(id)} onClose={() => setTuning(null)} />}
    {arting && <ArtEditor key={`${arting.id} ${arting.mark}`} engine={engine} {...arting} onClose={() => setArting(null)} />}
    {alerting !== undefined && active && <AlertDialog key={alerting?.id ?? 'new'} alert={alerting} copied={!!alerting && !alerts.alerts.some(a => a.id === alerting.id)} instrument={byId.get(alerting?.symbol ?? aside?.id ?? active.id)} first={(a => a && !aside ? everyOf(a, indicators.items) : undefined)(indicators.items.find(a => a.id === alertOn))} interval={view.interval} custom={view.custom} at={alerting ? undefined : alertAt} on={alerting ? undefined : aside?.lines?.find(a => a.id === alertOn) ?? indicators.items.find(a => a.id === alertOn) ?? scripts.scripts.find(s => s.id === alertOn) ?? layer.state().items.find(d => d.id === alertOn)} to={alerting ? undefined : alertList} lists={lists} drawings={alerting && alerting.symbol !== active.id || aside ? [] : [...layer.state().items].reverse().filter(d => canAlert(d.tool))} log={pane.scale === 'log' && !pane.compare.length} price={aside || alerting && alerting.symbol !== active.id ? undefined : shownPrice} indicators={aside?.lines ?? indicators.items} scripts={scripts.scripts} lines={pineLines} onAway={() => setSetup('away')} onSaved={() => { set({ side: 'alerts' }); setAlerting(undefined); }} onClose={() => setAlerting(undefined)} />}
    {going && active && <GoTo interval={pane.interval} together={LAYOUTS[grid.layout].count > 1 ? grid.sync.date : null} onTogether={date => setGrid(g => ({ ...g, sync: { ...g.sync, date } }))} onGo={from => setSeek(r => ({ from, id: (r?.id ?? 0) + 1, pane: at, jump: true, all: grid.sync.date }))} onClose={() => setGoing(false)} />}
    {asking && asking !== 'open' && <LayoutName key={asking} what={asking} all={layouts} current={saved} onDone={name => nameLayout(asking, name)} onClose={() => setAsking(null)} />}
    {asking === 'open' && <LayoutList all={layouts} current={saved} about={aboutOf} recent={recents} onOpen={applyLayout} onRename={renameLayout} onDrop={dropTemplate} onClose={() => setAsking(null)} />}
    {finding && <Commands all={commands()} onClose={() => setFinding(false)} />}
    {keyList && <Shortcuts onClose={() => setKeyList(false)} />}
    {memo && <NoteDialog key={memo} code={byId.get(memo)?.code ?? memo} value={notes[memo] ?? ''} onSave={v => { const { [memo]: _, ...rest } = notes; saveNotes(v ? { ...rest, [memo]: v } : rest); }} onClose={() => setMemo(null)} />}
    {typing !== null && <IntervalJump first={typing} onSearch={setSearch} onPick={i => { const have = [...INTERVALS, ...view.custom].includes(i); set({ interval: i, ...(!have && { custom: sortIntervals([...view.custom, i]) }) }); }} onClose={() => setTyping(null)} />}
    {managing && watchlist && <Lists acts={rowActs} current={watchlist} onOpen={id => set({ list: id })} onSave={saveWatch} onDrop={dropWatch} onOrder={orderWatch} onWipe={wipeWatch} onAdd={openAdd} onExport={exportWatch} onForeign={exportForeign} onImport={importWatch} watched={watchedBy} notes={notes} onNotes={saveNotes} said={error || notice ? { text: error || notice, bad: true } : undo ? { text: undo.text, undo: takeBack } : info ? { text: info } : null} onClose={() => setManaging(false)} />}
    {wide && watchlist && <WatchPage list={watchlist} acts={rowActs} active={active?.id ?? ''} notes={notes} onNotes={saveNotes} look={view.watch} onLook={watch => set({ watch })} onPick={pick} onAdd={openAdd} onClose={() => setWide(false)} />}
    {markup && <Markup picture={markup.picture} onCopy={made => keepPicture('copy', made, markup.name)} onSave={made => keepPicture('save', made, markup.name)} onClose={() => setMarkup(null)} />}
    {greeting && active && !setup && <Welcome onSearch={() => setSearch('')} onIndicator={() => setListing(true)} onAlert={() => newAlert()} onSync={() => setSetup('sync')} onClose={() => setGreeting(false)} />}
    {board === 'today' && <Today instruments={instruments} byId={byId} list={watchlist} events={alerts.events} onPick={pick} onClose={() => setBoard(null)} />}{board === 'yields' && <Yields onClose={() => setBoard(null)} />}{board === 'options' && <Options first={active?.underlying} onClose={() => setBoard(null)} />}
    {meOpen && <MeDialog onClose={() => setMeOpen(false)} />}
    {setup && <ChartSettings volume={alerts.volume} first={setup !== true ? setup : ['footprint', 'tpo'].includes(pane.type) ? 'flow' : 'candle'} onRestore={goBack} skin={skin} templates={shelfOf} onChange={setDraft} lock={pane.lock} noLock={pane.compare.length > 0} onSave={lock => set({ look, ...(lock !== pane.lock && { lock }) })} onClose={() => { setSetup(false); setDraft(null); }} onKeys={() => setKeyList(true)} />}
    {comparing && active && <Search onFresh={takeStock} initial="" instruments={instruments} watch={new Set(list)} compare={{ main: active.id, have: new Set(pane.compare.map(c => c.id)), most: MAX_COMPARED }} onPick={compareWith} onToggle={() => {}} onClose={() => setComparing(false)} />}
    {adding && <Search onFresh={takeStock} initial="" adding={spot?.startsWith('#') ? `会放进“${spot.slice(1)}”。` : spot ? `会放在 ${byId.get(spot)?.code ?? spot} 下面。` : list.some(x => x.startsWith('#')) ? '会放进同一类的那一组。' : '会放在最下面。'} instruments={instruments} watch={new Set(list)} onPick={addWatch} onToggle={id => list.includes(id) ? saveList(list.filter(x => x !== id)) : addWatch(id)} onClose={() => setAdding(false)} />}
    {search !== null && <Search onFresh={takeStock} initial={search} instruments={instruments} watch={new Set(list)} onPick={pick} onToggle={id => saveList(list.includes(id) ? list.filter(x => x !== id) : joined(id))} onClose={() => setSearch(null)} />}
  </div></QuickTemplates></Shelf></Reach>;
}
