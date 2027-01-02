import { OPEN } from '../../web/src/ui/popover.ts';
import { onShell, shell } from './apk.ts';
import { desk, go, layer, leave, more, pageOf } from './shell/state.ts';

/** 看得见的才算 */
const seen = (e: HTMLElement) => e.getClientRects().length > 0;
/** 返回键：一次只退一步。先收键盘和菜单，再关窗口、面板，然后从图表回到来的那一页，都没有才让软件退到后台 */
export function backOnce(): boolean {
  const menu = [...document.querySelectorAll<HTMLElement>(OPEN)].filter(m => m.matches('.menu')).at(-1); if (menu) { menu.hidePopover(); return true; }
  // 贴底的小窗先收
  if (document.querySelector('.t-pop')) { document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); return true; }
  // 品种滚轮开着时，和点外面一样收起来
  if (document.querySelector('.ph-spin[aria-expanded=true]')) { document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); return true; }
  const windows = [...document.querySelectorAll('dialog')].filter(d => d.open && d.matches(':modal') && !d.classList.contains('ph-ghosted')), top = windows.at(-1);
  if (top) { if (top.dispatchEvent(new Event('cancel', { cancelable: true })) && top.open) top.close(); return true; }
  const shut = [...document.querySelectorAll<HTMLElement>('.ph-shut, .main>:not(.stage,.ph-say) .ph>.b.ic:last-child')].filter(seen).at(-1); if (shut) { shut.click(); return true; }
  if (layer.get()) { layer.set(null); return true; }
  // 正在画的线，先放下
  if (desk.draw?.layer.state().tool) { desk.draw.layer.pick(null); return true; }
  const page = desk.top && pageOf(desk.top.view, more.get()); if (page === 'chart') { leave(); return true; } if (page && page !== 'list') { go('list'); return true; }
  return false;
}
export const hearBack = () => onShell('back', () => { if (!backOnce()) void shell('leave'); });
