import type { Instrument } from './types.ts';

/** 美股时段。night 是周日到周五的夜盘，closed 是周末、假日和提前收盘后的空档 */
export type UsPhase = 'pre' | 'regular' | 'post' | 'night' | 'closed';
export const PHASE_LABEL: Record<UsPhase, string> = { pre: '盘前', regular: '盘中', post: '盘后', night: '夜盘', closed: '休市' };

const DAY = 864e5, clock = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
/** 纽约墙上的时间，当成 UTC 来表示 */
const wall = (t: number) => { const p = Object.fromEntries(clock.formatToParts(t).map(x => [x.type, +x.value])); return Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!); };
/** 反过来：纽约墙上的时间是哪一刻 */
export const nyTime = (w: number) => { const t = w + (w - wall(w)); return t + (w - wall(t)); };

const shifts = new Map<number, number>();
/** 纽约比 UTC 早多少。每小时只算一次 */
const shiftAt = (t: number) => { const h = Math.floor(t / 36e5); let v = shifts.get(h); if (v === undefined) { if (shifts.size > 50_000) shifts.clear(); shifts.set(h, v = wall(h * 36e5) - h * 36e5); } return v; };
/** 算在哪个交易日里，从纽约 9:30 开始算一天 */
export const usDay = (t: number) => Math.floor((t + shiftAt(t) - 9.5 * 36e5) / DAY);

const easter = (y: number) => { const a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - (b >> 2) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30, l = (32 + 2 * (b % 4) + 2 * (c >> 2) - h - c % 4) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114; return Date.UTC(y, Math.floor(n / 31) - 1, n % 31 + 1); };
/** 某月第几个星期几，n 是 -1 时取最后一个 */
const nth = (y: number, m: number, week: number, n: number) => { if (n < 0) { const e = new Date(Date.UTC(y, m + 1, 0)); return +e - (e.getUTCDay() - week + 7) % 7 * DAY; } const s = new Date(Date.UTC(y, m, 1)); return +s + ((week - s.getUTCDay() + 7) % 7 + (n - 1) * 7) * DAY; };
/** 遇到周六提前到周五，遇到周日推到周一 */
const observed = (t: number) => { const d = new Date(t).getUTCDay(); return d === 6 ? t - DAY : d === 0 ? t + DAY : t; };
const holidays = (y: number) => { const first = Date.UTC(y, 0, 1); return [
  // 元旦遇到周六时不补休
  new Date(first).getUTCDay() === 6 ? 0 : observed(first), nth(y, 0, 1, 3), nth(y, 1, 1, 3), easter(y) - 2 * DAY, nth(y, 4, 1, -1), observed(Date.UTC(y, 5, 19)), observed(Date.UTC(y, 6, 4)), nth(y, 8, 1, 1), nth(y, 10, 4, 4), observed(Date.UTC(y, 11, 25))]; };
/** 这一年美股不开门的日子和提前收盘的日子。d 是当天 0 点（UTC 表示的纽约日期） */
export function usDaysOff(y: number): { d: number; early: boolean; name: string }[] {
  const names = ['元旦', '马丁·路德·金日', '总统日', '耶稣受难日', '阵亡将士纪念日', '六月节', '独立日', '劳动节', '感恩节', '圣诞节'], shut = holidays(y).flatMap((d, n) => d ? [{ d, early: false, name: names[n]! }] : []), short = [[Date.UTC(y, 6, 3), '独立日前一天'], [nth(y, 10, 4, 4) + DAY, '感恩节后一天'], [Date.UTC(y, 11, 24), '平安夜']] as const;
  return [...shut, ...short.flatMap(([d, name]) => closeHour(d) === 13 ? [{ d, early: true, name }] : [])].sort((a, b) => a.d - b.d);
}
/** 这一天几点收盘，不开市是 0。d 是当天 0 点 */
function closeHour(d: number): number {
  const at = new Date(d), y = at.getUTCFullYear(), w = at.getUTCDay();
  if (w === 0 || w === 6 || holidays(y).includes(d)) return 0;
  return d === nth(y, 10, 4, 4) + DAY || d === Date.UTC(y, 11, 24) || d === Date.UTC(y, 6, 3) ? 13 : 16;
}
/** 现在是什么时段，以及最近一次正常收盘的时间 */
export function usSession(now: number): { phase: UsPhase; close: number } {
  const w = wall(now), day = Math.floor(w / DAY) * DAY, h = (w - day) / 36e5, end = closeHour(day);
  let d = day; while (!closeHour(d) || (d === day && h < end)) d -= DAY;
  const phase: UsPhase = h >= 20 ? closeHour(day + DAY) ? 'night' : 'closed' : !end ? 'closed' : h < 4 ? 'night' : h < 9.5 ? 'pre' : h < end ? 'regular' : h < end + 4 ? 'post' : 'closed';
  return { phase, close: nyTime(d + closeHour(d) * 36e5) };
}

