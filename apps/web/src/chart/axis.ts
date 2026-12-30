import { registerYAxis, type AxisCreateRangeParams, type AxisCreateTicksParams, type AxisRange, type AxisTick, type Chart, type YAxis } from 'klinecharts';

export const SCALES = { normal: '普通坐标', log: '对数坐标', percent: '百分比坐标', index: '指数坐标，起点算 100' } as const;
export type Scale = keyof typeof SCALES;
const NAMES: Record<Scale, string> = { normal: 'om_normal', log: 'om_log', percent: 'om_percent', index: 'om_index' }, PANE = 'candle_pane';

/** 图表库自带的对数轴算的是 log(1+价格)，几分钱的币种上等于没有对数，所以自己登记一个。零和负数没有对数，压到很低的地方 */
export const toLog = (v: number) => Math.log10(Math.max(v, 1e-12)), fromLog = (v: number) => 10 ** v;

/** 对数轴的刻度：屏幕上隔得差不多远，数字取整 */
export function logTicks(from: number, to: number, height: number, reverse = false, gap = 56): AxisTick[] {
  const at = (y: number) => fromLog(from + (to - from) * (reverse ? y / height : 1 - y / height)), out: AxisTick[] = [];
  for (let y = gap / 2; y < height - gap / 4; y += gap) {
    const v = at(y), d = Math.abs(at(y - gap / 2) - at(y + gap / 2)), base = 10 ** Math.floor(Math.log10(d)), unit = base * (d / base >= 5 ? 2 : d / base >= 2 ? 1 : 0.5);
    const n = Math.round(v / unit) * unit; if (!(n > 0)) continue;
    const digits = Math.max(0, -Math.floor(Math.log10(unit) + 1e-9)), rate = (toLog(n) - from) / (to - from), text = n.toFixed(digits), [whole, rest] = text.split('.');
    if (out.at(-1)?.value !== text) out.push({ value: text, text: whole!.replace(/\B(?=(\d{3})+$)/g, ',') + (rest ? `.${rest}` : ''), coord: Math.round((reverse ? rate : 1 - rate) * height) });
  }
  return out;
}
/** 图表库拖动和缩放价格轴时，按价格相加减，在对数坐标里会拖出负数。把它想要的缩放和移动换成对数上的同样比例 */
export function logRange(base: AxisRange, next: Pick<AxisRange, 'from' | 'to'>): AxisRange {
  const zoom = (next.to - next.from) / base.range, move = (next.from + next.to - base.from - base.to) / 2 / base.range;
  const half = base.realRange * zoom / 2, mid = (base.realFrom + base.realTo) / 2 + move * base.realRange, realFrom = Math.max(-11, mid - half), realTo = Math.min(15, mid + half);
  if (!(realTo > realFrom)) return base;
  const from = fromLog(realFrom), to = fromLog(realTo);
  return { from, to, range: to - from, realFrom, realTo, realRange: realTo - realFrom, displayFrom: from, displayTo: to, displayRange: to - from };
}
type Inner = YAxis & { _range: AxisRange; _autoCalcTickFlag: boolean; getParent(): { getChart(): Chart }; getBounding(): { height: number }; buildTicks(force: boolean): boolean };
/** only：只按 K 线留地方，不管指标。lock：一根 K 线的宽度对应多少价格，锁住后左右缩放时上下跟着变 */
export interface Tune { only: boolean; lock: number | null }
const tunes = new WeakMap<Chart, Tune>();
/** 画面里 K 线自己的最高和最低 */
export function candleRange(bars: readonly { high: number; low: number; close: number }[], closes: boolean, d: AxisRange): AxisRange {
  if (!bars.length) return d; const from = Math.min(...bars.map(b => closes ? b.close : b.low)), to = Math.max(...bars.map(b => closes ? b.close : b.high));
  return { from, to, range: to - from, realFrom: from, realTo: to, realRange: to - from, displayFrom: from, displayTo: to, displayRange: to - from };
}
const fitted = (k: Chart, d: AxisRange) => { if (!tunes.get(k)?.only) return d; const r = k.getVisibleRange(); return candleRange(k.getDataList().slice(Math.max(0, r.from), r.to), k.getStyles().candle.type === 'area', d); };
/** 换成另一段范围，两头按坐标的算法换回价格 */
const spanned = (a: YAxis, r: AxisRange, realFrom: number, realTo: number): AxisRange => {
  const from = a.realValueToValue(realFrom, { range: r }), to = a.realValueToValue(realTo, { range: r }), displayFrom = a.realValueToDisplayValue(realFrom, { range: r }), displayTo = a.realValueToDisplayValue(realTo, { range: r });
  return { from, to, range: to - from, realFrom, realTo, realRange: realTo - realFrom, displayFrom, displayTo, displayRange: displayTo - displayFrom };
};
/** 锁了比例时，整个高度该是多少 */
const locked = (a: Inner) => { const k = (a as Partial<Inner>).getParent?.().getChart(), lock = k && tunes.get(k)?.lock; return lock ? lock * a.getBounding().height / k.getBarSpace().bar : null; };
/** 每种坐标都一样的两步：算范围时留出锁定的高度；手动移动过以后也保持比例 */
const common = (make: (p: AxisCreateRangeParams) => AxisRange) => ({
  createRange(this: Inner, p: AxisCreateRangeParams) {
    const r = make({ ...p, defaultRange: fitted(p.chart, p.defaultRange) }), whole = locked(this); if (whole === null) return r;
    const h = this.getBounding().height, part = (n: number) => n >= 1 ? n / h : n, mid = (r.realFrom + r.realTo) / 2, half = whole / (1 + part(this.gap.top ?? 0.2) + part(this.gap.bottom ?? 0.1)) / 2; return spanned(this, r, mid - half, mid + half);
  },
  buildTicks(this: Inner, force: boolean) {
    const k = this.getParent().getChart(), base = leftClose(k), whole = locked(this);
    if (!this._autoCalcTickFlag && base && alongside.get(k)?.on()) this._range = rebase(this._range, base);
    if (!this._autoCalcTickFlag && whole !== null) { const mid = (this._range.realFrom + this._range.realTo) / 2; this._range = spanned(this, this._range, mid - whole / 2, mid + whole / 2); }
    return (Object.getPrototypeOf(this) as Inner).buildTicks.call(this, force);
  },
});
registerYAxis({ name: NAMES.normal, ...common(p => p.defaultRange) } as unknown as Parameters<typeof registerYAxis>[0]);
/** 并进别处的成交量只占下面一小截，不挡别的 */
registerYAxis({ name: 'om_low', createRange: ({ defaultRange: d }: AxisCreateRangeParams) => { const to = d.from + d.range * 5; return { ...d, to, range: to - d.from, realTo: to, realRange: to - d.from, displayTo: to, displayRange: to - d.from }; } } as unknown as Parameters<typeof registerYAxis>[0]);
/** 一格里再放一套看不见的刻度，给并进来的指标用。图表库在用它的指标都删掉后会自己收走 */
export function ownAxis(k: Chart, id: string, low = false, paneId = PANE) {
  if (k.getYAxes({ paneId, id }).length) return;
  k.createYAxis({ paneId, id, name: low ? 'om_low' : 'normal', needWidget: false, gap: low ? { top: 0, bottom: 0 } : { top: 0.1, bottom: 0.1 } } as Parameters<Chart['createYAxis']>[0]);
}
type LogAxis = YAxis & { base?: AxisRange; _range: AxisRange };
registerYAxis({
  name: NAMES.log, minSpan: () => 2e-5,
  // 图表库算新范围前会带着拖动开始时的范围来换算，这里记下来给 setRange 用。升级 klinecharts 时要检查
  valueToRealValue(this: LogAxis, v: number, { range }: { range: AxisRange }) { this.base = range; return toLog(v); },
  setRange(this: LogAxis & { _autoCalcTickFlag: boolean }, next: AxisRange) { this._autoCalcTickFlag = false; this._range = logRange(this.base ?? this._range, next); },
  realValueToValue: fromLog, realValueToDisplayValue: fromLog, displayValueToRealValue: toLog,
  ...common(({ defaultRange: d }) => {
    // 布林带这类指标可能算出零或负数，不能让它把整张图压扁
    const to = d.to > 0 ? d.to : 1, from = d.from > 0 ? d.from : to / 1000, realFrom = toLog(from), realTo = toLog(to);
    return { from, to, range: to - from, realFrom, realTo, realRange: realTo - realFrom, displayFrom: from, displayTo: to, displayRange: to - from };
  }),
  createTicks(this: unknown, { range, bounding, defaultTicks }: AxisCreateTicksParams) {
    // 范围不大时对数和普通差不多，用图表库整齐的刻度
    return range.to / range.from < 2 ? defaultTicks : logTicks(range.realFrom, range.realTo, bounding.height, (this as YAxis).reverse);
  },
} as unknown as Parameters<typeof registerYAxis>[0]);

