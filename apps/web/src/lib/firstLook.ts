import { LANG_KEY } from '../../../../packages/shared/src/words.ts';

/** 第一次用时，语言和深浅色跟着系统。用过的人不动：这里或后台存过任何一项设置，就算用过 */
export function firstLook(box: Pick<Storage, 'length' | 'key' | 'setItem'>, had: boolean, lang: string, light: boolean): boolean {
  if (had || Array.from({ length: box.length }, (_, i) => box.key(i)).some(k => k?.startsWith('om.'))) return false;
  if (!/^zh\b/i.test(lang)) box.setItem(LANG_KEY, 'en'); if (light) box.setItem('om.view', JSON.stringify({ theme: 'light', version: 3 })); return true;
}
