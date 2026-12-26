import type { Candle, HistoryPage } from '@om/shared';
import { Breaks, join, Kagi, Points, Ranges, type Maker } from './steps.ts';

/** 平均 K 线：收是四个价的平均，开是上一根平均 K 线开和收的中点 */
export const average = (c: Candle, prev: Candle | undefined): Candle => {
  const close = (c.open + c.high + c.low + c.close) / 4, open = prev ? (prev.open + prev.close) / 2 : (c.open + c.close) / 2;
  return { ...c, open, close, high: Math.max(c.high, open, close), low: Math.min(c.low, open, close) };
};
export function heikin(list: readonly Candle[]): Candle[] { let prev: Candle | undefined; return list.map(c => prev = average(c, prev)); }

/** 一块砖多高：最近 14 根的平均波动，取成 1、2、2.5、5 这样的整数，不小于最小变动价 */
export function brickSize(list: readonly Candle[], tick: number): number {
  const last = list.slice(-15), range = last.slice(1).map((c, i) => Math.max(c.high, last[i]!.close) - Math.min(c.low, last[i]!.close)), raw = range.reduce((a, b) => a + b, 0) / (range.length || 1);
  if (!(raw > tick)) return tick;
  const unit = 10 ** Math.floor(Math.log10(raw)), nice = [1, 2, 2.5, 5, 10].map(n => n * unit).reduce((a, b) => Math.abs(b - raw) < Math.abs(a - raw) ? b : a);
  return Math.max(tick, +(Math.round(nice / tick) * tick).toPrecision(12));
}
/** 砖形图。只看收盘价：比最后一块的顶高一整块就往上加，比底低一整块就往下加。at 是最后一块的底，按块数记 */
export class Bricks {
  at: number | undefined; #volume = 0; readonly #size: number;
  constructor(size: number, at?: number) { this.#size = size; this.at = at; }
  /** 一根 K 线可能加好几块，也可能一块都不加。同一根里的几块时间各差 1 毫秒 */
  add(c: Candle): Candle[] {
    const n = c.close / this.#size, out: Candle[] = []; this.at ??= Math.floor(n + 1e-9); this.#volume += c.volume;
    while (n >= this.at + 2 - 1e-9) { this.at++; out.push(this.#brick(c.time + out.length, this.at, true)); }
    while (n <= this.at - 1 + 1e-9) { this.at--; out.push(this.#brick(c.time + out.length, this.at, false)); }
    return out;
  }
  /** 补几块接到 at，时间接在 time 后面 */
  join(at: number, time: number): Candle[] { const out: Candle[] = []; while (this.at! !== at) { const up = at > this.at!; this.at! += up ? 1 : -1; out.push(this.#brick(time + out.length, this.at!, up)); } return out; }
  #brick(time: number, at: number, up: boolean): Candle {
    const low = +(at * this.#size).toPrecision(12), high = +((at + 1) * this.#size).toPrecision(12), volume = this.#volume; this.#volume = 0;
    return { time, open: up ? low : high, close: up ? high : low, high, low, volume };
  }
}

/** 最左边留这么多根不画，往前补历史时新旧两段才接得上。平均 K 线每往前一根，起点的影响减半 */
export const HOLD = 60;
/** 图上画的是什么：真实 K 线、平均 K 线、砖块、三线反转、等幅、卡吉、点数 */
export type Made = 'real' | 'average' | 'bricks' | 'breaks' | 'ranges' | 'kagi' | 'points';
/** 不按时间走，价格动够了才加一根 */
export const timeless = (m: Made) => m !== 'real' && m !== 'average';
const MAKERS: Partial<Record<Made, (size: number) => Maker>> = { breaks: () => new Breaks(), ranges: n => new Ranges(n), kagi: n => new Kagi(n), points: n => new Points(n) };

/** 图上这一段 K 线。不是原样显示时，同时留着真实的那份，给现价、提醒和回测用 */
export class Bars {
  readonly made: Made; readonly #tick: number; readonly #closed: (c: Candle) => boolean;
  #real: Candle[] = []; /** 最左边有几根没画 */ #held = 0; #last: Candle[] = [];
  /** 一块砖、一格或反转要走多远。三线反转不用 */ brick = 0; #maker: Maker | undefined; #bricks: Bricks | undefined; /** 第一块之前停在哪 */ #from = 0; /** 砖块算到哪一根了 */ #done = -Infinity;
  /** tick 是最小变动价；closed 是这根走完了没有，没走完的不变成砖块 */
  constructor(made: Made, tick = 0.01, closed: (c: Candle) => boolean = () => true) { this.made = made; this.#tick = tick; this.#closed = closed; }
  /** 补了更早的历史，后面的形状会跟着变，所以 older 每次给整张图，不是只给新加的 */
  get whole() { return !!MAKERS[this.made]; }
  /** 手上最早的一根，往前补历史从这里开始 */
  get first() { return this.#real[0]?.time; }
  get size() { return this.#real.length; }
  /** 图上这一段对应的真实 K 线 */
  real() { return this.#real.slice(this.#held); }
  /** 接上更早的一页，返回图上要新加的几根。返回空的而且还有更早的，就要接着取 */
  older(page: Pick<HistoryPage, 'candles' | 'hasMore'>): Candle[] {
    if (this.whole) return this.#remake(page.candles);
    const { first } = this, add = first === undefined ? page.candles : page.candles.filter(c => c.time < first), real = [...add, ...this.#real.slice(0, this.#held)];
    this.#real = [...add, ...this.#real]; this.#held = this.made !== 'real' && page.hasMore ? Math.min(HOLD, real.length) : 0;
    if (this.made === 'bricks') return this.#build(real);
    const shown = this.made === 'average' ? heikin(real).slice(this.#held) : real;
    // 实时更新时，平均 K 线要用倒数第二根来算
    if (this.#last.length < 2) this.#last = [...shown, ...this.#last].slice(-2);
    return shown;
  }
  #make() { if (!this.brick && this.made !== 'breaks') this.brick = brickSize(this.#real, this.#tick); return MAKERS[this.made]!(this.brick); }
  #remake(page: Candle[]): Candle[] {
    const { first } = this; this.#real = [...first === undefined ? page : page.filter(c => c.time < first), ...this.#real]; if (!this.#real.length) return [];
    this.#maker = this.#make(); const out: Candle[] = []; for (const c of this.#real) if (this.#closed(c)) { join(out, this.#maker.add(c)); this.#done = c.time; } return out;
  }
  #build(real: Candle[]): Candle[] {
    if (real.length <= this.#held) return [];
    this.brick ||= brickSize(real, this.#tick); const b = new Bricks(this.brick), out: Candle[] = [], closed = real.filter(this.#closed); let from: number | undefined;
    for (const c of closed) { const show = c.time >= real[this.#held]!.time; if (show) from ??= b.at; const made = b.add(c); if (show) { from ??= b.at; out.push(...made); } }
    if (b.at === undefined) return [];
    // 往前补的这一段，结尾要接上原来的第一块
    if (this.#bricks) out.push(...b.join(this.#from, Math.max(out.at(-1)?.time ?? 0, closed.at(-1)!.time) + 1)); else { this.#bricks = b; this.#done = closed.at(-1)!.time; }
    this.#from = from ?? b.at; return out;
  }
  /** 实时更新最后一根，或者接上新的一根。返回图上要画的：砖形图可能没有，也可能有好几块 */
  next(c: Candle): Candle[] {
    const same = this.#real.at(-1)?.time === c.time; if (same) this.#real.pop(); this.#real.push(c);
    if (this.made === 'real') return [c];
    if (this.made === 'average') { if (same) this.#last.pop(); const made = average(c, this.#last.at(-1)); this.#last = [...this.#last, made].slice(-2); return [made]; }
    if (this.whole) this.#maker ??= this.#make(); else { this.brick ||= brickSize(this.#real, this.#tick); this.#bricks ??= new Bricks(this.brick); }
    const maker = this.#maker ?? this.#bricks!;
    // 新的一根来了，前一根就是走完的
    const out: Candle[] = []; for (const x of this.#real.slice(-3)) if (x.time > this.#done && (x !== c || this.#closed(x))) { out.push(...maker.add(x)); this.#done = x.time; }
    return out;
  }
}
