import { registerOverlay, type Chart, type OverlayEvent } from 'klinecharts';
import { CROSS_LABEL, isChannel, isMove, isSpread, PRICE_LINE, ruleLine, SOURCE_LINE, type Alert, type Interval, type Script } from '@om/shared';
import { paneId } from '../pine/layer.ts';
import { alertFeed } from '../pine/looks.ts';
import { everyOf, isSub, MAIN, paneOf, unitOf, type Added } from './indicators.ts';
import { beside, grab, inkOn, line, priceTag, type Look } from './overlays.ts';

const NAME = 'om_alert', GROUP = 'om-alerts', PANE = 'candle_pane';
registerOverlay<Look>({
  name: NAME, totalStep: 2, needDefaultPointFigure: false, ...(priceTag as object),
  // 上穿还是下穿写在价格轴旁的标签里，见 tags.ts
  createPointFigures: ({ overlay, coordinates: [a], bounding }) => {
    if (!a) return []; const from = { x: 0, y: a.y }, to = { x: bounding.width, y: a.y }, look = overlay.extendData;
    return [grab(from, to), line([from, to], look.color, look)];
  },
});

/** 画在指标那一格里的。并进别处的指标有自己的刻度，图表库只认格子的主刻度，所以位置自己算 */
const LEVEL = 'om_level'; interface Level { spot: Spot; value: number; text: string; color: string; digits: number }
registerOverlay<Level>({
  name: LEVEL, totalStep: 2, needDefaultPointFigure: false, ...(priceTag as object),
  createPointFigures: ({ chart, overlay, bounding, yAxis }) => {
    const { spot, value, text, color, digits } = overlay.extendData, y = (chart.convertToPixel({ value }, spot) as { y?: number }).y; if (y === undefined || !Number.isFinite(y) || !yAxis) return [];
    const from = { x: 0, y }, to = { x: bounding.width, y }; return [grab(from, to), line([from, to], color, { width: 1, dash: true }), ...(y > 0 && y < bounding.height ? [beside(yAxis, bounding.width, Math.min(bounding.height - 9, Math.max(9, y)), `${text} ${value.toFixed(digits)}`, inkOn(color), color)] : [])];
  },
});
interface Spot { paneId: string; yAxisId?: string }

/** 图上的一条提醒。on 是画在哪个指标的格子里，空的是画在价格上 */
export interface Shown { alert: Alert; on: string | null }
interface Scene { /** 停用的也画 */ off?: boolean; interval: Interval; indicators: Added[]; scripts: Script[] }
/** 图上只画开着的提醒。指标的要图上正好有这个指标，周期也一样，才画得到对的地方。涨跌多少没有固定的位置，不画 */
export const shownAlerts = (all: Alert[], symbol: string, scene: Scene): Shown[] => all.flatMap(alert => { const on = (alert.on || scene.off) && !alert.list && alert.symbol === symbol ? placeOf(alert, scene) : undefined; return on === undefined ? [] : [{ alert, on }]; });
function placeOf({ rule: r, interval }: Alert, { interval: now, indicators, scripts }: Scene): string | null | undefined {
  // 画线提醒看画线本身就行，不再多画一条
  if (r.kind === 'script' || r.kind === 'drawing' || isMove(r.cross)) return undefined; if (r.kind === 'price') return null; if (typeof r.value !== 'number' && typeof r.low !== 'number') return undefined;
  if (r.kind === 'plot') { if (interval !== now) return undefined; const s = scripts.find(x => x.source === r.source && plain(x.inputs) === plain(r.inputs)); return !s ? undefined : r.main ? null : paneId(s.id); }
  const a = indicators.find(x => !x.hidden && x.code === r.code && (everyOf(x, indicators) ?? now) === (r.every ?? interval) && String(x.params) === String(r.params) && plain(alertFeed(x, { indicators, scripts })) === plain(r.feed)); if (!a) return undefined;
  if (r.line === PRICE_LINE) return null; if (r.line === SOURCE_LINE && isSub(a)) return typeof r.feed === 'string' ? null : undefined;
  return paneOf(a, indicators) === MAIN && unitOf(a, indicators) === 'price' ? null : a.id;
}
/** 脚本重算后线的名称可能变，不影响是不是同一条 */
const plain = (v: unknown) => JSON.stringify(v, (k, x) => k === 'name' ? undefined : x);
interface Actions { move: (a: Alert, value: number, low?: boolean) => Promise<unknown>; edit: (a: Alert) => void }

