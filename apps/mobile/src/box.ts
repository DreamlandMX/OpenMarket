import { useSyncExternalStore } from 'react';
/** 一个值，变了就通知用到它的地方 */
export class Box<T> {
  #v: T; readonly #on = new Set<() => void>();
  constructor(v: T) { this.#v = v; }
  get = () => this.#v;
  set(v: T) { if (v === this.#v) return; this.#v = v; this.#on.forEach(f => f()); }
  on = (f: () => void) => { this.#on.add(f); return () => { this.#on.delete(f); }; };
}
export const useBox = <T,>(b: Box<T>) => useSyncExternalStore(b.on, b.get);
