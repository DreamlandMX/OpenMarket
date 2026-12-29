import { nextTime, providersOf, type Candle, type Interval, type SymbolId } from '@om/shared';
import { getSince } from '../lib/api.ts';
import { feed } from '../lib/feed.ts';

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/** 把实时更新接到图表末尾。发现跳空或重连时，先从后台补齐再继续。 */
export function followLive(symbol: SymbolId, interval: Interval, lastTime: number | undefined, push: (c: Candle) => void, /** 给了就马上补一次，不等第一条行情。补齐或没补成都告诉它 */ caught?: (ok: boolean) => void) {
  let last = lastTime, first = true, stopped = false, filling = false, again = false, waiting: Candle[] = [];

  const accept = (c: Candle) => { if (last === undefined || c.time >= last) { last = c.time; push(c); } };
  const fill = async () => {
    if (filling) { again = true; return; }
    if (last === undefined) return;
    filling = true;
    do {
      again = false;
      try {
        const candles = await getSince(symbol, interval, last);
        if (stopped) return;
        candles.forEach(accept); if (!again) caught?.(true);
      } catch { if (stopped) return; caught?.(false); await sleep(2000); again = true; }
    } while (again && !stopped);
    filling = false;
    const rest = waiting; waiting = [];
    if (!stopped) rest.forEach(accept);
  };
  const offCandle = feed.onCandle(symbol, interval, c => {
    if (filling) { if (waiting.at(-1)?.time === c.time) waiting.pop(); waiting.push(c); return; }
    // 第一条更新就跨到了下一根，说明上一根的收尾可能没收到
    const gap = last !== undefined && (first ? c.time > last : c.time > nextTime(interval, last));
    first = false;
    if (gap) { waiting.push(c); void fill(); } else accept(c);
  });
  const offResync = feed.resync.on(p => { if (p === '*' || providersOf(symbol).includes(p)) void fill(); });
  if (caught) void fill();
  return () => { stopped = true; offCandle(); offResync(); };
}
