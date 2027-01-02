/* 手机上代替 node:child_process。电脑版用单独的进程跑脚本，手机上用单独的线程 */
type On = (v?: any) => void;
class Child {
  connected = true; readonly #w: Worker; readonly #on = new Map<string, On>();
  readonly stderr = { on() {} };
  constructor() {
    this.#w = new Worker(new URL('../pine-worker-child.ts', import.meta.url), { type: 'module', name: 'pine-child' });
    this.#w.onmessage = e => this.#on.get('message')?.(e.data); this.#w.onerror = e => { this.kill(); this.#on.get('error')?.(new Error(e.message || '脚本线程没有启动')); /* 和 Node 一样说一声没了，不然下次还把脚本交给它，要白等一分钟 */ this.#on.get('exit')?.(); };
  }
  on(what: string, f: On) { this.#on.set(what, f); return this; }
  send(m: unknown) { this.#w.postMessage(m); }
  kill() { this.connected = false; this.#w.terminate(); }
}
export const fork = (..._: unknown[]) => new Child();
export const spawn = (): never => { throw new Error('手机上不能启动别的程序'); };
export type ChildProcess = Child;