/** 今天几点开盘，只在盘中用 */
export const usOpen = (now: number) => nyTime(Math.floor(wall(now) / DAY) * DAY + 9.5 * 36e5);
/** 现在这个时段到什么时候结束 */
let ends = { from: 0, to: 0 };
export function usPhaseEnd(now: number): number {
  // 页面上好几处一直在问，同一个时段里答案不变
  if (now >= ends.from && now < ends.to) return ends.to;
  const { phase } = usSession(now), today = Math.floor(wall(now) / DAY) * DAY;
  for (let d = today; d < today + 14 * DAY; d += DAY) for (const h of [0, 4, 9.5, 13, 16, 17, 20]) { const t = nyTime(d + h * 36e5); if (t > now && usSession(t).phase !== phase) { ends = { from: now, to: t }; return t; } }
  return now + DAY;
}

/** 一段的涨跌：从 from 那一刻的价到 to 那一刻的价。to 空着是到现在 */
export interface UsPart { phase: Exclude<UsPhase, 'closed'>; from: number; to: number | undefined }
/** 最近这一轮的每一段，先发生的在前。盘中和前一天收盘比，盘后、夜盘和盘前都和最近一次收盘比 */
export function usParts(now: number): UsPart[] {
  const { phase, close } = usSession(now), day = Math.floor(wall(now) / DAY) * DAY, late = close + 4 * 36e5, open = nyTime(day + 9.5 * 36e5), dawn = nyTime(day + 4 * 36e5);
  const part = (p: UsPart['phase'], to: number): UsPart => ({ phase: p, from: close, to: p === phase ? undefined : to });
  if (phase === 'regular') return [part('post', late), part('night', dawn), part('pre', open), part('regular', now)];
  return [{ phase: 'regular', from: usSession(close - 1).close, to: close }, part('post', late), ...phase === 'night' || phase === 'pre' ? [part('night', dawn)] : [], ...phase === 'pre' ? [part('pre', open)] : []];
}

/** 接下来两次正常收盘的时间 */
export function usCloses(now: number): [number, number] {
  const w = wall(now), out: number[] = []; let d = Math.floor(w / DAY) * DAY;
  for (; out.length < 2; d += DAY) { const h = closeHour(d); if (h && d + h * 36e5 > w) out.push(nyTime(d + h * 36e5)); }
  return out as [number, number];
}

/** 在别的国家上市或者没有上市，不按美股时间 */
const ELSEWHERE = new Set(('ADVANTEST AMEC ANDURIL ANT BHARTIARTL BYD CAMBRICON CXMT DOOSBOT DOOSENER ELICE FASTRETAILING GIGADEV GIGADEVICE HANMI HDFCBANK HINDUNILVR HONHAI HYUNDAI IBIDEN ICICIBANK ITC JIO JPMUFG JPSONY KAKAO KIA KIOXIA KUAISHOU LASERTEC LGELECTRONICS LGENERGY LT '
  + 'MEDIATEK MEITUAN MINIMAX MOONSHOT MURATA NANYA NAVER NETEASE OPENAI POLYMARKET POPMART RELIANCE SAMSUNG SAMSUNGEM SBIN SHEIN SKHX SKHYNIX SMIC SMSN SOFTBANK SSBIOLOGICS SUMIELEC TAIYOYUDEN TCS TENCENT TOKYOEL TOYOTA TWASX TWDELTA TWTSM TWUMC UNITREE WALSIN WINBOND FOXCONN LENOVO TSMC HITACHI KEYENCE NINTENDO KIMI DEEPSEEK NEURALINK KALSHI KRAKEN STRIPE RAMP ACCELINK AKESO ANTA BEIGENE BIREN BIWIN BLUEFOCUS BOE CATL CITIC CJS CMOC DEEPTECH DEMINGLI DSBJ EOPTOLINK FENGHUA FII GD GEELY HENGRUI HHGRACE HPSP HUAGONGTECH HYGON IEIT ILUVATAR JUNZHENG JUSUNG KBLAM LAOPU LONGSYS LUXSHARE MIDEA MONTAGE MOUTAI NAURA PERIC PUYA SHENHUA SHTECH SINOCERA SKSQUARE SUNAC SUNGROW SYTECH TAIJI TONGGUAN TUNGSTEN TW88 UBTECH UNIS WANGSU WUXIAPPTEC WUXIBIO XIECHUANG XUNCE YANGTZE YJTECH YOFC YONGDING ZIJINMINING DANGOTE TRAHK XIAOMI YAGEO ZHIPU ZHONGJI').split(' '));
/** 美股公司：合约和正股都算。看财报、分红这些公司的事时用 */
export const isUsShare = (i: Pick<Instrument, 'kind' | 'underlying' | 'abroad'>) => i.kind === 'stock' || isUsStock(i);
export const isUsStock = (i: Pick<Instrument, 'kind' | 'underlying' | 'abroad'>) => i.kind === 'stock-perp' && !i.abroad && !/HKD$/.test(i.underlying) && !ELSEWHERE.has(i.underlying);
