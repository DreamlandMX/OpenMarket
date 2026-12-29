/** 屏幕上的数字最多多久换一次。再快眼睛也分不出来 */
const GAP = 80, AWAY = 1000;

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
