/** 手机关着也收提醒：手机把自己的收信地址放进加密的同步，电脑触发提醒时直接送过去。不经过我们的服务器，也不花钱 */
export interface PushSub { endpoint: string; keys: { p256dh: string; auth: string }; /** 用哪把公钥订的。换过就要重新订 */ key: string; lang: 'zh' | 'en'; /** 手机上点了“试一下”的时间 */ test?: number }
/** 一组设备共用一对，任何一台电脑都能送 */
export interface PushKeys { pub: string; priv: string }
/** 手机收到的内容。字段名短，省流量 */
export interface PushNote { /** 标题 */ t: string; /** 正文 */ b: string; /** 同一次提醒只显示一条 */ id: string; at: number; symbol?: string; interval?: string }
export const PUSH_KEYS = 'push:keys';
export interface PushState { /** 手机订阅时要用的公钥。没有是还没和电脑连上过 */ key: string | null; /** 开着的有几台 */ phones: number; /** 这台设备自己的编号对应的 */ mine?: PushSub | undefined }
const B64 = /^[\w-]+$/, HOSTS = [/^fcm\.googleapis\.com$/, /^([\w-]+\.)*push\.apple\.com$/, /^([\w-]+\.)*push\.services\.mozilla\.com$/, /^([\w-]+\.)*notify\.windows\.com$/];
/** 只送给浏览器厂商自己的地址，别的一律不送 */
export function isPushUrl(v: unknown): v is string { const host = typeof v === 'string' && v.length <= 1000 && /^https:\/\/([a-z0-9.-]+)\/\S*$/.exec(v)?.[1]; return !!host && HOSTS.some(h => h.test(host)); }
const isKey = (v: unknown, n: number): v is string => typeof v === 'string' && v.length === n && B64.test(v);
export function isPushSub(v: unknown): v is PushSub {
  const s = v as PushSub | null; return !!s && typeof s === 'object' && isPushUrl(s.endpoint) && isKey(s.keys?.p256dh, 87) && isKey(s.keys?.auth, 22) && isKey(s.key, 87) && (s.lang === 'zh' || s.lang === 'en') && (s.test === undefined || Number.isFinite(s.test));
}
export function isPushKeys(v: unknown): v is PushKeys { const k = v as PushKeys | null; return !!k && typeof k === 'object' && isKey(k.pub, 87) && isKey(k.priv, 43); }
export const isPushId = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{8,64}$/.test(v) && v !== 'keys';
