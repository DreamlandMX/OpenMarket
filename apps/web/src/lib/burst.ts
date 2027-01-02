/** 屏幕上的数字和最后一根 K 线最多多久换一次。一秒五次看着就是连着的，再快只是白画 */
const GAP = 200, AWAY = 1000;

/** 按品种通知，一小段时间里的合成一批。第一个马上通知，后面的等一等 */
export class Burst {
  readonly #subs = new Map<string, Set<() => void>>(); readonly #due = new Set<string>(); #timer: ReturnType<typeof setTimeout> | undefined; #last = -Infinity;
  readonly #now: () => number; readonly #hidden: () => boolean;
  constructor(now = () => performance.now(), hidden = () => !!globalThis.document?.hidden) { this.#now = now; this.#hidden = hidden; }
  on(id: string, f: () => void): () => void {
    let set = this.#subs.get(id); if (!set) this.#subs.set(id, set = new Set()); set.add(f);
    return () => { set.delete(f); if (!set.size && this.#subs.get(id) === set) this.#subs.delete(id); };
  }
  hit(id: string) {
    if (!this.#subs.has(id)) return; this.#due.add(id);
    // 没在看这个页面时，一秒一次就够
    this.#timer ??= setTimeout(() => this.#flush(), Math.max(0, this.#last + (this.#hidden() ? AWAY : GAP) - this.#now()));
  }
  /** 同一批在一个任务里通知完，React 会合成一次重画 */
  #flush() { this.#timer = undefined; this.#last = this.#now(); const all = [...this.#due]; this.#due.clear(); for (const id of all) for (const f of [...this.#subs.get(id) ?? []]) f(); }
}

/** 没走完的那根 K 线一秒会来很多次，只要最新的样子，和报价同一批给出去。换到新的一根时，前一根最后的样子先送，一根都不少 */
export class LastBar<C extends { time: number }> {
  readonly #wait = new Map<string, C>(); readonly #burst: Burst; readonly #send: (key: string, c: C) => void;
  constructor(burst: Burst, send: (key: string, c: C) => void) { this.#burst = burst; this.#send = send; }
  #give(key: string) { const c = this.#wait.get(key); if (c && this.#wait.delete(key)) this.#send(key, c); }
  on(key: string) { const off = this.#burst.on(key, () => this.#give(key)); return () => { off(); this.#wait.delete(key); }; }
  put(key: string, c: C) { if (this.#wait.has(key) && this.#wait.get(key)!.time !== c.time) this.#give(key); this.#wait.set(key, c); this.#burst.hit(key); }
  /** 断线或要补数据以前，把等着的都送掉，免得后面盖住补来的 */
  flush() { for (const key of [...this.#wait.keys()]) this.#give(key); }
}
