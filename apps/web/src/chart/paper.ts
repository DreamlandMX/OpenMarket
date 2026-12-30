/** 回放里练手用的模拟买卖。只算价格涨跌，不真的下单，也不算手续费 */
export type Side = 'long' | 'short';
export interface Trade { side: Side; /** 开仓的时间和价格 */ from: number; entry: number; /** 平仓的 */ to: number; exit: number }
export interface Paper { open: { side: Side; from: number; entry: number } | null; done: readonly Trade[] }
export const EMPTY: Paper = { open: null, done: [] };

/** 涨跌百分之几。做空时跌了是赚 */
export const gain = (side: Side, entry: number, now: number) => (side === 'long' ? now / entry - 1 : 1 - now / entry) * 100;
/** 按这一刻的价买、卖或平仓。已经拿着反方向的，先平掉再开新的；同方向的不重复开 */
export function trade(p: Paper, act: Side | 'flat', time: number, price: number): Paper {
  if (!(price > 0) || p.open?.side === act || act === 'flat' && !p.open) return p;
  const done = p.open ? [...p.done, { ...p.open, to: time, exit: price }] : p.done;
  return { open: act === 'flat' ? null : { side: act, from: time, entry: price }, done };
}
/** 往回退到 time：之后做的都不算，之后才平的还拿着 */
export function rewind(p: Paper, time: number): Paper {
  const again = p.done.find(t => t.from <= time && t.to > time);
  return { done: p.done.filter(t => t.to <= time), open: again ? { side: again.side, from: again.from, entry: again.entry } : p.open && p.open.from <= time ? p.open : null };
}
/** 做了几笔、赢几笔、合计百分之几（每笔的百分比相加） */
export function tally(p: Paper) { const all = p.done.map(t => gain(t.side, t.entry, t.exit)); return { count: all.length, won: all.filter(x => x > 0).length, sum: all.reduce((s, x) => s + x, 0) }; }
