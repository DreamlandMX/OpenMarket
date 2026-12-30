/* 装在安卓软件里时，要手机系统做的事都从这里走。网页版里 APK 是 false，用到这里的代码打包时会去掉 */
import { rest } from './paint.ts';

export const APK = typeof __APK__ !== 'undefined' && __APK__;
/** 发给别人的链接用网页的地址，软件里的地址别人打不开 */
export const SITE = 'https://dreamlandmx.github.io/OpenMarket/';

export type NoticeState = 'granted' | 'denied' | 'default';
export interface Info { version: string; /** 系统里“字体大小”是几倍 */ font: number; notice: NoticeState; /** 后台盯盘正在跑 */ watching: boolean; /** 用户开着它。在通知上点了停止就是 false */ on: boolean; /** 系统答应不为了省电关掉它 */ free: boolean }
export interface Got { status: number; type: string; after?: string; /** base64 */ data: string }
interface Calls {
  info: [undefined, Info]; words: [Record<string, string>, void]; askNotice: [undefined, { notice: NoticeState }]; noticeSettings: [undefined, void];
  show: [{ title: string; text: string; sound: boolean; open?: string; every?: string }, void]; leave: [undefined, void]; watch: [{ on: boolean; /** 只是现在没有提醒，先歇着。开关还开着 */ rest?: boolean }, void]; beat: [{ text: string }, void]; power: [undefined, Info];
  save: [{ name: string; type: string; data: string }, { saved: boolean }]; get: [{ url: string; method: string; headers: Record<string, string>; body?: string; /** 之后可以用它断开 */ id?: string }, Got]; cut: [{ id: string }, void]; tint: [{ color: string }, void]; paste: [undefined, { text: string }];
  album: [{ name: string; type: string; data: string }, void]; share: [{ text: string } | { name: string; type: string; data: string }, void];
}
/** 外壳先放进页面里的 */
interface Native { nativePromise(plugin: string, method: string, o?: object): Promise<unknown>; addListener(plugin: string, event: string, f: (v: never) => void): unknown }
const native = () => (globalThis as unknown as { Capacitor: Native }).Capacitor;
export const shell = <K extends keyof Calls>(what: K, ...o: Calls[K][0] extends undefined ? [] : [Calls[K][0]]) => native().nativePromise('Shell', what, o[0] ?? {}) as Promise<Calls[K][1]>;
export const onShell = <T,>(event: 'back' | 'tap' | 'watch' | 'seen' | 'font', f: (v: T) => void) => { native().addListener('Shell', event, f as (v: never) => void); };

/** 状态栏上的字，跟着深浅色换 */
function barsFollow() {
  const root = document.documentElement; let was = ''; const put = () => { const now = root.dataset.theme === 'light' ? 'LIGHT' : 'DARK'; if (now !== was) { was = now; void native().nativePromise('SystemBars', 'setStyle', { style: now }).catch(() => {}); /* 状态栏后面也用页面的底色 */ const c = getComputedStyle(root).getPropertyValue('--bg').trim(); if (/^#[\da-f]{6}$/i.test(c)) void shell('tint', { color: c }).catch(() => {}); } };
  put(); new MutationObserver(put).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
}

export const base64 = async (b: Blob) => new Promise<string>((done, fail) => { const r = new FileReader(); r.onload = () => done((r.result as string).split(',')[1] ?? ''); r.onerror = () => fail(new Error('文件没有读出来')); r.readAsDataURL(b); });
/** 网页里“下载文件”的写法，在软件里没有反应。换成系统的“保存到”窗口，存哪里由用户选 */
function savesFiles() {
  const made = new Map<string, Blob>(), { createObjectURL, revokeObjectURL } = URL, { click } = HTMLAnchorElement.prototype;
  URL.createObjectURL = o => { const url = createObjectURL.call(URL, o); if (o instanceof Blob) made.set(url, o); return url; };
  URL.revokeObjectURL = url => { made.delete(url); revokeObjectURL.call(URL, url); };
  HTMLAnchorElement.prototype.click = function () { const b = this.download ? made.get(this.href) : undefined; if (b) void saveBlob(b, this.download); else click.call(this); };
}
export async function saveBlob(b: Blob, name: string) { try { await shell('save', { name, type: b.type.split(';')[0] || 'application/octet-stream', data: await base64(b) }); } catch (e) { console.warn('文件没有存下来', e); } }

/** 软件里的网页读不了剪贴板，由外壳读 */
const pastes = () => { navigator.clipboard.readText = async () => (await shell('paste')).text; };
/** 后台盯盘时，网页内核以为页面一直看得见，不然会把它冻住。真的看不看得见由外壳来说，页面里别处照常用 document.hidden */
function seeing() {
  let on = true; Object.defineProperty(document, 'visibilityState', { get: () => on ? 'visible' : 'hidden' }); Object.defineProperty(document, 'hidden', { get: () => !on });
  addEventListener('visibilitychange', e => { if (e.isTrusted) e.stopImmediatePropagation(); }, true);
  onShell<{ on: boolean }>('seen', v => { if (v.on === on) return; on = v.on; rest(!on); document.dispatchEvent(new Event('visibilitychange', { bubbles: true })); });
}
export function settle() { seeing();  barsFollow(); savesFiles(); pastes(); }
