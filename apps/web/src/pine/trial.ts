import type { Backtest, FromWorker, Info, Input, Packed, Score, ToWorker } from './result.ts';
import type { Port } from './engine.ts';

/* 自动试策略参数。每一组都是一次完整的回测，只留下几个结果数字 */
export type Value = number | string | boolean;
/** 一次最多试多少组，一个参数最多取多少个值 */
export const MAX_TRIALS = 500, MAX_VALUES = 50;
/** 最后多少算“近期” */
const LATE = 0.3;

export function scoreOf(b: Backtest): Score {
  const trades = b.wins + b.losses + b.evens, n = b.equity.length, at = Math.floor(n * (1 - LATE)), from = b.equity[at];
  return { net: b.net, percent: b.net / b.capital * 100, drawdown: b.drawdownPercent, trades, ...(trades && { rate: b.wins / trades * 100 }), ...(b.loss && { factor: b.gross / b.loss }), ...(n > 10 && from && { late: (b.equity[n - 1]! - from) / b.capital * 100 }) };
}

/** 能自动试的参数：数字、开关和下拉。回测设置（本金、手续费）不试 */
export const canTry = (i: Input) => !i.key.startsWith('@') && (['int', 'float', 'bool'].includes(i.type) || !!i.options && i.options.length > 1);
export const isNumber = (i: Input) => !i.options && (i.type === 'int' || i.type === 'float');
/** 数字从几到几、每次加几，都是输入框里的字 */
export interface Range { from: string; to: string; step: string }
const tidy = (v: number) => +v.toPrecision(12);
/** 默认把现在的值放在中间，两边各两三档，最多到上下一半左右 */
export function rangeOf(i: Input, now: number): Range {
  const whole = i.type === 'int', least = i.step && i.step > 0 ? i.step : whole ? 1 : 0, raw = Math.abs(now) / 6 || least || 1, unit = 10 ** Math.floor(Math.log10(raw) + 1e-9);
  const nice = [1, 2, 5].map(k => k * unit).findLast(v => v <= raw * (1 + 1e-9)) ?? unit, step = Math.max(least, least ? Math.round(nice / least) * least : nice), edge = (way: 1 | -1) => { let n = 3; while (n && (now + way * n * step < (i.min ?? -Infinity) || now + way * n * step > (i.max ?? Infinity))) n--; return now + way * n * step; };
  return { from: String(tidy(edge(-1))), to: String(tidy(edge(1))), step: String(tidy(step)) };
}
/** 展开成一个个值，不对时返回原因 */
export function valuesOf(i: Input, r: Range): number[] | string {
  const [from, to, step] = [r.from, r.to, r.step].map(t => t.trim() === '' ? NaN : Number(t)) as [number, number, number], name = i.title || i.key;
  if (![from, to, step].every(Number.isFinite)) return `“${name}”要填数字`; if (from > to) return `“${name}”的开始比结束大`; if (from !== to && !(step > 0)) return `“${name}”每次加的数要大于 0`;
  if (i.type === 'int' && ![from, to, from === to ? 1 : step].every(Number.isInteger)) return `“${name}”只能填整数`; if (i.min !== undefined && from < i.min) return `“${name}”最小是 ${i.min}`; if (i.max !== undefined && to > i.max) return `“${name}”最大是 ${i.max}`;
  const n = from === to ? 1 : Math.floor((to - from) / step + 1e-9) + 1; if (n > MAX_VALUES) return `“${name}”有 ${n.toLocaleString('en-US')} 个值，一个参数最多 ${MAX_VALUES} 个，把每次加的数改大些`;
  return Array.from({ length: n }, (_, k) => tidy(from + k * step));
}
/** 全部搭配 */
export function gridOf(axes: readonly { key: string; values: readonly Value[] }[]): Record<string, Value>[] {
  let out: Record<string, Value>[] = [{}]; for (const { key, values } of axes) out = out.flatMap(o => values.map(v => ({ ...o, [key]: v }))); return out;
}

export interface TrialJob { source: string; bars: Packed; warm?: number; info: Info; timeframe: string; /** 脚本要别的品种或周期时取数据 */ fetch: (ticker: string, timeframe: string, from?: number, to?: number) => Promise<{ bars: Packed; info: Info }> }
export interface TrialHooks { done: (i: number, r: { score?: Score; error?: string }) => void; end: () => void }
/** 一组最多等多久 */
const LIMIT = 120_000;
/** 分给几个线程一起试，返回停止的函数。留一半处理器给图和别的程序 */
export function runTrials(job: TrialJob, sets: readonly Record<string, unknown>[], spawn: () => Port, hooks: TrialHooks, threads = Math.max(1, Math.min(4, Math.floor((globalThis.navigator?.hardwareConcurrency ?? 4) / 2)))): () => void {
  let next = 0, open = 0, stopped = false; const ports = new Set<Port>();
  const lane = () => {
    let port: Port | undefined, at = -1, timer: ReturnType<typeof setTimeout> | undefined;
    const drop = () => { clearTimeout(timer); if (port) { port.terminate(); ports.delete(port); port = undefined; } };
    const finish = (r: { score?: Score; error?: string }, broken = false) => { clearTimeout(timer); if (broken) drop(); if (stopped || at < 0) return; const i = at; at = -1; hooks.done(i, r); go(); };
    const go = () => {
      if (stopped) return; if (next >= sets.length) { drop(); if (!--open) hooks.end(); return; } at = next++;
      if (!port) {
        const p = port = spawn(); ports.add(p); p.onerror = e => { if (port === p) finish({ error: e.message || '运行环境没有启动' }, true); };
        p.onmessage = ({ data: m }: MessageEvent<FromWorker>) => {
          if (port !== p || m.id !== at + 1) return;
          if (m.type === 'need') { const answer = (a: Omit<Extract<ToWorker, { type: 'bars' }>, 'type' | 'key'>) => { if (port === p && !stopped) p.postMessage({ type: 'bars', key: m.key, ...a }); }; job.fetch(m.ticker, m.timeframe, m.from, m.to).then(answer, (e: Error) => answer({ error: e.message })); }
          else if (m.type === 'score') finish({ score: m.score }); else if (m.type === 'fail') finish({ error: m.error });
        };
      }
      const bars = job.bars.slice(); timer = setTimeout(() => finish({ error: 'TOO_LONG' }, true), LIMIT);
      port.postMessage({ type: 'run', id: at + 1, source: job.source, inputs: sets[at]!, bars, ...(job.warm && { warm: job.warm }), info: job.info, timeframe: job.timeframe, brief: true }, [bars.buffer as ArrayBuffer]);
    };
    go();
  };
  const lanes = Math.min(threads, sets.length); open = lanes; if (!lanes) queueMicrotask(hooks.end); for (let i = 0; i < lanes; i++) lane();
  return () => { stopped = true; for (const p of ports) p.terminate(); ports.clear(); };
}
