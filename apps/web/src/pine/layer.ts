import { registerIndicator, type Chart, type IndicatorCreate } from 'klinecharts';
import { format, settle } from '../chart/indicators.ts';
import { fixed } from '../lib/labels.ts';
import { indexAt, paint, type Hit, type Theme } from './paint.ts';
import type { Result } from './result.ts';

/** 交给图表库的内容。first 是脚本第 0 根 K 线的时间，往前加载历史后靠它对齐 */
export interface View { result: Result; first: number; count: number; theme: Theme; main: boolean; deals: boolean; low: Float64Array; high: Float64Array }
interface Row { low?: number; high?: number }
/** 图表库会把传进去的对象逐项合并、整份复制：旧的方框会残留，也很慢。所以只给它一个版本号，内容放在这里 */
const views = new Map<string, View>();
/** 上一次画的图形各在哪里 */
const hits = new Map<string, Hit[]>();
let version = 0;
const NAME = 'pine_script';
export const paneId = (id: string) => `pine_${id}`;
const has = Number.isFinite;
/** 脚本的第 0 根在图上是第几根。预热的那些排在图的左边之外，所以会是负数 */
export const shiftOf = (bars: Parameters<typeof indexAt>[0], first: number, r: Result) => Math.round(indexAt(bars, first)) - (r.skip ?? 0);

/** 每根 K 线上最低和最高画到哪里，图表库按它定纵轴 */
export function rangeOf(result: Result, main: boolean, count: number) {
  const low = new Float64Array(count).fill(NaN), high = new Float64Array(count).fill(NaN);
  const put = (i: number, v: number) => { if (i >= 0 && i < count && has(v)) { if (!(low[i]! <= v)) low[i] = v; if (!(high[i]! >= v)) high[i] = v; } };
  for (const l of result.layers) {
    if (l.main !== main) continue;
    // 隐藏的线不占地方；K 线图上的水平线离得很远时会把 K 线压扁，也不算
    if (l.kind === 'plot' && !l.hidden && !(main && l.style === 'hline')) {
      const base = l.style === 'columns' || l.style === 'histogram';
      l.values.forEach((v, i) => { put(i + l.offset, v); if (base && has(v)) put(i + l.offset, l.base); });
    } else if (l.kind === 'bars') l.values.forEach((v, i) => v?.forEach(x => put(i + l.offset, x)));
    else if (l.kind === 'marks' && !main) for (const m of l.marks) if (m.place === 'absolute') put(m.i + l.offset, m.value);
  }
  if (!main) {
    const a = result.drawings.sub, at = (time: boolean, x: number, y: number) => { if (!time) put(Math.min(count - 1, Math.round(x)), y); };
    for (const o of a.lines) { at(o.time, o.x1, o.y1); at(o.time, o.x2, o.y2); }
    for (const o of a.boxes) { at(o.time, o.left, o.top); at(o.time, o.right, o.bottom); }
    for (const o of a.labels) if (!/^(ab|be)/.test(o.place)) at(o.time, o.x, o.y);
    for (const o of a.polys) for (const [x, y] of o.points) at(o.time, x, y);
  }
  return { low, high };
}
export const viewOf = (result: Result, main: boolean, first: number, count: number, theme: Theme, deals = false): View => ({ result, first, count, theme, main, deals, ...rangeOf(result, main, count + (result.skip ?? 0)) });

registerIndicator<Row, number, number>({
  name: NAME, shortName: 'Pine', extendData: 0, figures: [{ key: 'low', type: 'line' }, { key: 'high', type: 'line' }],
  shouldUpdate: (a, b) => { const changed = a.extendData !== b.extendData; return { calc: changed, draw: changed || a.visible !== b.visible || a.zLevel !== b.zLevel }; },
  calc: (bars, { id }) => {
    const v = views.get(id);
    if (!v || !bars.length) return bars.map(() => ({}));
    const shift = shiftOf(bars, v.first, v.result);
    return bars.map((_, i) => { const low = v.low[i - shift]!, high = v.high[i - shift]!; return has(low) ? { low, high } : {}; });
  },
  draw: ({ ctx, chart, indicator, bounding, xAxis, yAxis }) => {
    const v = views.get(indicator.id), bars = chart.getDataList(); if (!v || !bars.length) { hits.delete(indicator.id); return true; }
    const seen: Hit[] = []; hits.set(indicator.id, seen); const r = chart.getVisibleRange();
    paint({ g: ctx, width: bounding.width, height: bounding.height, bars, // 往后移的线（例如一目均衡的云）会画到最后一根右边
      from: Math.max(0, r.from - 1), to: Math.max(r.to, r.realTo) + 1, space: chart.getBarSpace().bar, shift: shiftOf(bars, v.first, v.result), x: i => xAxis.convertToPixel(i), y: n => yAxis.convertToPixel(n), theme: v.theme, deals: v.deals, hits: seen, flip: yAxis.reverse }, v.result, v.main);
    return true;
  },
});

