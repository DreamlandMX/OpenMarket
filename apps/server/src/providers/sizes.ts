import type { Unsubscribe } from './provider.ts';

/** 一张合约是多少个币。没取到时不能当成 1，那样数量会差几十到上万倍，还看不出来 */
export class Sizes {
  readonly #all = new Map<string, number>(); readonly #name: string; readonly #load: () => Promise<unknown>; #busy: Promise<unknown> | undefined; #at = -Infinity;
  /** load 是重新取一次品种列表，里面会调用 set */
  constructor(name: string, load: () => Promise<unknown>) { this.#name = name; this.#load = load; }
  set(symbol: string, size: number) { if (size > 0 && Number.isFinite(size)) this.#all.set(symbol, size); }
  get(symbol: string) { return this.#all.get(symbol); }
  /** 一个都没取过时先取一次 */
  async some() { if (!this.#all.size) await this.#again(); }
  #again() { return this.#busy ??= this.#load().finally(() => { this.#busy = undefined; this.#at = Date.now(); }); }
  /** 取不到就报错 */
  async need(symbol: string): Promise<number> {
    if (!this.#all.has(symbol) && (this.#busy || Date.now() - this.#at > 5000)) await this.#again();
    const size = this.#all.get(symbol); if (size === undefined) throw new Error(`${this.#name} 没有说一张合约是多少，数量算不出来`); return size;
  }
  /** 知道了才开始，没取到就过一会再试 */
  when(symbol: string, start: (size: number) => Unsubscribe): Unsubscribe {
    let over = false, stop: Unsubscribe | undefined, timer: NodeJS.Timeout | undefined; const had = this.get(symbol); if (had !== undefined) return start(had);
    const go = (tries: number) => void this.need(symbol).then(size => { if (!over) stop = start(size); }, e => { if (over) return; if (!tries) console.warn('合约大小没有取到，过一会再试', symbol, (e as Error).message); timer = setTimeout(() => go(tries + 1), Math.min(60_000, 6000 * 2 ** tries)); });
    go(0); return () => { over = true; clearTimeout(timer); stop?.(); };
  }
}
