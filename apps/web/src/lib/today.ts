import { isPair, type Instrument, type Quote, type SymbolId } from '@om/shared';
import { dayMove } from './labels.ts';

/** 大盘看这几样，各家的叫法不一样，按顺序找第一个有的 */
const BIG: [name: string, codes: string[]][] = [['标普 500', ['SP500', 'SPX', 'US500', 'SPY']], ['纳斯达克 100', ['NAS100', 'NDX', 'US100', 'XYZ100', 'QQQ']], ['恐慌指数', ['VIX']], ['黄金', ['XAU', 'GOLD', 'XAUT']], ['原油', ['CL', 'WTI', 'USOIL', 'OIL']], ['比特币', ['BTC']], ['以太坊', ['ETH']]];
/** 自选里有的，就用自选里那一家的，免得上下两个数对不上 */
export function bigOnes(every: readonly Instrument[], ids: readonly SymbolId[] = []): { name: string; i: Instrument }[] {
  const mine = new Set(ids), all = mine.size ? [...every.filter(i => mine.has(i.id)), ...every] : every, by = new Map<string, Instrument>(); for (const i of all) for (const c of [i.underlying, i.code]) { const k = c.toUpperCase().replace(/USDT?$/, ''); if (!i.legs && !by.has(k)) by.set(k, i); }
  return BIG.flatMap(([name, codes]) => { const i = codes.map(c => by.get(c)).find(x => x); return i ? [{ name, i }] : []; });
}
export interface Mover { i: Instrument; pct: number }
/** 自选里今天涨得最多和跌得最多的。同一样东西在几个平台都有时只算一次 */
export function movers(ids: readonly SymbolId[], byId: ReadonlyMap<SymbolId, Instrument>, quoteOf: (id: SymbolId) => Quote | undefined, most = 5): { up: Mover[]; down: Mover[] } {
  const seen = new Set<string>(), all = ids.flatMap((id): Mover[] => { const i = byId.get(id), q = i && quoteOf(id), d = i && dayMove(i, q); if (!i || isPair(id) || d === undefined || !(q!.prev > 0) || seen.has(i.underlying)) return []; seen.add(i.underlying); return [{ i, pct: d / q!.prev * 100 }]; }).sort((a, b) => b.pct - a.pct);
  return { up: all.filter(m => m.pct > 0).slice(0, most), down: all.filter(m => m.pct < 0).reverse().slice(0, most) };
}
