import { isScript, type Script } from './scripts.ts';
import type { Candle } from './types.ts';
import { profile, spans, valueArea } from './profile.ts';
import { usDay } from './usmarket.ts';

/** 一条数据线，没有值的地方是 NaN。均线类只允许开头有 NaN */
type Series = number[];
type Bars = readonly Omit<Candle, 'time'>[];
type TimedBars = readonly (Omit<Candle, 'time'> & { timestamp: number })[];

export interface Param { label: string; value: number; min: number; max: number; step: number }
export interface Line { key: string; label: string; /** 用第几个参数当名称，例如 MA5 */ named?: number; /** bar 从 0 往上下画；dot 是单个圆点 */ type?: 'bar' | 'dot'; /** 固定用涨跌色，不能改。sign 按正负，move 按比前一根大还是小，candle 按阴阳线 */ tone?: 'up' | 'down' | 'sign' | 'move' | 'candle'; /** 柱子往 0 缩回去时用浅色，一眼看出力道变弱 */ fade?: true }
export interface IndicatorDef {
  code: string; name: string; about: string;
  group: '趋势' | '震荡' | '成交量' | '波动' | '财务和资金';
  /** 画在 K 线上，否则在下面单独一格 */
  main: boolean;
  /** 数值怎么显示。price 跟随品种的小数位，free 按大小自动 */
  unit: 'price' | 'percent' | 'volume' | 'free';
  params: Param[]; lines: Line[];
  /** 参考横线。第一个是建提醒时先填的数值 */
  levels?: number[];
  /** 要用成交量才算得出来，合成的品种没有 */
  volume?: boolean;
  /** 数值不是用这张图的 K 线算的，要另外取。other 是和另一个品种比 */
  needs?: 'other' | 'funding' | 'oi' | 'company';
  /** 搜索时也能匹配的叫法 */
  alias?: string;
  calc: (bars: TimedBars, p: number[]) => Series[];
}
/** 这条参考线是不是上下分界的零线。%B 的 0 是下轨，不算 */
export const isZeroLine = (levels: readonly number[], v: number) => v === 0 && (levels.length === 1 || levels.some(x => x < 0));

const pick = (b: Bars, f: (x: Bars[number]) => number): Series => b.map(f);
const close = (b: Bars) => pick(b, x => x.close), typical = (b: Bars) => pick(b, x => (x.high + x.low + x.close) / 3), mid = (b: Bars) => pick(b, x => (x.high + x.low) / 2);
const zip = (a: Series, b: Series, f: (x: number, y: number) => number): Series => a.map((x, i) => f(x, b[i]!));
const minus = (a: Series, b: Series) => zip(a, b, (x, y) => x - y);
const start = (x: Series) => { const i = x.findIndex(v => !Number.isNaN(v)); return i < 0 ? x.length : i; };
/** 比前一根多多少，第一根是 0 */
const change = (x: Series) => x.map((v, i) => i ? v - x[i - 1]! : 0);
const ago = (x: Series, n: number): Series => x.map((_, i) => x[i - n] ?? NaN);

export function sum(x: Series, n: number): Series {
  const from = start(x);
  let s = 0;
  return x.map((v, i) => {
    if (i < from) return NaN;
    s += v; if (i - n >= from) s -= x[i - n]!;
    return i - from >= n - 1 ? s : NaN;
  });
}
export const sma = (x: Series, n: number) => sum(x, n).map(v => v / n);
/** 用前 n 个的平均值起步，之后每次按 k 的比例靠近新值 */
function smooth(x: Series, n: number, k: number): Series {
  const from = start(x), seed = sma(x, n);
  let last = NaN;
  return x.map((v, i) => last = i < from + n - 1 ? NaN : i === from + n - 1 ? seed[i]! : last + k * (v - last));
}
export const ema = (x: Series, n: number) => smooth(x, n, 2 / (n + 1));
/** Wilder 平滑，RSI、ATR 和 DMI 用 */
export const rma = (x: Series, n: number) => smooth(x, n, 1 / n);
/** 每次只留还有可能成为最大值的位置，周期再长也只走一遍 */
export function highest(x: Series, n: number): Series {
  const from = start(x), queue: number[] = [];
  let head = 0;
  return x.map((v, i) => {
    if (i < from) return NaN;
    while (queue.length > head && x[queue.at(-1)!]! <= v) queue.pop();
    queue.push(i); if (queue[head]! <= i - n) head++;
    return i - from >= n - 1 ? x[queue[head]!]! : NaN;
  });
}
const lowest = (x: Series, n: number) => highest(x.map(v => -v), n).map(v => -v);
/** 偏离平均值的程度，按总体标准差 */
const deviation = (x: Series, mean: Series, n: number): Series => mean.map((m, i) => { if (Number.isNaN(m)) return NaN; let s = 0; for (let j = i - n + 1; j <= i; j++) s += (x[j]! - m) ** 2; return Math.sqrt(s / n); });
const trueRange = (b: Bars): Series => b.map((x, i) => { const c = b[i - 1]?.close ?? x.close; return Math.max(x.high, c) - Math.min(x.low, c); });
const ratio = (a: number, b: number, none = 0) => b === 0 ? none : a / b;

const gains = (x: Series) => change(x).map(v => Math.max(v, 0)), losses = (x: Series) => change(x).map(v => Math.max(-v, 0));
/** 第一根没有涨跌，不参与 */
const skipFirst = (x: Series) => x.map((v, i) => i ? v : NaN);
const strength = (up: number, down: number) => down === 0 ? 100 : 100 - 100 / (1 + up / down);
const rsi = (x: Series, n: number) => zip(rma(skipFirst(gains(x)), n), rma(skipFirst(losses(x)), n), (u, d) => Number.isNaN(u) ? NaN : strength(u, d));
/** x 在最近 n 根高低区间里的位置，0 到 100。没有波动时算 50 */
const position = (x: Series, high: Series, low: Series, n: number): Series => {
  const h = highest(high, n), l = lowest(low, n);
  return x.map((v, i) => Number.isNaN(h[i]!) ? NaN : 100 * ratio(v - l[i]!, h[i]! - l[i]!, 0.5));
};
const band = (m: Series, w: Series, k: number) => [zip(m, w, (a, b) => a + k * b), m, zip(m, w, (a, b) => a - k * b)];

