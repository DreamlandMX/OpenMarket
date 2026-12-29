/* 滑过一格，手机轻轻震一下。
   安卓：浏览器有震动接口，直接用。
   苹果：网页没有震动接口，只有系统自带的开关被手指推过中线时会震。所以在能滑的地方盖一个看不见的开关，一直跟着手指；
   要震的时候把它挪一下，让手指的下一次移动正好推过中线。手指按住 0.2 秒后系统才开始跟踪，所以很快地一划可能不震。
   做法来自 vibration（Copyright (c) 2026 Ilyasse，MIT 授权，https://github.com/ilyassesalama/vibration），这里只取滑动那一段重写。授权全文在 licenses.txt */
import { Box } from './box.ts';

const KEY = 'om.phone.buzz', CROSS = 'om.phone.cross', WIDE = 4000, HOLD = 250, SIDES = [WIDE / 4, WIDE * 3 / 4] as const;
const REST = '-webkit-appearance:none;appearance:none;position:absolute;left:0;top:0;width:100%;height:100%;margin:0;padding:0;border:0;opacity:0;pointer-events:auto';
/** 松手以后也能接着震，苹果上不行 */
export const shakes = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function' && matchMedia('(pointer:coarse)').matches;
/** 苹果的开关 */
const apple = !shakes && typeof HTMLInputElement !== 'undefined' && 'switch' in HTMLInputElement.prototype && navigator.maxTouchPoints > 0;
/** 这台设备能不能震 */
export const canBuzz = shakes || apple;
export const buzzing = new Box(typeof document === 'undefined' || localStorage.getItem(KEY) !== 'off');
export const setBuzzing = (on: boolean) => { localStorage.setItem(KEY, on ? 'on' : 'off'); buzzing.set(on); };

/** 按住看价和画线吸附时也震。安卓默认开；苹果要在图上盖一层才行，还没有在所有机型上试过，默认关，由用户打开 */
export const crossing = new Box(typeof document === 'undefined' || (localStorage.getItem(CROSS) ?? (shakes ? 'on' : 'off')) === 'on');
export const setCrossing = (on: boolean) => { localStorage.setItem(CROSS, on ? 'on' : 'off'); crossing.set(on); };
/** 滑过一格的轻响，由 sound.ts 接上 */
export const tick = { play: () => {} };

interface Drag { host: HTMLElement; toggle: HTMLInputElement; id: number; since: number; x: number; side: 0 | 1; want: boolean; event: Event | null; crossed: boolean }
let drag: Drag | null = null, spare: HTMLLabelElement | undefined;
const newSwitch = () => { const i = document.createElement('input'); i.type = 'checkbox'; i.setAttribute('switch', ''); i.tabIndex = -1; return i; };
function place(d: Drag) { const r = d.host.getBoundingClientRect(); d.toggle.style.cssText = `-webkit-appearance:none;appearance:none;position:absolute;top:0;left:${d.x - r.left - SIDES[d.side]}px;width:${WIDE}px;height:8px;margin:0;padding:0;border:0;opacity:0;pointer-events:none`; void d.toggle.offsetWidth; }
function cross(d: Drag) { d.side = d.side ? 0 : 1; d.crossed = true; d.want = false; place(d); }

/** 滑过一格：轻响一声，再震一下。still 是只震不响 */
export function buzz(still = false) {
  if (!still) tick.play(); if (!buzzing.get()) return; if (shakes) { navigator.vibrate(8); return; } if (!apple) return;
  if (drag && performance.now() - drag.since >= HOLD) { if (drag.event && globalThis.event === drag.event) { if (!drag.crossed) cross(drag); } else drag.want = true; return; }
  // iOS 26.4 和以前，用程序点开关也会震；新的系统上这句不起作用，也没有坏处
  if (!spare) { spare = document.createElement('label'); spare.append(newSwitch()); } spare.click();
}

/** 盖在 el 上，手指在它上面滑时 buzz() 才能一格一格地震。返回空表示这台设备用不着。盖上以后不会再有 click，点一下要自己在 touchend 里处理；touchmove 也不能拦，不然系统不跟踪。under 是盖在图上：下面还要照常收到手势，图表库的拦截不算数 */
export function cover(el: HTMLElement, under = false): (() => void) | undefined {
  if (!apple || !buzzing.get()) return;
  const host = document.createElement('om-buzz'), toggle = newSwitch(); let back = 0; host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'all:initial!important;position:absolute!important;inset:0!important;display:block!important;z-index:5!important;contain:strict!important;pointer-events:auto!important;touch-action:none!important;-webkit-tap-highlight-color:transparent!important;-webkit-user-select:none!important;user-select:none!important;-webkit-touch-callout:none!important';
  toggle.style.cssText = REST; host.attachShadow({ mode: 'closed' }).append(toggle);
  const find = (l: TouchList) => [...l].find(t => t.identifier === drag?.id);
  const start = (e: TouchEvent) => { if (e.target !== host || drag || e.targetTouches.length !== 1) return; const t = e.changedTouches[0]!; drag = { host, toggle, id: t.identifier, since: performance.now(), x: t.clientX, side: 0, want: false, event: null, crossed: false }; place(drag); };
  const move = (e: TouchEvent) => { if (drag?.host !== host) return; if (under) e.preventDefault = () => {}; const t = find(e.changedTouches); if (!t) return; drag.x = t.clientX; drag.event = e; drag.crossed = false; if (drag.want && performance.now() - drag.since >= HOLD) cross(drag); else place(drag); };
  // 松手前先把开关藏起来，系统就不会再多震一下，也不会当成点了它
  const end = (e: TouchEvent) => { if (drag?.host !== host || find(e.touches)) return; const { since } = drag; drag = null; toggle.style.display = 'none'; void toggle.offsetWidth; clearTimeout(back); back = window.setTimeout(() => { toggle.style.cssText = REST; }, Math.max(0, since + HOLD + 50 - performance.now())); };
  const o = { capture: true, passive: true }, all = [['touchstart', start], ['touchmove', move], ['touchend', end], ['touchcancel', end]] as const;
  for (const [n, f] of all) addEventListener(n, f, o); el.append(host);
  return () => { for (const [n, f] of all) removeEventListener(n, f, o); clearTimeout(back); if (drag?.host === host) drag = null; host.remove(); };
}
