import './lock.ts';
import { left, runScript } from './run.ts';
import { scoreOf } from './trial.ts';
import type { FromWorker, Info, Packed, ToWorker } from './result.ts';

const port = self as unknown as { postMessage(m: FromWorker): void; onmessage: ((e: MessageEvent<ToWorker>) => void) | null };
const post = port.postMessage.bind(self), waiting = new Map<number, { done: (v: { bars: Packed; info: Info }) => void; fail: (e: Error) => void }>();
let asked = 0;
port.onmessage = async ({ data: m }) => {
  if (m.type === 'bars') {
    const w = waiting.get(m.key); waiting.delete(m.key);
    if (m.bars && m.info) w?.done({ bars: m.bars, info: m.info }); else w?.fail(new Error(m.error ?? '取数据失败'));
    return;
  }
  const { id } = m, start = performance.now();
  try {
    const result = await runScript(m, (ticker, timeframe, from, to) => new Promise((done, fail) => { waiting.set(++asked, { done, fail }); post({ type: 'need', id, key: asked, ticker, timeframe, ...(from !== undefined && { from }), ...(to !== undefined && { to }) }); }), { step: done => post({ type: 'step', id, done }) });
    if (m.brief) { if (!result.backtest) throw new Error('这个脚本不是策略'); return post({ type: 'score', id, score: scoreOf(result.backtest) }); }
    post({ type: 'done', id, ms: Math.round(performance.now() - start), result, ...left() });
  } catch (e) { post({ type: 'fail', id, error: String((e as Error)?.message ?? e) }); }
};
