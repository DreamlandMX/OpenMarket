/* 字体大小。手机上把整个页面一起放大缩小：字、按钮、图一起变，不会有的变有的不变，也不会挤坏。
   做法是告诉浏览器页面有多宽：写得窄一点，每样东西就大一点 */
/** 最窄排到多少，再窄有的按钮放不下 */
export const LEAST = 320;
export const widthFor = (screen: number, times: number) => { const w = Math.round(screen / Math.min(2, Math.max(0.8, times))); return times > 1 ? Math.min(screen, Math.max(Math.min(LEAST, screen), w)) : w; };
let own = 1, system = 1, was = '';
const page = typeof window !== 'undefined', real = (() => { let p: object = globalThis; while (p && !Object.getOwnPropertyDescriptor(p, 'devicePixelRatio')) p = Object.getPrototypeOf(p) as object; return p && Object.getOwnPropertyDescriptor(p, 'devicePixelRatio')?.get; })();
let zoomed = 1;
function put() {
  const meta = document.querySelector<HTMLMetaElement>('meta[name=viewport]'); if (!meta) return; const flat = matchMedia('(orientation:landscape)').matches, a = Math.min(screen.width, screen.height), b = Math.max(screen.width, screen.height), wide = flat ? b : a;
  const times = own * system, to = times === 1 ? '' : `width=${widthFor(wide, times)},viewport-fit=cover`; if (to === was) return; was = to; zoomed = to ? wide / widthFor(wide, times) : 1;
  meta.content = to ? `${to},initial-scale=${zoomed.toFixed(4)}` : 'width=device-width,initial-scale=1,viewport-fit=cover';
}
/** 图是按这个倍数画的，放大以后也要跟着变细，不然图会糊 */
if (page && real) Object.defineProperty(window, 'devicePixelRatio', { configurable: true, get: () => (real.call(window) as number) * zoomed });
if (page) matchMedia('(orientation:landscape)').addEventListener('change', put);
/** 软件里选的 */
export const setOwn = (k: number) => { own = k; put(); };
/** 安卓系统里“字体大小”选的 */
export const setSystem = (k: number) => { system = Number.isFinite(k) && k > 0 ? k : 1; put(); };
