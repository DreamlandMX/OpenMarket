/** 本机时钟不准时，用交易所回应里带的时间校准。K 线走没走完、提醒该不该看，都按校准后的时间算 */
interface Sample { off: number; at: number }
/** 回应里的时间只精确到秒，差得不多就当作准的 */
const SMALL = 3000, /** 两家说的差不多才信 */ AGREE = 3000, /** 一来一回太久的不算 */ SLOW = 4000, KEEP = 6 * 3600_000;

export class Clock {
  readonly #seen = new Map<string, Sample>(); #off = 0; #step: number; readonly #wall: () => number; readonly #tick: () => number;
  readonly #on = new Set<(off: number) => void>(); /** 差多少变了时调用 */ onChange(f: (off: number) => void) { this.#on.add(f); return () => { this.#on.delete(f); }; }
  constructor(wall: () => number = Date.now, tick: () => number = () => performance.now()) { this.#wall = wall; this.#tick = tick; this.#step = wall() - tick(); }
  /** 真实时间比本机多多少毫秒，负数是本机快了 */
  get off() { this.#check(); return this.#off; }
  readonly now = () => { this.#check(); return this.#wall() + this.#off; };
  /** 有人改了本机时间，以前量的都不算了 */
  #check() { const step = this.#wall() - this.#tick(); if (Math.abs(step - this.#step) < 1500) return; this.#step = step; this.#seen.clear(); this.#set(0); }
  #set(off: number) { if (off === this.#off) return; this.#off = off; this.#on.forEach(f => f(off)); }
  /** 收到一次回应。sent 和 got 是本机时间，age 是中途缓存了多少秒 */
  hear(host: string, date: string | null, sent: number, got: number, age?: string | null) {
    this.#check(); const said = Date.parse(date ?? ''); if (!Number.isFinite(said) || got < sent || got - sent > SLOW || Number(age) > 0) return;
    this.#seen.set(host, { off: said + 500 - (sent + got) / 2, at: got });
    const all = [...this.#seen.values()].filter(s => got - s.at < KEEP).map(s => s.off).sort((a, b) => a - b); if (all.length < 2) return;
    const mid = all[all.length >> 1]!, near = all.filter(x => Math.abs(x - mid) <= AGREE); if (near.length < 2 || near.length * 2 <= all.length) return;
    const off = Math.round(near.reduce((a, b) => a + b, 0) / near.length); if (Math.abs(off) < SMALL) this.#set(0); else if (Math.abs(off - this.#off) >= 1000) this.#set(off);
  }
}
export const clock = new Clock();
