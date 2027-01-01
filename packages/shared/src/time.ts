const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;

/** 菜单里现成的周期 */
export const INTERVALS = ['1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '8h', '12h', '1d', '3d', '1w', '1M'] as const;
export type Unit = 'm' | 'h' | 'd' | 'w' | 'M';
/** 数字加单位，数字可以自己定 */
export type Interval = `${number}${Unit}`;
/** 每种单位最大填到多少 */
export const MAX_SPAN = { m: 1440, h: 24, d: 365, w: 52, M: 12 } as const satisfies Record<Unit, number>;
/** 60 分和 1 时是同一个周期，统一写成大的单位，免得存两份、菜单里出现两次。填得不对时返回 undefined */
export function intervalOf(n: number, unit: Unit): Interval | undefined {
  if (!Number.isInteger(n) || n < 1 || n > MAX_SPAN[unit]) return;
  if (unit === 'm' && n % 60 === 0) return intervalOf(n / 60, 'h');
  if (unit === 'h' && n % 24 === 0) return intervalOf(n / 24, 'd');
  if (unit === 'd' && n === 7) return '1w';
  return `${n}${unit}`;
}
export const isInterval = (v: unknown): v is Interval => { const m = typeof v === 'string' ? /^([1-9]\d{0,3})([mhdwM])$/.exec(v) : null; return !!m && intervalOf(Number(m[1]), m[2] as Unit) === v; };

const UNIT = { m: MIN, h: HOUR, d: DAY, w: 7 * DAY, M: 31 * DAY } as const;

/** 周期长度。月线取 31 天，只用来估算范围，不用来对齐。 */
export const intervalMs = (i: Interval) => parseInt(i) * UNIT[i.at(-1) as keyof typeof UNIT];

/** 所在 K 线的开盘时间，UTC。分钟和小时每天 0 点重新起算，周线从周一开始，月线每年 1 月重新起算。除不尽时，当天或当年最后一根会短一些 */
export function floorTime(i: Interval, t: number): number {
  const unit = i.at(-1), n = parseInt(i), ms = intervalMs(i);
  if (unit === 'M') { const d = new Date(t); return Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / n) * n, 1); }
  // 1970-01-01 是周四，第一个周一是 1 月 5 日
  const offset = unit === 'w' ? 4 * DAY : unit === 'd' ? 0 : Math.floor(t / DAY) * DAY;
  return Math.floor((t - offset) / ms) * ms + offset;
}

/** 紧接着的下一根 K 线的开盘时间，参数是某根 K 线的开盘时间 */
export function nextTime(i: Interval, open: number): number {
  const unit = i.at(-1), n = parseInt(i);
  if (unit === 'M') { const d = new Date(open); return Date.UTC(d.getUTCFullYear(), Math.min(12, d.getUTCMonth() + n), 1); }
  return unit === 'm' || unit === 'h' ? Math.min(open + intervalMs(i), (Math.floor(open / DAY) + 1) * DAY) : open + intervalMs(i);
}

/** 用哪个现成的小周期合成，挑能整除的里面最大的。本来就有的返回 undefined。missing 是数据源不提供的 */
export function baseOf(i: Interval, missing: readonly Interval[] = []): Interval | undefined {
  const has = (x: Interval) => !missing.includes(x); if (INTERVALS.includes(i as (typeof INTERVALS)[number]) && has(i)) return;
  if (/[dwM]$/.test(i)) return i !== '1d' && has('1d') ? '1d' : /* 日线不从 UTC 零点分的几家，用小时线合成 */ INTERVALS.findLast(x => /[mh]$/.test(x) && has(x)) ?? '1m';
  return INTERVALS.findLast(x => /[mh]$/.test(x) && has(x) && intervalMs(x) < intervalMs(i) && intervalMs(i) % intervalMs(x) === 0) ?? '1m';
}
/** 按长短排，去掉重复 */
export const sortIntervals = (all: readonly Interval[]) => [...new Set(all)].sort((a, b) => intervalMs(a) - intervalMs(b));
