import { intervalOf, MAX_SPAN, type Interval, type Unit } from '@om/shared';

const UNITS: Record<string, Unit> = { '': 'm', m: 'm', 分: 'm', 分钟: 'm', h: 'h', H: 'h', 时: 'h', 小时: 'h', d: 'd', D: 'd', 天: 'd', 日: 'd', w: 'w', W: 'w', 周: 'w', M: 'M', 月: 'M', 个月: 'M' };
const NAMES: Record<Unit, string> = { m: '分钟', h: '小时', d: '天', w: '周', M: '个月' };
/** 直接打的周期：只写数字是分钟，后面可以加单位，M 是月、m 是分。word 是说它根本不像周期，拿去搜品种 */
export function readInterval(text: string): { interval: Interval } | { bad: string } | { word: string } | null {
  const t = text.trim(); if (!t) return null; if (/^\d+\s*(s|S|sec|秒|秒钟)$/.test(t)) return { bad: '没有秒的周期，最小是 1 分钟' }; const m = /^(\d+)\s*(.*)$/.exec(t), unit = m ? UNITS[m[2]!] : undefined; if (!m || unit === undefined) return { word: t };
  const interval = intervalOf(Number(m[1]), unit); return interval ? { interval } : { bad: `${NAMES[unit]}只能填 1 到 ${MAX_SPAN[unit]}` };
}
