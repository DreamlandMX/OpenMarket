import type { Coordinate, KLineData, OverlayFigure } from 'klinecharts';
import { profile, type DrawingTool } from '@om/shared';
import { arc, dist, sweep } from './fib.ts';
import { along, shape } from './marks.ts';
import { bend } from './shapes.ts';
import { barAt, define, duration, fill, grab, label, line, measure, note, priceY, ribbon, rise, solid, thin, type Kit } from './overlays.ts';
import { isFlipped } from './axis.ts';

type Bar = Pick<KLineData, 'timestamp' | 'open' | 'high' | 'low' | 'close' | 'volume'>;
const at = (x: number, y: number): Coordinate => ({ x, y });
const box = (a: Coordinate, b: Coordinate) => [a, at(b.x, a.y), b, at(a.x, b.y)];
const yOf = (k: Kit, values: number[]) => priceY(k.chart, values);
const xOf = (k: Kit, indexes: number[]) => (k.chart.convertToPixel(indexes.map(dataIndex => ({ dataIndex })), { paneId: 'candle_pane' }) as Partial<Coordinate>[]).map(p => p.x ?? 0);
const plain = { width: 1, dash: false };

/** 两个时间之间是哪几根 K 线。没加载全或者还没走到时返回原因，不能拿现有的凑数 */
export function span(data: readonly Pick<KLineData, 'timestamp'>[], t1: number, t2: number): { from: number; to: number } | string {
  const lo = Math.min(t1, t2), last = data.at(-1), first = data[0];
  if (!first || !last) return '还没有 K 线';
  if (lo < first.timestamp) return '那段 K 线还没加载，翻到更早的行情后就会算出来';
  if (lo > last.timestamp && lo >= last.timestamp + (last.timestamp - (data.at(-2)?.timestamp ?? last.timestamp))) return '这里还没有 K 线';
  return { from: barAt(data, lo), to: barAt(data, Math.max(t1, t2)) };
}
const time = (k: Kit, i: number) => k.points[i]?.timestamp ?? 0;
/** 一直算到最新的工具算不了时，起点多半在图外，原因写在看得见的地方 */
const excuse = (k: Kit, name: string, why: string) => note(at(Math.max(0, k.a.x), Math.max(80, Math.min(k.box.height - 20, k.a.y))), `${name}：${why}`, k);
const upright = (k: Kit) => solid([at(k.a.x, 0), at(k.a.x, k.box.height)], { ...k.look, width: 1, dash: true });

/* 预测 */

define('forecast', k => {
  const change = k.v(1) - k.v(0), color = k.look.custom ? k.color : change < 0 ? k.look.down : k.look.up;
  // 先平后陡，箭头顺着曲线的末端
  const turn = at((k.a.x + k.b.x) / 2, k.a.y), cs = bend(k.a, at((k.a.x + k.b.x) / 4 + turn.x / 2, (k.a.y + k.b.y) / 4 + turn.y / 2), k.b);
  const { len, at: to } = along(cs.at(-4)!, k.b), head = 8 + k.look.width * 3;
  return [ribbon(cs), line(cs, color, k.look), shape([k.b, to(len - head, head * 0.45), to(len - head, -head * 0.45)], color),
    note(k.b, `预测 ${k.v(1).toFixed(k.look.precision)}${rise(change, k.v(0))}，${duration(time(k, 1) - time(k, 0))}`, k)];
});
define('sector', k => {
  const [from, to] = sweep(k.a, k.b, k.c), cs = [k.a, ...arc(k.a, dist(k.a, k.b), from, to, 30), k.a];
  return [fill(cs, k.color, '22'), ...solid(cs, k.look)];
});

