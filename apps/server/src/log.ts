import { inspect } from 'node:util';

const two = (n: number, w = 2) => String(n).padStart(w, '0');
/** 本机时间，精确到毫秒 */
export const logTime = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}.${two(d.getMilliseconds(), 3)}`; };
/** 每行前面写上时间和轻重。同一句话一分钟里反复出现时只写前几次，免得真正的原因被冲掉 */
export function stampLogs(to: Pick<Console, 'log' | 'info' | 'warn' | 'error'> = console, now: () => number = Date.now) {
  const seen = new Map<string, { from: number; n: number }>(), MOST = 5;
  for (const [k, name] of [['log', ''], ['info', ''], ['warn', '注意 '], ['error', '出错 ']] as const) {
    const write = to[k].bind(to); to[k] = (...all: unknown[]) => {
      const at = now(), text = all.map(v => typeof v === 'string' ? v : inspect(v, { depth: 3, breakLength: 160 })).join(' '), had = seen.get(text);
      if (had && at - had.from < 60_000) { if (++had.n > MOST) return; } else {
        if (had && had.n > MOST) write(`${logTime(at)} ${name}${text}（前一阵还重复了 ${had.n - MOST} 次，没有写）`); seen.delete(text); seen.set(text, { from: at, n: 1 }); if (seen.size > 500) seen.delete(seen.keys().next().value!); if (had && had.n > MOST) return;
      }
      write(`${logTime(at)} ${name}${text}`);
    };
  }
}
