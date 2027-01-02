import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type MouseEvent, type PointerEvent, useContext } from 'react';
import { dispose, init, type Chart as KChart, type KLineData, type Period } from 'klinecharts';
import { houseOf, intervalMs, isCap, isSpread, isUsStock, nextTime, type Alert, type Candle, type Drawing, type Instrument, type Interval } from '@om/shared';
import { getCompany, getFlow, getPage, getPoints } from '../lib/api.ts';
import { recent } from '../lib/recent.ts';
import { useClose } from '../lib/closes.ts';
import { axisDate, isWhole, useZone, zoneOf } from '../lib/dates.ts';
import { Compare } from './compare.ts';
import { Outside } from './outside.ts';
import { CompareLegend, type CompareActions } from './CompareLegend.tsx';
import type { PaneView } from '../lib/panes.ts';
import { guestsOf, nameOf, type Compared } from '../lib/compared.ts';
import { EN } from '../lib/words.ts';
import { AxisButtons } from './AxisButtons.tsx';
import { applyAxis, isScaled, plotOf, frameOf, ratioOf, relayout, resetScale, resetView, rightOf, barFor, keepRight, setRight, toLatest, roomFor, skipFlat, sideAxes, type Scale } from './axis.ts';
import { boxes, flows, repaint, setForm } from './forms.ts';
import { Flow } from './flow.ts';
import { zoom } from './zoom.ts';
import { ZoomBox } from './ZoomBox.tsx';
import { backdrop, colorIn, inkOn, moveOf, type Skin, type Switch } from './look.ts';
import { AxisPlus } from './AxisPlus.tsx';
import { DayMarks, LONGEST, SessionBack } from './Sessions.tsx';
import { applyLayers, applyStack, homesOf, lineup, inFrame, stacked, type Stacking } from './stack.ts';
import { folding, PaneButtons, paneName, type PaneSpot } from './IndicatorMenu.tsx';
import { useCompany } from '../panels/DetailCards.tsx';
import { useEcon } from '../lib/econ.ts';
import { bellMarks, companyMarks, paperMarks, econMarks, usePayouts } from './dayMarks.ts';
import { artsAt, paneId } from '../pine/layer.ts';
import { Watermark } from './Watermark.tsx';
import { Tags } from './tags.ts';
import { useDaily } from '../lib/daily.ts';
import { blockOf } from './tpo.ts';
import { chartStyles, madeOf, paintOf, roomOf, type ChartType } from './styles.ts';
import type { DrawingLayer } from './drawings.ts';
import { DrawingToolbar } from '../panels/DrawBar.tsx';
import { gather, MOST, type Replay } from './replay.ts';
import { barAt, lastBefore, Syncs } from './crossSync.ts';
import { followLive } from './live.ts';
import { tighten } from './tight.ts';
import { useVia, via } from '../lib/via.ts';
import { Bars, timeless, type Made } from './heikin.ts';
import { PriceLine } from './priceLine.ts';
import { NavButtons } from './NavButtons.tsx';
import { paintIn } from './look.ts';
import { AlertLines, shownAlerts } from './alertLines.ts';
import { PaperHeld, usePaperHeld } from './PaperHeld.tsx';
import { QuickTrade } from './PaperTags.tsx';
import { ChartMenu, type Spot } from './ChartMenu.tsx';
import { feed as wire } from '../lib/feed.ts';
import { withKey } from '../lib/keys.ts';
import { Badge, Icon } from '../ui/Icon.tsx';
import { DayChange } from './DayChange.tsx';
import { PhaseChip } from '../ui/PhaseChip.tsx';
import { offScreen, spanOf } from './drawingText.ts';
import type { Readout } from './readout.ts';
import { landing } from './jump.ts';
import { pictures } from './snapshot.ts';
import { countdown, type RangeRequest, type SeekRequest } from './range.ts';
import { isShare, FUTURE_NOTE, PACE, CAP_NOTE, INDEX_NOTE, MARK_NOTE, changeText, compact, fixed, intervalLabel, KIND_LABEL, sourceOf, STATUS_LABEL, tone, moneyOf } from '../lib/labels.ts';
import type { FeedStatus, SymbolId } from '@om/shared';
import { useHold, type EngineState, type ScriptEngine } from '../pine/engine.ts';
import { IndicatorLegend, type LegendActions, type ScriptActions } from './IndicatorLegend.tsx';
import { isOverlay, isSub, keepHeights, paneOf, plainName, quietOf, readings, resizePanes, pineOf, syncIndicators, type Added } from './indicators.ts';

const UNITS = { m: 'minute', h: 'hour', d: 'day', w: 'week', M: 'month' } as const;
const periodOf = (i: Interval): Period => ({ type: UNITS[i.at(-1) as keyof typeof UNITS], span: parseInt(i) });
const toBar = ({ time, ...c }: Candle): KLineData => ({ timestamp: time, ...c });

interface Props { instrument: Instrument; interval: Interval; type: ChartType; scale: Scale; /** 指标全部先不显示 */ veil: boolean; flip: boolean; only: boolean; lock: number | null; compared: Compared[]; comparing: CompareActions; instruments: Map<SymbolId, Instrument>; onAxis: (v: Partial<PaneView>) => void; onSwap: (id: SymbolId) => void; skin: Skin; range: RangeRequest | null; /** 跳到这个时间 */ seek: SeekRequest | null; status: FeedStatus; replay: Replay; /** 数据窗口从这里读 */ readout: Readout; layer: DrawingLayer; indicators: Added[]; frames: Readonly<Record<string, string>> | undefined; stack: Stacking | undefined; folded: boolean; legend: LegendActions; engine: ScriptEngine; scripts: EngineState; script: ScriptActions; onLast: (id: string, price: number) => void; alerts: Alert[]; marks: Marks; /** 几张图时，这张是不是放大到占满。只有一张图时不给 */ solo?: boolean | undefined; onSolo: () => void }
/** 图上的价格提醒能做的事 */
export interface Marks { add: (price?: number, on?: string) => void; edit: (a: Alert) => void; move: (a: Alert, value: number) => Promise<unknown>; remove: (a: Alert) => void; say: (text: string) => void; /** 打开设置，可以指定哪一页 */ setup: (page?: 'axis' | 'legend') => void; /** 打开表格 */ table: () => void; /** 价格轴换到另一边 */ side: () => void; /** 开关外观里的一项 */ flip: (k: Switch) => void; /** 打开图上内容 */ tree: () => void; /** 去掉这张图的全部指标 */ clear: () => void }
type State = { kind: 'loading' | 'ready' | 'empty' } | { kind: 'error'; message: string };

type Shown = { bar: KLineData; prev: KLineData | undefined };

