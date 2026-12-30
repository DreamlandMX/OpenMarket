/* 手机时间不准时，K 线倒计时会没有，提醒也可能看错那一根。电脑版从回应头里读交易所的时间，网页读不到，所以手机直接问它们现在几点 */
import type { Clock } from '../../server/src/clock.ts';

type Body = Record<string, unknown>;
/** 每家把时间写在哪里，单位都是毫秒 */
const ASK: [string, (b: Body) => unknown][] = [
  ['https://api.bitget.com/api/v2/public/time', b => (b.data as Body | undefined)?.serverTime],
  ['https://data-api.binance.vision/api/v3/time', b => b.serverTime],
  ['https://api.gateio.ws/api/v4/spot/time', b => b.server_time],
];
/** 问一轮。连不上的不算，两家以上说的差不多才校准，规则在 clock.ts */
export const askTime = (clock: Clock, get: (url: string) => Promise<Response> = u => fetch(u, { cache: 'no-store', signal: AbortSignal.timeout(8000) })) => Promise.all(ASK.map(async ([url, read]) => {
  try { const sent = Date.now(), res = await get(url), got = Date.now(), at = Number(read(await res.json() as Body)); if (at > 0) clock.hear(new URL(url).host, new Date(at).toISOString(), sent, got); } catch { /* 连不上就下次再问 */ }
}));
