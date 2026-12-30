/** 这个窗口自己看自己的。平时软件和网页看的是同一套图；打开以后，这个窗口的标签页、品种和周期只留在这里，自选、画线、提醒和设置照样共用 */
const FLAG = 'openmarket-own', KEPT = 'openmarket-own-tabs';
const box = typeof sessionStorage === 'undefined' ? undefined : sessionStorage;
/** 新开的窗口网址里带着它，读完就去掉 */
if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('own') === '1') { box?.setItem(FLAG, '1'); box?.removeItem(KEPT); const u = new URL(location.href); u.searchParams.delete('own'); history.replaceState(null, '', u); }
export const isOwn = () => box?.getItem(FLAG) === '1';
export const readTabText = (key: string) => (isOwn() ? box!.getItem(KEPT) : null) ?? localStorage.getItem(key);
export const writeTabText = (key: string, text: string) => { if (isOwn()) box!.setItem(KEPT, text); else localStorage.setItem(key, text); };
/** 打开时从现在的样子开始；关掉时，重新打开这一页，换回大家共用的那套 */
export function turnOwn(on: boolean, key: string) { if (on) { box?.setItem(KEPT, localStorage.getItem(key) ?? ''); box?.setItem(FLAG, '1'); } else { box?.removeItem(FLAG); box?.removeItem(KEPT); location.reload(); } }
/** 再开一个自己看自己的窗口。软件外壳认得这个地址 */
export const openOwn = () => { window.open(`${location.origin}/?own=1`, '_blank'); };
