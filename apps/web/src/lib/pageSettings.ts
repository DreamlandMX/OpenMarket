import { isPagePatch, type PagePatch, type PageSettings } from '@om/shared';
import { getSettings, patchSettings } from './api.ts';
import { tellElsewhere } from './elsewhere.ts';
import { Settle } from './settle.ts';

/** 这些只管一小会儿，不用备份 */
const SKIP = new Set(['om.recent']);
export const readSettings = (box: Storage = localStorage): PageSettings => Object.fromEntries(Array.from({ length: box.length }, (_, i) => box.key(i)!).filter(k => k.startsWith('om.') && !SKIP.has(k)).sort().map(k => [k, box.getItem(k)!]));
/** 换成备份里的，备份里没有的去掉 */
export function putSettings(v: PageSettings, box: Storage = localStorage) { for (const k of Object.keys(readSettings(box))) if (!(k in v)) box.removeItem(k); for (const [k, x] of Object.entries(v)) box.setItem(k, x); }
/** 从 was 到 now 改了哪几项，没改是 null */
export function changesOf(was: PageSettings, now: PageSettings): PagePatch | null {
  const set = Object.fromEntries(Object.entries(now).filter(([k, v]) => was[k] !== v)), drop = Object.keys(was).filter(k => !(k in now)); return Object.keys(set).length || drop.length ? { set, drop } : null;
}
/** 上次和后台一致时的版本。不以 om. 开头，免得把它自己也同步出去 */
const REV = 'openmarket-rev';
let last: PageSettings = {}, sending: Promise<void> | undefined;
const settle = new Settle(), mineNow = () => settle.read(readSettings(), last), touched = () => settle.touch(), TOUCHES = ['pointerdown', 'pointerup', 'keydown', 'input', 'change', 'wheel', 'drop'] as const;
/** 打开页面时先拿后台的设置，这样软件窗口和各个浏览器看到的是同一份。后台没存过，或者连不上，就用这里自己的 */
export async function takeSettings() {
  try { const { page, rev } = await getSettings(); if (!page) return; if (String(rev) !== localStorage.getItem(REV)) { putSettings(page); localStorage.setItem(REV, String(rev)); } last = page; settle.took(Object.keys(page)); } catch { /* 等连上以后再送 */ }
}
/** 把改过的设置交给后台。没变就不送，送不成下次再试 */
export function sendSettings(leaving = false): Promise<void> {
  const send = async () => { const now = mineNow(), patch = changesOf(last, now); if (!patch || !isPagePatch(patch)) return; try { const { was, rev } = await patchSettings(patch, leaving && JSON.stringify(patch).length < 60_000); last = now; settle.sent(patch.set);
    // 别处在这期间也改过，就不记版本，下次打开时整份重新拿
    const mine = localStorage.getItem(REV); localStorage.setItem(REV, mine === null && !was || mine === String(was) ? String(rev) : 'old'); } catch { /* 后台断开时等下一次 */ } };
  if (sending && !leaving) return sending; const mine = send().finally(() => { if (sending === mine) sending = undefined; }); return sending = mine;
}
/** 别处改了哪几项。这里也刚改过、还没送出去的不算，以这里的为准 */
export const theirs = (was: PageSettings, now: PageSettings, page: PageSettings) => new Set([...Object.keys(was), ...Object.keys(page)].filter(k => page[k] !== was[k] && now[k] === was[k]));
let taking: Promise<void> | undefined, again = false;
/** 别的窗口改了设置：先送出自己的，再拿回来用上 */
export function pullSettings(): Promise<void> {
  if (taking) { again = true; return taking; }
  const pull = async () => { do { again = false; await sendSettings(); try {
    const { page, rev } = await getSettings(); if (!page) return; const now = mineNow(), keys = theirs(last, now, page); for (const k of keys) if (k in page) localStorage.setItem(k, page[k]!); else localStorage.removeItem(k);
    last = page; settle.took(keys); localStorage.setItem(REV, changesOf(page, mineNow()) ? 'old' : String(rev)); await tellElsewhere(keys);
  } catch { /* 重新连上时会再拿 */ } } while (again); };
  return taking = pull().finally(() => { taking = undefined; });
}
/** 同一个浏览器的几个标签页共用一份 localStorage，别的标签页写了这里只会收到通知 */
const shared = (e: StorageEvent) => { const k = e.key; if (!k?.startsWith('om.') || SKIP.has(k)) return; const { [k]: _, ...rest } = last; last = e.newValue === null ? rest : { ...rest, [k]: e.newValue }; void tellElsewhere(new Set([k])); };
/** 改了设置马上就存，切走或关掉时也存 */
export function keepSettings() {
  for (const t of TOUCHES) addEventListener(t, touched, { capture: true, passive: true });
  void sendSettings(); const each = window.setInterval(() => void sendSettings(), 500), hide = () => { if (document.visibilityState === 'hidden') void sendSettings(true); };
  document.addEventListener('visibilitychange', hide); addEventListener('storage', shared); return () => { for (const t of TOUCHES) removeEventListener(t, touched, true); clearInterval(each); removeEventListener('storage', shared); document.removeEventListener('visibilitychange', hide); };
}
