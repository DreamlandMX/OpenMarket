import { Box } from './box.ts';
import { hooks } from './bridge.ts';
import { tick } from './haptics.ts';
import { APK, shell } from './apk.ts';

const TICK = 'om.phone.tick';
/** 滑动换品种、换周期时的轻响 */
export const ticking = new Box(localStorage.getItem(TICK) !== 'off');
export const setTicking = (on: boolean) => { localStorage.setItem(TICK, on ? 'on' : 'off'); ticking.set(on); };
let audio: AudioContext | undefined, now: AudioBufferSourceNode | undefined;
/** 手机要用户点过一下才让出声 */
addEventListener('pointerup', () => { if (!audio) { audio = new AudioContext(); /* 不打断正在放的音乐，手机静音时也跟着静音 */ const s = (navigator as { audioSession?: { type: string } }).audioSession; if (s) s.type = 'ambient'; } if (audio.state !== 'running') void audio.resume(); }, true);
const quiet = () => { try { now?.stop(); } catch { /* 已经放完了 */ } now = undefined; };
/** 像拨转盘那样很短的一声 */
function click() {
  if (!ticking.get() || audio?.state !== 'running') return; const t = audio.currentTime, o = audio.createOscillator(), g = audio.createGain();
  o.type = 'triangle'; o.frequency.setValueAtTime(1900, t); o.frequency.exponentialRampToValueAtTime(900, t + 0.012); g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.018); o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.02);
}
/** 人正看着、又没有卡片可弹的，在上面显示一条，点一下或过一会就收起 */
function banner(title: string, text: string) {
  document.querySelector('.ph-news')?.remove(); const box = document.createElement('div'), head = document.createElement('b'), body = document.createElement('span'); box.className = 'ph-news'; box.setAttribute('role', 'status'); head.textContent = title; body.textContent = text; box.append(head, body);
  // 开着的对话框盖住整个页面，要放进它里面才看得到
  ([...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body).append(box); const off = setTimeout(() => box.remove(), 12_000); box.onclick = () => { clearTimeout(off); box.remove(); };
}
export function listen() {
  tick.play = click;
  hooks.stop = quiet; hooks.play = b => { if (audio?.state !== 'running') return; const to = audio; void to.decodeAudioData(b).then(d => { quiet(); now = to.createBufferSource(); now.buffer = d; now.connect(to.destination); now.start(); }, e => console.warn('声音没有放出来', e)); };
  hooks.note = n => {
    if (APK && document.visibilityState === 'hidden') { void shell('show', n); return; }
    if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.([200, 100, 200]);
    if (n.alone && document.visibilityState !== 'hidden') banner(n.title, n.text);
    // 正看着时，别的页面自己会弹出卡片
    if (document.visibilityState === 'hidden' && 'Notification' in globalThis && Notification.permission === 'granted') void navigator.serviceWorker?.ready.then(async r => { const at = Date.now(); /* 电脑已经送来同一条就不再弹 */ if ((await r.getNotifications().catch(() => [])).some(x => x.title === n.title && Math.abs((x.data?.at ?? 0) - at) < 90_000)) return; await r.showNotification(n.title, { body: n.text, icon: 'icon-192.png', silent: !n.sound, data: { at, open: n.open, every: n.every } }); }).catch(e => console.warn(e));
  };
}
export const allowed = new Box<NotificationPermission | 'none'>(APK ? 'default' : 'Notification' in globalThis ? Notification.permission : 'none');
export const askNotice = async () => allowed.set(APK ? (await shell('askNotice')).notice : await Notification.requestPermission());
