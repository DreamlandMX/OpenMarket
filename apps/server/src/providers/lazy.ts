import type { FeedStatus } from '@om/shared';
import type { Unsubscribe } from './provider.ts';
import { Stream } from './stream.ts';

/** 第一次有人看这家的品种才连上，免得没人看也一直占着连接 */
export class LazyStream extends Stream {
  #used = false; #over = false; readonly #tell: ((s: FeedStatus) => void)[] = [];
  /** 还没用到。底栏不显示它 */
  get idle() { return !this.#used; }
  override onStatus(f: (s: FeedStatus) => void) { this.#tell.push(f); super.onStatus(f); }
  override subscribe(topic: string, on: (data: any) => void): Unsubscribe { const stop = super.subscribe(topic, on); if (!this.#used && !this.#over) { this.#used = true; /* 一直连不上时也要让页面知道 */ this.#tell.forEach(f => f(this.status)); this.start(); } return stop; }
  override stop() { this.#over = true; super.stop(); }
}