/** 同一张图上的对比线。range 是它们的最低和最高，已经换成主图的价格 */
export const alongside = new WeakMap<Chart, { on: () => boolean; range: () => [number, number] | null; /** 从共同起点算时，0% 是主图的哪个价 */ base?: () => number | undefined }>();
const leftClose = (k: Chart) => alongside.get(k)?.base?.() ?? k.getDataList()[k.getVisibleRange().from]?.close;
/** 屏幕最左边那根是 0%，指数坐标是 100。和图表库自带的一样，只多了给对比线留地方 */
export const percentRange = (d: Pick<AxisRange, 'from' | 'to'>, base: number, more: [number, number] | null, start = 0): AxisRange => {
  const from = Math.min(d.from, more?.[0] ?? Infinity), to = Math.max(d.to, more?.[1] ?? -Infinity), realFrom = (from / base - 1) * 100 + start, realTo = (to / base - 1) * 100 + start;
  return { from, to, range: to - from, realFrom, realTo, realRange: realTo - realFrom, displayFrom: realFrom, displayTo: realTo, displayRange: realTo - realFrom };
};
/** 手动缩放过价格轴以后再左右拖，图表库不再换起点。对比时百分比的窗口不动，价格跟着新的起点走 */
export const rebase = (r: AxisRange, base: number): AxisRange => { const from = base * (1 + r.realFrom / 100), to = base * (1 + r.realTo / 100); return { ...r, from, to, range: to - from }; };
for (const [scale, start, text] of [['percent', 0, (v: number) => `${v.toFixed(2)}%`], ['index', 100, (v: number) => v.toFixed(2)]] as const) registerYAxis({
  name: NAMES[scale], minSpan: () => 0.01, displayValueToText: text,
  valueToRealValue: (v: number, { range: r }: { range: AxisRange }) => r.range === 0 ? r.realFrom : (v - r.from) / r.range * r.realRange + r.realFrom,
  realValueToValue: (v: number, { range: r }: { range: AxisRange }) => r.realRange === 0 ? r.from : (v - r.realFrom) / r.realRange * r.range + r.from,
  ...common(({ chart, defaultRange: d }) => { const base = leftClose(chart); return base ? percentRange(d, base, alongside.get(chart)?.range() ?? null, start) : d; }),
} as unknown as Parameters<typeof registerYAxis>[0]);

