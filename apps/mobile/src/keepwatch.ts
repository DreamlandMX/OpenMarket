/* 后台盯盘：软件切到后台、锁屏以后还留着，引擎照样看行情和提醒。默认关。只在安卓软件里有 */
import { savedLang } from '../../web/src/lib/words.ts';
import { Box } from './box.ts';
import { hooks } from './bridge.ts';
import { onShell, shell } from './apk.ts';
import { setSystem } from './scale.ts';
import { allowed, askNotice } from './sound.ts';
import type { Beat } from './talk.ts';

const ON = 'om.phone.watch';
export const watching = new Box(localStorage.getItem(ON) === 'on');
/** 系统答应不为了省电关掉它 */
export const free = new Box(true);
const set = (on: boolean) => { localStorage.setItem(ON, on ? 'on' : 'off'); watching.set(on); };
/** 多久没有新行情就算断了 */
const QUIET = 150_000;
const clock = (at: number) => new Date(at).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' });
/** 常驻通知上那一行，说的是真实情况 */
export function lineOf({ alerts, heard }: Beat, now = Date.now()): string {
  if (!alerts && now - heard <= QUIET) return '等着财经数据公布前提醒你'; if (!alerts) return '行情断开了，正在重连'; if (now - heard > QUIET) return `行情断开了，正在重连。${alerts} 条提醒先停着`; return `看着 ${alerts} 条提醒，${clock(heard)} 有新行情`;
}
/** 通知上的字由外壳来写，先把跟着语言走的几句交给它 */
export const nameNotices = () => shell('words', { lang: savedLang(), loud: '提醒', quiet: '提醒，不响', watch: '后台盯盘', watching: '正在盯盘', waiting: '正在连接行情', stop: '停止', endedTitle: '后台盯盘停了', endedText: '点这里打开 OpenMarket，会接着盯', broken: '连续出错，先关掉了。请稍后再打开' });
export const look = async () => { const i = await shell('info'); allowed.set(i.notice); free.set(i.free); setSystem(i.font); return i; };

let last: Beat | undefined, serving = false;
const REST = 'om.phone.rest';
/** 没有要看的，通知栏就不挂着。有了提醒再自己开始 */
export const idle = new Box(localStorage.getItem(REST) === '1');
export const needed = (b: Pick<Beat, 'alerts' | 'econ'>) => b.alerts > 0 || b.econ;
async function follow() {
  if (!watching.get()) return; const need = !last || needed(last); idle.set(!need); localStorage.setItem(REST, need ? '' : '1');
  if (need !== serving) { serving = need; try { await shell('watch', { on: need, rest: !need }); } catch (e) { serving = !need; throw e; } }
  if (need && last) { const text = lineOf(last); void shell('beat', { text }); /* 服务要一会儿才起来 */ setTimeout(() => void shell('beat', { text }), 800); }
}
export async function watchOn() {
  if (allowed.get() !== 'granted') { await askNotice(); if (allowed.get() !== 'granted') throw new Error('没有允许通知。可以到手机的设置里打开 OpenMarket 的通知'); }
  set(true); try { await follow(); } catch (e) { set(false); throw e; }
}
export async function watchOff() { set(false); serving = false; idle.set(false); await shell('watch', { on: false }); }
export const askFree = async () => { const i = await shell('power'); free.set(i.free); };

export async function startWatching() {
  hooks.beat = b => { last = b; void follow().catch(e => console.warn('后台盯盘没有开起来', e)); };
  onShell<{ on: boolean }>('watch', v => { if (!v.on) { serving = false; set(false); } }); onShell<{ font: number }>('font', v => setSystem(v.font)); await nameNotices(); const { on } = await look(); if (!on) set(false);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void look(); });
  // 上次就没有要看的，等引擎说有了再开始
  if (watching.get() && !idle.get()) await follow();
}
