/** 电脑和浏览器里的版本。手机版有自己的入口，不写 data-shell，样子和默认设置都照旧 */
export const DESK = typeof document !== 'undefined' && document.documentElement?.dataset?.shell === 'web';
