/** 页面用的是哪一版。每次打包，入口文件的名字都不一样 */
export const buildOf = (html: string) => /<script type="module"[^>]* src="([^"]+)"/.exec(html)?.[1];
/** 软件更新以后，还开着的旧页面要换成新的。连不上或者看不出来就先不动 */
export async function isStale(mine = document.querySelector('script[type=module][src]')?.getAttribute('src') ?? undefined) {
  try { const r = await fetch('/', { cache: 'no-store', signal: AbortSignal.timeout(4000) }); if (!r.ok) return false; const now = buildOf(await r.text()); return !!now && !!mine && now.split('?')[0] !== mine.split('?')[0]; } catch { return false; }
}
