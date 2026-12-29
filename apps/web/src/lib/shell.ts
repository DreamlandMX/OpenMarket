/* 电脑和手机的外壳不一样的地方，全放在这里。手机版打包时把整个文件换成它自己的 */
const web = typeof document !== 'undefined' && document.documentElement.dataset.shell === 'web';
/** 能不能开几个标签页 */
export const hasTabs = web;
/** 顶上显示那一排标签页 */
export const tabRow = web;
/** 没看着的标签页，加起来最多有这么多张图一直开着 */
export const MAX_WARM = 32;
/** 用摄像头扫配对码，扫到就返回里面的文字，取消是 null。电脑不扫，只显示给手机扫 */
export const scanPair: (() => Promise<string | null>) | null = null;
