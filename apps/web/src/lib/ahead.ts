import { intervalMs, isPair, type Interval } from '@om/shared';
import { getPage } from './api.ts';
import { recent } from './recent.ts';
import { stepSymbol } from './watchStep.ts';

/** 停在一个品种上这么久才去准备旁边的。连着往下翻时不去取 */
const PAUSE = 1500;
const ready = new Map<string, number>();
type Get = (symbol: string, interval: Interval, signal: AbortSignal) => Promise<unknown>;
const quietly: Get = async (symbol, interval, signal) => recent.put(symbol, interval, (await getPage(symbol, interval, undefined, signal, undefined, true)).candles);

/** 自选表里上一个和下一个先存到本机，翻过去时图马上就有。同一张图隔 60 根才再取一次。返回的函数用来取消 */
export function ahead(ids: readonly string[], now: string, interval: Interval, get: Get = quietly, /** 顶栏上的周期，左右相邻的也准备好 */ intervals: readonly Interval[] = []): () => void {
  if ((globalThis.navigator as { connection?: { saveData?: boolean } } | undefined)?.connection?.saveData) return () => {};
  const stop = new AbortController(), timer = setTimeout(async () => {
    const at = intervals.indexOf(interval), beside = at < 0 ? [] : [intervals[at + 1], intervals[at - 1]].filter(x => x !== undefined);
    for (const [id, interval_] of [...[...new Set([stepSymbol(ids, now, 1), stepSymbol(ids, now, -1)])].map(id => [id === now ? null : id, interval] as const), ...beside.map(x => [now, x] as const)]) {
      const key = `${id} ${interval_}`; if (stop.signal.aborted) return; if (!id || isPair(id) || Date.now() - (ready.get(key) ?? -Infinity) < 60 * intervalMs(interval_)) continue;
      // 先记下来，取不到也不反复去取
      ready.set(key, Date.now()); try { await get(id, interval_, stop.signal); } catch { if (stop.signal.aborted) ready.delete(key); }
    }
  }, PAUSE);
  return () => { clearTimeout(timer); stop.abort(); };
}
