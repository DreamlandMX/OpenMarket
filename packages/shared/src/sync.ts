/** 几台设备之间的同步，到哪一步了 */
export interface SyncState {
  /** 开着没有 */ on: boolean; phase: 'off' | 'connecting' | 'ready' | 'waiting' | 'stopped';
  /** 中转的地址 */ host?: string; /** 停下的原因 */ why?: SyncStop; /** 上次对上的时间 */ last?: number;
  /** 还没送出去的有几项 */ left: number; /** 现在连着几台，算上这台 */ devices: number; /** 太大或太多，没有放进来的 */ held: number; /** 这台设备上有邀请码，可以请朋友用同一个中转 */ invite?: boolean;
}
export type SyncStop = 'code' | 'token' | 'gone' | 'full' | 'clock' | 'bad' | /** 今天的次数用完了，过一阵自己再试 */ 'busy';
export const SYNC_OFF: SyncState = { on: false, phase: 'off', left: 0, devices: 0, held: 0 };
const HOST = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/, HERE = /^(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$/, SECRET = /^[\w-]{43}$/;
/** 粘贴来的网址只留主机名。只连加密的地址，本机测试除外 */
export function relayHost(text: string): string | null { const h = text.trim().toLowerCase().replace(/^(?:https|wss):\/\//, '').replace(/\/.*$/, ''); return h.length <= 100 && (HOST.test(h) || HERE.test(h)) ? h : null; }
export const relayUrl = (host: string, room: string) => `${HERE.test(host) ? 'ws' : 'wss'}://${host}/v1/${room}`;
/** 二维码里的内容，也是恢复码。拿到它就能看到同步的全部内容 */
export const pairText = (host: string, secret: string) => `OMSYNC1.${host}.${secret}`;
export function readPair(text: string): { host: string; secret: string } | null { const m = /^OMSYNC1\.(.+)\.([^.]+)$/.exec(text.replace(/\s+/g, '')), host = m && relayHost(m[1]!); return host && host === m[1] && SECRET.test(m[2]!) ? { host, secret: m[2]! } : null; }
/** 给朋友用的：同一个中转，各开各的，互相看不到。里面是开通码，不是自己的密钥 */
export const inviteText = (host: string, code: string) => `OMJOIN1.${host}.${encodeURIComponent(code).replaceAll('.', '%2E')}`;
export function readInvite(text: string): { host: string; code: string } | null {
  const m = /^OMJOIN1\.(.+)\.([^.]+)$/.exec(text.replace(/\s+/g, '')), host = m && relayHost(m[1]!); if (!host || host !== m[1]) return null;
  try { const code = decodeURIComponent(m[2]!); return code.length <= 200 ? { host, code } : null; } catch { return null; }
}