function sar(b: Bars, step: number, add: number, max: number): Series {
  let up = false, best = 0, v = NaN, a = step;
  return b.map((x, i) => {
    const p = b[i - 1], pp = b[i - 2];
    if (!p) return NaN;
    let fresh = i === 1;
    if (fresh) { up = x.close > p.close; best = up ? x.high : x.low; v = up ? p.low : p.high; }
    v += a * (best - v);
    if (up ? v > x.low : v < x.high) {
      // 被碰到就反向
      fresh = true; up = !up; a = step;
      v = up ? Math.min(x.low, best) : Math.max(x.high, best);
      best = up ? x.high : x.low;
    }
    if (!fresh && (up ? x.high > best : x.low < best)) { best = up ? x.high : x.low; a = Math.min(a + add, max); }
    // 不能越过前两根
    return v = up ? Math.min(v, p.low, pp?.low ?? Infinity) : Math.max(v, p.high, pp?.high ?? -Infinity);
  });
}
function superTrend(b: Bars, n: number, k: number): Series[] {
  const range = rma(trueRange(b), n), up: Series = [], down: Series = [];
  let high = NaN, low = NaN, rising = false;
  b.forEach((x, i) => {
    const r = range[i]!, m = (x.high + x.low) / 2, c = b[i - 1]?.close ?? NaN;
    if (Number.isNaN(r)) { up.push(NaN); down.push(NaN); return; }
    const first = Number.isNaN(high), h = m + k * r, l = m - k * r, oldHigh = high, oldLow = low;
    // 两条线只收紧不放宽，除非已经被突破
    high = first || h < oldHigh || c > oldHigh ? h : oldHigh;
    low = first || l > oldLow || c < oldLow ? l : oldLow;
    rising = first ? false : rising ? x.close >= low : x.close > high;
    up.push(rising ? low : NaN); down.push(rising ? NaN : high);
  });
  return [up, down];
}
const daily = (t: number) => Math.floor(t / 864e5), weekly = (t: number) => Math.floor((daily(t) + 3) / 7), monthly = (t: number) => { const d = new Date(t); return d.getUTCFullYear() * 12 + d.getUTCMonth(); };
/** 美股品种的 K 线。它的“一天”从纽约 9:30 开盘算起，不从 UTC 0 点 */
const american = new WeakSet<TimedBars>();
function vwap(b: TimedBars, part = american.has(b) ? usDay : daily): Series {
  // 1 小时线里 9 点那根跨着开盘，看中间那一刻算哪天
  let day = NaN, pv = 0, v = 0; const half = part === usDay && b.length > 1 ? Math.min(b[1]!.timestamp - b[0]!.timestamp, b.at(-1)!.timestamp - b.at(-2)!.timestamp) / 2 : 0;
  return b.map(x => {
    const d = part(x.timestamp + half), t = (x.high + x.low + x.close) / 3;
    if (d !== day) { day = d; pv = 0; v = 0; }
    pv += t * x.volume; v += x.volume;
    return v ? pv / v : t;
  });
}
/** 当天的均价，加上按成交量算的标准差 */
function vwapBands(b: TimedBars): [Series, Series] {
  let day = NaN, pv = 0, v = 0, ppv = 0; const width: Series = [], mean = vwap(b);
  b.forEach(x => {
    const d = daily(x.timestamp), t = (x.high + x.low + x.close) / 3; if (d !== day) { day = d; pv = v = ppv = 0; }
    pv += t * x.volume; ppv += t * t * x.volume; v += x.volume; width.push(v ? Math.sqrt(Math.max(0, ppv / v - (pv / v) ** 2)) : 0);
  });
  return [mean, width];
}
/** 最近 n 个按 w 加权平均，w 从旧到新 */
function weighted(x: Series, w: number[]): Series {
  const n = w.length, from = start(x), all = w.reduce((a, c) => a + c, 0);
  return x.map((_, i) => { if (i - from < n - 1) return NaN; let s = 0; for (let j = 0; j < n; j++) s += x[i - n + 1 + j]! * w[j]!; return s / all; });
}
const wma = (x: Series, n: number) => weighted(x, Array.from({ length: n }, (_, i) => i + 1));
const symmetric = (x: Series) => weighted(x, [1, 2, 2, 1]);
/** 最近 n 个拟合成一条直线，取最后一点 */
const fit = (x: Series, n: number) => weighted(x, Array.from({ length: n }, (_, i) => 2 * (3 * i - n + 2) / (n * (n + 1))));
const middle = (b: Bars, n: number) => zip(highest(pick(b, x => x.high), n), lowest(pick(b, x => x.low), n), (x, y) => (x + y) / 2);
const growth = (x: Series, n: number) => zip(x, ago(x, n), (v, w) => (v / w - 1) * 100);
const twice = (x: Series, a: number, c: number) => ema(ema(x, a), c);
const divide = (x: Series, y: Series, k = 1, none = 0) => zip(x, y, (v, w) => Number.isNaN(v) || Number.isNaN(w) ? NaN : k * ratio(v, w, none));
/** 最大值离现在几根，一样大时取近的 */
const since = (x: Series, n: number): Series => x.map((_, i) => { if (i < n - 1) return NaN; let at = i; for (let j = i - 1; j > i - n; j--) if (x[j]! > x[at]!) at = j; return i - at; });
function adaptive(x: Series, n: number, fast: number, slow: number): Series {
  const path = sum(skipFirst(change(x).map(Math.abs)), n), a = 2 / (fast + 1), z = 2 / (slow + 1); let last = NaN;
  return x.map((v, i) => { if (Number.isNaN(path[i]!)) return NaN; if (Number.isNaN(last)) last = x[i - 1]!; const e = ratio(Math.abs(v - x[i - n]!), path[i]!); return last += (e * (a - z) + z) ** 2 * (v - last); });
}
function mcGinley(x: Series, n: number): Series {
  const seed = sma(x, n); let last = NaN;
  // 除数小于 1 会冲过头
  return x.map((v, i) => { if (Number.isNaN(last)) return last = seed[i]!; const d = n * (v / last) ** 4; return last += (v - last) / (d >= 1 ? d : 1); });
}
/** 用前一天的高低收算出当天的几个价位 */
function pivots(b: TimedBars): Series[] {
  let day = NaN, h = NaN, l = NaN, c = NaN, now = [NaN, NaN, NaN, NaN, NaN]; const out: Series[] = now.map(() => []);
  for (const x of b) {
    const d = daily(x.timestamp);
    if (d !== day) { if (!Number.isNaN(day)) { const p = (h + l + c) / 3; now = [p + h - l, 2 * p - l, p, 2 * p - h, p - h + l]; } day = d; h = x.high; l = x.low; }
    h = Math.max(h, x.high); l = Math.min(l, x.low); c = x.close; now.forEach((v, i) => out[i]!.push(v));
  }
  return out;
}
function fisher(b: Bars, n: number): Series[] {
  let v = 0, f = 0; const x = mid(b), out = position(x, x, x, n).map(p => { if (Number.isNaN(p)) return NaN; v = 0.66 * (p / 100 - 0.5) + 0.67 * v; if (Math.abs(v) > 0.99) v = Math.sign(v) * 0.999; return f = 0.5 * Math.log((1 + v) / (1 - v)) + 0.5 * f; });
  return [out, ago(out, 1)];
}
/** 连涨连跌了几根、涨跌幅在过去排第几，和 RSI 合起来 */
function connors(x: Series, n: number, m: number, k: number): Series {
  let run = 0; const d = change(x), streak = d.map(v => run = v > 0 ? Math.max(run, 0) + 1 : v < 0 ? Math.min(run, 0) - 1 : 0), g = growth(x, 1);
  const rank = g.map((v, i) => { if (i < k + 1) return NaN; let c = 0; for (let j = i - k; j < i; j++) if (g[j]! <= v) c++; return 100 * c / k; }), a = rsi(x, n), s = rsi(streak, m);
  return rank.map((v, i) => (v + a[i]! + s[i]!) / 3);
}
/** 只在成交量变小（或变大）的那些根累计涨跌 */
const byVolume = (b: Bars, dir: 1 | -1): Series => { let v = 1000; return b.map((x, i) => { const p = b[i - 1]; if (p && (x.volume - p.volume) * dir > 0) v *= ratio(x.close, p.close, 1); return v; }); };
const flowOf = (b: Bars): Series => { let s = 0; return b.map(x => s += ratio(2 * x.close - x.high - x.low, x.high - x.low) * x.volume); };
const awesome = (b: Bars, s: number, l: number) => minus(sma(mid(b), s), sma(mid(b), l));
/** 一年有多少根这样的 K 线 */
const perYear = (b: TimedBars) => { let step = Infinity; for (let i = 1; i < b.length; i++) step = Math.min(step, b[i]!.timestamp - b[i - 1]!.timestamp); return 365 * 864e5 / step; };
/** 从 50 起步的平滑，KDJ 用 */
const fromFifty = (x: Series, n: number): Series => { let last = 50; return x.map(v => Number.isNaN(v) ? NaN : last = ((n - 1) * last + v) / n); };

/** 上一段（前一天、上个月）成交最密集的价位，和包住七成成交量的上下沿 */
function lastProfile(b: TimedBars, rows: number): Series[] {
  const out: Series[] = [[], [], []]; let now = [NaN, NaN, NaN];
  for (const s of spans(b)) { for (let i = s.from; i <= s.to; i++) out.forEach((x, n) => x.push(now[n]!)); const p = profile(b, s.from, s.to, rows), v = valueArea(p); now = [p.price, v.high, v.low]; }
  return out;
}
/** 离最近几根的最高（最低）几倍平均波动，再取一段里的极值 */
const kroll = (b: Bars, n: number, k: number, m: number): Series[] => { const a = rma(trueRange(b), n), h = highest(pick(b, x => x.high), n), l = lowest(pick(b, x => x.low), n); return [lowest(zip(l, a, (x, y) => x + k * y), m), highest(zip(h, a, (x, y) => x - k * y), m)]; };
const rollingVwap = (b: Bars, n: number): Series => { const v = sum(pick(b, x => x.volume), n), m = sum(zip(typical(b), pick(b, x => x.volume), (x, y) => x * y), n), plainMean = sma(typical(b), n); return m.map((x, i) => v[i]! > 0 ? x / v[i]! : plainMean[i]!); };
const slope = (x: Series, n: number): Series => { const mean = (n - 1) / 2, all = n * (n * n - 1) / 12; return x.map((_, i) => { if (i < n - 1) return NaN; let s = 0; for (let j = 0; j < n; j++) s += (j - mean) * x[i - n + 1 + j]!; return s / all; }); };
const trendOfBands = (x: Series, n: number, m: number, k: number): Series => { const a = sma(x, n), b = sma(x, m), p = deviation(x, a, n), q = deviation(x, b, m); return a.map((v, i) => { const w = b[i]!; return Number.isNaN(v) || Number.isNaN(w) ? NaN : 100 * ratio(Math.abs(v - k * p[i]! - w + k * q[i]!) - Math.abs(v + k * p[i]! - w - k * q[i]!), v); }); };

const MAX = 500;
const len = (value: number, label = '根数', min = 1): Param => ({ label, value, min, max: MAX, step: 1 });
const times = (value: number, label = '倍数'): Param => ({ label, value, min: 0.1, max: 20, step: 0.1 });
const line = (key: string, label: string): Line => ({ key, label });
/** 几条同类的线，名称后面带上各自的周期 */
const numbered = (label: string, count: number, from = 0): Line[] => Array.from({ length: count }, (_, i) => ({ key: `n${i}`, label, named: from + i }));
/** 英文里大家习惯叫 MACD 和 Signal */
const abroad = () => (globalThis as { document?: { documentElement?: { lang?: string } } }).document?.documentElement?.lang === 'en';
const ABROAD: Record<string, string> = { DIF: 'MACD', DEA: 'Signal' };
export const lineName = (l: Line, params: number[]) => l.named === undefined ? abroad() && ABROAD[l.label] || l.label : `${l.label}${params[l.named]}`;
const one = (label: string) => [line('v', label)];

