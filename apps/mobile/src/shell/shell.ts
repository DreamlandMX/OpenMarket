/* 手机的外壳，打包时代替电脑版的 lib/shell.ts */
import { readInvite, readPair } from '@om/shared';
import { readCode } from '../qrscan.ts';
/** 有几套图，但不显示顶上那一排，放在“图组”里 */
export const hasTabs = true;
export const tabRow = false;
/** 手机内存小，没看着的图最多留这么多张一直开着 */
export const MAX_WARM = 2;

const WHY: Record<string, string> = { NotAllowedError: '没有允许用摄像头。可以到手机的设置里允许，或者返回粘贴配对码。', NotFoundError: '这台设备没有摄像头。请返回粘贴配对码。', NotReadableError: '摄像头正被别的软件用着。关掉以后再试，或者返回粘贴配对码。' };
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, name: string, text = '') => { const e = document.createElement(tag); e.className = name; e.textContent = text; return e; };
/** 打开摄像头扫配对码，也认邀请码。扫到返回里面的文字，关掉返回 null */
export function scanPair(): Promise<string | null> {
  return new Promise(done => {
    const box = make('dialog', 'ph-sheet ph-scan'), video = make('video', ''), frame = make('div', 'ph-frame'), said = make('p', '', '在电脑上打开“手机和电脑同步”，点“添加设备”，把出现的码放进框里'), stop = make('button', 'ph-second', '取消'), foot = make('div', 'ph-scanfoot');
    let camera: MediaStream | undefined, timer = 0, over = false; const pad = document.createElement('canvas'), pen = pad.getContext('2d', { willReadFrequently: true })!;
    const end = (text: string | null) => { if (over) return; over = true; clearTimeout(timer); camera?.getTracks().forEach(t => t.stop()); video.srcObject = null; removeEventListener('visibilitychange', away, true); box.close(); box.remove(); done(text); };
    // 切到别的软件时系统会停掉摄像头，回来就是黑的，不如直接关掉
    const away = () => { if (document.visibilityState === 'hidden') end(null); };
    const look = () => {
      const { videoWidth: w, videoHeight: h } = video; if (over) return; let text: string | null = null;
      if (w && h) { const side = Math.min(w, h), size = Math.min(720, side); if (pad.width !== size) pad.width = pad.height = size; pen.drawImage(video, (w - side) / 2, (h - side) / 2, side, side, 0, 0, size, size); text = readCode(pen.getImageData(0, 0, size, size)); }
      if (text && (readPair(text) || readInvite(text))) return end(text); if (text) said.textContent = '这不是 OpenMarket 的配对码'; timer = window.setTimeout(look, 90);
    };
    box.setAttribute('aria-label', '扫配对码'); said.setAttribute('role', 'status'); stop.type = 'button'; video.muted = true; video.setAttribute('playsinline', ''); foot.append(said, stop); box.append(video, frame, foot); document.body.append(box); box.showModal();
    stop.onclick = () => end(null); box.oncancel = e => { e.preventDefault(); end(null); }; addEventListener('visibilitychange', away, true);
    const fail = (e: unknown) => { if (over) return; frame.remove(); said.setAttribute('role', 'alert'); said.textContent = WHY[(e as Error)?.name] ?? '摄像头打不开。请返回粘贴配对码。'; stop.textContent = '返回'; };
    if (!navigator.mediaDevices?.getUserMedia) return fail(undefined);
    navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } }).then(async s => { camera = s; if (over) return s.getTracks().forEach(t => t.stop()); video.srcObject = s; await video.play(); look(); }).catch(fail);
  });
}
