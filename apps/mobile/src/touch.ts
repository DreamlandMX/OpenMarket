/* 电脑版用右键打开的菜单，手机上按住打开。安卓自己会发这个事件，苹果不会，由这里补 */
import { OPEN } from '../../web/src/ui/popover.ts';

const HOLD = 500, NEAR = 10;
/** 价格轴和时间轴。图的中间按住是看十字线，不弹菜单；轴上按住照样弹 */
const onAxis = (el: Element, x: number, y: number) => { const r = el.closest('.canvas')?.getBoundingClientRect(); return !!r && (x > r.right - 56 || y > r.bottom - 26); };
/** 打开正在看的这张图的菜单 */
export function chartMenu() { const c = document.querySelector('.cell.on .canvas') ?? document.querySelector('.canvas'); if (!c) return; const r = c.getBoundingClientRect(); (c.querySelector('canvas') ?? c).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height * 0.3 })); }
export function holdMenus() {
  // 一排分类放不下时，打开窗口就滑到选中的那个
  const show = HTMLDialogElement.prototype.showModal; HTMLDialogElement.prototype.showModal = function () { show.call(this); requestAnimationFrame(() => this.querySelector('nav .on')?.scrollIntoView({ inline: 'center', block: 'nearest' })); };
  let at: { x: number; y: number; el: Element } | undefined, timer: number | undefined, given = 0, skip = false, held: HTMLElement | null = null; const off = () => { clearTimeout(timer); at = undefined; };
  // 菜单是手指按着的时候打开的，浏览器把松手当成点了菜单外面，会马上关掉它。松手时放回来
  let kept: { m: HTMLElement; until: number } | undefined; const again = (m: HTMLElement) => { m.showPopover(); m.focus({ preventScroll: true }); };
  addEventListener('pointerup', () => { const m = held; held = null; if (!m?.isConnected) return; if (!m.matches(OPEN)) again(m); else kept = { m, until: Date.now() + 400 }; }, true);
  // 新的 Chrome 要等松手的事情都办完才关，那时在这里放回来，不让菜单自己知道关过
  addEventListener('toggle', e => { const k = kept; if (!k || e.target !== k.m || (e as ToggleEvent).newState !== 'closed') return; kept = undefined; if (Date.now() > k.until || !k.m.isConnected || k.m.matches(OPEN)) return; e.stopImmediatePropagation(); again(k.m); }, true);
  addEventListener('pointerdown', () => { kept = undefined; }, true);
  addEventListener('pointerdown', e => { off(); skip = false; held = null; if (e.pointerType === 'mouse' || !e.isPrimary) return; const el = e.target as Element; if (el.closest('.canvas') && !onAxis(el, e.clientX, e.clientY) || el.closest('input, textarea, .ph-spin, .ph-grip, .ph-hold, dialog header')) return; at = { x: e.clientX, y: e.clientY, el };
    timer = window.setTimeout(() => { if (!at || Date.now() - given < HOLD) return; const { x, y, el } = at, m = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y }); el.dispatchEvent(m); skip = m.defaultPrevented; requestAnimationFrame(() => { held = at || skip ? document.querySelector<HTMLElement>(`.menu.context${OPEN}`) : null; }); }, HOLD + 60); }, true);
  // 在图上打字时，点图不会让输入框失去焦点，写好的字就存不下来
  addEventListener('pointerdown', e => { const a = document.activeElement; if (a instanceof HTMLTextAreaElement && a.matches('.type') && e.target !== a) a.blur(); }, true);
  // 菜单开着时点外面只是关菜单，不会同时按到下面的按钮
  addEventListener('pointerdown', e => { if (document.querySelector(`.menu${OPEN}`) && !(e.target as Element).closest('.menu')) skip = true; }, true);
  // 安卓会把按住一行当成要拖走它，菜单就出不来。手机上排序有自己的把手，不靠这个
  let finger = false; addEventListener('pointerdown', e => { finger = e.pointerType !== 'mouse'; }, true); if (/Android/.test(navigator.userAgent)) addEventListener('dragstart', e => { if (finger) e.preventDefault(); }, true);
  addEventListener('pointermove', e => { if (at && Math.hypot(e.clientX - at.x, e.clientY - at.y) > NEAR) off(); }, true);
  for (const n of ['pointerup', 'pointercancel', 'scroll']) addEventListener(n, off, true);
  // 在图上按住是看十字线，不弹菜单
  addEventListener('contextmenu', e => { if (e.isTrusted) { given = Date.now(); /* 系统自己发的也一样，松手时放回来 */ if (finger) requestAnimationFrame(() => { held = document.querySelector<HTMLElement>(`.menu.context${OPEN}`); }); if (matchMedia('(pointer:coarse)').matches && (e.target as Element).closest?.('.canvas') && !onAxis(e.target as Element, e.clientX, e.clientY)) { e.preventDefault(); e.stopImmediatePropagation(); } } }, true);
  // 打开菜单以后松手，不算点了那一行
  addEventListener('click', e => { if (skip) { skip = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
}