/** 上下留白，按屏幕上的上和下。null 是自动：上面让开左上角的文字（room 是像素），下面留一点 */
export interface Pads { padTop: number | null; padBottom: number | null; /** 价格轴放左边 */ axisLeft?: boolean }
/** 上面要空出 text 像素，该给图表库多少。留白会把 K 线压矮，直接给像素数会不够。文字太多时最多占三成 */
export const roomFor = (text: number, height: number) => { const share = Math.min(0.9, text / height); return Math.round(height * Math.min(0.5, Math.max(0.2, 1.1 * share / (1 - share)))); };
/** 图表库要的是留白和 K 线高度的比，这里从占整个高度的百分比换过去。两头都不超过 30%，比值不会到 1（到 1 它会当成像素） */
export function gapsOf({ padTop, padBottom }: Pads, room: number, height: number): { top: number; bottom: number } {
  const auto = room && height ? room / height : 0.2; if (padTop === null && padBottom === null) return { top: room || 0.2, bottom: 0.1 };
  // 自动的那头，占的地方和两头都自动时一样
  const T = padTop === null ? auto / (1.1 + auto) : padTop / 100, B = padBottom === null ? 0.1 / (1.1 + auto) : padBottom / 100; return { top: T / (1 - T - B), bottom: B / (1 - T - B) };
}
/** 换坐标会重建价格轴，所以上下留白也要一起给。翻转以后最高价在下面，留白也要对调 */
export const applyAxis = (k: Chart, scale: Scale, flip: boolean, room: number, tune: Tune = { only: false, lock: null }, pads: Pads = { padTop: null, padBottom: null }) => {
  const { top, bottom } = gapsOf(pads, room, k.getSize?.(PANE)?.height ?? 0); tunes.set(k, tune); const own = axisOf(k)?.id; k.overrideYAxis({ paneId: PANE, /* 只改 K 线自己的，并进来的指标各有各的刻度 */ ...(own && { id: own }), name: NAMES[scale], reverse: flip, position: sideOf(pads.axisLeft), gap: flip ? { top: bottom, bottom: top } : { top, bottom } });
};
const sideOf = (left = false) => left ? 'left' as const : 'right' as const;
/** 并进别的格子的指标自己那套刻度 */
const isGuest = (id: string) => /^(ind|pine)_/.test(id);
type Panes = { getDrawPaneById(id: string): { getYAxisWidgetById(id: string): object | null } | null };
const hasWidget = (k: Chart, a: Pick<YAxis, 'paneId' | 'id'>) => !!(k as unknown as Panes).getDrawPaneById(a.paneId)?.getYAxisWidgetById(a.id);
/** 每一格的价格轴都放到同一边，新加的格子默认在右边。pins 是单独固定了的：并进别处的固定了才看得见自己的轴 */
export function sideAxes(k: Chart, left: boolean, pins: Readonly<Record<string, 'left' | 'right'>> = {}) {
  for (const a of k.getYAxes({})) {
    const guest = isGuest(a.id), pin = a.paneId === PANE && !guest ? undefined : pins[guest ? a.id : a.paneId], position = pin ?? sideOf(left), shown = !guest || !!pin;
    if (a.position !== position || guest && hasWidget(k, a) !== shown) k.overrideYAxis({ paneId: a.paneId, id: a.id, name: a.name, position, ...(guest && { needWidget: shown }) } as Parameters<Chart['overrideYAxis']>[0]);
  }
}
/** 并进别处、又固定了坐标轴的，它们的轴 */
export const guestAxes = (k: Chart) => (k as Partial<Chart>).getYAxes ? k.getYAxes({}).filter(a => isGuest(a.id) && hasWidget(k, a)) : [];
/** 并进这一格、但没有把轴显示出来的，例如主图下面的成交量 */
export const quietAxes = (k: Chart, pane: string) => (k as Partial<Chart>).getYAxes ? k.getYAxes({ paneId: pane }).filter(a => isGuest(a.id) && !hasWidget(k, a)) : [];
/** 不算价格轴，画图的那一块在哪里。图表库给的横坐标都从它的左边算起 */
export const plotOf = (k: Chart | null | undefined) => { const b = k?.getSize('candle_pane', 'main'); return { left: b?.left ?? 0, width: b?.width ?? 0 }; };

