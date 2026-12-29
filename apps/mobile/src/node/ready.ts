/* 电脑版后台按 Node 写的，这里补上手机浏览器没有的几样。必须最先加载 */
import { Buffer } from 'buffer';
const g = globalThis as any;
g.Buffer ??= Buffer;
g.process ??= { env: {}, platform: 'phone', on() {}, once() {}, stdin: { on() {} } };
// Node 的定时器是对象，浏览器的是数字
if (!('unref' in Number.prototype)) Object.defineProperty(Number.prototype, 'unref', { value(this: number) { return this.valueOf(); }, configurable: true });
g.setImmediate ??= (f: () => void) => setTimeout(f, 0);
// iOS 17.4 才有
(AbortSignal as any).any ??= (list: AbortSignal[]) => {
  const c = new AbortController(); for (const s of list) { if (s.aborted) { c.abort(s.reason); break; } s.addEventListener('abort', () => c.abort(s.reason), { once: true, signal: c.signal }); }
  return c.signal;
};
export {};
