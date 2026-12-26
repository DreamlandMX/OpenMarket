import { sendSettings } from '../lib/pageSettings.ts';
import { app } from '../lib/desktop.ts';
import { chooseLang, LANGS, savedLang } from '../lib/words.ts';

/** 中文和英文。换了以后页面会重新打开 */
export function LangPick() {
  const now = savedLang();
  return <div className="choice" role="group" aria-label="语言">{(Object.keys(LANGS) as (keyof typeof LANGS)[]).map(l => <button key={l} lang={l} className={l === now ? 'on' : ''} aria-pressed={l === now} onClick={() => void chooseLang(l, async () => { await sendSettings(); await app?.set({ lang: l }).catch(() => {}); })}>{LANGS[l]}</button>)}</div>;
}
