/* 手机关着也收提醒：在这台手机上订一个收信地址，经过加密的同步交给电脑，电脑触发提醒时直接送来。收到后由 sw.js 弹出通知 */
import type { PushState, PushSub } from '@om/shared';
import { savedLang } from '../../web/src/lib/words.ts';
import { Box } from './box.ts';
import { allowed } from './sound.ts';
import { APK, onShell } from './apk.ts';

const ON = 'om.phone.push', ID = 'om.phone.id';
export const pushing = new Box(!APK && localStorage.getItem(ON) === 'on');
/** 这台手机的浏览器能不能收。苹果要从主屏幕的图标打开才有 */
export const canPush = !APK && 'serviceWorker' in navigator && 'PushManager' in globalThis && 'Notification' in globalThis;
const mine = () => { let id = localStorage.getItem(ID); if (!id) localStorage.setItem(ID, id = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('')); return id; };
const bytes = (s: string) => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0)), text = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const ask = async (method: string, body?: object) => { const r = await fetch(`/api/push/${mine()}`, { method, ...(body && { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }) }); if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? '没有成功，请再试一次'); };
export const pushState = async (): Promise<PushState> => (await fetch(`/api/push?id=${mine()}`)).json() as Promise<PushState>;

/** 订好，并且和存着的对得上。公钥换过、地址变了都重新来 */
async function settle(key: string, saved: PushSub | undefined, test?: number) {
  const reg = await navigator.serviceWorker.ready; let sub = await reg.pushManager.getSubscription(); const used = sub?.options.applicationServerKey;
  if (sub && (!used || text(used) !== key)) { await sub.unsubscribe(); sub = null; } sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
  const { endpoint, keys } = sub.toJSON(), lang = savedLang(); if (!endpoint || !keys?.p256dh || !keys.auth) throw new Error('手机没有给出收信地址，请再试一次');
  if (!test && saved?.endpoint === endpoint && saved.key === key && saved.lang === lang) return; await ask('PUT', { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth }, key, lang, ...(test && { test }) } satisfies PushSub);
}
const set = (on: boolean) => { localStorage.setItem(ON, on ? 'on' : 'off'); pushing.set(on); };
const quit = async () => { await (await (await navigator.serviceWorker.ready).pushManager.getSubscription())?.unsubscribe(); };
/** 要由用户点一下来调用，不然手机不让问 */
export async function pushOn() {
  if (Notification.permission !== 'granted') { const said = await Notification.requestPermission(); allowed.set(said); if (said !== 'granted') throw new Error('没有允许通知。可以到手机的设置里打开 OpenMarket 的通知'); }
  const s = await pushState(); if (!s.key) throw new Error('先和电脑配对同步，电脑连上以后再打开'); await settle(s.key, s.mine); set(true);
}
export async function pushOff() { set(false); /* 没告诉成电脑，这边也要退掉，不然还会一直送来 */ try { await ask('DELETE'); } finally { await quit(); } }
export async function pushTry() { const s = await pushState(); if (!s.key) throw new Error('先和电脑配对同步，电脑连上以后再打开'); await settle(s.key, s.mine, Date.now()); }
/** 打开软件时看一眼地址还对不对 */
export async function keepPush() { if (!pushing.get() || !canPush || Notification.permission !== 'granted') return; try { const s = await pushState(); if (s.key) await settle(s.key, s.mine); } catch (e) { console.warn('通知没有续上', e); } }

/** 断开同步以后退掉收信地址。电脑再送会知道这台已经不收了，自己去掉 */
export async function dropWithSync() {
  // 这两个一加载就会去连行情，要等引擎启动以后
  const [{ feed }, { getSync }] = await Promise.all([import('../../web/src/lib/feed.ts'), import('../../web/src/lib/api.ts')]);
  feed.changed.on(({ what }) => { if (what !== 'sync' && what !== 'all' || !pushing.get()) return; void getSync().then(async s => { if (s.on || !pushing.get()) return; set(false); await quit(); }).catch(e => console.warn('收信地址没有退掉', e)); });
}

/** 点了通知，要打开的那张图 */
export interface Wanted { symbol: string; interval?: string }
export const wanted = new Box<Wanted | null>(null);
const want = (symbol: unknown, interval: unknown) => { if (typeof symbol === 'string' && symbol) wanted.set({ symbol, ...(typeof interval === 'string' && interval && { interval }) }); };
export function hearTaps() {
  if (APK) return onShell<{ open?: unknown; every?: unknown }>('tap', m => want(m.open, m.every));
  const q = new URLSearchParams(location.search); if (q.has('open')) { want(q.get('open'), q.get('every')); q.delete('open'); q.delete('every'); history.replaceState(null, '', location.pathname + (q.size ? `?${q}` : '') + location.hash); }
  navigator.serviceWorker?.addEventListener('message', e => { const m = e.data as { open?: unknown; every?: unknown } | null; if (m?.open) want(m.open, m.every); });
}
