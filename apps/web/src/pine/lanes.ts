/** 几张图一起打开时，十几个脚本同时从头算，内存会一下子冲到一两个 G。同一时间只让几个算，别的排队 */
export class Lanes<T extends object> {
  readonly #most: number; readonly #on = new Set<T>(); #line: { who: T; go: () => void }[] = [];
  constructor(most: number) { this.#most = most; }
  /** 轮到了就马上开始。first 是人在等的，排在跟着行情更新的前面 */
  enter(who: T, go: () => void, first: boolean) {
    this.leave(who, false); const at = first ? this.#line.findIndex(x => !this.#first.has(x.who)) : -1; if (first) this.#first.add(who);
    this.#line.splice(at < 0 ? this.#line.length : at, 0, { who, go }); this.#next();
  }
  /** 算完了、不算了，或者在等行情，把位子让出来 */
  leave(who: T, next = true) { this.#on.delete(who); this.#first.delete(who); this.#line = this.#line.filter(x => x.who !== who); if (next) this.#next(); }
  /** 等的行情到了接着算。算到一半的不再排队，所以偶尔会多一个 */
  back(who: T) { this.#on.add(who); }
  readonly #first = new WeakSet<T>();
  #next() { while (this.#on.size < this.#most && this.#line.length) { const { who, go } = this.#line.shift()!; this.#first.delete(who); this.#on.add(who); go(); } }
}
