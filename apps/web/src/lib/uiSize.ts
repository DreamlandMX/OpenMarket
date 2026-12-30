/** 界面文字多大。图表有自己的字号，不跟着变 */
export const SIZES = { 1: '标准', 1.12: '大', 1.25: '特大' } as const;
export const SIZE = 'om.uisize';
export const readSize = () => { const v = Number(localStorage.getItem(SIZE)); return v === 1.12 || v === 1.25 ? v : 1; };
export function useSizeNow() { const v = readSize(); document.documentElement.style.setProperty('--zoom', String(v)); document.documentElement.dataset.size = v > 1 ? 'big' : ''; }
export function setSize(v: number) { if (v === 1) localStorage.removeItem(SIZE); else localStorage.setItem(SIZE, String(v)); useSizeNow(); dispatchEvent(new Event('resize')); }
/** 放大过的菜单里，位置要按放大前的算 */
export const zoomOf = (el: Element) => Number(getComputedStyle(el).zoom) || 1;