const candle = (x: number, w: number, [open, high, low, close]: number[], up: boolean, k: Kit): OverlayFigure[] => {
  const color = up ? k.look.up : k.look.down, y1 = Math.min(open!, close!), half = Math.max(0.5, w * 0.35);
  return [{ ...line([at(x, high!), at(x, low!)], `${color}99`, plain), ignoreEvent: true }, fill(box(at(x - half, y1), at(x + half, Math.max(y1 + 1, open!, close!))), color, '77')];
};
// 第三个点是复制出来的第一根 K 线的开盘价
define('barspat', k => {
  const data = k.chart.getDataList(), own = solid([...box(k.a, k.b), k.a], { ...k.look, width: 1, dash: true }), r = span(data, time(k, 0), time(k, 1));
  if (typeof r === 'string') return [...own, note(k.c, r, k)];
  const shift = k.v(2) - data[r.from]!.open, first = Math.max(0, Math.floor(-k.c.x / k.bar)), some = data.slice(r.from + first, Math.min(r.to + 1, r.from + Math.ceil((k.box.width - k.c.x) / k.bar) + 1));
  if (!some.length || k.c.x > k.box.width) return own;
  const ys = yOf(k, some.flatMap(b => [b.open, b.high, b.low, b.close].map(v => v + shift))), x = (i: number) => k.c.x + (first + i) * k.bar;
  return [...own, fill(box(k.a, k.b), k.color, '10'), ribbon([at(x(0) - k.bar / 2, ys[0]!), ...some.map((_, i) => at(x(i), ys[i * 4 + 3]!))]), ...some.flatMap((b, i) => candle(x(i), k.bar, ys.slice(i * 4, i * 4 + 4), b.close >= b.open, k))];
}, { min: 3 });
// 起伏是固定的算式，不是随机数，重画时样子不变
define('ghost', k => {
  const data = k.chart.getDataList().slice(-60), size = data.reduce((s, b) => s + b.high - b.low, 0) / (data.length || 1), bars: { x: number; open: number; close: number; high: number; low: number }[] = [];
  let before = k.v(0);
  for (let s = 1; s < k.cs.length; s++) {
    const p = k.cs[s - 1]!, q = k.cs[s]!, n = Math.min(500, Math.max(1, Math.round(Math.abs(q.x - p.x) / k.bar)));
    for (let i = 1; i <= n; i++) {
      const close = k.v(s - 1) + (k.v(s) - k.v(s - 1)) * i / n + (i < n ? Math.sin(i * 2.7 + s) * size * 0.35 : 0), wick = size * (0.15 + Math.abs(Math.sin(i * 1.9)) * 0.25);
      bars.push({ x: p.x + (q.x - p.x) * i / n, open: before, close, high: Math.max(before, close) + wick, low: Math.min(before, close) - wick });
      before = close;
    }
  }
  const some = bars.filter(b => b.x > -k.bar && b.x < k.box.width + k.bar), ys = yOf(k, some.flatMap(b => [b.open, b.high, b.low, b.close]));
  return [...solid(k.cs, { ...k.look, width: 1, dash: true }), ...some.flatMap((b, i) => candle(b.x, k.bar, ys.slice(i * 4, i * 4 + 4), b.close >= b.open, k))];
});

/* 成交量 */

/** 从第 from 根起的成交量加权均价。还没有成交时用当根的均价 */
export function vwap(data: readonly Bar[], from: number) {
  let money = 0, volume = 0;
  return data.slice(from).map(b => { const price = (b.high + b.low + b.close) / 3, v = b.volume ?? 0; money += price * v; volume += v; return volume ? money / volume : price; });
}
define('avwap', k => {
  const data = k.chart.getDataList(), r = span(data, time(k, 0), time(k, 0));
  if (typeof r === 'string') return [...upright(k), excuse(k, '锚定 VWAP', r)];
  const values = vwap(data, r.from), seen = k.chart.getVisibleRange(), from = Math.max(r.from, seen.from - 1), to = Math.min(data.length - 1, seen.to + 1);
  if (to < from) return upright(k);
  const some = values.slice(from - r.from, to - r.from + 1), xs = xOf(k, some.map((_, i) => from + i)), cs = yOf(k, some).map((y, i) => at(xs[i]!, y));
  return [...upright(k), ...(cs.length > 1 ? [ribbon(cs), line(cs, k.color, k.look)] : []), note(cs.at(-1)!, `VWAP ${some.at(-1)!.toFixed(k.look.precision)}`, k)];
}, { needDefaultYAxisFigure: false });

