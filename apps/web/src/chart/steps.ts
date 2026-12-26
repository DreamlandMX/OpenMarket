import type { Candle } from '@om/shared';

/** 不按时间走的图形。喂进走完的 K 线，只看收盘价，返回要画的：时间和上一个一样的是接着画那一个，不一样的是新的 */
export interface Maker { add(c: Candle): Candle[] }
const tidy = (v: number) => +v.toPrecision(12);
/** 从 open 走到 close 的一段，没有影线 */
const piece = (time: number, open: number, close: number, volume: number): Candle => ({ time, open, close, high: Math.max(open, close), low: Math.min(open, close), volume });

/** 三线反转。收盘价创新高或新低才加一根；掉头要越过最近三根的另一头 */
export class Breaks implements Maker {
  #base: number | undefined; #lines: Candle[] = []; #volume = 0;
  add({ time, close, volume }: Candle): Candle[] {
    this.#volume += volume; this.#base ??= close; const last = this.#lines.at(-1); let open: number | undefined;
    if (!last) open = close === this.#base ? undefined : this.#base;
    else if (close > (last.close > last.open ? last.high : Math.max(...this.#lines.map(l => l.high)))) open = last.high;
    else if (close < (last.close < last.open ? last.low : Math.min(...this.#lines.map(l => l.low)))) open = last.low;
    if (open === undefined) return []; const made = piece(time, open, close, this.#volume); this.#volume = 0; this.#lines = [...this.#lines, made].slice(-3); return [made];
  }
}

/** 等幅图。每根从最低到最高都一样高，走满了就换下一根 */
export class Ranges implements Maker {
  #open: number | undefined; #high = 0; #low = 0; #volume = 0; readonly #size: number;
  constructor(size: number) { this.#size = size; }
  add({ time, close, volume }: Candle): Candle[] {
    const out: Candle[] = [], size = this.#size, near = size * 1e-9; this.#volume += volume; if (this.#open === undefined) this.#open = this.#high = this.#low = close;
    for (;;) {
      const end = close >= this.#low + size - near ? this.#low + size : close <= this.#high - size + near ? this.#high - size : undefined; if (end === undefined) break;
      const at = tidy(end); out.push({ time: time + out.length, open: this.#open, close: at, high: Math.max(this.#high, at), low: Math.min(this.#low, at), volume: this.#volume }); this.#volume = 0; this.#open = this.#high = this.#low = at;
    }
    this.#high = Math.max(this.#high, close); this.#low = Math.min(this.#low, close); return out;
  }
}

/** 卡吉图。顺着走就把这一竖加长，反着走满 size 才换下一竖 */
export class Kagi implements Maker {
  #base: number | undefined; #now: Candle | undefined; #volume = 0; readonly #size: number;
  constructor(size: number) { this.#size = size; }
  add({ time, close, volume }: Candle): Candle[] {
    this.#volume += volume; this.#base ??= close; const now = this.#now, near = this.#size * 1e-9, up = !!now && now.close > now.open;
    if (!now) { if (Math.abs(close - this.#base) < this.#size - near) return []; this.#now = piece(time, this.#base, close, this.#volume); }
    else if (up ? close > now.close : close < now.close) this.#now = piece(now.time, now.open, close, now.volume + this.#volume);
    else if (Math.abs(close - now.close) >= this.#size - near) this.#now = piece(time, now.close, close, this.#volume);
    else return [];
    this.#volume = 0; return [this.#now];
  }
}
/** 每一竖开始时是不是粗线，以及在哪个价换粗细。越过前一个高点变粗，跌破前一个低点变细 */
export function thickness(list: readonly { open: number; close: number; high: number; low: number }[]): { thick: boolean; turn: number | undefined }[] {
  let thick = (list[0]?.close ?? 0) >= (list[0]?.open ?? 0);
  return list.map((c, i) => { const p = list[i - 1], was = thick; if (!p) return { thick, turn: undefined }; if (!thick && c.high > p.high) thick = true; else if (thick && c.low < p.low) thick = false; return { thick: was, turn: was === thick ? undefined : thick ? p.high : p.low }; });
}

/** 点数图掉头要走几格 */
export const TURN = 3;
/** 点数图。一列全是涨的格子或全是跌的格子，反着走满 3 格才换列。open 和 close 是第一格和最后一格的价 */
export class Points implements Maker {
  #first: number | undefined; #now: { time: number; from: number; to: number; volume: number } | undefined; #volume = 0; readonly #size: number;
  constructor(size: number) { this.#size = size; }
  add({ time, close, volume }: Candle): Candle[] {
    const n = close / this.#size, up = Math.floor(n + 1e-9), down = Math.ceil(n - 1e-9), now = this.#now; this.#volume += volume; this.#first ??= Math.round(n);
    if (!now) { const to = up > this.#first ? up : down < this.#first ? down : undefined; if (to === undefined) return []; this.#now = { time, from: this.#first, to, volume: 0 }; }
    else if (now.to > now.from) { if (up > now.to) now.to = up; else if (down <= now.to - TURN) this.#now = { time, from: now.to - 1, to: down, volume: 0 }; else return []; }
    else if (down < now.to) now.to = down; else if (up >= now.to + TURN) this.#now = { time, from: now.to + 1, to: up, volume: 0 }; else return [];
    const c = this.#now!; c.volume += this.#volume; this.#volume = 0; return [piece(c.time, tidy(c.from * this.#size), tidy(c.to * this.#size), c.volume)];
  }
}
/** 接到 list 后面：同一个时间的换掉最后一个 */
export function join(list: Candle[], more: readonly Candle[]) { for (const c of more) if (list.at(-1)?.time === c.time) list[list.length - 1] = c; else list.push(c); return list; }
