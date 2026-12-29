import { useSyncExternalStore } from 'react';
import type { Interval } from '@om/shared';
import { EN } from './words.ts';

const DAY = 864e5, p = (n: number) => String(n).padStart(2, '0');
/** 图上和各个面板用哪里的时间，只放主要交易所的。id 空的是电脑的时区 */
export const ZONES = {
  utc: { name: 'UTC', id: 'UTC' }, exchange: { name: '跟随交易所', id: '' }, local: { name: '本机时间', id: '' },
  'los-angeles': { name: '洛杉矶', id: 'America/Los_Angeles' }, chicago: { name: '芝加哥', id: 'America/Chicago' }, 'new-york': { name: '纽约', id: 'America/New_York' },
  london: { name: '伦敦', id: 'Europe/London' }, frankfurt: { name: '法兰克福', id: 'Europe/Berlin' },
  singapore: { name: '新加坡', id: 'Asia/Singapore' }, beijing: { name: '上海', id: 'Asia/Shanghai' }, 'hong-kong': { name: '香港', id: 'Asia/Hong_Kong' }, tokyo: { name: '东京', id: 'Asia/Tokyo' }, sydney: { name: '悉尼', id: 'Australia/Sydney' },
} as const;
export type Zone = keyof typeof ZONES;
const KEY = 'om.zone', heard = new Set<() => void>();
export const savedZone = (): Zone => { try { const v = window.localStorage.getItem(KEY); return v && Object.hasOwn(ZONES, v) ? v as Zone : 'local'; } catch { return 'local'; } };
let zone: Zone = savedZone();
/** 选了跟随交易所时用的时区：美股用纽约，全天交易的用 UTC */
let exchange = 'UTC';
export const currentZone = () => zone;
/** 空的是电脑的时区 */
export const currentZoneId = (): string => zone === 'exchange' ? exchange : ZONES[zone].id;
/** 正在看的品种换了就告诉这里 */
export function setExchange(us: boolean) { const id = us ? 'America/New_York' : 'UTC'; if (id === exchange) return; exchange = id; if (zone !== 'exchange') return; known.clear(); parts = null; heard.forEach(f => f()); }
export function setZone(z: Zone) { if (z === zone) return; zone = z; known.clear(); parts = null; try { window.localStorage.setItem(KEY, z); } catch { /* 存不了就只在这次有效 */ } heard.forEach(f => f()); }
/** 日期写成什么样。iso 是一直以来的写法 */
export const DATE_FORMATS = { iso: '年-月-日', slash: '年/月/日', han: '年月日', us: '月/日/年', eu: '日/月/年', dot: '日.月.年' } as const;
export type DateFormat = keyof typeof DATE_FORMATS;
export interface DateLook { date: DateFormat; /** 上午和下午，不用 24 小时 */ hour12: boolean; /** 十字线和表格里的日期带星期几 */ weekday: boolean }
export const USUAL_DATES: DateLook = { date: 'iso', hour12: false, weekday: false };
let dates = USUAL_DATES, rev = 0;
/** 由图表设置决定，见 App.tsx */
export function setDates(d: DateLook) { if (d.date === dates.date && d.hour12 === dates.hour12 && d.weekday === dates.weekday) return; dates = { date: d.date, hour12: d.hour12, weekday: d.weekday }; rev++; heard.forEach(f => f()); }
/** 组件里写了时间就要用它，换时区或日期写法时才会重画 */
export const useZone = () => { useSyncExternalStore(f => { heard.add(f); return () => { heard.delete(f); }; }, () => `${zone} ${currentZoneId()} ${rev}`); return zone; };
/** 日线、周线、月线都从 UTC 0 点开始，日期按 UTC 写才对。分钟和小时用选中的时区 */
export const isWhole = (i: Interval) => /[dwM]$/.test(i);
/** 图表库的时区。空的是电脑的时区 */
export const zoneOf = (i: Interval) => isWhole(i) ? 'UTC' : currentZoneId();
/** 只有 K 线时间、不知道周期时用 */
export const allWhole = (times: ArrayLike<number>) => { for (let i = 0; i < times.length; i++) if (times[i]! % DAY) return false; return times.length > 0; };

