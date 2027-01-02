/** 要等一会儿才有结果的事，连着点几次只认最后一次。先点的后回来，也不会盖掉后点的 */
export class Newest {
  readonly #n = new Map<string, number>();
  /** 开始一件事。返回的函数说它现在还是不是最新的 */
  begin(key: string): () => boolean { const n = (this.#n.get(key) ?? 0) + 1; this.#n.set(key, n); return () => this.#n.get(key) === n; }
}
