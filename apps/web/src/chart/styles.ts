import type { DeepPartial, Styles } from 'klinecharts';
import { SPAN_MS, spanOf } from './tpo.ts';
import { isClose, isForm, type Paint } from './forms.ts';
import { timeless, type Made } from './heikin.ts';
import { intervalMs, type Interval } from '@om/shared';
import { WIDE } from './axis.ts';
import { crossLines } from './cursor.ts';
import { TAG_ROUND } from './overlays.ts';
import { colorIn, inkOn, type ChartLook, type LookColor, type Skin } from './look.ts';

export const CHART_TYPES = { candle_solid: '实心 K 线', candle_stroke: '空心 K 线', volume: '成交量 K 线', ohlc: '美国线', line: '折线', markers: '带点折线', stairs: '阶梯线', area: '面积图', hlc: '高低收面积', baseline: '基线', columns: '柱状图', highlow: '高低图', heikin: '平均 K 线', renko: '砖形图', linebreak: '三线反转', range: '等幅图', kagi: '卡吉图', points: '点数图', footprint: '成交量足迹图', tpo: 'TPO 图' } as const;
export type ChartType = keyof typeof CHART_TYPES;
/** 不常见的图形，选的时候写一句是什么 */
export const TYPE_NOTES: Partial<Record<ChartType, string>> = { volume: '越宽成交越多', hlc: '最高、最低和收盘围成的面积', baseline: '比起点高的一种颜色，低的另一种', heikin: '价格取平均，趋势更清楚', renko: '涨跌满一块才画，不看时间', linebreak: '越过前三根才掉头', range: '每根一样高，走满才换下一根', kagi: '反着走够了才转弯，越过前高变粗', points: '叉是涨，圈是跌，不看时间', footprint: '每个价位买卖了多少', tpo: '每个价位停留了多久' };
/** 图上的 K 线是怎么来的 */
const MADE: Partial<Record<ChartType, Made>> = { heikin: 'average', renko: 'bricks', linebreak: 'breaks', range: 'ranges', kagi: 'kagi', points: 'points' };
export const madeOf = (t: ChartType): Made => MADE[t] ?? 'real';
/** 刚换成这种图形时一根放多宽。没有写的不用动 */
export function roomOf(t: ChartType, i: Interval, look: Pick<ChartLook, 'tpoSpan'>): number | undefined {
  if (t === 'points') return WIDE; if (t === 'footprint') return 104; if (t !== 'tpo') return undefined;
  // 一段放得下十几列字母，画面里又能看到好几段
  const ms = intervalMs(i), n = SPAN_MS[spanOf(ms, look.tpoSpan)] / ms; return Math.min(50, Math.max(1, 240 / n));
}
/** 接在品种和周期后面，说明表格和数据窗口里的不是原样的 K 线 */
export const kindNote = (t: ChartType) => t === 'heikin' ? '，平均价' : t === 'renko' ? '，砖块' : timeless(madeOf(t)) ? `，${CHART_TYPES[t]}` : '';