/** 把提醒画成横线，上下拖就改数值 */
export class AlertLines {
  readonly #act: () => Actions; readonly #color: (on: boolean) => string;
  #chart: Chart | null = null; #list: Shown[] = []; #precision = 2; #drawn = ''; #dragging = false; #aimed: string | null = null;
  constructor(act: () => Actions, color: (on: boolean) => string) { this.#act = act; this.#color = color; }

  attach(chart: Chart) { this.#chart = chart; this.#drawn = ''; this.#draw(); return () => { this.#chart = null; }; }
  sync(list: Shown[], precision: number) { this.#list = list; this.#precision = precision; this.#draw(); }
  /** 右键点中的那条，取一次就清掉 */
  take() { const a = this.#find(this.#aimed); this.#aimed = null; return a; }
  #find(id: string | null) { return this.#list.find(x => x.alert.id === id)?.alert; }

  #draw() {
    const k = this.#chart; if (!k || this.#dragging) return;
    const rows = this.#list.flatMap(({ alert: a, on }) => {
      const r = a.rule; if (r.kind === 'script' || r.kind === 'drawing') return []; const drawn = on ? k.getIndicators({ id: on })[0] as { paneId: string; yAxisId?: string; precision: number } | undefined : undefined; if (on && !drawn) return [];
      const spot: Spot | null = drawn ? { paneId: drawn.paneId, ...(drawn.yAxisId && { yAxisId: drawn.yAxisId }) } : null, text = `提醒：${r.kind === 'price' ? '' : `${ruleLine(r)} `}${CROSS_LABEL[r.cross]}`, both = isChannel(r.cross);
      return [{ value: r.value, low: false, text: both ? `${text}上边` : text }, ...(both ? [{ value: r.low, low: true, text: `${text}下边` }] : [])].flatMap(({ value, ...x }) => typeof value === 'number' ? [{ a, value, spot, color: this.#color(a.on), digits: drawn?.precision ?? this.#precision, ...x }] : []);
    });
    const sign = JSON.stringify([this.#precision, rows.map(r => [r.color, r.a.id, r.value, r.text, r.spot, r.digits])]); if (sign === this.#drawn) return;
    this.#drawn = sign; k.removeOverlay({ groupId: GROUP });
    if (rows.length) k.createOverlay(rows.map(({ a, value, low, text, spot, digits, color }) => ({
      name: spot ? LEVEL : NAME, id: `alert-${a.id}${low ? '-low' : ''}`, groupId: GROUP, paneId: spot?.paneId ?? PANE, points: [{ value }], extendData: spot ? { spot, value, text, color, digits } satisfies Level : { color, text, width: 1, dash: true, precision: digits } as Look,
      onPressedMoveStart: () => { this.#dragging = true; }, onPressedMoveEnd: (e: OverlayEvent<unknown>) => { void this.#moved(a.id, low, spot ? (e.overlay.extendData as Level).value : e.overlay.points[0]?.value, digits, !spot); },
      ...(spot && { onPressedMoving: (e: OverlayEvent<unknown>) => { const at = k.convertFromPixel([{ y: (e as unknown as { y: number }).y }], spot) as { value?: number }[], v = at[0]?.value; if (v !== undefined && Number.isFinite(v)) k.overrideOverlay({ id: e.overlay.id, extendData: { spot, value: +v.toFixed(digits), text, color, digits } }); } }),
      onDoubleClick: () => { const now = this.#find(a.id); if (now) this.#act().edit(now); },
      onRightClick: (e: OverlayEvent<unknown>) => { (e as unknown as { preventDefault(): void }).preventDefault(); this.#aimed = a.id; },
    })));
  }
  async #moved(id: string, low: boolean, value: number | undefined, digits: number, price: boolean) {
    this.#dragging = false;
    const a = this.#find(id), next = value === undefined ? NaN : +value.toFixed(digits);
    // 先按原样比较，没真的动过就不保存
    if (a && a.rule.kind !== 'script' && a.rule.kind !== 'drawing' && (next > 0 || (!price || isSpread(a.symbol)) && Number.isFinite(next)) && next !== (low ? a.rule.low : a.rule.value)) try { await this.#act().move(a, next, low); this.#drawn = ''; return; } catch { /* 原因由上层显示，线退回原位 */ }
    this.#drawn = ''; this.#draw();
  }
}
