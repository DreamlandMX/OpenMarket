import type { Alert, AlertEvent, AlertInput, Candle, Interval, SymbolId } from '@om/shared';

/* 某个品种的第一条提醒刚建好时，引擎要先取一次 K 线才开始看。这一两秒里价格越过去，引擎不会补报。
   这里从用户看到的价格开始看，引擎没响就补响一次 */
interface Deps {
  subscribeCandle(id: SymbolId, interval: Interval, f: (c: Candle) => void): () => void;
  get(id: string): Alert | undefined;
  fire(a: Alert, price: number): AlertEvent | void;
}
const WATCH = 60_000, GRACE = 1500;
export function catchMissed(d: Deps, a: AlertInput, from: number, watch = WATCH, grace = GRACE): () => void {
  if (!a.on || a.rule.kind !== 'price' || from === a.rule.value) return () => {};
  const { value } = a.rule, up = from < value; let stop = () => {}, over = false, later: ReturnType<typeof setTimeout> | undefined;
  const end = () => { over = true; clearTimeout(limit); clearTimeout(later); stop(); }, limit = setTimeout(end, watch);
  stop = d.subscribeCandle(a.symbol, a.interval, c => {
    if (over || later || (up ? c.close < value : c.close > value)) return;
    // 正常情况下引擎自己会响，等它一下
    later = setTimeout(() => { end(); const now = d.get(a.id); if (now?.on && now.hit === undefined && now.rule.kind === 'price' && now.rule.value === value) d.fire(now, c.close); }, grace);
  });
  if (over) stop(); return end;
}
