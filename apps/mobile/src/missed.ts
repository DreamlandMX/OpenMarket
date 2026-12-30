import { alertText, type Alert, type AlertEvent, type AlertInput, type Candle, type Interval, type SymbolId } from '@om/shared';

/* 某个品种的第一条提醒刚建好时，引擎要先取一次 K 线才开始看。这一两秒里价格越过去，引擎不会补报。
   这里从用户看到的价格开始看，引擎没响就补响一次 */
interface Deps {
  subscribeCandle(id: SymbolId, interval: Interval, f: (c: Candle) => void): () => void;
  get(id: string): Alert | undefined;
  fire(a: Alert, price: number): AlertEvent | void;
}
/** 和引擎自己响时的写法一样：没起名字就写条件，起了名字条件放到下一行 */
export const missedText = (code: string, a: AlertInput) => ({ title: `${code} ${a.interval} ${a.name || alertText(a)}`.slice(0, 200), text: a.note || (a.name ? alertText(a) : '') });
const WATCH = 60_000, GRACE = 1500;
/** from 是用户刚看到的价格。不知道或者已经旧了就不给，从收到的第一根 K 线开始看，免得拿旧价格误报 */
export function catchMissed(d: Deps, a: AlertInput, from: number | undefined, watch = WATCH, grace = GRACE): () => void {
  if (!a.on || a.rule.kind !== 'price' || from === a.rule.value || a.when === 'close') return () => {};
  const { value, cross } = a.rule; let stop = () => {}, over = false, later: ReturnType<typeof setTimeout> | undefined;
  // 只看往上的，价格本来就在上面，掉下来不算；反过来也一样
  const wrong = (start: number) => cross === (start < value ? 'down' : 'up'); if (from !== undefined && wrong(from)) return () => {};
  const end = () => { over = true; clearTimeout(limit); clearTimeout(later); stop(); }, limit = setTimeout(end, watch);
  stop = d.subscribeCandle(a.symbol, a.interval, c => {
    if (over || later) return;
    if (from === undefined) { if (c.close !== value) { from = c.close; if (wrong(from)) end(); } return; }
    if (from < value ? c.close < value : c.close > value) return;
    // 正常情况下引擎自己会响，等它一下
    later = setTimeout(() => { end(); const now = d.get(a.id); if (now?.on && now.hit === undefined && now.rule.kind === 'price' && now.rule.value === value) d.fire(now, c.close); }, grace);
  });
  if (over) stop(); return end;
}
