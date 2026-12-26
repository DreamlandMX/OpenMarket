import type { Replay } from './replay.ts';

/** 几张图一起回放。先开始的那张带头，别的跟着它的时间走，只放那时候已经走完的 K 线 */
export class Together {
  readonly #all: readonly Replay[]; #shown: readonly number[] = []; #lead: number | null = null; #time: number | undefined; #closing = false;
  constructor(all: readonly Replay[]) { this.#all = all; all.forEach((r, i) => r.subscribe(() => this.#see(i))); }
  /** 哪几格要一起放。空的就是各放各的 */
  show(shown: readonly number[]) {
    if (shown.join() === this.#shown.join()) return; const before = this.#shown; this.#shown = shown; const lead = this.#lead;
    if (lead !== null && !shown.includes(lead)) return this.#end(before);
    if (lead === null) { const on = shown.find(i => this.#all[i]!.state().on); if (on !== undefined) this.#see(on); return; }
    for (const i of before) if (!shown.includes(i)) this.#all[i]!.exit();
    for (const i of shown) if (i !== lead && !before.includes(i)) this.#join(i);
  }
  /** 这一格跟着谁放。自己放的就是自己 */
  driver(i: number): Replay { const lead = this.#lead; return lead !== null && lead !== i && this.#shown.includes(i) ? this.#all[lead]! : this.#all[i]!; }
  #others() { return this.#shown.filter(i => i !== this.#lead); }
  #join(i: number) { const t = this.#all[this.#lead!]!.until; if (t !== undefined) void this.#all[i]!.follow(t); }
  /** 跟着的都回到实时，带头的接着自己放 */
  #end(shown = this.#shown) { if (this.#closing) return; const all = shown.filter(i => i !== this.#lead); this.#closing = true; this.#lead = null; this.#time = undefined; for (const i of all) this.#all[i]!.exit(); this.#closing = false; }
  #see(i: number) {
    const r = this.#all[i]!, s = r.state(); if (this.#closing) return;
    if (this.#lead === null) { if (!s.on || s.following || !this.#shown.includes(i) || this.#shown.length < 2) return; this.#lead = i; this.#time = undefined; }
    if (i !== this.#lead) {
      // 跟着的那张换了品种或周期，等它换好再接着跟
      if (!s.following && !r.active && this.#shown.includes(i)) setTimeout(() => { if (this.#lead !== null && this.#lead !== i && this.#shown.includes(i) && !r.state().following && !r.active) this.#join(i); }, 0);
      return;
    }
    if (!r.active) return this.#end(); if (!s.on || s.loading || s.time === this.#time) return;
    this.#time = s.time; for (const n of this.#others()) this.#join(n);
  }
}