export const INDICATORS: IndicatorDef[] = [
  { code: 'MA', name: '简单移动平均', alias: '均线 sma', group: '趋势', main: true, unit: 'price', about: '最近几根收盘价的平均值', params: [len(20)], lines: one('MA'), calc: (b, [n]) => [sma(close(b), n!)] },
  { code: 'EMA', name: '指数移动平均', alias: '均线', group: '趋势', main: true, unit: 'price', about: '越近的价格影响越大，比 MA 反应快', params: [len(20)], lines: one('EMA'), calc: (b, [n]) => [ema(close(b), n!)] },
  { code: 'SMMA', name: '平滑移动平均', alias: '均线 rma', group: '趋势', main: true, unit: 'price', about: '比 EMA 更平稳，适合看大方向', params: [len(20)], lines: one('SMMA'), calc: (b, [n]) => [rma(close(b), n!)] },
  { code: 'VWAP', name: '成交量加权均价', alias: '均价线', group: '趋势', main: true, volume: true, unit: 'price', about: '当天的平均成交价。美股从纽约 9:30 开盘重新算，别的从 UTC 0 点。只适合日线以下的周期', params: [], lines: one('VWAP'), calc: b => [vwap(b)] },
  { code: 'SUPERTREND', name: '超级趋势', group: '趋势', main: true, unit: 'price', about: '价格在线上方看涨，跌破后翻到上方看跌', params: [len(10, 'ATR 根数'), times(3)], lines: [{ key: 'up', label: '看涨', tone: 'up' }, { key: 'down', label: '看跌', tone: 'down' }], calc: (b, [n, k]) => superTrend(b, n!, k!) },
  { code: 'SAR', name: '抛物线转向', alias: '止损', group: '趋势', main: true, unit: 'price', about: '圆点跟着价格走，翻到另一边表示可能转向', params: [{ label: '起始', value: 0.02, min: 0.001, max: 1, step: 0.01 }, { label: '每次增加', value: 0.02, min: 0, max: 1, step: 0.01 }, { label: '最大', value: 0.2, min: 0.001, max: 1, step: 0.01 }], lines: [{ key: 'v', label: 'SAR', type: 'dot' }], calc: (b, [s, a, m]) => [sar(b, s!, a!, m!)] },
  { code: 'BBI', name: '多空指数', group: '趋势', main: true, unit: 'price', about: '四条不同周期均线的平均，价格在上方偏多', params: [len(3, '根数 1'), len(6, '根数 2'), len(12, '根数 3'), len(24, '根数 4')], lines: one('BBI'), calc: (b, p) => { const all = p.map(n => sma(close(b), n)); return [b.map((_, i) => all.reduce((s, x) => s + x[i]!, 0) / p.length)]; } },
  { code: 'MAS', name: '多条均线', alias: '均线 ma ribbon', group: '趋势', main: true, unit: 'price', about: '五条不同周期的均线放在一起，看排列和发散', params: [len(5, '根数 1'), len(10, '根数 2'), len(20, '根数 3'), len(60, '根数 4'), len(120, '根数 5')], lines: numbered('MA', 5), calc: (b, p) => p.map(n => sma(close(b), n)) },
  { code: 'EMAS', name: '多条指数均线', alias: '均线 ema ribbon', group: '趋势', main: true, unit: 'price', about: '五条不同周期的 EMA 放在一起，看排列和发散', params: [len(5, '根数 1'), len(10, '根数 2'), len(20, '根数 3'), len(60, '根数 4'), len(120, '根数 5')], lines: numbered('EMA', 5), calc: (b, p) => p.map(n => ema(close(b), n)) },
  { code: 'WMA', name: '加权移动平均', alias: '均线', group: '趋势', main: true, unit: 'price', about: '越近的价格权重越大，按直线递减', params: [len(20)], lines: one('WMA'), calc: (b, [n]) => [wma(close(b), n!)] },
  { code: 'HMA', name: '赫尔移动平均', alias: '均线 hull', group: '趋势', main: true, unit: 'price', about: '既平滑又跟得紧，拐弯比较快', params: [len(9, '根数', 2)], lines: one('HMA'), calc: (b, [n]) => [((x, k) => wma(minus(wma(x, Math.floor(k / 2)).map(v => 2 * v), wma(x, k)), Math.floor(Math.sqrt(k))))(close(b), n!)] },
  { code: 'DEMA', name: '双重指数平均', alias: '均线', group: '趋势', main: true, unit: 'price', about: '减掉一部分滞后，比 EMA 反应快', params: [len(20)], lines: one('DEMA'), calc: (b, [n]) => [((e) => zip(e, ema(e, n!), (x, y) => 2 * x - y))(ema(close(b), n!))] },
  { code: 'TEMA', name: '三重指数平均', alias: '均线', group: '趋势', main: true, unit: 'price', about: '滞后比 DEMA 更小，也更容易来回', params: [len(20)], lines: one('TEMA'), calc: (b, [n]) => [((e, f) => zip(zip(e, f, (x, y) => 3 * x - 3 * y), ema(f, n!), (x, y) => x + y))(ema(close(b), n!), twice(close(b), n!, n!))] },
  { code: 'VWMA', name: '成交量加权移动平均', alias: '均线', group: '趋势', main: true, unit: 'price', about: '成交量大的 K 线影响更大', params: [len(20)], lines: one('VWMA'), volume: true, calc: (b, [n]) => [zip(divide(sum(pick(b, x => x.close * x.volume), n!), sum(pick(b, x => x.volume), n!), 1, NaN), sma(close(b), n!), (x, y) => Number.isNaN(x) ? y : x)] },
  { code: 'ALMA', name: '阿诺德移动平均', alias: '均线 arnaud', group: '趋势', main: true, unit: 'price', about: '用钟形权重平滑，毛刺少', params: [len(9), { label: '偏移', value: 0.85, min: 0, max: 1, step: 0.05 }, { label: '宽度', value: 6, min: 1, max: 20, step: 0.5 }], lines: one('ALMA'), calc: (b, [n, o, w]) => [weighted(close(b), Array.from({ length: n! }, (_, i) => Math.exp(-((i - o! * (n! - 1)) ** 2) / (2 * (n! / w!) ** 2))))] },
  { code: 'LSMA', name: '线性回归均线', alias: '均线 linreg least squares', group: '趋势', main: true, unit: 'price', about: '把最近几根拟合成直线，取直线的末端', params: [len(25)], lines: one('LSMA'), calc: (b, [n]) => [fit(close(b), n!)] },
  { code: 'KAMA', name: '考夫曼自适应均线', alias: '均线 kaufman', group: '趋势', main: true, unit: 'price', about: '走势干脆时跟得快，来回震荡时变平', params: [len(10), len(2, '最快'), len(30, '最慢')], lines: one('KAMA'), calc: (b, [n, f, s]) => [adaptive(close(b), n!, f!, s!)] },
  { code: 'MCGINLEY', name: '麦金利动态均线', alias: '均线', group: '趋势', main: true, unit: 'price', about: '按价格快慢自动调速度，少被甩开', params: [len(14)], lines: one('MCGINLEY'), calc: (b, [n]) => [mcGinley(close(b), n!)] },
  { code: 'TRIMA', name: '三角移动平均', alias: '均线', group: '趋势', main: true, unit: 'price', about: '平滑两次，中间的价格权重最大', params: [len(20)], lines: one('TRIMA'), calc: (b, [n]) => [sma(sma(close(b), Math.ceil(n! / 2)), Math.floor(n! / 2) + 1)] },
  { code: 'ZLEMA', name: '零滞后指数均线', alias: '均线 zero lag', group: '趋势', main: true, unit: 'price', about: '先补上滞后再平滑，转弯更早', params: [len(20)], lines: one('ZLEMA'), calc: (b, [n]) => [((x, k) => ema(zip(x, ago(x, k), (v, w) => 2 * v - w), n!))(close(b), Math.floor((n! - 1) / 2))] },
  { code: 'VWAPB', name: 'VWAP 通道', alias: '均价线 bands', group: '趋势', main: true, unit: 'price', about: '当天均价加减标准差，看离均价多远。美股从纽约 9:30 开盘重新算，别的从 UTC 0 点', params: [times(1, '倍数 1'), times(2, '倍数 2')], lines: [line('up2', '上轨 2'), line('up1', '上轨 1'), line('v', 'VWAP'), line('low1', '下轨 1'), line('low2', '下轨 2')], volume: true, calc: (b, [k, j]) => { const [m, w] = vwapBands(b), at = (n: number) => zip(m, w, (x, y) => x + n * y); return [at(j!), at(k!), m, at(-k!), at(-j!)]; } },
  { code: 'VWAPW', name: '本周 VWAP', alias: '均价线 weekly', group: '趋势', main: true, unit: 'price', about: '这一周的平均成交价，周一 UTC 0 点重新算', params: [], lines: one('周 VWAP'), volume: true, calc: b => [vwap(b, weekly)] },
  { code: 'VWAPM', name: '本月 VWAP', alias: '均价线 monthly', group: '趋势', main: true, unit: 'price', about: '这个月的平均成交价，每月 1 日 UTC 0 点重新算', params: [], lines: one('月 VWAP'), volume: true, calc: b => [vwap(b, monthly)] },
  { code: 'RVWAP', name: '滚动 VWAP', alias: 'rolling vwap', group: '趋势', main: true, unit: 'price', about: '最近几根按成交量加权的平均价，不会每天重新开始', params: [len(50)], lines: one('RVWAP'), volume: true, calc: (b, [n]) => [rollingVwap(b, n!)] },
  { code: 'CKSTOP', name: '钱德克罗止损', alias: 'chande kroll stop', group: '趋势', main: true, unit: 'price', about: '按波动大小算出的止损位，价格在两条线上方偏多，下方偏空', params: [len(10, 'ATR 根数'), times(1), len(9, '平滑')], lines: [line('short', '空单止损'), line('long', '多单止损')], calc: (b, [n, k, m]) => kroll(b, n!, k!, m!) },
  { code: 'LRSLOPE', name: '线性回归斜率', alias: 'linear regression slope', group: '震荡', main: false, unit: 'free', about: '最近一段的走势有多陡，大于 0 在涨', params: [len(14, '根数', 2)], lines: one('斜率'), levels: [0], calc: (b, [n]) => [slope(close(b), n!)] },
  { code: 'ENV', name: '均线通道', alias: 'envelope 轨道', group: '趋势', main: true, unit: 'price', about: '均线上下各加减一个百分比', params: [len(20), { label: '百分比', value: 2.5, min: 0.1, max: 50, step: 0.1 }], lines: [line('up', '上轨'), line('mid', '中轨'), line('low', '下轨')], calc: (b, [n, k]) => { const m = sma(close(b), n!); return [m.map(v => v * (1 + k! / 100)), m, m.map(v => v * (1 - k! / 100))]; } },
  { code: 'ICHIMOKU', name: '一目均衡表', alias: '云图 cloud', group: '趋势', main: true, unit: 'price', about: '看支撑压力和趋势。云的边线只画到最新一根，不带迟行线', params: [len(9, '转换线'), len(26, '基准线'), len(52, '先行 B'), len(26, '前移')], lines: [line('conv', '转换线'), line('base', '基准线'), line('a', '先行 A'), line('b', '先行 B')], calc: (b, [x, y, z, k]) => { const c = middle(b, x!), d = middle(b, y!); return [c, d, ago(zip(c, d, (v, w) => (v + w) / 2), k! - 1), ago(middle(b, z!), k! - 1)]; } },
  { code: 'ALLIGATOR', name: '鳄鱼线', alias: 'alligator 比尔威廉姆斯', group: '趋势', main: true, unit: 'price', about: '三条线缠在一起是盘整，张开是有趋势', params: [len(13, '颚线'), len(8, '齿线'), len(5, '唇线'), len(8, '颚线前移'), len(5, '齿线前移'), len(3, '唇线前移')], lines: [line('jaw', '颚线'), line('teeth', '齿线'), line('lips', '唇线')], calc: (b, [x, y, z, p, q, k]) => [ago(rma(mid(b), x!), p!), ago(rma(mid(b), y!), q!), ago(rma(mid(b), z!), k!)] },
  { code: 'PIVOT', name: '枢轴点', alias: 'pivot 支撑 压力', group: '趋势', main: true, unit: 'price', about: '用前一天的高低收算出今天的支撑和压力，适合日线以下的周期', params: [], lines: [line('r2', '压力 2'), line('r1', '压力 1'), line('p', '枢轴'), line('s1', '支撑 1'), line('s2', '支撑 2')], calc: b => pivots(b) },
  { code: 'CHANDELIER', name: '吊灯止损', alias: 'chandelier exit 止损', group: '趋势', main: true, unit: 'price', about: '从近期最高（最低）价退几倍波幅，用来跟踪止损', params: [len(22), times(3)], lines: [line('long', '多头止损'), line('short', '空头止损')], calc: (b, [n, k]) => { const a = rma(trueRange(b), n!); return [zip(highest(pick(b, x => x.high), n!), a, (x, y) => x - k! * y), zip(lowest(pick(b, x => x.low), n!), a, (x, y) => x + k! * y)]; } },
  { code: 'MACD', name: '指数平滑异同平均', group: '趋势', main: false, unit: 'free', about: '快慢两条均线的差，看趋势强弱和金叉死叉。柱是 DIF 减 DEA，国内软件会再乘 2', params: [len(12, '快线'), len(26, '慢线'), len(9, '信号线')], lines: [{ key: 'hist', label: '柱', type: 'bar', tone: 'sign', fade: true }, line('dif', 'DIF'), line('dea', 'DEA')], levels: [0], calc: (b, [f, s, m]) => { const dif = minus(ema(close(b), f!), ema(close(b), s!)), dea = ema(dif, m!); return [minus(dif, dea), dif, dea]; } },
  { code: 'DMI', name: '趋向指标', alias: 'adx', group: '趋势', main: false, unit: 'percent', about: 'ADX 越高趋势越强，+DI 和 −DI 看方向', params: [len(14, 'DI 根数'), len(14, 'ADX 根数')], lines: [line('plus', '+DI'), line('minus', '−DI'), line('adx', 'ADX')], calc: (b, [n, m]) => {
    const up = change(pick(b, x => x.high)), down = change(pick(b, x => -x.low)), range = rma(skipFirst(trueRange(b)), n!);
    const di = (x: Series, y: Series) => zip(rma(skipFirst(zip(x, y, (v, w) => v > w && v > 0 ? v : 0)), n!), range, (v, r) => 100 * ratio(v, r));
    const plus = di(up, down), less = di(down, up);
    return [plus, less, rma(zip(plus, less, (p, q) => 100 * ratio(Math.abs(p - q), p + q)), m!)];
  } },
  { code: 'DMA', name: '平均线差', group: '趋势', main: false, unit: 'free', about: '长短两条均线的距离，以及它自己的均线', params: [len(10, '短根数'), len(50, '长根数'), len(10, '均线')], lines: [line('v', 'DMA'), line('ma', 'AMA')], levels: [0], calc: (b, [s, l, m]) => { const v = minus(sma(close(b), s!), sma(close(b), l!)); return [v, sma(v, m!)]; } },
  { code: 'TRIX', name: '三重指数平滑', group: '趋势', main: false, unit: 'free', about: '均线平滑三次后的变化率，滤掉短期波动', params: [len(12), len(9, '均线')], lines: [line('v', 'TRIX'), line('ma', '均线')], levels: [0], calc: (b, [n, m]) => { const t = ema(ema(ema(close(b), n!), n!), n!), v = zip(t, ago(t, 1), (x, y) => (x / y - 1) * 100); return [v, sma(v, m!)]; } },
  { code: 'PPO', name: '价格震荡百分比', alias: 'macd', group: '趋势', main: false, unit: 'percent', about: '和 MACD 一样，换成百分比，不同价位的品种能比', params: [len(12, '快线'), len(26, '慢线'), len(9, '信号线')], lines: [{ key: 'hist', label: '柱', type: 'bar', tone: 'sign', fade: true }, line('v', 'PPO'), line('sig', '信号线')], levels: [0], calc: (b, [f, s, m]) => { const l = ema(close(b), s!), v = divide(minus(ema(close(b), f!), l), l, 100), g = ema(v, m!); return [minus(v, g), v, g]; } },
  { code: 'AROON', name: '阿隆指标', group: '趋势', main: false, unit: 'percent', about: '离最近的新高和新低有多久，越接近 100 越近', params: [len(14)], lines: [line('up', '上'), line('down', '下')], levels: [70, 30], calc: (b, [n]) => [since(pick(b, x => x.high), n! + 1), since(pick(b, x => -x.low), n! + 1)].map(x => x.map(v => 100 * (n! - v) / n!)) },
  { code: 'VORTEX', name: '涡旋指标', alias: 'vi', group: '趋势', main: false, unit: 'free', about: '两条线交叉表示趋势可能换方向', params: [len(14)], lines: [line('plus', 'VI+'), line('minus', 'VI−')], levels: [1], calc: (b, [n]) => { const r = sum(skipFirst(trueRange(b)), n!), way = (f: (x: Bars[number], p: Bars[number]) => number) => sum(b.map((x, i) => i ? Math.abs(f(x, b[i - 1]!)) : NaN), n!); return [divide(way((x, p) => x.high - p.low), r), divide(way((x, p) => x.low - p.high), r)]; } },
  { code: 'DPO', name: '去趋势价格', alias: 'detrended', group: '趋势', main: false, unit: 'free', about: '去掉大趋势，只看价格的来回周期', params: [len(21)], lines: one('DPO'), levels: [0], calc: (b, [n]) => [minus(close(b), ago(sma(close(b), n!), Math.floor(n! / 2) + 1))] },
  { code: 'KST', name: '确然指标', alias: 'know sure thing', group: '趋势', main: false, unit: 'percent', about: '四个周期的涨跌幅合在一起，看大方向的动能', params: [len(9, '信号线')], lines: [line('v', 'KST'), line('sig', '信号线')], levels: [0], calc: (b, [m]) => { const x = close(b), all = ([[10, 10], [15, 10], [20, 10], [30, 15]] as const).map(([n, k]) => sma(growth(x, n), k)), v = x.map((_, i) => all.reduce((s, r, j) => s + r[i]! * (j + 1), 0)); return [v, sma(v, m!)]; } },
  { code: 'COPPOCK', name: '估波曲线', alias: 'coppock', group: '趋势', main: false, unit: 'percent', about: '从 0 以下拐头向上，常当作长线转强的信号', params: [len(10, '平滑'), len(14, '长根数'), len(11, '短根数')], lines: one('COPPOCK'), levels: [0], calc: (b, [n, l, s]) => [wma(zip(growth(close(b), l!), growth(close(b), s!), (x, y) => x + y), n!)] },
  { code: 'CHOP', name: '震荡指数', alias: 'choppiness 盘整', group: '趋势', main: false, unit: 'percent', about: '高于 61.8 是来回震荡，低于 38.2 是有趋势', params: [len(14, '根数', 2)], lines: one('CHOP'), levels: [61.8, 38.2], calc: (b, [n]) => [divide(sum(trueRange(b), n!), minus(highest(pick(b, x => x.high), n!), lowest(pick(b, x => x.low), n!)), 1, 1).map(v => 100 * Math.log10(v) / Math.log10(n!))] },
  { code: 'MASS', name: '梅斯线', alias: 'mass index', group: '趋势', main: false, unit: 'free', about: '高低差先变宽再变窄，冲过 27 后回落常有反转', params: [len(25)], lines: one('MASS'), levels: [27], calc: (b, [n]) => { const e = ema(pick(b, x => x.high - x.low), 9); return [sum(divide(e, ema(e, 9), 1, 1), n!)]; } },

  { code: 'RSI', name: '相对强弱指数', group: '震荡', main: false, unit: 'percent', about: '高于 70 偏热，低于 30 偏冷', params: [len(14)], lines: one('RSI'), levels: [70, 50, 30], calc: (b, [n]) => [rsi(close(b), n!)] },
  { code: 'KDJ', name: '随机指标', alias: 'kd', group: '震荡', main: false, unit: 'percent', about: '收盘价在近期高低区间里的位置，J 线最灵敏', params: [len(9), len(3, 'K 平滑'), len(3, 'D 平滑')], lines: [line('k', 'K'), line('d', 'D'), line('j', 'J')], levels: [80, 20], calc: (b, [n, x, y]) => { const k = fromFifty(position(close(b), pick(b, c => c.high), pick(b, c => c.low), n!), x!), d = fromFifty(k, y!); return [k, d, zip(k, d, (v, w) => 3 * v - 2 * w)]; } },
  { code: 'STOCHRSI', name: '随机相对强弱', group: '震荡', main: false, unit: 'percent', about: 'RSI 在它自己近期区间里的位置，比 RSI 灵敏', params: [len(14, 'RSI 根数'), len(14, '随机根数'), len(3, 'K 平滑'), len(3, 'D 平滑')], lines: [line('k', 'K'), line('d', 'D')], levels: [80, 20], calc: (b, [n, m, x, y]) => { const r = rsi(close(b), n!), k = sma(position(r, r, r, m!), x!); return [k, sma(k, y!)]; } },
  { code: 'CCI', name: '顺势指标', group: '震荡', main: false, unit: 'percent', about: '价格偏离平均水平多远，超过正负 100 算异常', params: [len(20)], lines: one('CCI'), levels: [100, -100, 0], calc: (b, [n]) => { const t = typical(b), m = sma(t, n!); return [m.map((v, i) => { if (Number.isNaN(v)) return NaN; let s = 0; for (let j = i - n! + 1; j <= i; j++) s += Math.abs(t[j]! - v); return ratio(t[i]! - v, 0.015 * s / n!); })]; } },
  { code: 'WR', name: '威廉指标', alias: 'williams %r', group: '震荡', main: false, unit: 'percent', about: '高于 −20 偏热，低于 −80 偏冷', params: [len(14)], lines: one('WR'), levels: [-20, -80], calc: (b, [n]) => [position(close(b), pick(b, x => x.high), pick(b, x => x.low), n!).map(v => v - 100)] },
  { code: 'AO', name: '动量震荡', alias: 'awesome', group: '震荡', main: false, unit: 'free', about: '短期动能和长期动能的差，柱子变色表示动能变化', params: [len(5, '短根数'), len(34, '长根数')], lines: [{ key: 'v', label: 'AO', type: 'bar', tone: 'move' }], levels: [0], calc: (b, [s, l]) => [minus(sma(mid(b), s!), sma(mid(b), l!))] },
  { code: 'MTM', name: '动量指标', alias: 'momentum', group: '震荡', main: false, unit: 'free', about: '现在的价格比几根之前高多少', params: [len(12), len(6, '均线')], lines: [line('v', 'MTM'), line('ma', '均线')], levels: [0], calc: (b, [n, m]) => { const v = minus(close(b), ago(close(b), n!)); return [v, sma(v, m!)]; } },
  { code: 'ROC', name: '变动率', group: '震荡', main: false, unit: 'percent', about: '现在的价格比几根之前涨跌百分之几', params: [len(12), len(6, '均线')], lines: [line('v', 'ROC'), line('ma', '均线')], levels: [0], calc: (b, [n, m]) => { const v = zip(close(b), ago(close(b), n!), (x, y) => y === 0 ? 0 : (x / y - 1) * 100); return [v, sma(v, m!)]; } },
  { code: 'BIAS', name: '乖离率', group: '震荡', main: false, unit: 'percent', about: '价格偏离均线百分之几，三个周期一起看', params: [len(6, '根数 1'), len(12, '根数 2'), len(24, '根数 3')], lines: numbered('BIAS', 3), levels: [0], calc: (b, p) => p.map(n => zip(close(b), sma(close(b), n), (x, m) => (x / m - 1) * 100)) },
  { code: 'PSY', name: '心理线', group: '震荡', main: false, unit: 'percent', about: '最近几根里上涨的占百分之几', params: [len(12), len(6, '均线')], lines: [line('v', 'PSY'), line('ma', '均线')], levels: [75, 25], calc: (b, [n, m]) => { const v = sma(change(close(b)).map(x => x > 0 ? 100 : 0), n!); return [v, sma(v, m!)]; } },
  { code: 'BRAR', name: '情绪指标', group: '震荡', main: false, unit: 'percent', about: 'AR 看人气，BR 看买卖意愿，100 是平衡', params: [len(26)], lines: [line('br', 'BR'), line('ar', 'AR')], levels: [100], calc: (b, [n]) => {
    const part = (f: (x: Bars[number], c: number) => number) => sum(b.map((x, i) => Math.max(0, f(x, b[i - 1]?.close ?? x.close))), n!), div = (x: Series, y: Series) => zip(x, y, (v, w) => Number.isNaN(v) ? NaN : 100 * ratio(v, w));
    return [div(part((x, c) => x.high - c), part((x, c) => c - x.low)), div(part(x => x.high - x.open), part(x => x.open - x.low))];
  } },
  { code: 'CR', name: '能量指标', group: '震荡', main: false, unit: 'percent', about: '以前一根的中间价为界，比较上涨和下跌的力量', params: [len(26), len(10, '均线 1'), len(20, '均线 2'), len(40, '均线 3'), len(60, '均线 4')], lines: [line('v', 'CR'), ...numbered('MA', 4, 1)], calc: (b, [n, ...ms]) => {
    const m = mid(b), part = (f: (x: Bars[number], y: number) => number) => sum(b.map((x, i) => Math.max(0, f(x, m[i - 1] ?? m[i]!))), n!);
    const v = zip(part((x, y) => x.high - y), part((x, y) => y - x.low), (p, q) => Number.isNaN(p) ? NaN : 100 * ratio(p, q));
    return [v, ...ms.map(k => ago(sma(v, k), Math.ceil(k / 2.5 + 1)))];
  } },
  { code: 'STOCH', name: '慢速随机指标', alias: 'stochastic kd', group: '震荡', main: false, unit: 'percent', about: '收盘价在近期高低区间里的位置，用普通均线平滑', params: [len(14), len(1, 'K 平滑'), len(3, 'D 平滑')], lines: [line('k', 'K'), line('d', 'D')], levels: [80, 20], calc: (b, [n, x, y]) => { const k = sma(position(close(b), pick(b, c => c.high), pick(b, c => c.low), n!), x!); return [k, sma(k, y!)]; } },
  { code: 'WT', name: '波浪趋势', alias: 'wavetrend wave trend', group: '震荡', main: false, unit: 'percent', about: '两条线在正负 60 以外交叉时，常当作转向信号', params: [len(10, '通道根数'), len(21, '平均根数'), len(4, '信号线')], lines: [line('v', 'WT1'), line('sig', 'WT2')], levels: [60, 0, -60], calc: (b, [n, m, k]) => { const t = typical(b), e = ema(t, n!), v = ema(divide(minus(t, e), ema(minus(t, e).map(Math.abs), n!), 1 / 0.015), m!); return [v, sma(v, k!)]; } },
  { code: 'SQZ', name: '挤压动量', alias: 'squeeze momentum ttm', group: '震荡', main: false, unit: 'free', about: '红点表示波动被压缩，变绿点后看柱子往哪边走', params: [len(20), times(2, '布林倍数'), times(1.5, '通道倍数')], lines: [{ key: 'v', label: '动量', type: 'bar', tone: 'sign', fade: true }, { key: 'on', label: '压缩中', type: 'dot', tone: 'down' }, { key: 'off', label: '已放开', type: 'dot', tone: 'up' }], levels: [0], calc: (b, [n, k, j]) => { const x = close(b), m = sma(x, n!), w = deviation(x, m, n!), r = sma(trueRange(b), n!), tight = w.map((v, i) => Number.isNaN(v) ? NaN : +(k! * v < j! * r[i]!)), c = middle(b, n!); return [fit(x.map((v, i) => v - (c[i]! + m[i]!) / 2), n!), tight.map(v => v === 1 ? 0 : NaN), tight.map(v => v === 0 ? 0 : NaN)]; } },
  { code: 'CMO', name: '钱德动量', alias: 'chande momentum', group: '震荡', main: false, unit: 'percent', about: '上涨和下跌的力量之差，在正负 100 之间', params: [len(9)], lines: one('CMO'), levels: [50, -50, 0], calc: (b, [n]) => { const u = sum(skipFirst(gains(close(b))), n!), d = sum(skipFirst(losses(close(b))), n!); return [divide(minus(u, d), zip(u, d, (x, y) => x + y), 100)]; } },
  { code: 'TSI', name: '真实强弱指数', alias: 'true strength', group: '震荡', main: false, unit: 'percent', about: '把涨跌平滑两次，毛刺比 RSI 少', params: [len(25, '长根数'), len(13, '短根数'), len(13, '信号线')], lines: [line('v', 'TSI'), line('sig', '信号线')], levels: [0], calc: (b, [l, s, m]) => { const d = skipFirst(change(close(b))), v = divide(twice(d, l!, s!), twice(d.map(Math.abs), l!, s!), 100); return [v, ema(v, m!)]; } },
  { code: 'SMI', name: '随机动量指数', alias: 'stochastic momentum', group: '震荡', main: false, unit: 'percent', about: '收盘价离近期区间中点多远，高于 40 偏热，低于 −40 偏冷', params: [len(10), len(3, '平滑'), len(3, '信号线')], lines: [line('v', 'SMI'), line('sig', '信号线')], levels: [40, -40, 0], calc: (b, [n, k, m]) => { const h = highest(pick(b, x => x.high), n!), l = lowest(pick(b, x => x.low), n!), v = divide(twice(minus(close(b), middle(b, n!)), k!, k!), twice(minus(h, l), k!, k!), 200); return [v, ema(v, m!)]; } },
  { code: 'UO', name: '终极震荡', alias: 'ultimate oscillator', group: '震荡', main: false, unit: 'percent', about: '三个周期的买盘力量合在一起，高于 70 偏热，低于 30 偏冷', params: [len(7, '根数 1'), len(14, '根数 2'), len(28, '根数 3')], lines: one('UO'), levels: [70, 30], calc: (b, p) => { const r = skipFirst(trueRange(b)), up = b.map((x, i) => i ? x.close - Math.min(x.low, b[i - 1]!.close) : NaN), all = p.map(n => divide(sum(up, n), sum(r, n))); return [b.map((_, i) => 100 * (4 * all[0]![i]! + 2 * all[1]![i]! + all[2]![i]!) / 7)]; } },
  { code: 'FISHER', name: '费舍尔变换', alias: 'fisher transform', group: '震荡', main: false, unit: 'free', about: '把价格位置放大，拐点更尖', params: [len(9)], lines: [line('v', 'FISHER'), line('sig', '前一根')], levels: [1.5, 0, -1.5], calc: (b, [n]) => fisher(b, n!) },
  { code: 'CRSI', name: '康纳斯 RSI', alias: 'connors', group: '震荡', main: false, unit: 'percent', about: '适合看很短的超买超卖，高于 90 偏热，低于 10 偏冷', params: [len(3, 'RSI 根数'), len(2, '连涨连跌根数'), len(100, '排名根数')], lines: one('CRSI'), levels: [90, 10], calc: (b, [n, m, k]) => [connors(close(b), n!, m!, k!)] },
  { code: 'RVGI', name: '相对活力指数', alias: 'relative vigor', group: '震荡', main: false, unit: 'free', about: '收盘比开盘高的力度，和信号线交叉看转向', params: [len(10)], lines: [line('v', 'RVGI'), line('sig', '信号线')], levels: [0], calc: (b, [n]) => { const v = divide(sum(symmetric(pick(b, x => x.close - x.open)), n!), sum(symmetric(pick(b, x => x.high - x.low)), n!)); return [v, symmetric(v)]; } },
  { code: 'AC', name: '加速震荡', alias: 'accelerator', group: '震荡', main: false, unit: 'free', about: '动能是在加快还是放慢，比 AO 更早变色', params: [len(5, '短根数'), len(34, '长根数'), len(5, '均线')], lines: [{ key: 'v', label: 'AC', type: 'bar', tone: 'move' }], levels: [0], calc: (b, [s, l, m]) => { const v = awesome(b, s!, l!); return [minus(v, sma(v, m!))]; } },
  { code: 'BOP', name: '均势指标', alias: 'balance of power', group: '震荡', main: false, unit: 'free', about: '买卖双方谁更强，大于 0 是买方', params: [len(14, '均线')], lines: [line('v', 'BOP'), line('ma', '均线')], levels: [0], calc: (b, [m]) => { const v = pick(b, x => ratio(x.close - x.open, x.high - x.low)); return [v, sma(v, m!)]; } },
  { code: 'ERAY', name: '多空力度', alias: 'elder ray bull bear power', group: '震荡', main: false, unit: 'free', about: '最高价和最低价离均线多远，看多空谁占上风', params: [len(13)], lines: [line('bull', '多方'), line('bear', '空方')], levels: [0], calc: (b, [n]) => { const e = ema(close(b), n!); return [minus(pick(b, x => x.high), e), minus(pick(b, x => x.low), e)]; } },

  { code: 'VOL', name: '成交量', alias: 'volume', group: '成交量', main: false, unit: 'volume', about: '每根 K 线的成交量和三条均线', params: [len(5, '均线 1'), len(10, '均线 2'), len(20, '均线 3')], lines: [{ key: 'v', label: '量', type: 'bar', tone: 'candle' }, ...numbered('MA', 3)], calc: (b, p) => { const v = pick(b, x => x.volume); return [v, ...p.map(n => sma(v, n))]; } },
  { code: 'OBV', name: '能量潮', group: '成交量', main: false, unit: 'volume', about: '上涨加成交量，下跌减成交量，看资金方向', params: [len(30, '均线')], lines: [line('v', 'OBV'), line('ma', '均线')], calc: (b, [m]) => { let s = 0; const v = change(close(b)).map((d, i) => s += Math.sign(d) * b[i]!.volume); return [v, sma(v, m!)]; } },
  { code: 'MFI', name: '资金流量指数', group: '成交量', main: false, unit: 'percent', about: '带成交量的 RSI，高于 80 偏热，低于 20 偏冷', params: [len(14)], lines: one('MFI'), levels: [80, 20], calc: (b, [n]) => {
    const t = typical(b), d = change(t), flow = (dir: number) => sum(skipFirst(d.map((x, i) => Math.sign(x) === dir ? t[i]! * b[i]!.volume : 0)), n!);
    return [zip(flow(1), flow(-1), (u, w) => Number.isNaN(u) ? NaN : strength(u, w))];
  } },
  { code: 'CMF', name: '蔡金资金流', alias: 'chaikin', group: '成交量', main: false, unit: 'free', about: '大于 0 说明收盘常在高位，买盘较强', params: [len(20)], lines: one('CMF'), levels: [0], calc: (b, [n]) => [zip(sum(pick(b, x => ratio(2 * x.close - x.high - x.low, x.high - x.low) * x.volume), n!), sum(pick(b, x => x.volume), n!), (x, y) => Number.isNaN(x) ? NaN : ratio(x, y))] },
  { code: 'PVT', name: '价量趋势', group: '成交量', main: false, unit: 'volume', about: '按涨跌幅度累计成交量，比 OBV 细', params: [], lines: one('PVT'), calc: b => { let s = 0; return [b.map((x, i) => s += i ? (x.close / b[i - 1]!.close - 1) * x.volume : 0)]; } },
  { code: 'VR', name: '成交量变异率', group: '成交量', main: false, unit: 'percent', about: '上涨时的成交量和下跌时的成交量之比，100 是平衡', params: [len(26), len(6, '均线')], lines: [line('v', 'VR'), line('ma', '均线')], levels: [100], calc: (b, [n, m]) => {
    // 平盘的成交量两边各算一半
    const d = change(close(b)), part = (dir: number) => sum(b.map((x, i) => x.volume * (Math.sign(d[i]!) === dir ? 1 : d[i] === 0 ? 0.5 : 0)), n!);
    const v = zip(part(1), part(-1), (x, y) => Number.isNaN(x) ? NaN : 100 * ratio(x, y)); return [v, sma(v, m!)];
  } },
  { code: 'EMV', name: '简易波动', alias: 'eom', group: '成交量', main: false, unit: 'free', about: '用很少的成交量就能推动价格时，数值会变大', params: [len(14)], lines: one('EMV'), levels: [0], calc: (b, [n]) => [sma(skipFirst(change(mid(b)).map((d, i) => ratio(1e4 * d * (b[i]!.high - b[i]!.low), b[i]!.volume))), n!)] },
  { code: 'VRVP', name: '可见范围成交量分布', alias: 'visible range volume profile vrvp 筹码', group: '成交量', main: true, unit: 'price', about: '屏幕上这一段，每个价位成交了多少。拖动或缩放时跟着变', params: [{ label: '分成几档', value: 40, min: 10, max: 200, step: 1 }, { label: '宽度 %', value: 30, min: 5, max: 80, step: 1 }], lines: [], volume: true, calc: () => [] },
  { code: 'SVP', name: '每段成交量分布', alias: 'session volume profile svp 每天', group: '成交量', main: true, unit: 'price', about: '每天一份成交量分布，横线是前一天的密集价和上下沿。日线图上每月一份', params: [{ label: '分成几档', value: 24, min: 10, max: 100, step: 1 }, { label: '宽度 %', value: 60, min: 10, max: 100, step: 1 }], lines: [line('poc', '前段密集价'), line('vah', '前段上沿'), line('val', '前段下沿')], volume: true, calc: (b, [n]) => lastProfile(b, n!) },
  { code: 'RVOL', name: '相对成交量', alias: 'relative volume 量比', group: '成交量', main: false, unit: 'free', about: '这根的成交量是平时的几倍，超过 1 就是放量', params: [len(20)], lines: [{ key: 'v', label: 'RVOL', type: 'bar', tone: 'candle' }], levels: [1], calc: (b, [n]) => [divide(pick(b, x => x.volume), sma(pick(b, x => x.volume), n!))] },
  { code: 'AD', name: '累积派发线', alias: 'accumulation distribution ad', group: '成交量', main: false, unit: 'volume', about: '按收盘在高低区间里的位置累计成交量', params: [], lines: one('AD'), calc: b => [flowOf(b)] },
  { code: 'ADOSC', name: '蔡金震荡', alias: 'chaikin oscillator', group: '成交量', main: false, unit: 'volume', about: '累积派发线的快慢均线之差，看资金动能', params: [len(3, '快线'), len(10, '慢线')], lines: one('ADOSC'), levels: [0], calc: (b, [f, s]) => [minus(ema(flowOf(b), f!), ema(flowOf(b), s!))] },
  { code: 'VOSC', name: '成交量震荡', alias: 'volume oscillator', group: '成交量', main: false, unit: 'percent', about: '短期成交量比长期多百分之几', params: [len(5, '短根数'), len(10, '长根数')], lines: one('VOSC'), levels: [0], calc: (b, [s, l]) => { const v = pick(b, x => x.volume), y = ema(v, l!); return [divide(minus(ema(v, s!), y), y, 100)]; } },
  { code: 'EFI', name: '强力指数', alias: 'elder force index', group: '成交量', main: false, unit: 'volume', about: '涨跌幅度乘成交量，看推动价格的力气', params: [len(13)], lines: one('EFI'), levels: [0], calc: (b, [n]) => [ema(skipFirst(change(close(b)).map((d, i) => d * b[i]!.volume)), n!)] },
  { code: 'KVO', name: '克林格震荡', alias: 'klinger', group: '成交量', main: false, unit: 'volume', about: '比较上涨和下跌时的成交量，看长期资金方向', params: [len(34, '快线'), len(55, '慢线'), len(13, '信号线')], lines: [line('v', 'KVO'), line('sig', '信号线')], levels: [0], calc: (b, [f, s, m]) => { const x = change(typical(b)).map((d, i) => d >= 0 ? b[i]!.volume : -b[i]!.volume), v = minus(ema(x, f!), ema(x, s!)); return [v, ema(v, m!)]; } },
  { code: 'NVI', name: '负成交量指数', alias: 'negative volume', group: '成交量', main: false, unit: 'free', about: '只在缩量时累计涨跌，常用来看大资金', params: [len(255, '均线')], lines: [line('v', 'NVI'), line('ma', '均线')], calc: (b, [m]) => { const v = byVolume(b, -1); return [v, ema(v, m!)]; } },
  { code: 'PVI', name: '正成交量指数', alias: 'positive volume', group: '成交量', main: false, unit: 'free', about: '只在放量时累计涨跌，常用来看散户', params: [len(255, '均线')], lines: [line('v', 'PVI'), line('ma', '均线')], calc: (b, [m]) => { const v = byVolume(b, 1); return [v, ema(v, m!)]; } },

  { code: 'BOLL', name: '布林带', alias: 'bollinger bb', group: '波动', main: true, unit: 'price', about: '均线加减标准差，带子变窄说明波动变小', params: [len(20), times(2)], lines: [line('up', '上轨'), line('mid', '中轨'), line('low', '下轨')], calc: (b, [n, k]) => { const m = sma(close(b), n!); return band(m, deviation(close(b), m, n!), k!); } },
  { code: 'KC', name: '肯特纳通道', alias: 'keltner', group: '波动', main: true, unit: 'price', about: '均线加减真实波幅，比布林带平稳', params: [len(20), times(2), len(10, 'ATR 根数')], lines: [line('up', '上轨'), line('mid', '中轨'), line('low', '下轨')], calc: (b, [n, k, a]) => band(ema(close(b), n!), rma(trueRange(b), a!), k!) },
  { code: 'DC', name: '唐奇安通道', alias: 'donchian 海龟', group: '波动', main: true, unit: 'price', about: '最近几根的最高价和最低价，看突破', params: [len(20)], lines: [line('up', '上轨'), line('mid', '中轨'), line('low', '下轨')], calc: (b, [n]) => { const h = highest(pick(b, x => x.high), n!), l = lowest(pick(b, x => x.low), n!); return [h, zip(h, l, (x, y) => (x + y) / 2), l]; } },
  { code: 'ADR', name: '平均日波幅', alias: 'average daily range 平均振幅', group: '波动', main: false, unit: 'price', about: '平均每根从最低到最高走多远，日线上就是一天的振幅', params: [len(14)], lines: one('ADR'), calc: (b, [n]) => [sma(pick(b, x => x.high - x.low), n!)] },
  { code: 'BBTREND', name: '布林带趋势', alias: 'bbtrend bollinger', group: '波动', main: false, unit: 'percent', about: '比较长短两条布林带。大于 0 偏涨，小于 0 偏跌', params: [len(20, '短根数'), len(50, '长根数'), times(2)], lines: [{ key: 'v', label: '柱', type: 'bar', tone: 'sign', fade: true }], levels: [0], calc: (b, [n, m, k]) => [trendOfBands(close(b), n!, m!, k!)] },
  { code: 'ATR', name: '真实波幅', group: '波动', main: false, unit: 'price', about: '平均每根 K 线波动多少，常用来定止损距离', params: [len(14)], lines: one('ATR'), calc: (b, [n]) => [rma(trueRange(b), n!)] },
  { code: 'BBW', name: '布林带宽度', alias: 'bollinger bandwidth', group: '波动', main: false, unit: 'percent', about: '带子有多宽，很窄之后常有大波动', params: [len(20), times(2)], lines: one('BBW'), calc: (b, [n, k]) => { const m = sma(close(b), n!); return [divide(deviation(close(b), m, n!), m, 200 * k!)]; } },
  { code: 'PB', name: '布林带位置', alias: '%b bollinger', group: '波动', main: false, unit: 'free', about: '1 是碰到上轨，0 是碰到下轨', params: [len(20), times(2)], lines: one('%B'), levels: [1, 0.5, 0], calc: (b, [n, k]) => { const m = sma(close(b), n!); return [divide(minus(close(b), m), deviation(close(b), m, n!), 1 / (2 * k!)).map(v => v + 0.5)]; } },
  { code: 'NATR', name: '波幅百分比', alias: 'atr% normalized', group: '波动', main: false, unit: 'percent', about: '平均每根波动百分之几，不同价位的品种能比', params: [len(14)], lines: one('ATR%'), calc: (b, [n]) => [divide(rma(trueRange(b), n!), close(b), 100)] },
  { code: 'HV', name: '历史波动率', alias: 'historical volatility', group: '波动', main: false, unit: 'percent', about: '近期涨跌的剧烈程度，换算成一年', params: [len(10)], lines: one('HV'), calc: (b, [n]) => { const g = b.map((x, i) => i ? Math.log(x.close / b[i - 1]!.close) : NaN), k = 100 * Math.sqrt(perYear(b)); return [deviation(g, sma(g, n!), n!).map(v => v * k)]; } },
  { code: 'STDDEV', name: '标准差', alias: 'standard deviation', group: '波动', main: false, unit: 'price', about: '收盘价离平均值有多散', params: [len(20)], lines: one('标准差'), calc: (b, [n]) => [deviation(close(b), sma(close(b), n!), n!)] },
  { code: 'CHV', name: '蔡金波动率', alias: 'chaikin volatility', group: '波动', main: false, unit: 'percent', about: '高低差比几根之前变大了百分之几', params: [len(10, '平滑'), len(10, '比较根数')], lines: one('CHV'), levels: [0], calc: (b, [n, m]) => { const e = ema(pick(b, x => x.high - x.low), n!); return [divide(minus(e, ago(e, m!)), ago(e, m!), 100)]; } },
  { code: 'ULCER', name: '溃疡指数', alias: 'ulcer 回撤', group: '波动', main: false, unit: 'percent', about: '从近期高点回撤得多深多久，越高越难熬', params: [len(14)], lines: one('ULCER'), calc: (b, [n]) => { const h = highest(close(b), n!); return [sma(divide(minus(close(b), h), h, 100).map(v => v * v), n!).map(Math.sqrt)]; } },
];
/** 光有这张图的 K 线算不出来，数值由图那边取好再给。提醒和筛选都用不了这些 */
const elsewhere = (d: Omit<IndicatorDef, 'calc'>): IndicatorDef => ({ ...d, calc: bars => d.lines.map(() => bars.map(() => NaN)) });
export const DATA_INDICATORS: IndicatorDef[] = [
  elsewhere({ code: 'CORR', name: '相关性', about: '这个品种和另一个是不是同涨同跌。1 是完全同步，0 是没关系，-1 是完全相反', alias: '相关系数 correlation cc', group: '震荡', main: false, unit: 'free', needs: 'other', params: [{ label: '看最近几根', value: 30, min: 5, max: 500, step: 1 }], lines: [{ key: 'v', label: '相关性' }], levels: [0.5, 0, -0.5] }),
  elsewhere({ code: 'FUNDING', name: '资金费率', about: '永续合约多空双方互付的费用，统一换算成每 8 小时百分之几。正数是做多的付给做空的', alias: 'funding rate 费率', group: '财务和资金', main: false, unit: 'free', needs: 'funding', params: [], lines: [{ key: 'v', label: '每 8 小时 %', type: 'bar', tone: 'sign' }], levels: [0] }),
  elsewhere({ code: 'OI', name: '持仓量', about: '还没平掉的合约一共值多少美元，用 OKX 上同一个标的的合约', alias: 'open interest 未平仓', group: '财务和资金', main: false, unit: 'volume', needs: 'oi', params: [], lines: [{ key: 'v', label: '持仓量' }] }),
  elsewhere({ code: 'FIN', name: '营收和净利润', about: '美股公司每一季的营收和净利润，从财报公布那天开始画。用日线看最清楚', alias: 'revenue income 收入 财报 基本面', group: '财务和资金', main: false, unit: 'volume', needs: 'company', params: [], lines: [{ key: 'rev', label: '营收' }, { key: 'net', label: '净利润' }], levels: [0] }),
  elsewhere({ code: 'EPS', name: '每股收益', about: '美股公司每一季每股赚多少美元，从财报公布那天开始画', alias: 'earnings per share 财报 基本面', group: '财务和资金', main: false, unit: 'free', needs: 'company', params: [], lines: [{ key: 'v', label: '每股收益' }], levels: [0] }),
];
export const indicatorOf = (code: string) => INDICATORS.find(d => d.code === code) ?? DATA_INDICATORS.find(d => d.code === code);
export const paramOk = (p: Param, v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= p.min && v <= p.max && (p.step !== 1 || Number.isInteger(v));

/** 不用收盘价时可以换成的价格 */
export const PRICES = { open: '开盘价', high: '最高价', low: '最低价', hl2: '高低均价', hlc3: '高低收均价', ohlc4: '开高低收均价' } as const;
export type PriceKey = keyof typeof PRICES;
const PRICE_OF: Record<PriceKey, (x: Bars[number]) => number> = { open: x => x.open, high: x => x.high, low: x => x.low, hl2: x => (x.high + x.low) / 2, hlc3: x => (x.high + x.low + x.close) / 3, ohlc4: x => (x.open + x.high + x.low + x.close) / 4 };
/** 指标的数值从哪来：另一种价格，或者别的指标的一条线（它自己也可以再有来源） */
export type Feed = PriceKey | { code: string; params: number[]; line: string; feed?: Feed } | Outer | Drawn;
/** 脚本画的线，连同建提醒时的代码和参数。只有提醒用，后台算好以后从 outside 里取 */
export interface Drawn { source: string; inputs: Script['inputs']; plot: string; name: string; /** 画在 K 线上，单位是价格 */ main: boolean }
export const drawnKey = (d: Pick<Drawn, 'source' | 'inputs' | 'plot'>) => JSON.stringify([d.source, d.inputs, d.plot]);
/** 脚本画的线。数值不在这里算，从 outside 里取。rev 变了就是数值变了 */
export interface Outer { outer: string; rev: number }
export const outside = new Map<string, (bars: TimedBars) => Series>();
const isOuter = (f: Feed | undefined): boolean => typeof f === 'object' && ('outer' in f || 'plot' in f || isOuter(f.feed));

/** 只用一条线就能算的指标，才能换来源。拿数值当除数的（乖离率、波动率这类）不行，指标常常穿过零 */
const ONE_LINE = new Set(['MA', 'EMA', 'SMMA', 'WMA', 'HMA', 'DEMA', 'TEMA', 'ALMA', 'LSMA', 'KAMA', 'TRIMA', 'ZLEMA', 'BBI', 'MAS', 'EMAS', 'ENV', 'BOLL', 'MACD', 'DMA', 'DPO', 'RSI', 'STOCHRSI', 'MTM', 'ROC', 'PSY', 'CMO', 'TSI', 'STDDEV', 'PB']);
export const canFeed = (code: string) => ONE_LINE.has(code);
/** 能当来源的线。超级趋势分成两段的线和圆点中间是断的，不能用 */
export const feedLines = (d: IndicatorDef) => d.needs ? [] : d.lines.filter(l => l.type !== 'dot' && l.tone !== 'up' && l.tone !== 'down');
/** 没选时用哪条线。MACD 这类先用线，不用柱子 */
export const mainLine = (d: IndicatorDef): Line | undefined => { const all = feedLines(d); return all.find(l => l.tone !== 'sign') ?? all[0]; };

/** 一层套一层，最多几个指标 */
export const MAX_CHAIN = 3;
export const isLineName = (v: unknown): v is string => typeof v === 'string' && v.length <= 500;
/** 存下来的来源对不对。left 是还能再套几层，自己算一层 */
export function isFeed(v: unknown, left = MAX_CHAIN - 1): v is Feed {
  if (typeof v === 'string') return Object.hasOwn(PRICES, v);
  const p = v as Drawn | null; if (p && typeof p === 'object' && 'plot' in p) return isLineName(p.plot) && isLineName(p.name) && typeof p.main === 'boolean' && isScript({ id: 'x', source: p.source, inputs: p.inputs, on: true, hidden: false });
  const f = v as Exclude<Feed, string | Outer | Drawn>, d = f && typeof f === 'object' && left > 0 && typeof f.code === 'string' ? indicatorOf(f.code) : undefined;
  return !!d && Array.isArray(f.params) && f.params.length === d.params.length && d.params.every((p, i) => paramOk(p, f.params[i])) && feedLines(d).some(l => l.key === f.line) && (f.feed === undefined || canFeed(f.code) && isFeed(f.feed, left - 1));
}
/** 来源怎么叫：RSI 14、MACD DIF、最高价 */
export function feedName(f: Feed): string {
  if (typeof f === 'string') return PRICES[f]; if ('outer' in f) return '脚本'; if ('plot' in f) return f.name;
  const d = indicatorOf(f.code)!, l = d.lines.length > 1 ? lineName(d.lines.find(x => x.key === f.line)!, f.params) : '';
  return !l ? [f.code, ...f.params].join(' ') : l.startsWith(f.code) ? l : `${f.code} ${l}`;
}
/** 连同它自己的来源一起写：MA 20 · RSI 14 */
export const feedPath = (f: Feed): string => typeof f === 'object' && 'feed' in f && f.feed ? `${feedName(f)} · ${feedPath(f.feed)}` : feedName(f);

/** 来源那条线每根 K 线的值 */
export function seriesOf(bars: TimedBars, f: Feed): Series {
  if (typeof f === 'string') return pick(bars, PRICE_OF[f]); if ('outer' in f || 'plot' in f) return outside.get('outer' in f ? f.outer : drawnKey(f))?.(bars) ?? bars.map(() => NaN);
  const d = indicatorOf(f.code), n = d?.lines.findIndex(l => l.key === f.line) ?? -1;
  return n < 0 ? bars.map(() => NaN) : raw(d!, bars, f.params, f.feed)[n]!;
}
/** 有来源时，从来源的第一个数开始算，就像那里才是第一根 K 线 */
function raw(d: IndicatorDef, bars: TimedBars, params: number[], feed: Feed | undefined): Series[] {
  if (feed === undefined) return d.calc(bars, params);
  const x = seriesOf(bars, feed), found = x.findIndex(Number.isFinite), from = found < 0 ? x.length : found; let last = 0;
  // 中间偶尔缺一个就用前一个，不然后面全都算不出来
  const own = bars.slice(from).map((b, i) => { const v = x[from + i]!; if (Number.isFinite(v)) last = v; return { ...b, open: last, high: last, low: last, close: last }; });
  const pad = Array<number>(from).fill(NaN), all = own.length ? d.calc(own, params).map(s => pad.concat(s)) : d.lines.map(() => pad);
  // 脚本可能只算到上一根，后面的不能拿旧数接着算
  if (!isOuter(feed)) return all; const end = x.findLastIndex(Number.isFinite); return all.map(s => s.map((v, i) => i > end ? NaN : v));
}
/** 每根 K 线一个对象，没有值的不写，图表库会断开 */
export function compute(d: IndicatorDef, bars: TimedBars, params: number[], feed?: Feed, us = false): Record<string, number>[] {
  if (us) american.add(bars); else american.delete(bars);
  const all = raw(d, bars, params, feed);
  return bars.map((_, i) => { const o: Record<string, number> = {}; d.lines.forEach((l, n) => { const v = all[n]![i]!; if (Number.isFinite(v)) o[l.key] = v; }); return o; });
}
