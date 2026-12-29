import type { Instrument } from './types.ts';

/** 同一个东西，各家的叫法不一样。前面的写法统一成后面的 */
const SAME: Record<string, string> = Object.fromEntries(`GOLD:XAU SILVER:XAG PLATINUM:XPT PALLADIUM:XPD BRENTOIL:BZ UKOIL:BZ USOIL:CL WTI:CL NGAS:NATGAS NG:NATGAS XCU:COPPER ALUMINIUM:ALUMINUM XAL:ALUMINUM XNI:NICKEL XPB:LEAD XZN:ZINC
XYZ100:NDX100 NAS100:NDX100 US100:NDX100 USTECH100:NDX100 SPX500:SP500 US500:SP500 SPX:SP500 JPN225:JP225 HK50:HSI DJI:US30 DJ30:US30 DOWJONES:US30 RUT:US2000 RTY:US2000 RUSSELL2000:US2000 DAX:GER40 DE40:GER40 FTSE:UK100 FTSE100:UK100 EUR:EURUSD GBP:GBPUSD JPY:USDJPY BRL:USDBRL
SKHX:SKHYNIX SMSN:SAMSUNG ANTHROPIC:ANT ANTH:ANT OAI:OPENAI KLSH:KALSHI KRAK:KRAKEN POLY:POLYMARKET HK0700:TENCENT HK1810:XIAOMI HK0992:LENOVO CATERPILLAR:CAT HONHAI:FOXCONN MOONSHOT:KIMI`.split(/\s+/).map(x => x.split(':') as [string, string]));
/** 不是加密货币的，统一成同一个叫法 */
export const sameAsset = (code: string) => SAME[code] ?? code;
/** 是不是同一个标的。1000BONK、kPEPE 是按一千个报价，还是同一个币。股票、加密货币和别的分开比，因为有重名 */
export const assetKey = (i: Pick<Instrument, 'kind' | 'underlying'>) => i.kind.startsWith('crypto') ? `c ${i.underlying.replace(/^(1000000|1000|1M|k)(?=[A-Z])/, '')}` : `${i.kind.startsWith('stock') ? 's' : 'o'} ${sameAsset(i.underlying)}`;
