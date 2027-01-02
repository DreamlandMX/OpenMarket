import type { PaperAccount, SymbolId } from '@om/shared';
/** 这个品种在各个模拟账户里的持仓合起来。多空都有时 side 是 0；who 只在只有一笔、又是策略的时候写 */
export interface Holding { side: 1 | -1 | 0; qty: number; count: number; made: number; rate: number; who: string }
export function holding(all: readonly PaperAccount[], symbol: SymbolId): Holding | undefined {
  const own = all.flatMap(a => a.positions.filter(p => p.symbol === symbol).map(p => ({ p, a }))); if (!own.length) return;
  const made = own.reduce((n, { p }) => n + p.side * p.qty * (p.last - p.price), 0), paid = own.reduce((n, { p }) => n + p.qty * p.price, 0), one = own[0]!, same = own.every(x => x.p.side === one.p.side);
  return { side: same ? one.p.side : 0, qty: own.reduce((n, { p }) => n + p.qty, 0), count: own.length, made, rate: paid ? made / paid : 0, who: own.length === 1 ? one.a.run?.name ?? '' : '' };
}
