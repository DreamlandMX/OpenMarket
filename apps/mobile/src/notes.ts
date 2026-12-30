/* 新版改了什么。网页版看打包时放好的 news.json，安卓版看 GitHub 发布页上写的 */
export interface News { version: string; notes: string[] }
const HAN = /\p{Script=Han}/u;
/** 发布页是中英文写在一起的，只留现在用的语言里一条一条的 */
export const notesIn = (body: string, en: boolean) => body.split(/\r?\n/).flatMap(l => { const t = /^\s*[-*]\s+(.+)$/.exec(l)?.[1]?.replace(/[*_`]/g, '').trim(); return t && HAN.test(t) !== en ? [t] : []; }).slice(0, 30);
export async function webNews(en: boolean): Promise<News | undefined> {
  try { const r = await fetch(`news.json?${Date.now()}`, { cache: 'no-store' }); if (!r.ok) return; const v = await r.json() as { version: string; all: [string, string][] }; return { version: v.version, notes: v.all.map(x => x[en ? 1 : 0]) }; } catch { return; }
}
