import type { InstrumentKind } from '@om/shared';

/** 后来接的几家，代码写法各不相同，换成大家熟悉的 */
const PLAIN: Record<string, string> = { NVIDIA: 'NVDA', TESLA: 'TSLA', COINBASE: 'COIN', ROBINHOOD: 'HOOD', ANTHROPIC: 'ANT', USOIL: 'CL', UKOIL: 'BZ', NGAS: 'NATGAS', NG: 'NATGAS', NAS100: 'NDX100', SPX500: 'SP500', HK50: 'HSI', JPN225: 'JP225', SILVER: 'XAG', GOLD: 'XAU', XCU: 'COPPER', XAL: 'ALUMINUM', XNI: 'NICKEL', XPB: 'LEAD', XZN: 'ZINC', HK0700: 'TENCENT', HK1810: 'XIAOMI', HK0992: 'LENOVO' };
/** 和加密货币重名的股票带 STOCK 后缀，例如 FSTOCK */
export const plainCode = (code: string) => { const c = code.toUpperCase().replace(/(?<=.)STOCK$/, ''); return PLAIN[c] ?? c; };

const COMMODITY = new Set('XAU XAG XPT XPD PAXG XAUT COPPER CL BZ NATGAS ALUMINUM NICKEL LEAD ZINC H100 B200 COCOA COFFEE CORN WHEAT SOYBEAN SUGAR COTTON'.split(' '));
const INDEX = new Set('NDX100 SP500 KR200 KOSPI HSI JP225 DXY US30 US2000 GER40 UK100 AUS200 TW88 VOLX GVZ BVOL EVOL HSCHKD'.split(' '));
const FX = new Set('EUR GBP JPY AUD CHF CAD NZD TRY BRL CNH MXN EURUSD GBPUSD USDJPY AUDUSD USDCHF USDCAD NZDUSD USDBRL USDTRY USDCNH USDC'.split(' '));
/** 先按代码认，认不出的按交易所给的分类 */
export const tradfiKind = (code: string, hint: InstrumentKind = 'stock-perp'): InstrumentKind => COMMODITY.has(code) ? 'commodity-perp' : INDEX.has(code) ? 'index-perp' : FX.has(code) ? 'fx-perp' : hint;
/** 价格最小变动对应几位小数 */
export const digitsOf = (step: number | string) => { const [m = '', e] = String(+step).split('e-'); return (m.split('.')[1]?.length ?? 0) + (e ? +e : 0); };
