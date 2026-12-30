import type { Dict, Lang } from '../../../../packages/shared/src/words.ts';
import { LANG_KEY, pieces, sayLines, spanWords, translate } from '../../../../packages/shared/src/words.ts';

/* 界面语言。源码里只写中文，打包时 apps/web/words 把每句中文换成这里的 t 和 tx。
   换语言要重新打开页面，因为很多文字在模块加载时就定了 */
let dict: Dict | null = null;
/** 现在是英文界面 */
export let EN = false;
export const LANGS: Record<Lang, string> = { zh: '\u4e2d\u6587', en: 'English' };
export const savedLang = (): Lang => { try { return localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'zh'; } catch { return 'zh'; } };
/** 要在加载别的模块之前调用 */
export async function loadWords() {
  if (savedLang() !== 'en') return; dict = (await import('../../../../packages/shared/src/en.json', { with: { type: 'json' } })).default; EN = true; document.documentElement.lang = 'en';
}
export const t = (key: string, args?: readonly unknown[]): string => dict ? translate(dict, key, args) : args ? translate({}, key, args) : key;
/** 夹着标签的一句话，拆成几段 */
export const tx = (key: string, args: readonly unknown[] = []): any[] => pieces(dict ?? {}, key, args);
/** 后台和脚本送来的整句中文，比如错误说明、提醒内容和品种名 */
export const say = (text: string) => !text ? text : dict ? sayLines(dict, text) : spanWords(text);
/** 只换词表里正好有的 */
export const word = (text: string) => dict?.[text] ?? text;
/** 存好、送到后台，再重新打开页面 */
export async function chooseLang(lang: Lang, send: () => Promise<void>) {
  if (lang === savedLang()) return; if (lang === 'zh') localStorage.removeItem(LANG_KEY); else localStorage.setItem(LANG_KEY, lang); await send(); location.reload();
}
/** 自带的那张自选表和分组。英文界面里显示英文，存回去还是原来的字；自己取的名字不动 */
const HOUSE = ['自选列表', '#股票', '#指数和商品', '#加密货币'];
export const house = (s: string) => HOUSE.includes(s) ? word(s) : s;
export const houseBack = (s: string) => HOUSE.find(h => word(h) === s) ?? s;
