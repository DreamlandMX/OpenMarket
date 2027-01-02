/* 在单独的进程里运行 Pine 脚本。脚本来自别处，所以进程用 --permission 启动：不能联网、写文件、启动程序 */
import '../../../web/src/pine/lock.ts';
import { runScript } from '../../../web/src/pine/run.ts';
import type { Follow } from '../../../web/src/pine/follow.ts';
import type { Info, Packed, Signal } from '../../../web/src/pine/result.ts';

export type ToChild = { type: 'run'; id: number; source: string; inputs: Record<string, unknown>; /** 要哪几条线的数值 */ lines: string[]; /** 要策略的买卖信号 */ orders?: boolean; /** 只要每条线的名字和最后一根的数值 */ scan?: boolean; /** 模拟账户跟单：算不完就报错，不截短 */ follow?: boolean; bars: Packed; info: Info; timeframe: string } | { type: 'bars'; key: number; bars?: Packed; info?: Info; error?: string };
export type FromChild = { type: 'done'; id: number; alerts: Signal[]; /** 每根 K 线一个数，和送来的 K 线一样长。脚本里没有的线不在里面 */ lines: Record<string, Float64Array>; last?: Last[]; follow?: Follow } | { type: 'fail'; id: number; error: string } | { type: 'need'; key: number; ticker: string; timeframe: string; from?: number; to?: number };

/** 一条线叫什么，最后一根是多少 */
export interface Last { key: string; name: string; value: number }

const guard = process.permission, send = (m: FromChild) => { process.send!(m); };
const safe = !!guard && !['net', 'fs.write', 'child', 'worker'].some(x => guard.has(x));
const waiting = new Map<number, { done: (v: { bars: Packed; info: Info }) => void; fail: (e: Error) => void }>();
let asked = 0;
process.on('message', async (m: ToChild) => {
  if (m.type === 'bars') {
    const w = waiting.get(m.key); waiting.delete(m.key);
    if (m.bars && m.info) w?.done({ bars: m.bars, info: m.info }); else w?.fail(new Error(m.error ?? '取数据失败'));
    return;
  }
  try {
    if (!safe) throw new Error('这个版本的 Node 不能禁止脚本联网，所以没有运行。请用 Node 25 或更新的版本');
    const r = await runScript(m, (ticker, timeframe, from, to) => new Promise((done, fail) => { waiting.set(++asked, { done, fail }); send({ type: 'need', key: asked, ticker, timeframe, ...(from !== undefined && { from }), ...(to !== undefined && { to }) }); }), m.follow ? { follow: true, budget: 30_000 } : { alerts: true, ...(m.orders && { orders: true }) });
    // 太慢的脚本只算最近一段，按第一根的时间对上
    const n = m.bars.length / 7; let at = 0; while (at < n && m.bars[at * 7]! < (r.first ?? 0)) at++;
    const lines: Record<string, Float64Array> = {}; for (const l of r.layers) if (l.kind === 'plot' && m.lines.includes(l.key)) { const v = lines[l.key] = new Float64Array(n).fill(NaN); l.values.forEach((x, i) => { if (at + i < n) v[at + i] = x; }); }
    const last = m.scan && r.layers.flatMap(l => l.kind === 'plot' && l.style !== 'hline' && !l.hidden ? [l] : []).map((l, i, all) => ({ key: l.key, name: l.title || (all.length > 1 ? `线 ${i + 1}` : '线'), value: l.values.at(-1) ?? NaN }));
    send({ type: 'done', id: m.id, alerts: r.alerts ?? [], lines, ...(last && { last }), ...(r.follow && { follow: r.follow }) });
  } catch (e) { send({ type: 'fail', id: m.id, error: String((e as Error)?.message ?? e) }); }
});