const bornText = (t: number) => { const d = new Date(t); return EN ? `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}` : `${d.getUTCFullYear()} 年 ${d.getUTCMonth() + 1} 月`; };
export function Chart({ instrument, interval, type, scale, veil, flip, only, lock, compared, comparing, instruments, onAxis, onSwap, skin, range, seek, status, replay, readout, layer, indicators: mine, frames, stack = LOOSE, folded, legend, engine, scripts, script, onLast, alerts, marks, solo, onSolo }: Props) {
  /** 图上写几位小数。算砖块大小和存画线还是用品种自己的 */
  const { cross: crossSync, time: timeSync } = useContext(Syncs), p = skin.look.digits ?? instrument.pricePrecision, seen = useMemo(() => p === instrument.pricePrecision ? instrument : { ...instrument, pricePrecision: p }, [instrument, p]);
  const compareName = useCallback((id: SymbolId) => nameOf(id, [instrument.id, ...compared.map(c => c.id)], x => instruments.get(x)?.code ?? x, sourceOf), [instrument.id, compared, instruments]);
  /** 对比品种上单独一格的指标，和主图自己的一起排格子 */
  const guests = useMemo(() => guestsOf(compared, id => ({ code: compareName(id), digits: instruments.get(id)?.pricePrecision ?? 2 })), [compared, compareName]), chosen = useMemo(() => guests.length ? [...mine, ...guests] : mine, [mine, guests]);
  /** 这个周期不显示的指标和脚本 */
  const quiet = useMemo(() => { const off = new Set(Object.entries(frames ?? {}).filter(([, f]) => !inFrame(f, interval)).map(([id]) => id)); if (veil) for (const x of [...chosen, ...scripts.scripts.filter(s => s.on)]) off.add(x.id); return new Set([...off, ...quietOf(chosen, id => off.has(id))]); }, [frames, interval, chosen, veil, veil && scripts.scripts]), indicators = useMemo(() => quiet.size ? chosen.map(a => quiet.has(a.id) ? { ...a, hidden: true } : a) : chosen, [chosen, quiet]);
  /** 并进别处的格子现在画在哪。脚本算完才有格子 */
  const slots = [...chosen.filter(isSub).map(a => `ind_${a.id}`), ...scripts.scripts.filter(s => s.on && scripts.runs[s.id]?.pane).map(s => paneId(s.id))].join(' '), homes = useMemo(() => { const all = slots.split(' '); return homesOf(stack, id => all.includes(id)); }, [stack, slots]);
  /** 鼠标在哪个指标格子里，和占满整张图的格子 */
  const [over, setOver] = useState<string | null>(null), [big, setBig] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null), chart = useRef<KChart | null>(null);
  /** 画着本机存的，最新几根还没补上。slow 是没取到，正在重试 */
  const [behind, setBehind] = useState<false | 'now' | 'slow'>(false);
  const [state, setState] = useState<State>({ kind: 'loading' }), { on: past, picking, paper } = useSyncExternalStore(replay.subscribe, replay.state);
  const [shownBar, setShownBar] = useState<Shown | null>(null), hover = useRef<number | undefined>(undefined);
  /** 指标的数值要等图表库算完、排好版再读，所以下一帧再刷新 */
  const [, setFrame] = useState(0), frame = useRef(0);
  const refresh = () => { cancelAnimationFrame(frame.current); frame.current = requestAnimationFrame(() => setFrame(n => n + 1)); };
  const pending = useRef<RangeRequest | null>(null);
  /** 竖线锁在哪个时间。place 是把它放回去 */
  const pin = useRef<number | null>(null), [pinned, setPinned] = useState(false), place = useRef({ now: () => {}, x: (): number | undefined => undefined });
  /** 最早的一根在画面里，而且再也没有更早的。born 是它的时间 */
  const [start, setStart] = useState<{ x: number; born: number } | null>(null), atStart = useRef(() => {});
  /** 最新的 K 线滚出画面了 */
  const [away, setAway] = useState(false), [menu, setMenu] = useState<Spot | null>(null), legendBox = useRef<HTMLDivElement>(null);
  /** 背景改得和主题明暗相反时，图上的颜色会换一套，所以从图上读，不从整个页面读 */
  const [css] = useState(() => (name: string) => getComputedStyle(box.current ?? document.documentElement).getPropertyValue(name).trim());
  const act = useRef(marks); act.current = marks;
  const [lines] = useState(() => new AlertLines(() => act.current, on => on ? paintIn(now.current.skin, 'alert', css) : css('--mute')));
  /** 模拟账户的持仓和挂单 */
  const mock = usePaperHeld(instrument, past, css, () => now.current.seen.pricePrecision), { lines: paperLines } = mock;
  const [real] = useState(() => new PriceLine(() => { const t = lastTime.current; return t === undefined ? '' : countdown(nextTime(now.current.interval, t) - Date.now() - wire.state.off); }, up => {
    const { look, theme } = now.current.skin, own = look.colors[theme], key = up ? 'up' : 'down', c = colorIn(own, key), color = c.startsWith('--') ? css(c) : c;
    return { color, ink: inkOn(color, !!own[key]), line: look.lastLine, tag: look.lastTag, name: look.lastTag && look.lastName ? now.current.instrument.code : '', left: look.countdown };
  }));
  const lastPrice = useRef<number | undefined>(undefined), lastTime = useRef<number | undefined>(undefined), [brick, setBrick] = useState(0), zooming = useSyncExternalStore(zoom.subscribe, zoom.state).on;
  const prevClose = useRef<number | undefined>(undefined), lastBell = useRef<number | undefined>(undefined), /** 买一价和卖一价 */ best = useRef<{ bid?: number | undefined; ask?: number | undefined } | null>(null);
  // 对比的标签和别的标签要一起排，所以两个互相用到
  const [{ tags, compare }] = useState(() => { const tags: Tags = new Tags({
    css, prev: () => prevClose.current, usClose: () => lastBell.current, spread: () => now.current.skin.look.spreadTags,
    show: kind => { const { skin } = now.current, { look, theme } = skin, [line, tag] = ({ prev: ['prevClose', 'prevTag'], usClose: ['usLine', 'usTag'], edge: ['edgeLines', 'edgeTags'], bid: ['bidAsk', 'bidAskTags'], ask: ['bidAsk', 'bidAskTags'] } as const)[kind], color = paintIn(skin, kind, css), own = !!look.colors[theme][kind]; return { line: look[line], tag: look[tag], color, ink: own ? inkOn(color, true) : kind === 'bid' || kind === 'ask' ? '#ffffff' : css('--panel') }; },
    digits: () => now.current.seen.pricePrecision, quote: () => best.current,
    marks: () => { const k = chart.current, { indicators, skin, seen: instrument } = now.current; const { valueTags, valueNames } = skin.look; if (!k || !valueTags && !valueNames) return []; const named = (m: { label: string }, name: string) => ({ ...(valueNames && { name: m.label || name }), ...(!valueTags && { bare: true }) });
      return [...indicators.filter(a => !a.hidden && !isOverlay(a, indicators)).flatMap(a => readings(k, a, -1, instrument.pricePrecision, indicators).map(v => ({ ...v, ...named(v, a.code), pane: paneOf(a, indicators) }))), ...engine.marks(instrument.pricePrecision).map(v => ({ ...v, ...named(v, v.title) }))]; },
    price: () => { const { look } = now.current.skin; return lastPrice.current === undefined || !look.lastTag ? null : { value: lastPrice.current, left: look.countdown }; },
    compared: axis => compare.raw(axis),
  }), compare: Compare = new Compare({ page: (id, i, to, signal) => getPage(id, i, to, signal, to === undefined ? undefined : 2000), follow: followLive }, css, () => refresh(), axis => tags.placed('candle_pane', axis).filter(t => t.from === 'compare')); return { tags, compare }; });
  const [outside] = useState(() => new Outside({ page: (id, i, to, signal) => getPage(id, i, to, signal, to === undefined ? undefined : 2000, true), follow: followLive, points: (id, kind, period, to, signal) => getPoints(id, kind, period, to, signal), reports: (id, signal) => getCompany(id, signal).then(c => c?.history ?? []) }, () => refresh()));
  const [flow] = useState(() => new Flow({ flow: (id, from, have, after, signal) => getFlow(id, from, have, after, signal), page: (id, i, to, signal) => getPage(id, i, to, signal, 2000) }, () => { if (chart.current) repaint(chart.current); }));
  /** 换到平均 K 线要重新取数，取完回到原来看的地方 */
  const keep = useRef<number | null>(null);
  /** K 线不画到左上角的文字下面。光标在图上时文字会变长变短，先不动 */
  const room = useRef(0), makeRoom = () => {
    const k = chart.current, pane = k?.getSize('candle_pane')?.height, text = legendBox.current?.offsetHeight; if (!k || !pane || !text || hover.current !== undefined && pin.current === null) return;
    const top = roomFor(text + 24, pane); if (Math.abs(top - room.current) < 4) return;
    room.current = top; applyAxis(k, now.current.scale, now.current.flip, top, now.current, now.current.skin.look);
  };
  /** 点在品种名称、价格那几行上，选左上角显示什么 */
  const openTitle = (e: MouseEvent) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, price: undefined, drawing: undefined, alert: undefined, scaled: false, away: false, axis: false, title: true }); };
  const openMenu = (e: MouseEvent) => {
    e.preventDefault(); const k = chart.current, drawing = layer.take(), alert = lines.take(); if (!k || state.kind !== 'ready') return;
    // 正在画的时候，右键是取消
    if (layer.state().tool) return layer.pick(null);
    const r = box.current!.getBoundingClientRect(), main = frameOf(k), low = e.clientY - r.top, y = low - main.top, inside = y >= 0 && y < main.height, plot = plotOf(k), x = e.clientX - r.left - plot.left, out = x < 0 || x > plot.width, axis = inside && (now.current.skin.look.axisLeft ? x < 0 : x > plot.width), spot = out ? undefined : k.convertFromPixel([{ x }], { paneId: 'candle_pane' }), time = k.getDataList()[(Array.isArray(spot) ? spot[0] : spot)?.dataIndex ?? -1]?.timestamp, at = inside ? k.convertFromPixel([{ y }], { paneId: 'candle_pane' }) : undefined, value = (Array.isArray(at) ? at[0] : at)?.value;
    const title = !drawing && !alert && [...legendBox.current?.querySelectorAll('.lead>h1,.lead>p') ?? []].some(el => { const b = el.getBoundingClientRect(); return e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom; }); if (title) return openTitle(e);
    const where = out ? undefined : lineup(k).find(id => { const s = k.getSize(id); return s && s.height > 0 && low >= s.top && low < s.top + s.height; }), arts = where ? artsAt(k, where, x, low - k.getSize(where)!.top) : [];
    setMenu({ x: e.clientX, y: e.clientY, arts, foot: !out && low > r.height - (k.getSize('x_axis_pane')?.height ?? 0), price: value !== undefined && (value > 0 || isSpread(instrument.id)) ? +value.toFixed(instrument.pricePrecision) : undefined, drawing: drawing?.id, alert, scaled: isScaled(k), away, axis, ...(time !== undefined && { time }) });
  };
  /** 左上角显示十字光标所在的 K 线，没有光标时显示最后一根 */
  const showBar = () => {
    const d = chart.current?.getDataList() ?? [], i = hover.current !== undefined && d[hover.current] ? hover.current : d.length - 1;
    setShownBar(d[i] ? { bar: d[i], prev: d[i - 1] } : null); refresh();
  };
  const applyRange = () => {
    const k = chart.current, r = pending.current, width = k?.getSize('candle_pane', 'main')?.width;
    pending.current = null;
    if (!k || !r || !width) return;
    const n = k.getDataList().filter(b => b.timestamp >= r.from).length;
    if (!n) return;
    k.setBarSpace(Math.min(50, Math.max(1, barFor(k, width, n))));
    toLatest(k);
  };
  /** 这一根到什么时候为止。不按时间走的图形，一直到下一根为止 */
  const endOf = (t: number) => timeless(madeOf(now.current.type)) ? Infinity : nextTime(now.current.interval, t);
  /** 没加载到那么早时，先滚到最左边让图表库往前取，取到后再接着跳 */
  const seeking = useRef<number | null>(null), older = useRef(true);
  /** 用户选了日期。back 是原来看的地方，跳不到时回去 */
  const jump = useRef<{ back: number | null; drawing?: Drawing } | null>(null), [waiting, setWaiting] = useState(false), [mark, setMark] = useState<{ at: number; text: string } | null>(null);
  useEffect(() => { if (!mark) return; const t = setTimeout(() => setMark(null), 6000); return () => clearTimeout(t); }, [mark]);
  /** 图上现在是哪个品种的 K 线；换了品种同时要跳到某一刻的，等它到了再跳 */
  const loaded = useRef(''), later = useRef<{ id: string; at: number } | null>(null);
  /** 换周期后把这个时间放在最左边，不放中间 */
  const edge = useRef(false);
  const middle = (k: KChart, at: number) => { const r = k.getVisibleRange(); k.scrollToDataIndex(Math.min(k.getDataList().length - 1, at + Math.round((r.to - r.from) / 2))); };
  const stopJump = (why = '') => {
    const k = chart.current, j = jump.current; if (!k || !j) return; seeking.current = null; jump.current = null; setWaiting(false); if (why) act.current.say(why);
    if (j.back === null) toLatest(k); else middle(k, Math.max(0, k.getDataList().findIndex(b => b.timestamp >= j.back!)));
  };
  /** 把还没到的时间也放到中间 */
  const reveal = (k: KChart, time: number) => {
    const x = (k.convertToPixel({ timestamp: time }, { paneId: 'candle_pane' }) as { x?: number }).x, width = k.getSize('candle_pane', 'main')?.width; if (x !== undefined && width) k.scrollByDistance(width / 2 - x);
  };
  /** 时间对了，但价格离得太远，图上还是看不到 */
  const tellPrice = (d: Drawing) => requestAnimationFrame(() => {
    const k = chart.current, height = k?.getSize('candle_pane')?.height; if (!k || !height) return;
    const where = offScreen(d, (k.convertToPixel(d.points.map(p => ({ value: p.value })), { paneId: 'candle_pane' }) as { y?: number }[]).map(p => p.y), height); if (where) act.current.say(`这条画线的价格在画面${where}，按住价格轴上下拖就能看到`);
  });
  const inView = (k: KChart, s: { from: number; to: number }) => {
    const width = k.getSize('candle_pane', 'main')?.width ?? 0, [a, b] = k.convertFromPixel([{ x: width * 0.03 }, { x: width * 0.97 }], { paneId: 'candle_pane' }) as { timestamp?: number }[];
    return s.to >= (a?.timestamp ?? -Infinity) && s.from <= (b?.timestamp ?? Infinity);
  };
  const applySeek = (more = older.current) => {
    const k = chart.current, time = seeking.current, bars = k?.getDataList() ?? []; if (!k || time === null || !bars.length) return;
    const r = k.getVisibleRange();
    if (bars[0]!.timestamp > time && more) { k.scrollToDataIndex(Math.max(0, Math.min(bars.length, r.to - r.from) - 6)); if (jump.current) setWaiting(true); return; }
    seeking.current = null; const { at, off } = landing(bars, time, endOf); if (edge.current) { edge.current = false; k.scrollToDataIndex(Math.min(bars.length - 1, at + r.to - r.from - 1)); } else if (at < (r.to - r.from) / 2) /* 前面没有几根了，放中间左边会空一半 */ k.scrollToDataIndex(Math.min(bars.length - 1, Math.round(r.to - r.from) - 4)); else middle(k, at);
    if (!jump.current) return; const { drawing } = jump.current; jump.current = null; setWaiting(false);
    // 画线可以画到最后一根的右边
    if (drawing && off === 'late' && !replay.state().on) { reveal(k, time); return tellPrice(drawing); }
    if (drawing && !off) tellPrice(drawing);
    if (off) act.current.say(off === 'early' ? '那时候还没有数据，已跳到最早的一根' : replay.state().on ? '回放还没放到那时候，已跳到现在这一根' : '那时候还没有 K 线，已跳到最后一根');
    const there = bars[at]!.timestamp; requestAnimationFrame(() => setMark({ at: there, text: axisDate(there, isWhole(now.current.interval) ? 'YYYY-MM-DD' : 'YYYY-MM-DD HH:mm', true, isWhole(now.current.interval)) }));
  };
  atStart.current = () => {
    const k = chart.current, first = k?.getDataList()[0], made = madeOf(type); if (!k || !first || older.current || timeless(made) || replay.state().on || k.getVisibleRange().from > 0) return setStart(null);
    const x = (k.convertToPixel({ dataIndex: 0 }, { paneId: 'candle_pane' }) as { x?: number }).x, width = k.getSize('candle_pane', 'main')?.width ?? 0;
    setStart(was => x === undefined || x < -4 || x > width - 40 ? null : was && Math.abs(was.x - x) < 1 && was.born === first.timestamp ? was : { x, born: first.timestamp });
  };
  // 图表库的回调里总是读最新的品种和周期
  const now = useRef({ instrument, interval, onLast, indicators, scale, flip, only, lock, skin, type, seen });
  now.current = { instrument, interval, onLast, indicators, scale, flip, only, lock, skin, type, seen };

  useEffect(() => {
    const k = init(box.current!, { locale: EN ? 'en-US' : 'zh-CN', /* 足迹图一根里要写数字，得能放得很宽 */ layout: { barSpaceLimit: { min: 1, max: 260 } }, styles: chartStyles(type, now.current.skin, css) });
    if (!k) return;
    // 图表库自带的 Shift + 左右键会和挪画线一起动
    k.setHotkey({ exclude: ['scrollLeft', 'scrollRight'] }); /* 很小的数照原样写，不写成 0.0{3}12 */ k.setDecimalFold({ threshold: 99 }); tighten(k); chart.current = k; pictures.set(box.current!, k);
    if (import.meta.env.MODE === 'e2e') { const w = window as unknown as { testChart: KChart; testCharts?: KChart[] }; w.testChart = k; (w.testCharts ??= []).push(k); }
    let dragged: ReturnType<typeof setTimeout> | undefined, request = 0, abort = new AbortController(), stopLive: (() => void) | undefined, bars = new Bars('real'), /** 图上是存着的旧数据，最后一根不是现价 */ old = false, seenOn: { id: string; interval: Interval; past: boolean } | undefined;
    const showPrice = () => { const [before, c] = [bars.real().at(-2), bars.real().at(-1)]; lastPrice.current = c?.close; lastTime.current = c?.time; real.show(!old && bars.made !== 'real' && c ? { price: c.close, up: () => moveOf(c, before, now.current.skin.look.prevColor) >= 0, digits: now.current.seen.pricePrecision } : null); };
    setRight(k, now.current.skin.look.rightBars);
    k.setFormatter({ formatDate: ({ timestamp, template, type }) => axisDate(timestamp, template, type !== 'xAxis', isWhole(now.current.interval)), formatExtendText: ({ data, index }) => index === 0 ? now.current.instrument.code : countdown(nextTime(now.current.interval, data.timestamp) - Date.now() - wire.state.off) });
    // 图表库这里只传坐标，类型里写的 dataIndex 实际没有，要自己换算
    const pinAt = () => { const i = pin.current === null || replay.state().picking ? -1 : barAt(k.getDataList(), pin.current, endOf), x = i < 0 ? undefined : (k.convertToPixel({ dataIndex: i }, { paneId: 'candle_pane' }) as { x?: number }).x; return x === undefined || x < 0 || x > plotOf(k).width ? undefined : { i, x }; };
    /** 光标的高低。null 是光标不在图上 */
    let mouse: { x?: number; y?: number; paneId?: string } | null = null, still = 0;
    /** 竖线锁住时画在那一根上，横线照样跟着光标。那一根不在画面里就当没锁 */
    const hold = () => { const at = pinAt(); if (!at) return false; k.executeAction('onCrosshairChange', { x: at.x, ...(mouse?.y !== undefined && { y: mouse.y, paneId: mouse.paneId }) } as { x: number }); hover.current = at.i; showBar(); crossSync.move(follow, pin.current); return true; };
    const settle = () => { if (chart.current !== k || hold() || mouse) return; k.executeAction('onCrosshairChange', undefined as unknown as { x: number }); hover.current = undefined; showBar(); makeRoom(); crossSync.move(follow, null); };
    place.current = { now: settle, x: () => pinAt()?.x };
    const onCross = (c: unknown) => {
      mouse = c as typeof mouse; if (hold()) return;
      const x = (c as { x?: number } | undefined)?.x, at = x === undefined ? undefined : k.convertFromPixel([{ x }], { paneId: 'candle_pane' });
      hover.current = (Array.isArray(at) ? at[0] : at)?.dataIndex; showBar();
      const time = hover.current === undefined ? undefined : k.getDataList()[hover.current]?.timestamp; crossSync.move(follow, time ?? null);
    };
    const onLeave = () => { mouse = null; if (pin.current !== null) return void requestAnimationFrame(settle); hover.current = undefined; showBar(); makeRoom(); crossSync.move(follow, null); };
    // 光标在别的格子里：按时间画出竖线
    const follow = (time: number | null) => {
      if (pinAt()) return; const i = time === null ? -1 : barAt(k.getDataList(), time, endOf), x = i < 0 ? undefined : (k.convertToPixel({ dataIndex: i }, { paneId: 'candle_pane' }) as { x?: number }).x;
      k.executeAction('onCrosshairChange', (x === undefined ? undefined : { x }) as { x: number }); hover.current = i < 0 ? undefined : i; showBar(); if (i < 0) makeRoom();
    };
    /** 触摸板两指捏合，浏览器给的是按着 Ctrl 的滚轮，每次只动一点点。图表库按滚轮一格来算，要捏很多次 */
    const pinch = (e: WheelEvent) => {
      if (!e.ctrlKey || e.deltaMode || !e.deltaY || Math.abs(e.deltaY) >= 60) return; e.preventDefault(); e.stopPropagation();
      const x = e.clientX - box.current!.getBoundingClientRect().left - plotOf(k).left; k.zoomAtCoordinate(Math.exp(-e.deltaY * 0.012), { x, y: 0 });
    }; box.current!.addEventListener('wheel', pinch, { capture: true, passive: false });
    const leaveSync = crossSync.join(follow), leaveTime = timeSync.join(k, s => {
      const list = k.getDataList(); if (!list.length) return; if (s.interval === now.current.interval && Math.abs(s.space - k.getBarSpace().bar) > 0.01) k.setBarSpace(s.space);
      if (s.time === null) toLatest(k); else k.scrollToDataIndex(lastBefore(list, s.time));
    }), drive = () => { timeSync.driver = k; }, plot = box.current!;
    for (const e of ['pointerenter', 'pointerdown', 'wheel'] as const) plot.addEventListener(e, drive, { passive: true });
    k.subscribeAction('onCrosshairChange', onCross);
    k.subscribeAction('onPaneDrag', () => { refresh(); clearTimeout(dragged); dragged = setTimeout(() => { if (chart.current === k) keepHeights(k); }, 300); });
    k.subscribeAction('onVisibleRangeChange', () => { const list = k.getDataList(), n = list.length, to = k.getVisibleRange().to; if (n) timeSync.move(k, { time: to >= n ? null : list[to - 1]!.timestamp, interval: now.current.interval, space: k.getBarSpace().bar }); setAway(n > 0 && k.getVisibleRange().to < n); /* 鼠标没动，下面的 K 线换了，左上角的数字也要跟着换 */ if (mouse && pin.current === null && !still) still = requestAnimationFrame(() => { still = 0; if (chart.current === k && mouse && (mouse as { x?: number }).x !== undefined) onCross(mouse); }); requestAnimationFrame(() => atStart.current()); if (compare.on) refresh(); if (pin.current !== null) requestAnimationFrame(settle); });
    box.current!.addEventListener('mouseleave', onLeave);
    k.setSymbol(symbolOf(now.current.seen));
    k.setTimezone(zoneOf(interval)); k.setPeriod(periodOf(interval));
    const detachScripts = engine.attach(k), feed = () => { const b = bars; if (timeless(b.made)) return engine.pause(); engine.feed(now.current.instrument, now.current.interval, b.made === 'average' ? () => b.real() : undefined, replay.state().on); };
    let show: ((c: Candle) => void) | undefined;
    const stage = replay.attach({
      key: () => `${now.current.instrument.id} ${now.current.interval}`, interval: () => now.current.interval, reset: () => { layer.leave(); k.resetData(); }, push: c => show?.(c),
      load: async (time, signal) => {
        const { instrument: { id }, interval } = now.current, have = () => [...bars.real(), ...replay.tape().filter(c => c.time > (bars.real().at(-1)?.time ?? -1))];
        const got = await gather(have(), time, to => getPage(id, interval, to, signal, 2000)), late = have(), from = late[0]?.time ?? Infinity;
        // 取的时候又来了新行情
        return { candles: [...got.candles.filter(c => c.time < from), ...late], hasMore: got.hasMore };
      },
    });
    const detachCompare = compare.attach(k), detachOutside = outside.attach(k);
    // 正股换了一家数据：整张图重新取，看到哪里还停在哪里
    const offVia = via.onMove((id, on) => { recent.drop(id); compare.renew(id); outside.renew(id); if (id !== now.current.instrument.id || on !== now.current.interval || replay.state().on) return; seenOn = undefined; const r = k.getVisibleRange(), list = k.getDataList(); if (r.to < list.length) keep.current = list[Math.round((r.from + r.to) / 2)]?.timestamp ?? null; k.resetData(); });
    k.setDataLoader({
      getBars: async ({ type, timestamp, callback }) => {
        const { instrument: { id }, interval } = now.current;
        if (type !== 'init' && type !== 'forward') return callback([], false);
        // 图表库不会丢弃过期的回调，快速切换时旧品种的数据会混进来，所以自己编号
        const mine = type === 'init' ? ++request : request;
        if (type === 'init') { loaded.current = ''; /* 离开前留一份，换回来马上有。回放时的不是最新的，不留 */ if (seenOn && !seenOn.past) recent.put(seenOn.id, seenOn.interval, bars.real()); seenOn = { id, interval, past: replay.state().on }; keepRight(k); seeking.current = null; jump.current = null; setWaiting(false); abort.abort(); abort = new AbortController(); old = false; setBehind(false); setState({ kind: 'loading' }); engine.clear(); const closed = (c: Candle) => nextTime(interval, c.time) <= Date.now(); bars = new Bars(madeOf(now.current.type), 10 ** -now.current.instrument.pricePrecision, closed); zoom.forget(k); real.show(null); compare.reach(undefined); outside.reach(undefined);
          // 回放时换周期或品种：先在新的 K 线里找到同一个时刻，再接着放。要在换上空的 bars 以后，不然会把旧周期的 K 线当成新的
          const moving = replay.check(); if (moving) { const why = await moving; if (mine !== request) return; if (why) act.current.say(`回放已退出：${why}`); } }
        try {
          const { signal } = abort, target = type === 'forward' ? seeking.current : null, mineBars = bars;
          // 本机存过的先画出来，最新的几根由 followLive 去补
          const kept = type === 'init' && !replay.state().on && !timeless(mineBars.made) ? await recent.prime(id, interval) : []; if (mine !== request) return;
          // 往前补历史时也会走到这里，这时图上是不是旧数据不能改
          const drawn = kept.length > 0; if (type === 'init') old = drawn;
          let page = drawn ? { candles: kept, hasMore: true } : type === 'init' && replay.state().on ? await Promise.resolve(replay.head()) : await getPage(id, interval, type === 'forward' ? bars.first ?? timestamp ?? undefined : undefined, signal, target === null && !timeless(mineBars.made) ? undefined : 2000);
          // 要跳到很早以前时，一次把中间的都取齐
          const full = () => jump.current !== null && mineBars.size + page.candles.length >= MOST;
          while (target !== null && seeking.current === target && !full() && page.hasMore && page.candles[0] && page.candles[0].time > target && mine === request) { const older = await getPage(id, interval, page.candles[0].time, signal, 2000), more = older.candles.filter(c => c.time < page.candles[0]!.time); /* 没有更早的就停，不会一直要 */ page = { hasMore: older.hasMore && more.length > 0, candles: [...more, ...page.candles] }; }
          if (mine !== request) return;
          const far = target !== null && seeking.current === target && page.hasMore && full() && (page.candles[0]?.time ?? 0) > target; older.current = page.hasMore;
          // 动得少的图形一页可能加不了几根，接着取到多出来为止
          const had = mineBars.whole && type === 'forward' ? k.getDataList().length : 0; let shown = mineBars.older(page);
          while (shown.length <= had && page.hasMore && page.candles.length) { const before = mineBars.first; page = await getPage(id, interval, mineBars.first, signal, timeless(mineBars.made) ? 2000 : undefined); if (mine !== request) return; shown = mineBars.older(page); if (mineBars.first === before) break; }
          // 要换掉整张图时，先把旧的拿走。图表库按右边对齐，画面不会跳。升级 klinecharts 时要检查
          if (had) k.getDataList().length = 0; boxes.set(k, mineBars.brick);
          callback(shown.map(toBar), { forward: page.hasMore, backward: false }); requestAnimationFrame(() => atStart.current());
          feed(); if (shown[0]) { compare.reach(shown[0].time); outside.reach(shown[0].time); }
          if (type === 'forward' && seeking.current !== null) requestAnimationFrame(() => far ? stopJump(`这个周期最多往回跳 ${MOST.toLocaleString('en-US')} 根 K 线，${jump.current?.drawing ? '这条画线更早，请换大一点的周期' : '请选近一点的日期，或换大一点的周期'}`) : applySeek(page.hasMore));
          if (type === 'init') {
            const last = page.candles.at(-1);
            if (last && !drawn && !replay.state().on) now.current.onLast(id, last.close);
            hover.current = undefined; setBrick(mineBars.brick); showBar(); showPrice(); if (pin.current !== null) requestAnimationFrame(settle); applyRange();
            loaded.current = id; const due = later.current; later.current = null; if (due?.id === id && last) { keep.current = null; edge.current = false; jump.current = { back: null }; seeking.current = due.at; requestAnimationFrame(() => applySeek(page.hasMore)); }
            else if (keep.current !== null) { seeking.current = keep.current; keep.current = null; applySeek(page.hasMore); }
            setBehind(drawn && 'now'); setState({ kind: last ? 'ready' : 'empty' });
          }
        } catch (e) {
          if (mine !== request) return;
          if (type === 'init') setState({ kind: 'error', message: (e as Error).message });
          else { stopJump(`没有跳过去：${(e as Error).message}`); setTimeout(() => { if (mine === request) callback([], { forward: true, backward: false }); }, 3000); }
        }
      },
      subscribeBar: ({ callback }) => {
        const { instrument: { id }, interval } = now.current;
        stopLive?.();
        show = c => { for (const b of bars.next(c)) callback(toBar(b)); showPrice(); feed(); showBar(); };
        const past = replay.state().on, add = show;
        stopLive = followLive(id, interval, past ? replay.tape().at(-1)?.time : bars.real().at(-1)?.time, c => {
          now.current.onLast(id, c.close); if (past) { replay.live(c); return; }
          add(c);
          setState(s => s.kind === 'empty' ? { kind: 'ready' } : s);
        }, old && !past ? ok => { if (ok && old) { old = false; showPrice(); } setBehind(!ok && 'slow'); } : undefined);
      },
      unsubscribeBar: () => { stopLive?.(); stopLive = undefined; },
    });
    flows.set(k, flow); const detach = layer.attach(k), detachLines = lines.attach(k), detachPaper = paperLines.attach(k), detachReal = real.attach(k), detachTags = tags.attach(k);
    const ro = new ResizeObserver(() => { k.resize(); resizePanes(k); makeRoom(); refresh(); });
    ro.observe(box.current!); ro.observe(legendBox.current!);
    return () => { offVia(); clearTimeout(dragged); cancelAnimationFrame(still); plot.removeEventListener('wheel', pinch, { capture: true }); stage(); leaveSync(); leaveTime(); for (const e of ['pointerenter', 'pointerdown', 'wheel']) plot.removeEventListener(e, drive); cancelAnimationFrame(frame.current); detach(); layer.close(); detachLines(); detachPaper(); detachReal(); detachTags(); detachScripts(); detachCompare(); detachOutside(); request++; abort.abort(); stopLive?.(); ro.disconnect(); zoom.forget(k); setForm(k, null); flow.set(null); dispose(k); chart.current = null; };
  }, []);

  const { padTop, padBottom, axisLeft } = skin.look; useEffect(() => { if (chart.current) { applyAxis(chart.current, scale, flip, room.current, { only, lock }, { padTop, padBottom, axisLeft }); layer.redraw(); refresh(); } }, [scale, flip, only, lock, layer, padTop, padBottom, axisLeft]);
  // 新加的指标格子默认在右边。每次都看一眼，已经对的不动
  useEffect(() => { if (chart.current) { sideAxes(chart.current, axisLeft, stack.axes); tags.draw(); } });
  // 格子的次序、收起和放大。脚本算完才有格子，所以也是每次都看一眼
  useEffect(() => { const k = chart.current; if (!k) return; if (big && !stacked(k).includes(big)) return setBig(null); skipFlat(k); applyLayers(k, stack.layers); if (applyStack(k, quiet.size ? { ...stack, shut: [...stack.shut, ...[...quiet].flatMap(id => [`ind_${id}`, paneId(id)]).filter(id => /* 里面还有别的要看就不收 */ ![...homes].some(([guest, home]) => home === id && !quiet.has(guest.replace(/^(ind|pine)_/, ''))))] } : stack, big)) refresh(); });
  useEffect(() => engine.quiet(quiet), [engine, quiet]);
  useEffect(() => engine.dock(new Set(stack.tables?.map(id => id.replace(/^pine_/, '')))), [engine, stack.tables]);
  // 要在换周期之前，旧周期的数据不能留到新图上
  useEffect(() => compare.set(compared, interval, compareName), [compare, compared, interval, compareName, skin]);
  const made = madeOf(type), average = made === 'average', wasMade = useRef(made), narrow = useRef<{ for: string; from: number; to: number }>(undefined);
  useEffect(() => {
    const k = chart.current; if (k) { flow.set(type === 'footprint' ? { id: instrument.id, interval, tick: instrument.priceTick } : null); setForm(k, paintOf(type, skin, css, interval)); k.setStyles(chartStyles(type, skin, css)); } real.redraw(); if (!k) return;
    // 点数图的列太窄就看不清叉和圈，先放宽；换走时没动过缩放就恢复
    const bar = k.getBarSpace().bar, room = roomOf(type, interval, skin.look), was = narrow.current;
    if (was?.for !== (room === undefined ? undefined : `${type} ${type === 'tpo' ? `${interval} ${skin.look.tpoSpan ?? ''}` : ''}`)) { const before = !was ? bar : Math.abs(bar - was.to) < 0.01 ? was.from : undefined; if (room === undefined) { if (was && before !== undefined) k.setBarSpace(before); narrow.current = undefined; } else { const to = type === 'tpo' ? room : Math.max(bar, room); narrow.current = { for: `${type} ${type === 'tpo' ? `${interval} ${skin.look.tpoSpan ?? ''}` : ''}`, from: before ?? bar, to }; if (to !== bar) k.setBarSpace(to); }
      // 本来就在看最新的，放宽或缩窄以后还看最新的
      if (!away) toLatest(k); }
    if (wasMade.current === made) return;
    wasMade.current = made; const r = k.getVisibleRange(), list = k.getDataList();
    if (r.to < list.length) keep.current = list[Math.round((r.from + r.to) / 2)]?.timestamp ?? null;
    k.resetData();
  }, [type, skin, interval, instrument, flow]);
  /** 套在脚本上的指标，脚本算出新的数值时跟着重算 */
  const under = [...new Set(indicators.flatMap(a => pineOf(a, indicators)?.pine ?? []))]; useHold(engine, under);
  const pineRevs = under.map(id => scripts.runs[id]?.rev ?? 0).join();
  useEffect(() => {
    if (!chart.current) return; outside.set(indicators, instrument, interval);
    const own = skin.look.colors[skin.theme]; syncIndicators(chart.current, indicators, p, css, { up: own.volUp, down: own.volDown, plain: !skin.look.shades }, homes, engine.line, a => a.of ? compare.remote(a) : outside.remote(a), isUsStock(instrument));
    refresh();
  }, [indicators, skin, p, homes, engine, pineRevs, instrument.id, interval]);
  // 脚本可能并进指标的格子，要等指标先放好
  useEffect(() => engine.merge(homes), [engine, homes]);
  useEffect(() => { layer.redraw(); engine.redraw(); }, [layer, engine, skin]);
  useEffect(refresh, [scripts]);
  const daily = useDaily((skin.look.prevClose || skin.look.prevTag) && !past ? instrument.id : null, 3), yesterday = daily.bars.at(-2)?.close; prevClose.current = yesterday;
  const bell = useClose(instrument), closing = (skin.look.usLine || skin.look.usTag) && !past ? bell : undefined; lastBell.current = closing;
  useEffect(() => tags.draw(), [tags, indicators, scripts, skin, yesterday, closing, state.kind, compared]);
  useEffect(() => {
    // 对比品种的提醒只画在它自己那几格里，它的价格不在这个价格轴上
    const theirs = compared.filter(c => !c.hidden).flatMap(c => shownAlerts(alerts, c.id, { off: skin.look.alertOff, interval, indicators: indicators.filter(a => a.of?.id === c.id), scripts: [] }).filter(x => x.on));
    lines.sync(!skin.look.alertLines ? [] : [...shownAlerts(alerts, instrument.id, { off: skin.look.alertOff, interval, indicators: indicators.filter(a => !a.of), scripts: scripts.scripts.filter(s => s.on && !s.hidden && !quiet.has(s.id)) }), ...theirs], p);
  }, [lines, alerts, instrument.id, interval, p, skin, indicators, compared, scripts, quiet, homes, state.kind]);
  useEffect(() => { void layer.at(interval); void layer.open(instrument.id, instrument.pricePrecision, p); }, [layer, instrument.id, instrument.pricePrecision, p, interval]);

  const lastRange = useRef(0), shown = useRef({ id: instrument.id, interval });
  const zone = useZone(), { date, hour12, weekday, rightBars, bidAsk } = skin.look; useEffect(() => { chart.current?.setTimezone(zoneOf(interval)); }, [zone, interval]);
  // 只改小数位时不用重新取数，直接改图表库手上的那份
  useEffect(() => { const k = chart.current, s = k?.getSymbol(); if (k && s && s.pricePrecision !== p) { Object.assign(s, { pricePrecision: p }); relayout(k); } }, [p, instrument.id]);
  useEffect(() => { const k = chart.current; if (k) requestAnimationFrame(() => { if (chart.current === k) relayout(k); }); }, [date, hour12, weekday]);
  const wasRight = useRef(rightBars); useEffect(() => { const k = chart.current; if (!k || wasRight.current === rightBars) return; wasRight.current = rightBars; setRight(k, rightBars); if (k.getVisibleRange().to >= k.getDataList().length) k.setOffsetRightDistance(rightOf(k)); }, [rightBars]);
  // 买一和卖一。回放时没有当时的盘口，比值和价差没有盘口
  const quoted = (bidAsk || skin.look.bidAskTags) && !past && !instrument.legs; useEffect(() => {
    if (!quoted) return; const put = (bid?: number, ask?: number) => { if (best.current?.bid === bid && best.current?.ask === ask) return; best.current = { bid, ask }; tags.draw(); };
    const stop = wire.onBook(instrument.id, instrument.priceTick, b => put(b?.bids[0]?.[0], b?.asks[0]?.[0])); return () => { stop(); best.current = null; tags.draw(); };
  }, [quoted, instrument.id, instrument.priceTick, tags]);
  useEffect(() => {
    const k = chart.current, was = shown.current;
    shown.current = { id: instrument.id, interval };
    if (!k) return;
    if (was.id !== instrument.id) k.setSymbol(symbolOf(seen));
    if (was.interval !== interval) {
      const from = k.getDataList()[Math.max(0, k.getVisibleRange().from)]?.timestamp; if (skin.look.keepLeft && was.id === instrument.id && (!range || range.id === lastRange.current) && !replay.state().on && from !== undefined) { keep.current = from; edge.current = true; } else edge.current = false;
      k.setPeriod(periodOf(interval)); }
    // 换周期时等数据到了再缩放，见 getBars
    if (range && range.id !== lastRange.current) {
      lastRange.current = range.id; pending.current = range;
      if (was.id === instrument.id && was.interval === interval && k.getDataList().length) applyRange();
    }
  }, [instrument.id, interval, range]);

  useEffect(() => {
    const k = chart.current; if (!seek || !k) return; if (seek.jump && !seek.drawing && loaded.current !== instrument.id) { later.current = { id: instrument.id, at: seek.from }; return; } const r = k.getVisibleRange(), list = k.getDataList(), { drawing } = seek, span = drawing && spanOf(drawing);
    if (drawing && (!span || inView(k, span))) { stopJump(); tellPrice(drawing); return; }
    // 上一次还没跳完就又选了一个，回去的地方不变
    jump.current = seek.jump ? jump.current ?? { back: r.to < list.length ? list[Math.round((r.from + r.to) / 2)]?.timestamp ?? null : null } : null; if (jump.current) jump.current.drawing = drawing; if (!seek.jump) setWaiting(false);
    seeking.current = span?.at ?? seek.from; applySeek();
  }, [seek]);

  // 没取到时自己再试，越试越慢。网一恢复马上试
  const failed = state.kind === 'error', tries = useRef(0); useEffect(() => { if (state.kind === 'ready') tries.current = 0; }, [state.kind]);
  useEffect(() => { if (!failed) return; const again = () => { tries.current++; chart.current?.resetData(); }, t = setTimeout(again, Math.min(60_000, 5000 * 2 ** tries.current)); addEventListener('online', again); return () => { clearTimeout(t); removeEventListener('online', again); }; }, [failed, state]);
  // 选起点：在图上点一下。拖动还是移动图表
  const pressed = useRef<{ x: number; y: number } | null>(null), pickBar = (e: PointerEvent) => {
    const k = chart.current, from = pressed.current; pressed.current = null; if (!k || !picking || !from || e.button || layer.state().tool || Math.hypot(e.clientX - from.x, e.clientY - from.y) > 4) return;
    const plot = plotOf(k), x = e.clientX - box.current!.getBoundingClientRect().left - plot.left; if (x < 0 || x > plot.width) return;
    const at = k.convertFromPixel([{ x }], { paneId: 'candle_pane' }), bar = k.getDataList()[(Array.isArray(at) ? at[0] : at)?.dataIndex ?? -1]; if (bar) void replay.start(bar.timestamp);
  };
  useEffect(() => readout.tell(state.kind === 'ready' ? { chart: chart.current, compare, bar: shownBar?.bar, prev: shownBar?.prev, at: hover.current ?? -1 } : { chart: null, compare: null, bar: undefined, prev: undefined, at: -1 }));
  useEffect(() => () => readout.clear(), [readout]);
  const cut = picking && hover.current !== undefined && chart.current ? (chart.current.convertToPixel({ dataIndex: hover.current }, { paneId: 'candle_pane' }) as { x?: number }).x : undefined;

  const b = shownBar?.bar, change = b && shownBar.prev ? b.close - shownBar.prev.close : undefined, dir = b ? tone(moveOf(b, shownBar.prev, skin.look.prevColor)) : '';
  const money = moneyOf(instrument), back = backdrop(skin), show = skin.look, drawingNow = useSyncExternalStore(layer.subscribe, () => layer.state().tool !== null);
  const from = useVia(instrument.id, interval), house = instrument.kind === 'stock' ? houseOf(from?.id) : undefined, us = isUsStock(instrument), spot = isShare(instrument), firm = us || spot, reports = useCompany(instrument.id, firm && show.reports && !past).company?.profile?.reports ?? [], span = intervalMs(interval), block = blockOf(span, skin.look.tpoBlock), plain = !timeless(made), ready = state.kind === 'ready' ? chart.current : null, phased = us && plain && span <= LONGEST, intraday = plain && !isWhole(interval), height = ready?.getSize()?.height ?? 0, foot = ready?.getSize('x_axis_pane')?.height ?? 26;
  const panes = ready ? stacked(ready) : [], spotOf = (pane: string): PaneSpot => ({ pane, all: ready ? lineup(ready) : [], name: paneName(chosen, scripts.scripts), stack, onStack: legend.stack, big: { on: big === pane, turn: () => { if (big !== pane && stack.shut.includes(pane)) legend.stack(folding(spotOf(pane))); setBig(big === pane ? null : pane); } } });
  const near = show.econ && !past && plain && span <= LONGEST, payouts = usePayouts(instrument.id, firm && show.payouts && !past), { events } = useEcon(near), zoneNow = useZone(), big3 = useMemo(() => near ? econMarks(events) : [], [near, events, zoneNow]), dated = [...companyMarks(reports, payouts), ...big3, ...show.alertLines && !past && plain ? bellMarks(alerts, instrument.id) : [], ...past && plain ? paperMarks(paper) : []];
  const paneAt = (e: { clientY: number }) => { const y = e.clientY - (box.current?.getBoundingClientRect().top ?? 0); return panes.find(id => { const s = ready?.getSize(id); return s && s.height > 0 && y >= s.top && y < s.top + s.height; }) ?? null; };
  const holder = over && panes.includes(over) ? over : null, held = holder && (chosen.find(a => `ind_${a.id}` === holder) ?? scripts.scripts.find(s => paneId(s.id) === holder));
  /** 刚跳到的那一根。图还在补更早的 K 线，所以每次按时间找 */
  const landed = (() => { if (!mark || !ready) return null; const i = ready.getDataList().findIndex(b => b.timestamp === mark.at), x = i < 0 ? undefined : (ready.convertToPixel({ dataIndex: i }, { paneId: 'candle_pane' }) as { x?: number }).x, w = Math.max(6, ready.getBarSpace().bar); return x === undefined || x < 0 || x > plotOf(ready).width ? null : { x: x - w / 2, w }; })();
  /** 分成好几张、这张又很小时，只写名称、现价和涨跌 */
  const mini = solo === false && !!ready && (height < 330 || plotOf(ready).width < 380);
  useEffect(() => { mock.lines.sync(past || mini ? [] : mock.rows, p); }, [mock.lines, mock.rows, p, past, mini, skin, state.kind]);
  /** 在 K 线那一格里面，不在坐标轴和指标格子上 */
  const onPlot = (e: { clientX: number; clientY: number }) => { const r = box.current!.getBoundingClientRect(), x = e.clientX - r.left - plot.left, y = e.clientY - r.top - main.top; return !paneAt(e) && x >= 0 && x <= plot.width && y >= 0 && y <= main.height; };
  const plot = plotOf(chart.current), rest = Math.max(0, (box.current?.clientWidth ?? 0) - plot.left - plot.width), main = frameOf(chart.current), how = brick > 0 ? SIZES[made] : undefined;
  return <div onPointerMove={e => { const id = paneAt(e); if (id !== over) setOver(id); }} onPointerLeave={() => setOver(null)} className={`chart ${axisLeft ? 'axleft' : ''} ${plot.width ? 'sided' : ''} ${big ? 'big' : ''}`} {...back?.tone && { 'data-theme': back.tone, 'data-updown': skin.updown }} style={{ '--backing': `${show.legBack}%`, '--axl': `${plot.left}px`, '--axr': `${rest}px`, ...back && { '--canvas': back.from, '--canvas2': back.to } } as CSSProperties}>
    {ready && ((phased && show.phases) || (intraday && show.dayLines)) && <SessionBack chart={ready} span={span} left={plot.left} width={plot.width} height={Math.max(0, height - foot)} foot={main.top + main.height - 4} tint={phased && show.phases} lines={intraday && show.dayLines} ink={paintIn(skin, 'day', css)} css={css} />}
    {state.kind === 'ready' && show.mark && <Watermark color={show.colors[skin.theme].mark} title={`${instrument.code} · ${intervalLabel(interval)}`} name={instrument.name === instrument.code ? '' : instrument.name} left={plot.left} top={main.top} width={plot.width} height={main.height} />}
    <div className={`canvas ${picking ? 'picking' : ''}`} data-cursor={skin.cursor} ref={box} onPointerDownCapture={e => { pressed.current = { x: e.clientX, y: e.clientY }; if (e.shiftKey && !e.button && !e.ctrlKey && !e.metaKey && !e.altKey && state.kind === 'ready' && !picking && !zooming && onPlot(e)) layer.rule(); }} onPointerUpCapture={pickBar} onDoubleClick={e => { const id = paneAt(e); if (id && !layer.state().tool) spotOf(id).big!.turn(); }} onContextMenu={openMenu} role="img" aria-label={`${instrument.code} K 线图`} />
    {ready && dated.length > 0 && !big && <DayMarks chart={ready} marks={dated} span={near ? span : undefined} end={endOf} left={plot.left} width={plot.width} top={main.top + main.height - 22} />}
    {big && ready && <button className="solo on whole" style={{ top: (ready.getSize(big)?.top ?? 0) + 6, right: rest + 6 }} title="把 K 线图和别的格子放回来。双击这一格也行" onClick={() => setBig(null)}><Icon name="shrink" />还原</button>}
    {show.paneBtns && !big && holder && held && ready && <PaneButtons spot={spotOf(holder)} name={'code' in held ? plainName(held, false) : '脚本'} top={ready.getSize(holder)?.top ?? 0} right={rest} onRemove={() => 'code' in held ? legend.remove(held.id) : legend.dropScript(held.id)} />}
    {solo !== undefined && <button className={`solo ${solo ? 'on' : ''}`} style={{ top: main.top + 6, right: rest + 6 }} aria-pressed={solo} aria-label={solo ? '恢复原来的布局' : '放大这张图'} title={withKey(solo ? '恢复原来的布局' : '放大这张图', 'solo')} onClick={onSolo}><Icon name={solo ? 'shrink' : 'grow'} />{solo && '恢复'}</button>}
    {cut !== undefined && <div className="future" style={{ left: plot.left + cut, width: Math.max(0, plot.width - cut) }} />}
    {landed && <div className="landed" style={{ left: plot.left + landed.x, width: landed.w, top: main.top, height: main.height }}><span>{mark!.text}</span></div>}
    {start && ready && !big && <div className={`born ${start.x > plot.width / 2 ? 'before' : ''}`} style={{ left: plot.left + Math.max(0, start.x), top: main.top + main.height * 0.62 }}>{instrument.kind.endsWith('-perp') ? `这个合约 ${bornText(start.born)} 才有，更早没有数据` : `数据从 ${bornText(start.born)} 开始，更早的没有`}</div>}
    <PaperHeld held={mock} instrument={instrument} show={!past && !mini && !big && state.kind === 'ready'} past={past} top={main.top} right={rest} />
    {waiting && <div className="finding" role="status">正在取那时候的 K 线<button className="b" onClick={() => stopJump()}>取消</button></div>}
    <div className="legend" ref={legendBox} style={{ top: main.top + 8 }} onContextMenu={e => { if (!e.defaultPrevented) openTitle(e); }}><div className="lead">
      {from?.halted && !mini && <small className="behind slow" role="status">{from.halted}</small>}
      {behind && !from?.halted && !mini && status === 'live' && <small className={`behind ${behind}`} role="status">{behind === 'slow' ? '暂时取不到最新的 K 线，正在重试' : '正在更新'}</small>}
      {flip && <button className="b text flipped" title="现在图是颠倒的，跌的画成往上走。点一下还原" onClick={() => onAxis({ flip: false })}><Icon name="flip" />已上下翻转，点这里还原</button>}
      {mini && <h1><Badge code={instrument.code} id={instrument.id} />{instrument.name === instrument.code || EN ? instrument.code : instrument.name}<span>{intervalLabel(interval)}</span>{past && <em className="past">回放中</em>}{lastPrice.current !== undefined && !past && <b>{fixed(lastPrice.current, p)}</b>}{!past && <DayChange instrument={seen} />}</h1>}
      {!mini && (instrument.legs || show.legIcon || show.legName || show.legKind || (show.legPhase && firm) || show.legDay || past || status !== 'live') && <h1>{show.legIcon && <Badge code={instrument.code} id={instrument.id} />}{show.legName && <>{show.legTitle === 'name' || instrument.legs ? instrument.name : show.legTitle === 'code' || instrument.name === instrument.code ? instrument.code : `${instrument.code} ${instrument.name}`}<span>·</span>{intervalLabel(interval)}<span>·</span>{house?.name ?? sourceOf(instrument.id)}</>}{(show.legName || status !== 'live') && <i className={`dot ${status}`} title={STATUS_LABEL[status]} />}{instrument.legs && !isCap(instrument.id) && <button className="b text swap" title={instrument.legs.length > 2 ? '把先后顺序倒过来' : '把两边对调'} onClick={() => onSwap(instrument.id)}><Icon name="swap" />调换</button>}{(show.legKind || isCap(instrument.id)) && <em title={isCap(instrument.id) ? CAP_NOTE : undefined}>{isCap(instrument.id) ? '历史是估算' : KIND_LABEL[instrument.kind]}{money && ` · ${money.unit}`}</em>}{instrument.marked && <em title={MARK_NOTE}>标记价</em>}{house?.pace === 'close' && <em title={PACE.close}>不是实时</em>}{instrument.kind === 'future' && <em title={FUTURE_NOTE}>晚 8 小时</em>}{instrument.kind === 'index' && <em title={INDEX_NOTE}>每天更新</em>}{show.legPhase && !past && firm && <PhaseChip spot={spot} />}{past ? <em className="past">回放中</em> : show.legDay && <DayChange instrument={seen} />}</h1>}
      {!mini && b && state.kind === 'ready' && (average || timeless(made) || show.legOhlc || (show.legVolume && !instrument.legs) || (show.legChange && change !== undefined)) && <p>{average && <span className="avg" title="这四个价是平均出来的，不是成交价。现价线、提醒和策略回测用真实价格">平均</span>}{made === 'breaks' && <span className="avg" title="收盘价创新高或新低才加一根，要越过最近三根才掉头。现价线和提醒用真实价格">三线</span>}{type === 'footprint' && <span className="avg" title={instrument.legs ? '合成的图没有成交量，画不出足迹' : `${{ split: '每个价位左边是主动卖出的量，右边是主动买入的量', delta: '每个价位写的是主动买入减去主动卖出', total: '每个价位写的是总成交量' }[show.footShow]}${show.footPeak ? '，框起来的是成交最多的价位' : ''}。存过的和最近的按真实的逐笔成交算；没有逐笔的时候按更小周期的 K 线估，前面带 ≈。在设置的“足迹和 TPO”里能改`}>{instrument.legs ? '没有成交量' : { split: '左卖右买', delta: '买卖差额', total: '总成交量' }[show.footShow]}</span>}{type === 'tpo' && <span className="avg" title={`一个字母是一段时间，到过哪个价位就在哪里写一个。颜色深的是 ${show.tpoArea}% 的时间所在的价位，底色横贯的是停留最久的价位。在设置的“足迹和 TPO”里能改`}>{block === span ? `每个字母 ${intervalLabel(interval)}` : `每个字母 ${block < 36e5 ? `${block / 6e4} 分钟` : `${block / 36e5} 小时`}`}</span>}{how && <span className="avg" title={`${how[1]}大小按最近 14 根 K 线的平均波动取整，只看收盘价。现价线和提醒用真实价格`}>{how[0]} {fixed(brick, p)}</span>}{show.legOhlc && ([['开', b.open], ['高', b.high], ['低', b.low], ['收', b.close]] as const).map(([k, v]) => <span key={k}>{k}<b className={dir}>{fixed(v, p)}</b></span>)}
        {show.legChange && change !== undefined && <b className={tone(change)}>{changeText(seen, change, shownBar!.prev!.close)}</b>}{show.legVolume && !instrument.legs && <span>量<b className={dir}>{compact(b.volume ?? 0)}</b></span>}</p>}</div>
      {state.kind === 'ready' && show.tradeBtns && !past && !mini && !instrument.legs && instrument.kind !== 'index' && <QuickTrade instrument={instrument} />}
      {state.kind === 'ready' && compared.length > 0 && !folded && !mini && <CompareLegend {...comparing} compare={compare} name={compareName} main={instrument} instruments={instruments} interval={interval} at={hover.current ?? -1} average={average} />}
      {state.kind === 'ready' && !mini && <IndicatorLegend actions={legend} frames={frames} quiet={quiet} veil={veil} homes={homes} spotOf={spotOf} show={skin.look} engine={engine} scripts={scripts} script={script} folded={folded} chart={chart.current} items={chosen} at={hover.current ?? -1} price={p} about={outside.note.bind(outside)} ratio={!!instrument.legs} sub={false} versus={compared.length} />}
    </div>
    {state.kind === 'ready' && <IndicatorLegend actions={legend} frames={frames} quiet={quiet} veil={veil} homes={homes} spotOf={spotOf} show={skin.look} engine={engine} scripts={scripts} script={script} folded={folded} chart={chart.current} items={chosen} at={hover.current ?? -1} price={p} about={outside.note.bind(outside)} ratio={!!instrument.legs} sub />}
    {state.kind === 'ready' && <DrawingToolbar layer={layer} digits={instrument.pricePrecision} whole={isWhole(interval)} onAlert={id => marks.add(undefined, id)} />}
    {state.kind === 'ready' && away && <button className="latest" style={{ top: main.top + main.height - 48 }} aria-label="回到最新" title="回到最新" onClick={() => chart.current && toLatest(chart.current, 200)}><Icon name="latest" /></button>}
    {show.navBtns && ready && box.current && !drawingNow && !zooming && !picking && !big && <NavButtons chart={ready} box={box.current} stay={show.navStay} left={plot.left} width={plot.width} bottom={main.top + main.height} onReset={() => resetView(ready, roomOf(type, interval, skin.look))} />}
    {zooming && state.kind === 'ready' && chart.current && <ZoomBox chart={chart.current} />}
    {state.kind === 'ready' && show.plus && !drawingNow && !zooming && !picking && chart.current && <AxisPlus chart={chart.current} digits={p} any={isSpread(instrument.id)} side={axisLeft} crossAt={() => place.current.x()} held={!!menu?.plus} onOpen={(price, left, top) => setMenu({ x: axisLeft ? left + 24 : left - 240, y: top, price, drawing: undefined, alert: undefined, scaled: false, away: false, axis: false, plus: true })} />}
    {state.kind === 'ready' && plot.width > 0 && <button className="axisgear" style={{ [axisLeft ? 'left' : 'right']: 0, width: axisLeft ? plot.left : rest, height: chart.current?.getSize('x_axis_pane')?.height ?? 26 }} aria-label="价格坐标" title="价格坐标" onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setMenu({ x: r.left, y: r.top, price: undefined, drawing: undefined, alert: undefined, scaled: !!chart.current && isScaled(chart.current), away, axis: true }); }}><Icon name="settings" /></button>}
    {ready && show.axisBtns && plot.width > 0 && !drawingNow && !zooming && !picking && box.current && <AxisButtons chart={ready} box={box.current} left={axisLeft} width={axisLeft ? plot.left : rest} bottom={main.top + main.height} log={scale === 'log'} fixed={compared.length > 0 || isSpread(instrument.id)} onLog={() => onAxis({ scale: scale === 'log' ? 'normal' : 'log' })} />}
    {menu && <ChartMenu key={`${menu.x} ${menu.y} ${menu.axis}`} look={show} phased={phased} intraday={intraday} onArt={script.art} onReset={() => { if (chart.current) resetView(chart.current, roomOf(type, interval, skin.look)); }} scale={scale} fixed={compared.length > 0} spread={isSpread(instrument.id)} left={axisLeft} pinned={pinned} onPin={time => { pin.current = time; setPinned(time !== null); place.current.now(); }} flip={flip} only={only} lock={lock} ratio={() => chart.current && ratioOf(chart.current)} onAxis={onAxis} onSpot={setMenu} spot={menu} layer={layer} digits={p} marks={marks} onLatest={() => chart.current && toLatest(chart.current, 200)} onScale={() => { if (chart.current) resetScale(chart.current); }} us={us && !past} quoted={!past && !instrument.legs} mixed={!!instrument.legs} past={!!past} onClose={() => setMenu(null)} />}
    {state.kind === 'loading' && <div className="cover" role="status">正在加载 K 线</div>}
    {state.kind === 'empty' && <div className="cover">{instrument.kind === 'index' && intraday ? `${instrument.code} 只有每天收盘后的官方数据，请换成日线、周线或月线` : '这个周期还没有 K 线数据'}</div>}
    {state.kind === 'error' && <div className="cover" role="alert"><p>K 线加载失败：{state.message}</p><p className="mute">过一会儿会自己再试</p><button className="primary" onClick={() => chart.current?.resetData()}>现在再试</button></div>}
  </div>;
}
/** 没动过格子 */
const LOOSE: Stacking = { order: [], shut: [] };
/** 左上角写的大小叫什么，以及怎么画出来的 */
const SIZES: Partial<Record<Made, [name: string, how: string]>> = { bricks: ['每块', ''], ranges: ['每根', '每根从最低到最高都一样高，走满了换下一根。'], kagi: ['反转', '反着走满这么多才换下一竖。越过前一个高点变粗，跌破前一个低点变细。'], points: ['每格', '一列叉是涨，一列圈是跌，反着走满 3 格才换列。'] };
const symbolOf = (i: Instrument) => ({ ticker: i.id, pricePrecision: i.pricePrecision, volumePrecision: Math.min(4, i.volumePrecision) });