/** 副图的小数位：脚本写了就用脚本的，没写就看数值大小 */
function digitsOf(v: View, price: number) {
  if (v.main) return price;
  if (v.result.digits !== undefined) return v.result.digits;
  let top = 0; for (const x of v.high) if (Math.abs(x) > top) top = Math.abs(x);
  return top >= 10 || !top ? 2 : Math.min(8, 3 - Math.floor(Math.log10(top)));
}
export function showPart(k: Chart, id: string, pane: string, view: View, visible: boolean, price: number, homes: ReadonlyMap<string, string> = new Map()) {
  const { fresh, at } = settle(k, id, pane, homes); views.set(id, view);
  const next: IndicatorCreate<Row, number, number> = { id, name: NAME, ...at, extendData: ++version, visible, series: view.main ? 'price' : 'normal', precision: digitsOf(view, price), shouldFormatBigNumber: !view.main && view.result.digits === undefined };
  if (!fresh) k.overrideIndicator(next as unknown as IndicatorCreate); else k.createIndicator(next as unknown as IndicatorCreate, true);
}
/** 清空内容，格子留着 */
export const clearPart = (k: Chart, id: string) => { hits.delete(id); if (views.delete(id) && k.getIndicators({ id }).length) k.overrideIndicator({ id, extendData: ++version } as unknown as IndicatorCreate); };
export const dropPart = (k: Chart, id: string) => { views.delete(id); hits.delete(id); if (k.getIndicators({ id }).length) k.removeIndicator({ id }); };

/** 点中了哪些脚本图形，小的在前。同一种只要最小的那个。坐标从这一格的左上角算 */
export function artsAt(k: Chart, pane: string, x: number, y: number): { id: string; art: Hit['art']; mark: string }[] {
  const all = k.getIndicators({ paneId: pane }).flatMap(i => i.name === NAME && i.visible ? (hits.get(i.id) ?? []).filter(h => h.on(x, y)).reverse().map(h => ({ ...h, id: i.id.replace(/^pine_/, '').replace(/_main$/, '') })) : []).sort((a, b) => a.size - b.size);
  return all.filter((h, i) => all.findIndex(o => o.art === h.art) === i).slice(0, 3).map(({ id, art, mark }) => ({ id, art, mark }));
}

/** 有数值能列出来的线。水平线每根都一样，不列 */
export const plotsOf = (r: Result) => r.layers.filter(l => l.kind === 'plot' && !l.hidden && l.style !== 'hline');
/** 图例上的数值，最多 8 个，表格里全都要。at 是图上的第几根，-1 是最后一根 */
export function scriptReadings(k: Chart, r: Result, first: number, at: number, price: number, most = 8) {
  const bars = k.getDataList(), i = (bars[at] ? at : bars.length - 1) - shiftOf(bars, first, r);
  return r.layers.flatMap(l => {
    if (l.kind !== 'plot' || l.hidden || l.style === 'hline') return [];
    const v = l.values[i - l.offset], c = l.colors[i - l.offset];
    if (v === undefined || !has(v)) return [];
    return [{ key: l.key, value: v, main: r.main || l.main, label: l.title, text: r.digits !== undefined ? fixed(v, r.digits) : r.main || l.main ? fixed(v, price) : format({ unit: 'free' }, v, price), // 半透明的颜色写成字看不清，图例里去掉透明度
      color: c?.replace(/^(#[0-9a-f]{6})[0-9a-f]{2}$/i, '$1') || (c === '' ? 'var(--accent)' : 'var(--mute)') }];
  }).slice(0, most);
}