/** 颜色取自 CSS 变量和图表设置，换主题或改设置时重新计算 */
export function chartStyles(type: ChartType, { look, theme, cursor }: Skin, css: (name: string) => string): DeepPartial<Styles> {
  const v = (n: string) => css(`--${n}`), own = look.colors[theme], pick = (k: LookColor) => { const c = colorIn(own, k); return c.startsWith('--') ? css(c) : c; };
  // 空心 K 线和美国线只靠一种颜色画，藏了就什么都没有，所以不听这两个开关
  const full = ['candle_solid', 'heikin', 'renko', 'linebreak', 'range', 'volume'].includes(type), form = isForm(type), edge = (c: string) => full && !look.border ? 'transparent' : c, wick = (c: string) => look.wick ? c : 'transparent', shown = (c: string) => form ? 'transparent' : c;
  const [bodyUp, bodyDown] = [pick('up'), pick('down')], area = pick('area'), tagInk = inkOn(bodyUp, !!own.up);
  const up = v('up'), down = v('down'), mute = v('mute'), line = v('line'), ink = v('ink'), panel = v('panel'), accent = v('accent');
  const family = '"Segoe UI","Microsoft YaHei UI",sans-serif', axis = { axisLine: { color: pick('axis') }, tickLine: { color: pick('axis') }, tickText: { color: pick('text'), size: look.textSize, family } };
  /** 现价标签上面写代码、下面写倒计时的时候，相接的那边不圆 */
  const above = look.lastName ? 0 : TAG_ROUND, below = look.countdown ? 0 : TAG_ROUND;
  const lines = crossLines(cursor), cross = { line: { color: pick('cross'), style: look.crossDash ? 'dashed' as const : 'solid' as const }, text: { color: panel, backgroundColor: ink, borderColor: ink, family, borderRadius: TAG_ROUND } };
  const compareRule = look.prevColor ? 'previous_close' as const : 'current_open' as const;
  return {
    grid: { horizontal: { show: look.hgrid, color: pick('hgrid') }, vertical: { show: look.vgrid, color: pick('vgrid') } },
    candle: {
      type: isClose(type) ? 'area' : form ? 'ohlc' : full ? look.body ? 'candle_solid' : 'candle_stroke' : type as 'ohlc',
      bar: { compareRule, upColor: shown(bodyUp), downColor: shown(bodyDown), noChangeColor: shown(mute), upBorderColor: edge(pick('upBorder')), downBorderColor: edge(pick('downBorder')), noChangeBorderColor: edge(mute), upWickColor: wick(pick('upWick')), downWickColor: wick(pick('downWick')), noChangeWickColor: wick(mute) },
      area: { lineColor: shown(area), point: { show: !form, color: area, rippleColor: `${area}4d` }, backgroundColor: [{ offset: 0, color: form ? 'transparent' : `${area}00` }, { offset: 1, color: form ? 'transparent' : `${area}33` }] },
      // 足迹图的数字写在 K 线上下，最高价和最低价要让开，由 forms.ts 自己画
      priceMark: { high: { show: look.highLow && type !== 'footprint', color: mute }, low: { show: look.highLow && type !== 'footprint', color: mute }, last: {
          // 不是原样的 K 线，现价由 PriceLine 画
          show: madeOf(type) === 'real',
          compareRule, upColor: bodyUp, downColor: bodyDown, noChangeColor: mute, line: { show: look.lastLine }, text: { show: look.lastTag, color: tagInk, family, weight: 600, paddingLeft: 6, paddingRight: 6, borderRadius: [above, above, below, below] },
          // 本根 K 线的收线倒计时，文字由 Chart.tsx 的 formatExtendText 提供。
          // 图表库一块一块画，这里让相接的边是直角、多盖住 1 像素，只圆外面的角，看起来是一整块
          extendTexts: ([[look.lastTag && look.lastName, 'above_price', 60_000, 4, 2, [TAG_ROUND, TAG_ROUND, 0, 0]], [look.countdown, 'below_price', 1000, 2, 4, [0, 0, TAG_ROUND, TAG_ROUND]]] as const).map(([show, position, updateInterval, paddingTop, paddingBottom, round]) => ({ show, position, updateInterval, style: 'fill', color: tagInk, backgroundColor: null, size: 12, family, weight: 'normal', paddingLeft: 6, paddingTop, paddingRight: 6, paddingBottom, borderStyle: 'solid', borderSize: 0, borderColor: 'transparent', borderDashedValue: [2, 2], borderRadius: [...round] })),
        } },
      tooltip: { showRule: 'none' },
    },
    indicator: {
      // 成交量柱从这里知道按哪种规则上色，见 indicators.ts
      ohlc: { compareRule },
      bars: [{ upColor: `${up}80`, downColor: `${down}80`, noChangeColor: `${mute}80` }],
      lines: [accent, '#6fa8c9', '#b8836b'].map(color => ({ color, size: 1.2 })),
      lastValueMark: { show: false },
      // 名称和数值由 IndicatorLegend 显示，上面要放按钮
      tooltip: { showRule: 'none' },
    },
    overlay: { point: { color: panel, borderColor: accent, borderSize: 1.5, radius: 4, activeColor: panel, activeBorderColor: accent, activeBorderSize: 2, activeRadius: 5 }, rect: { color: `${mute}33` }, polygon: { color: `${mute}33` }, text: { color: panel, backgroundColor: ink, family } },
    xAxis: axis, yAxis: axis, separator: { color: pick('sep') }, crosshair: { horizontal: { ...cross, line: { ...cross.line, show: lines.horizontal } }, vertical: { ...cross, line: { ...cross.line, show: lines.vertical } } },
  };
}
/** 自己画的图形用什么颜色。图表库能画的是 null */
export function paintOf(type: ChartType, { look, theme }: Skin, css: (name: string) => string, interval: Interval = '1h'): Paint | null {
  if (!isForm(type)) return null; const own = look.colors[theme], pick = (k: LookColor) => { const c = colorIn(own, k); return c.startsWith('--') ? css(c) : c; }, edge = (k: LookColor) => look.border ? pick(k) : 'transparent', wick = (k: LookColor) => look.wick ? pick(k) : 'transparent';
  return { form: type, byPrev: look.prevColor, up: pick('up'), down: pick('down'), line: pick('area'), mute: css('--mute'), body: look.body, borderUp: edge('upBorder'), borderDown: edge('downBorder'), wickUp: wick('upWick'), wickDown: wick('downWick'), ink: css('--ink'), panel: css('--panel'), ms: intervalMs(interval), marks: look.highLow, foot: { row: look.footRow, show: look.footShow, peak: look.footPeak, sum: look.footSum }, tpo: { span: look.tpoSpan, minutes: look.tpoBlock, rows: look.tpoRows, share: look.tpoArea / 100 } };
}