/** 离 UTC 多少毫秒。夏令时只在整点切换，所以同一小时只算一次 */
const known = new Map<number, number>();
let parts: Intl.DateTimeFormat | null = null;
function offset(t: number): number {
  if (!currentZoneId()) return -new Date(t).getTimezoneOffset() * 6e4;
  const hour = Math.floor(t / 36e5), had = known.get(hour); if (had !== undefined) return had;
  parts ??= new Intl.DateTimeFormat('en-US', { timeZone: currentZoneId(), hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric' });
  const v: Record<string, number> = {}; for (const x of parts.formatToParts(hour * 36e5)) v[x.type] = Number(x.value);
  const off = Date.UTC(v.year!, v.month! - 1, v.day!, v.hour!) - hour * 36e5; if (known.size > 5000) known.clear(); known.set(hour, off); return off;
}
/** 选中时区里的年月日时分秒 */
const iso = (t: number) => new Date(t + offset(t)).toISOString();

export const day = (t: number, whole: boolean) => (whole ? new Date(t).toISOString() : iso(t)).slice(0, 10);
export const clock = (t: number) => iso(t).slice(11, 16);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const monthOf = (y: string, m: string) => EN ? `${MON[+m - 1]} ${y}` : `${y}年${+m}月`;
/** 上面两个给程序用，写法固定。下面这些是给人看的，跟着图表设置走 */
const dress = (ymd: string, f = dates.date) => { const [y, m, d] = ymd.split('-') as [string, string, string]; return f === 'slash' ? `${y}/${m}/${d}` : f === 'han' ? EN ? `${MON[+m - 1]} ${+d}, ${y}` : `${y}年${+m}月${+d}日` : f === 'us' ? `${m}/${d}/${y}` : f === 'eu' ? `${d}/${m}/${y}` : f === 'dot' ? `${d}.${m}.${y}` : ymd; };
const half = (hms: string) => { if (!dates.hour12) return hms; const h = +hms.slice(0, 2); return EN ? `${h % 12 || 12}${hms.slice(2)} ${h < 12 ? 'AM' : 'PM'}` : `${h < 12 ? '上午' : '下午'} ${h % 12 || 12}${hms.slice(2)}`; };
export const weekdayOf = (t: number, whole: boolean) => { const n = new Date(`${day(t, whole)}T00:00Z`).getUTCDay(); return EN ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][n]! : `周${[...'日一二三四五六'][n]}`; };
/** week 是带不带星期几，不写就看设置 */
export const showDay = (t: number, whole: boolean, week = dates.weekday) => (week ? `${weekdayOf(t, whole)} ` : '') + dress(day(t, whole));
export const showClock = (t: number) => half(clock(t));
export const seconds = (t: number) => half(iso(t).slice(11, 19));
export const stamp = (t: number, whole: boolean) => whole ? showDay(t, true, false) : `${showDay(t, false, false)} ${showClock(t)}`;
/** 设置里选了星期几就带上 */
export const fullStamp = (t: number, whole: boolean) => whole ? showDay(t, true) : `${showDay(t, false)} ${showClock(t)}`;
/** 设置里给每种写法举的例子 */
export const sampleDay = (f: DateFormat, t: number) => dress(day(t, false), f);
/** 图表库要写在横轴和十字线上的时间。template 是它自己的写法 */
export function axisDate(t: number, template: string, cross: boolean, whole: boolean): string {
  const ymd = day(t, whole), [y, m, d] = ymd.split('-') as [string, string, string], f = dates.date, time = whole ? '' : template.includes('ss') ? seconds(t) : showClock(t);
  if (cross) return [template.includes('DD') || whole ? showDay(t, whole) : f === 'han' ? monthOf(y, m) : `${y}-${m}`, template.includes('HH') ? time : ''].filter(Boolean).join(' ');
  if (template === 'YYYY') return y;
  if (template === 'YYYY-MM') return f === 'han' ? monthOf(y, m) : f === 'slash' ? `${y}/${m}` : f === 'us' || f === 'eu' ? `${m}/${y}` : f === 'dot' ? `${m}.${y}` : `${y}-${m}`;
  if (template === 'MM-DD') return f === 'han' ? EN ? `${MON[+m - 1]} ${+d}` : `${+m}月${+d}日` : f === 'slash' || f === 'us' ? `${m}/${d}` : f === 'eu' ? `${d}/${m}` : f === 'dot' ? `${d}.${m}` : `${m}-${d}`;
  return template.startsWith('HH') ? time : [dress(ymd), template.includes('HH') ? time : ''].filter(Boolean).join(' ');
}
/** 日期时间输入框里的写法 */
export const inputStamp = (t: number) => Number.isFinite(t) ? iso(t).slice(0, 16) : '';
/** 时区写成 UTC−5 */
const utc = (m: number) => `UTC${m < 0 ? '−' : '+'}${Math.floor(Math.abs(m) / 60)}${m % 60 ? `:${p(Math.abs(m) % 60)}` : ''}`;
export const offsetName = (t: number) => utc(offset(t) / 6e4);
/** 列表里的写法，例如“纽约 UTC−5”，夏令时会跟着变 */
const zones = new Map<string, Intl.DateTimeFormat>(), clockOf = (id: string) => { let f = zones.get(id); if (!f) zones.set(id, f = new Intl.DateTimeFormat('en-US', { timeZone: id, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })); return f; };
export function zoneName(z: Zone, t = Date.now()): string {
  if (z === 'utc') return 'UTC'; if (z === 'exchange') return `${ZONES[z].name}（${exchange === 'UTC' ? 'UTC' : '纽约'}）`; if (z === 'local') return `${ZONES[z].name} ${utc(-new Date(t).getTimezoneOffset())}`;
  const v = Object.fromEntries(clockOf(ZONES[z].id!).formatToParts(t).map(x => [x.type, +x.value]));
  return `${ZONES[z].name} ${utc(Math.round((Date.UTC(v.year!, v.month! - 1, v.day!, v.hour!, v.minute!) - Math.floor(t / 6e4) * 6e4) / 6e4))}`;
}
/** 读日期输入框。日线以上选了哪天，就包含那天 */
export function parseStamp(text: string, whole: boolean): number {
  if (whole) return new Date(`${text}T23:59:59Z`).getTime(); if (!currentZoneId()) return new Date(text).getTime();
  const wall = new Date(`${text}Z`).getTime(); if (!Number.isFinite(wall)) return NaN;
  // 拨快那天跳过的一小时往后算，和浏览器自己的算法一样
  const a = wall - offset(wall), b = wall - offset(a); return offset(a) === offset(b) ? b : Math.max(a, b);
}
