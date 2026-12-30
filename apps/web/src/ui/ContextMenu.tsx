import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { zoomOf } from '../lib/uiSize.ts';
import { Icon, type IconName } from './Icon.tsx';
import { OPEN } from './popover.ts';

export interface ContextItem { icon: IconName; label: string; keys?: string; off?: boolean; /** 单选或开关：现在是不是选中的 */ on?: boolean; /** 上面画一条线，和前面的分开 */ line?: boolean; /** 点了不关菜单，可以接着点别的 */ stay?: boolean; run: () => void }
/** 往旁边展开下一级的一项 */
export interface ContextBranch { icon: IconName; label: string; off?: boolean; line?: boolean; sub: readonly ContextItem[] }
export type MenuEntry = ContextItem | ContextBranch;
interface Props { x: number; y: number; label: string; items: readonly MenuEntry[]; children?: ReactNode; onClose: () => void }

/** 上下键在这一级里换项，左右键进出下一级 */
const walk = (e: KeyboardEvent<HTMLDivElement>) => {
  const box = e.currentTarget, d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!d) return;
  e.preventDefault(); e.stopPropagation(); const all = [...box.querySelectorAll<HTMLButtonElement>('[role^=menuitem]:not(:disabled)')].filter(b => b.closest('[role=menu]') === box), at = all.indexOf(document.activeElement as HTMLButtonElement);
  all[at < 0 ? d > 0 ? 0 : all.length - 1 : (at + d + all.length) % all.length]?.focus();
};
/** 右键菜单。点外面、按 Esc 会关闭 */
export function ContextMenu({ x, y, label, items, children, onClose }: Props) {
  const pop = useRef<HTMLDivElement>(null), close = useRef(onClose); close.current = onClose;
  useLayoutEffect(() => {
    const el = pop.current!; el.showPopover();
    const r = el.getBoundingClientRect(), z = zoomOf(el); el.style.left = `${Math.max(4, Math.min(x, innerWidth - r.width - 4)) / z}px`; el.style.top = `${Math.max(4, Math.min(y, innerHeight - r.height - 4)) / z}px`;
    el.focus({ preventScroll: true });
  }, [x, y]);
  useEffect(() => { const el = pop.current!, end = (e: Event) => { if ((e as ToggleEvent).newState === 'closed') close.current(); }; el.addEventListener('toggle', end); return () => el.removeEventListener('toggle', end); }, []);
  return <div ref={pop} popover="auto" tabIndex={-1} className="menu context" role="menu" aria-label={label} onContextMenu={e => e.preventDefault()} onKeyDown={walk}>
    {children}<Items items={items} end={() => pop.current?.hidePopover()} />
  </div>;
}
function Items({ items, end }: { items: readonly MenuEntry[]; end: () => void }) {
  return <>{items.map((i, n) => <div key={`${n} ${i.label}`} className={`item ${'on' in i && i.on && !i.stay ? 'on' : ''} ${i.line ? 'line' : ''}`}>{'sub' in i ? <Branch item={i} end={end} /> : <button role={i.on === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked={i.on} disabled={i.off} onClick={() => { if (!i.stay) end(); i.run(); }}><Icon name={i.icon} /><span>{i.label}</span>{i.keys && <kbd>{i.keys}</kbd>}</button>}</div>)}</>;
}
/** 有下一级的一项。鼠标停一下、点一下或按右键头都会展开，右边放不下就开在左边 */
function Branch({ item, end }: { item: ContextBranch; end: () => void }) {
  const main = useRef<HTMLButtonElement>(null), pop = useRef<HTMLDivElement>(null), timer = useRef(0);
  const later = (f: () => void, ms: number) => { clearTimeout(timer.current); timer.current = window.setTimeout(f, ms); }, isOpen = () => !!pop.current?.matches(OPEN);
  useEffect(() => () => clearTimeout(timer.current), []);
  const show = () => {
    clearTimeout(timer.current); const el = pop.current, from = main.current; if (!el || !from || item.off || isOpen()) return; el.showPopover();
    const r = el.getBoundingClientRect(), b = from.closest('[role=menu]')!.getBoundingClientRect(), right = b.right - 2; el.style.left = `${right + r.width <= innerWidth - 4 ? right : Math.max(4, b.left - r.width + 2)}px`; el.style.top = `${Math.max(4, Math.min(from.getBoundingClientRect().top - 9, innerHeight - r.height - 4))}px`;
  }, hide = () => { clearTimeout(timer.current); if (isOpen()) pop.current!.hidePopover(); };
  return <div className="branch" onPointerEnter={e => { if (e.pointerType === 'mouse') later(show, 120); }} onPointerLeave={e => { if (e.pointerType === 'mouse') later(hide, 260); }}>
    <button ref={main} role="menuitem" aria-haspopup="menu" disabled={item.off} onClick={show} onKeyDown={e => { if (e.key !== 'ArrowRight' && e.key !== 'Enter' && e.key !== ' ') return; e.preventDefault(); show(); pop.current?.querySelector<HTMLButtonElement>('[role^=menuitem]:not(:disabled)')?.focus(); }}><Icon name={item.icon} /><span>{item.label}</span><i className="go"><Icon name="more" /></i></button>
    <div ref={pop} popover="auto" tabIndex={-1} className="menu context" role="menu" aria-label={item.label} onKeyDown={e => { if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); hide(); main.current?.focus(); } else walk(e); }}><Items items={item.sub} end={end} /></div>
  </div>;
}
