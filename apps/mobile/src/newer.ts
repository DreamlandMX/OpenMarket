/* 安卓软件的更新：看 GitHub 上有没有新的安装包。下载和安装交给浏览器和系统 */
import { APK, shell } from './apk.ts';

const LIST = 'https://api.github.com/repos/DreamlandMX/OpenMarket/releases?per_page=30', FROM = 'https://github.com/DreamlandMX/OpenMarket/releases/download/', LOOKED = 'om.phone.looked', DAY = 864e5;
interface Release { draft?: boolean; prerelease?: boolean; body?: string; assets?: { name?: string; browser_download_url?: string }[] }
export interface Newer { version: string; url: string; /** 发布页上写的 */ body: string }
const parts = (v: string) => v.split('.').map(Number);
export const isNewer = (a: string, b: string) => { const x = parts(a), y = parts(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return (x[i] ?? 0) > (y[i] ?? 0); return false; };
/** 从发布记录里找比现在新的安装包，取最新的那个 */
export function newestOf(all: Release[], now: string): Newer | undefined {
  let best: Newer | undefined;
  for (const r of all) if (!r.draft && !r.prerelease) for (const a of r.assets ?? []) { const version = /^OpenMarket-Android-(\d+\.\d+\.\d+)\.apk$/.exec(a.name ?? '')?.[1], url = a.browser_download_url; if (version && url?.startsWith(FROM) && isNewer(version, best?.version ?? now)) best = { version, url, body: r.body ?? '' }; }
  return best;
}
export async function newer(): Promise<Newer | undefined> {
  const { version } = await shell('info'), r = await shell('get', { url: LIST, method: 'GET', headers: { accept: 'application/vnd.github+json', 'user-agent': 'OpenMarket/1.0' } }); if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
  const all = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(r.data), c => c.charCodeAt(0)))) as Release[]; localStorage.setItem(LOOKED, String(Date.now())); return newestOf(all, version);
}
/** 每天最多自己看一次 */
export const lookDaily = async () => APK && Date.now() - Number(localStorage.getItem(LOOKED) ?? 0) > DAY ? newer().catch(() => undefined) : undefined;
