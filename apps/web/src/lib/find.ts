import { assetKey, providersOf, sameAsset, type Instrument, type InstrumentKind } from '@om/shared';

/** 搜索里的分类：是什么、怎么交易、从哪来、哪种交易所 */
export type Cat = 'stock' | 'index' | 'commodity' | 'fx' | 'crypto';
export type Form = 'spot' | 'perp' | 'index' | 'share';
export type Venue = 'cex' | 'dex';
export const CATS: [Cat, string][] = [['stock', '股票'], ['index', '指数'], ['commodity', '商品'], ['fx', '外汇'], ['crypto', '加密货币']];
export const FORMS: [Form, string][] = [['spot', '现货'], ['perp', '永续合约'], ['index', '指数本身'], ['share', '市值占比']];
export const VENUES: [Venue, string, string][] = [['cex', '中心化交易所', 'Binance、Bitget 这类公司经营的'], ['dex', '链上交易所', 'Hyperliquid，成交记在链上']];
/** 来源的先后 */
export const SOURCES = ['binance', 'binancef', 'coinbase', 'coinbasef', 'okx', 'bybit', 'bitget', 'hl', 'mexc', 'gate', 'cboe'];

const CAT: Partial<Record<InstrumentKind, Cat>> = { stock: 'stock', index: 'index', 'stock-perp': 'stock', 'index-perp': 'index', 'commodity-perp': 'commodity', 'fx-perp': 'fx' };
export const catOf = (i: Pick<Instrument, 'kind'>): Cat => CAT[i.kind] ?? 'crypto';
export const formOf = (i: Pick<Instrument, 'kind'>): Form => i.kind === 'share' || i.kind === 'index' ? i.kind : i.kind.endsWith('-perp') ? 'perp' : 'spot';
const venueOf = (source: string): Venue => source === 'hl' ? 'dex' : 'cex';

export interface Chosen { cat?: Cat | undefined; form?: Form | undefined; source?: string | undefined; venue?: Venue | undefined }
export type Dim = keyof Chosen;
const TEST: { [D in Dim]: (i: Instrument, v: string) => boolean } = {
  cat: (i, v) => catOf(i) === v, form: (i, v) => formOf(i) === v, source: (i, v) => providersOf(i.id).includes(v), venue: (i, v) => providersOf(i.id).some(p => venueOf(p) === v),
};
const DIMS = Object.keys(TEST) as Dim[];
export const fits = (i: Instrument, p: Chosen, but?: Dim) => DIMS.every(d => d === but || p[d] === undefined || TEST[d](i, p[d]));
/** 别的条件不变，这一项选了它能剩几个 */
export const countOf = (all: readonly Instrument[], p: Chosen, dim: Dim, value: string) => all.reduce((n, i) => n + (fits(i, p, dim) && TEST[dim](i, value) ? 1 : 0), 0);

/** 搜索时常用的俗称。DOW 同时也是一只股票，所以不放进各家通用的对照表 */
const WORD: Record<string, string> = { DOW: 'US30', 'DOW JONES': 'US30', 道指: 'US30', 纳指: 'NDX100', NASDAQ: 'NDX100', RUSSELL: 'US2000', FEAR: 'VIX' };
/** 输的是另一家的叫法，例如输 gold 也能找到 XAU */
export const alike = (i: Instrument, q: string) => { const typed = q.trim().toUpperCase(), word = WORD[typed] ?? typed; return catOf(i) !== 'crypto' && i.underlying !== typed && sameAsset(i.underlying) === sameAsset(word); };
export interface Group { key: string; /** 最合适的一个 */ head: Instrument; /** 别家的，和别的计价货币的 */ rest: Instrument[] }
/** 同一个标的、同一种交易方式的归到一起，排在最前面的那个当代表 */
export function groupsOf(list: readonly Instrument[]): Group[] {
  const all = new Map<string, Group>();
  for (const i of list) { const key = i.kind === 'share' ? i.id : `${catOf(i)} ${formOf(i)} ${assetKey(i)}`, g = all.get(key); if (g) g.rest.push(i); else all.set(key, { key, head: i, rest: [] }); }
  return [...all.values()];
}
