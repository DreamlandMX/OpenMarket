import type { Instrument, SymbolId } from './types.ts';

/** 市值占比：比特币的市值占全部加密货币的百分之几。编号例："cap:BTC.D"。
 * 市值 = 价格 × 流通数量。数量用今天的，所以现在的数准，越往前越是估算 */
export const CAP = 'cap:';
/** 拿来算的几个币，前面是代码，后面是 CoinGecko 上的编号。其余的币跟着它们一起涨跌 */
export const CAP_COINS = [['BTC', 'bitcoin'], ['ETH', 'ethereum'], ['BNB', 'binancecoin'], ['XRP', 'ripple'], ['SOL', 'solana'], ['TRX', 'tron'], ['DOGE', 'dogecoin'], ['ADA', 'cardano']] as const;
export const CAP_LEGS = CAP_COINS.map(([code]) => `binance:${code}USDT`) as [SymbolId, ...SymbolId[]];
const SHARES: Record<string, { name: string; coin: number }> = { 'BTC.D': { name: '比特币市值占比', coin: 0 }, 'ETH.D': { name: '以太坊市值占比', coin: 1 }, 'SOL.D': { name: 'Solana 市值占比', coin: 4 }, TOTAL: { name: '加密货币总市值（十亿美元）', coin: -1 } };
export const CAP_IDS: SymbolId[] = Object.keys(SHARES).map(code => CAP + code);
/** 再往前，用今天的数量估出来差得太多，不画 */
export const CAP_START = Date.UTC(2022, 0, 1);

/** supply 是每个币的流通数量，次序和 CAP_COINS 一样；stable 是稳定币的总市值；other 是剩下那些币的总市值，和 alts（除比特币外那几个的市值）比 */
export interface Caps { supply: number[]; stable: number; other: number; alts: number; at: number }
/** 2026-12-25 的数，还没取到新的时用 */
const FIRST: Caps = { supply: [20124390.625, 122335083.28, 131507893.2, 63746614746, 596582139.26, 95105250605.9, 157204572859, 37615356118.9], stable: 284582676633, other: 159987614486, alts: 383261520000, at: Date.UTC(2026, 11, 25) };
const good = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
export const isCaps = (v: unknown): v is Caps => { const c = v as Caps; return !!c && typeof c === 'object' && Array.isArray(c.supply) && c.supply.length === CAP_COINS.length && c.supply.every(good) && [c.stable, c.other, c.alts, c.at].every(good); };
const short = (v: number) => { const digits = Math.min(10, Math.max(0, 5 - Math.floor(Math.log10(v)))); return String(+v.toFixed(digits)).includes('e') ? v.toFixed(digits) : String(+v.toFixed(digits)); };
/** 写成算式。数量都除以比特币的数量，这样数字短一些 */
export function capFormula(coin: number, { supply, stable, other, alts }: Caps): string {
  const btc = supply[0]!, lift = 1 + other / alts, all = supply.map((s, i) => { const letter = 'ABCDEFGH'[i]!; return i ? `${letter}*${short(s / btc * lift)}` : letter; });
  // 总市值：全部加起来，换成十亿美元
  if (coin < 0) return `(${all.join('+')}+${short(stable / btc)})*${short(btc / 1e9)}`;
  return `${coin ? `${'ABCDEFGH'[coin]}*${short(supply[coin]! / btc * 100)}` : 'A*100'}/(${all.join('+')}+${short(stable / btc)})`;
}
let now = FIRST;
export const setCaps = (c: Caps) => { now = c; };
export const isCap = (id: SymbolId) => id.startsWith(CAP);
const shareOf = (id: SymbolId) => isCap(id) && Object.hasOwn(SHARES, id.slice(CAP.length)) ? SHARES[id.slice(CAP.length)] : undefined;
export const capPair = (id: SymbolId) => { const s = shareOf(id); return s && { op: `=${capFormula(s.coin, now)}` as const, legs: CAP_LEGS }; };
export const capInstrument = (id: SymbolId, legs: [Instrument, ...Instrument[]]): Instrument => { const code = id.slice(CAP.length); return { id, code, name: shareOf(id)?.name ?? code, kind: 'share', underlying: code, priceTick: 0.001, pricePrecision: 3, volumePrecision: 0, session: '24x7', legs }; };
/** 图标用自己那个币的 */
export const capCoin = (id: SymbolId): { code: string; id: SymbolId } | undefined => { const s = shareOf(id); return s && s.coin >= 0 ? { code: CAP_COINS[s.coin]![0], id: CAP_LEGS[s.coin]! } : undefined; };
