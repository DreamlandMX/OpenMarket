/** 软件自己的设置，由软件外壳保存 */
export interface AppPrefs { /** 点图标时打开什么 */ open: 'window' | 'browser'; /** 开机自动启动 */ boot: boolean; /** 关掉窗口后留在后台 */ stay: boolean; /** 从源码运行时不能开机启动 */ installed: boolean; version: string }
interface AppBridge { get: () => Promise<AppPrefs>; set: (v: Partial<Pick<AppPrefs, 'open' | 'boot' | 'stay'>> & { lang?: 'zh' | 'en' }) => Promise<AppPrefs>; /** 旧的外壳没有 */ folder?: () => void; quit: () => void }
/** 在 OpenMarket 的软件窗口里才有，浏览器里是 undefined */
export const app = typeof window === 'undefined' ? undefined : (window as unknown as { openmarketApp?: AppBridge }).openmarketApp;
/** 在浏览器里打开。软件窗口认得这个地址，会交给电脑的默认浏览器；always 是以后点图标都直接用浏览器 */
export const openInBrowser = (always = false) => { window.open(`${location.origin}/?browser=${always ? 'always' : 'once'}`, '_blank'); };
const TIP = 'om.browsertip';
/** 打开软件时问不问要不要用网页看 */
export const asksBrowser = () => localStorage.getItem(TIP) !== 'off';
export const askBrowser = (on: boolean) => { if (on) localStorage.removeItem(TIP); else localStorage.setItem(TIP, 'off'); };
