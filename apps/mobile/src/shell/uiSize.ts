/* 字体大小的设置和电脑版共用，做法不一样：手机上整页一起放大，见 scale.ts */
import { SIZE, SIZES } from '../../../web/src/lib/uiSize.ts';
import { setOwn } from '../scale.ts';
export { SIZE, SIZES };
export const readSize = () => { const v = Number(localStorage.getItem(SIZE)); return Object.keys(SIZES).map(Number).includes(v) ? v : 1; };
export const useSizeNow = () => setOwn(readSize());
export function setSize(v: number) { if (v === 1) localStorage.removeItem(SIZE); else localStorage.setItem(SIZE, String(v)); useSizeNow(); dispatchEvent(new Event('resize')); }
/** 没有单独放大过哪一块 */
export const zoomOf = () => 1;