/** K 线那一格在整张图里从哪里开始、有多高。上面可能还有别的格子 */
export const frameOf = (k: Chart | null | undefined) => { const b = k?.getSize(PANE); return { top: b?.top ?? 0, height: b?.height ?? 0 }; };

const axisOf = (k: Chart | null) => (k as Partial<Chart> | null)?.getYAxes?.({ paneId: PANE })[0];
export const isFlipped = (k: Chart | null) => axisOf(k)?.reverse === true;
/** 斜线在图上是直的，在对数坐标里价格就不是按直线走。要算线上的价格时先换过去，算完再换回来 */
export const straight = (k: Chart | null) => axisOf(k)?.name === NAMES.log ? { to: toLog, from: fromLog } : { to: (v: number) => v, from: (v: number) => v };

// —— 图表库没有公开的部分，升级 klinecharts 时要检查这里 ——

const inner = (k: Chart) => (k as unknown as { getDrawPaneById(id: string): { getYAxisComponents(): Inner[] } | null }).getDrawPaneById(PANE)?.getYAxisComponents() ?? [];
export const relayout = (k: Chart) => (k as unknown as { layout(o: object): void }).layout({ measureWidth: true, update: true, buildYAxisTick: true });
type Built = { buildTicks(force: boolean): boolean; getBounding(): { height: number }; flat?: boolean };
/** 一格放大后别的格子高度是 0，图表库这时算刻度会出错，后面的排版和重画就都不做了。所有价格轴共用一个方法，改一次就行：没有高度时不算 */
export function skipFlat(k: Chart) {
  let p: Built | null = inner(k)[0] as unknown as Built ?? null; while (p && !Object.hasOwn(p, 'buildTicks')) p = Object.getPrototypeOf(p) as Built | null;
  if (!p || p.flat) return; const old = p.buildTicks; p.flat = true; p.buildTicks = function (force) { return this.getBounding().height > 0 && old.call(this, force); };
}
/** 纵轴拖过以后就不再自动缩放 */
export const isScaled = (k: Chart) => inner(k).some(a => !a._autoCalcTickFlag);
export const resetScale = (k: Chart) => { inner(k).forEach(a => { a._autoCalcTickFlag = true; }); relayout(k); };
/** 缩放、位置和纵轴都回到刚打开时的样子。有的图形一根要宽一点 */
export function resetView(k: Chart, bar = 10) { k.setBarSpace(bar); resetScale(k); toLatest(k); }
/** 最新一根右边留几根的空。null 是自动，固定 80 像素 */
const rights = new WeakMap<Chart, number | null>(), AUTO_RIGHT = 80;
/** 图窄时少留一点，不然没剩几根 K 线 */
const autoRight = (k: Chart) => { const w = (k as Partial<Chart>).getSize?.(PANE, 'main')?.width; return w ? Math.min(AUTO_RIGHT, Math.max(16, Math.round(w * 0.09))) : AUTO_RIGHT; };
export const rightOf = (k: Chart) => { const n = rights.get(k) ?? null; return n === null ? autoRight(k) : n * k.getBarSpace().bar; };
export const setRight = (k: Chart, bars: number | null) => { rights.set(k, bars); keepRight(k); };
/** 图表库记的是像素，缩放以后要重新算。只记下来，不动画面 */
export function keepRight(k: Chart) { const s = (k as unknown as { getChartStore?(): { _offsetRightDistance: number } }).getChartStore?.(); if (s) s._offsetRightDistance = rightOf(k); }
export function toLatest(k: Chart, ms?: number) { keepRight(k); k.scrollToRealTime(ms); }
/** 画面里正好放下 n 根，算上右边的留白 */
export const barFor = (k: Chart, width: number, n: number) => { const r = rights.get(k) ?? null; return r === null ? (width - autoRight(k)) / n : width / (n + r); };
/** 点数图一列至少多宽 */
export const WIDE = 18;
/** 现在的比例，拿来锁定 */
export const ratioOf = (k: Chart) => { const a = inner(k)[0], h = a?.getBounding().height; return a && h && a._range.realRange > 0 ? a._range.realRange / h * k.getBarSpace().bar : null; };
/** 价格轴的范围：auto 是跟着 K 线走，real 是手动定的两头，按坐标自己的单位 */
export type Window = { auto: true } | { auto: false; name: string; real: [number, number] };
export const windowOf = (k: Chart): Window => { const a = inner(k)[0]; return !a || a._autoCalcTickFlag ? { auto: true } : { auto: false, name: a.name, real: [a._range.realFrom, a._range.realTo] }; };
export function setWindow(k: Chart, w: Window) {
  const a = inner(k)[0]; if (!a) return; if (w.auto || w.name !== a.name) return resetScale(k);
  a._autoCalcTickFlag = false; const { name } = a, base = leftClose(k) ?? 1, start = name === NAMES.index ? 100 : 0, linear = name === NAMES.percent || name === NAMES.index, value = (r: number) => linear ? base * (1 + (r - start) / 100) : name === NAMES.log ? fromLog(r) : r;
  const [realFrom, realTo] = w.real, from = value(realFrom), to = value(realTo); a._range = { from, to, range: to - from, realFrom, realTo, realRange: realTo - realFrom, displayFrom: linear ? realFrom : from, displayTo: linear ? realTo : to, displayRange: linear ? realTo - realFrom : to - from }; relayout(k);
}
/** 只看这一段价格 */
export function showPrices(k: Chart, from: number, to: number) {
  const a = inner(k)[0], base = leftClose(k) ?? 1; if (!a) return; const start = a.name === NAMES.index ? 100 : 0, real = (v: number) => a.name === NAMES.log ? toLog(v) : a.name === NAMES.normal ? v : (v / base - 1) * 100 + start; setWindow(k, { auto: false, name: a.name, real: [real(from), real(to)] });
}
/** K 线那一格里，这个高度是什么价。小于等于零的不算，any 是都算 */
export function priceAt(k: Chart, y: number, digits: number, any = false): number | undefined {
  const at = k.convertFromPixel([{ y }], { paneId: PANE }), value = (Array.isArray(at) ? at[0] : at)?.value, price = value === undefined ? NaN : +value.toFixed(digits); return price > 0 || any && Number.isFinite(price) ? price : undefined;
}