const spread = (k: Kit, from: number, to: number, width: (whole: number) => number, edges: boolean) => {
  const p = profile(k.chart.getDataList(), from, to), n = p.up.length, most = p.up[p.peak]! + p.down[p.peak]!, [left = 0, right = 0] = xOf(k, [from, to]), w = width(right - left);
  if (!most) return [...(edges ? solid([k.a, k.b], { ...k.look, width: 1, dash: true }) : []), note(k.a, '这段没有成交量', k)];
  const ys = yOf(k, Array.from({ length: n + 1 }, (_, i) => p.low + (p.high - p.low) * i / n)), [y = 0] = yOf(k, [p.price]), end = Math.max(left + w, right);
  const frame = box(at(left, ys[n]!), at(right, ys[0]!));
  return [...(edges ? [fill(frame, k.color, '0c'), ...solid([...frame, frame[0]!], { ...k.look, width: 1, dash: true })] : []),
    ...p.up.flatMap((v, i) => {
      const split = left + w * v / most, tip = split + w * p.down[i]! / most, alpha = i === p.peak ? 'cc' : '66', top = Math.min(ys[i]!, ys[i + 1]!) + 0.5, bottom = Math.max(top + 0.5, Math.max(ys[i]!, ys[i + 1]!) - 0.5);
      return [fill(box(at(left, top), at(split, bottom)), k.look.up, alpha), fill(box(at(split, top), at(tip, bottom)), k.look.down, alpha)];
    }),
    ...solid([at(left, y), at(end, y)], { ...k.look, dash: false }), note(at(edges ? end : left + w, edges ? y : y - 16), `成交最多 ${p.price.toFixed(k.look.precision)}`, k)];
};
define('frvp', k => {
  const r = span(k.chart.getDataList(), time(k, 0), time(k, 1));
  return typeof r === 'string' ? [...solid([k.a, k.b], { ...k.look, width: 1, dash: true }), note(k.a, r, k)] : spread(k, r.from, r.to, w => Math.max(24, w * 0.45), true);
}, { needDefaultYAxisFigure: false });
define('avp', k => {
  const data = k.chart.getDataList(), r = span(data, time(k, 0), time(k, 0));
  return [...upright(k), ...(typeof r === 'string' ? [excuse(k, '锚定成交量分布', r)] : spread(k, r.from, data.length - 1, w => Math.max(80, w * 0.4), false))];
}, { needDefaultYAxisFigure: false });

/* 测量 */

for (const [tool, price, period] of [['prange', true, false], ['drange', false, true], ['dprange', true, true]] as [DrawingTool, boolean, boolean][]) define(tool, k => {
  const color = k.look.custom || !price ? k.color : k.v(1) < k.v(0) ? k.look.down : k.look.up, edge = (p: Coordinate, q: Coordinate) => [grab(p, q), line([p, q], color, plain)];
  const across = price ? [k.a.y, k.b.y].flatMap(y => edge(at(k.a.x, y), at(k.b.x, y))) : [], down = period ? [k.a.x, k.b.x].flatMap(x => price ? edge(at(x, k.a.y), at(x, k.b.y)) : edge(at(x, 0), at(x, k.box.height))) : [];
  return [...measure({ a: k.a, b: k.b, from: k.points[0]!, to: k.points[1]!, precision: k.look.precision, color, box: k.box, bar: k.bar }, price, period), ...across, ...down];
});

/* 期权策略：第一个点是行权价，两点的价差是权利金。只看到期时的盈亏 */

export const breakEven = (strike: number, premium: number, call: boolean) => call ? strike + premium : strike - premium;
for (const [tool, call, buy] of [['lcall', true, true], ['scall', true, false], ['lput', false, true], ['sput', false, false]] as [DrawingTool, boolean, boolean][]) define(tool, k => {
  const strike = k.v(0), premium = Math.abs(k.v(1) - strike), even = breakEven(strike, premium, call), [y = 0] = yOf(k, [even]), x1 = Math.min(k.a.x, k.b.x), x2 = Math.max(k.a.x, k.b.x, x1 + 150), gainUp = call === buy, flip = isFlipped(k.chart), topGain = gainUp !== flip, down = call !== flip ? 14 : -14, f = (v: number) => v.toFixed(k.look.precision);
  const tint = { style: 'fill', backgroundColor: `${k.look.raise}dd`, borderRadius: 3 }, level = { ...k.look, width: 2, dash: false }, best = `${buy ? '最多亏' : '最多赚'} ${f(premium)}（权利金）`, other = `${gainUp === buy ? '涨' : '跌'}过 ${f(even)} 开始${buy ? '赚' : '亏'}`;
  // 行权价和盈亏平衡价很近时，两个标签错开
  const gap = y - k.a.y, apart = Math.abs(gap) < 24 ? k.a.y + (gap < 0 || (gap === 0 && call !== flip) ? -24 : 24) : y;
  return [fill(box(at(x1, Math.min(y, k.box.height)), at(x2, 0)), topGain ? k.look.up : k.look.down, '1c'), fill(box(at(x1, Math.max(y, 0)), at(x2, k.box.height)), topGain ? k.look.down : k.look.up, '1c'),
    ...solid([at(x1, y), at(x2, y)], level), grab(at(x1, k.a.y), at(x2, k.a.y)), thin(at(x1, k.a.y), at(x2, k.a.y), k.look.ink),
    note(at(x2 - 6, k.a.y), `行权价 ${f(strike)}`, k), note(at(x2 - 6, apart), `盈亏平衡 ${f(even)}`, k),
    // 亏或赚封顶的那一侧写封顶金额，另一侧写从哪里开始
    label(x1 + 4, y + down, best, k.look.ink, tint), label(x1 + 4, y - down, other, k.look.ink, tint)];
});
