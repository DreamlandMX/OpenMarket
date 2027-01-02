/** 一句更新说明，中文和英文 */
/** 最后一项写的是只有电脑版或手机版才有，两边都有的不写 */
export type ReleaseLine = readonly [zh: string, en: string, only?: 'desktop' | 'mobile'];
export interface Release { version: string; /** 2026-12-28 */ date: string; new?: ReleaseLine[]; fix?: ReleaseLine[]; note?: ReleaseLine[] }
export type UpdatePhase = /** 没有新版，或者还没查过 */ 'idle' | 'checking' | /** 有新版，还没下载 */ 'found' | 'downloading' | /** 下载好了，等着重启 */ 'ready' | 'installing';
/** 隔几个小时检查一次 */
export const UPDATE_EVERY = [1, 6, 24, 168] as const;
/** 怎么更新，在设置里选 */
export interface UpdatePrefs { /** 自动检查 */ auto: boolean; every: typeof UPDATE_EVERY[number]; /** 测试版会更早收到新功能，也更容易有问题 */ channel: 'stable' | 'beta'; /** 有新版本时弹窗。关掉以后只有底栏的按钮 */ pop: boolean; /** 查到就自己下载 */ download: boolean; /** 下载好以后，等电脑没人用时自己重启装上 */ restart: boolean }
export const UPDATE_USUAL: UpdatePrefs = { auto: true, every: 6, channel: 'stable', pop: true, download: false, restart: false };
/** 只留下认得的几项 */
export function readUpdatePrefs(v: unknown): Partial<UpdatePrefs> {
  if (!v || typeof v !== 'object') return {}; const from = v as Record<string, unknown>, out: Partial<UpdatePrefs> = {};
  for (const k of ['auto', 'pop', 'download', 'restart'] as const) if (typeof from[k] === 'boolean') out[k] = from[k];
  const every = UPDATE_EVERY.find(x => x === from.every); if (every) out.every = every; if (from.channel === 'stable' || from.channel === 'beta') out.channel = from.channel; return out;
}
/** 软件外壳查更新的情况，软件窗口和网页看到的是同一份 */
export interface UpdateState { /** 现在这一版 */ version: string; phase: UpdatePhase; prefs: UpdatePrefs; /** 新版的版本号 */ next?: string; /** 新版和中间跳过的每一版，最新的在前 */ notes?: Release[]; /** 下载了百分之几 */ percent?: number; /** offline 连不上，download 没下完，checksum 校验不对，install 没装上，或者一句话 */ error?: string; /** 上次查到结果的时间 */ checked?: number; /** 刚更新完，还没看过说明 */ fresh?: boolean; /** 这一版点过“以后再说”，不再弹出来，底栏的按钮还在 */ later?: boolean }
export const UPDATE_ACTS = ['check', 'download', 'install', 'seen', 'later'] as const;
export type UpdateAct = typeof UPDATE_ACTS[number];

export const isVersion = (v: unknown): v is string => typeof v === 'string' && /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(v);
/** 小修的版本写成四段。安装程序只认三段，里面把最后两段合在一起：0.2.901 就是 0.2.9.1 */
export const sayVersion = (v: string) => v.replace(/^(\d+\.\d+)\.(\d+)(\d\d)$/, (_, a: string, b: string, c: string) => `${a}.${b}.${Number(c)}`);
/** a 比 b 新 */
export const newer = (a: string, b: string) => { const [x, y] = [a, b].map(v => v.split('.').map(Number)) as [number[], number[]]; for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i]! > y[i]!; return false; };
const lines = (v: unknown): ReleaseLine[] => Array.isArray(v) ? v.filter((l): l is [string, string] => Array.isArray(l) && (l.length === 2 || l.length === 3 && (l[2] === 'desktop' || l[2] === 'mobile')) && l.every(t => typeof t === 'string' && !!t.trim() && t.length <= 500)).slice(0, 30) : [];
/** 说明是从网上取来的，格式不对的不要 */
export function readReleases(v: unknown): Release[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 200).flatMap((r): Release[] => {
    if (!r || !isVersion(r.version) || typeof r.date !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(r.date)) return []; const out: Release = { version: r.version, date: r.date };
    for (const k of ['new', 'fix', 'note'] as const) { const l = lines(r[k]); if (l.length) out[k] = l; } return [out];
  }).sort((a, b) => newer(a.version, b.version) ? -1 : 1);
}
