/* 弹出菜单的替补。Chrome 114、Safari 17 才有 popover，再旧的系统由这里补上，只补用得到的。
   旧系统没有办法把普通元素放到最上层，所以打开时把它外面几层一起抬高（见 phone.css 里的 data-popover-open） */
const MARK = 'data-popover-open', kind = (e: Element) => e.getAttribute('popover'), isOpen = (e: Element) => e.hasAttribute(MARK);
/** 从先到后打开的菜单。已经从页面上拿掉的不算 */
let opened: { el: HTMLElement; from: Element | null }[] = [];
const live = () => opened = opened.filter(o => o.el.isConnected && isOpen(o.el));
/** 按钮管的是哪个菜单 */
const target = (b: Element) => { const id = b.getAttribute('popovertarget'); return id ? document.getElementById(id) : null; };

const tell = (el: HTMLElement, type: 'beforetoggle' | 'toggle', from: string, to: string) => el.dispatchEvent(Object.assign(new Event(type, { cancelable: type === 'beforetoggle' && to === 'open' }), { oldState: from, newState: to }));
/** 从哪一层起不属于它的上级 */
const below = (el: Element, by: Element | null) => live().findLastIndex(o => o.el.contains(el) || !!by && o.el.contains(by)) + 1;
/** 关到只剩前 n 层，从最里面的关起 */
const cutTo = (n: number) => { for (let left = live(); left.length > n; left = live()) hide(left.at(-1)!.el); };

function show(el: HTMLElement, by: Element | null = null) {
  if (kind(el) === null) throw new DOMException('not a popover', 'NotSupportedError'); if (!el.isConnected) throw new DOMException('not connected', 'InvalidStateError');
  if (isOpen(el) || !tell(el, 'beforetoggle', 'closed', 'open')) return; const auto = kind(el) !== 'manual';
  if (auto) cutTo(below(el, by)); el.setAttribute(MARK, ''); if (auto) opened.push({ el, from: document.activeElement }); el.querySelector<HTMLElement>('[autofocus]')?.focus();
  setTimeout(() => tell(el, 'toggle', 'closed', 'open'));
}
function hide(el: HTMLElement) {
  if (!isOpen(el)) return; const at = live().findIndex(o => o.el === el), from = opened[at]?.from; if (at >= 0) cutTo(at + 1);
  tell(el, 'beforetoggle', 'open', 'closed'); const inside = el.contains(document.activeElement); el.removeAttribute(MARK); live();
  if (inside && from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true });
  setTimeout(() => tell(el, 'toggle', 'open', 'closed'));
}

/** 装上。要赶在别的代码听手指之前，松手时才是先关菜单、再轮到别人 */
export function patch() {
  const own = (name: string, value: unknown) => Object.defineProperty(HTMLElement.prototype, name, { configurable: true, writable: true, value });
  own('showPopover', function (this: HTMLElement) { show(this); }); own('hidePopover', function (this: HTMLElement) { hide(this); });
  own('togglePopover', function (this: HTMLElement, force?: boolean) { if (isOpen(this) ? force !== true : force === false) hide(this); else show(this); return isOpen(this); });
  // 没打开时藏起来。放在最底层的 @layer 里，和浏览器自带的一样，谁都能盖过它
  const css = document.createElement('style'); css.textContent = `@layer popover{[popover]{position:fixed;inset:0;width:fit-content;height:fit-content;margin:auto;overflow:auto}[popover]:not([${MARK}]){display:none}}`; document.head.prepend(css);

  /** 这一下点在第几层里。点在菜单自己的按钮上也算点在菜单里 */
  const layer = (e: Event) => { const at = e.target as Element, b = at.closest?.('[popovertarget]'), mine = b && target(b); return live().findLastIndex(o => o.el.contains(at) || o.el === mine) + 1; };
  let down = -1; addEventListener('pointerdown', e => { down = live().length ? layer(e) : -1; }, true); addEventListener('pointercancel', () => { down = -1; }, true);
  addEventListener('pointerup', e => { const was = down; down = -1; if (was >= 0 && was === layer(e)) cutTo(was); }, true);
  addEventListener('keydown', e => { const top = e.key === 'Escape' && !e.isComposing && !e.defaultPrevented && live().at(-1); if (top) { /* 不让浏览器接着关外面的窗口 */ e.preventDefault(); hide(top.el); } });
  addEventListener('click', e => {
    const b = (e.target as Element).closest?.<HTMLButtonElement>('button[popovertarget]'), el = b && target(b); if (!el || b.disabled || e.defaultPrevented) return; const how = b.getAttribute('popovertargetaction');
    if (isOpen(el)) { if (how !== 'show') hide(el); } else if (how !== 'hide') show(el, b);
  });
}
