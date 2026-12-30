import { zoomOf } from '../lib/uiSize.ts';
import { useEffect, useId, useRef, type ReactNode } from 'react';

interface Props { label: string; trigger: ReactNode; width: number; className?: string; /** 从按钮右边展开，屏幕窄时仍在下方 */ side?: boolean; onClose?: () => void; /** 要打开时 */ onOpen?: () => void; children: (close: () => void) => ReactNode }

/** 下拉菜单。用浏览器自带的 popover：点外面或按 Esc 会关闭，也不会被可滚动的顶栏裁掉。 */
export function Menu({ label, trigger, width, className = '', side, onClose, onOpen, children }: Props) {
  const id = useId(), button = useRef<HTMLButtonElement>(null), pop = useRef<HTMLDivElement>(null);
  // 打开以后才知道多高，内容也会变高，太靠下就往上移
  const fit = () => { const el = pop.current!, p = el.getBoundingClientRect(); if (!p.height || p.bottom <= innerHeight - 4) return; const up = button.current!.getBoundingClientRect().top - 4 - p.height;
    // 底栏的按钮往上展开，不挡住自己
    el.style.top = `${(!side && up >= 4 ? up : Math.max(4, innerHeight - 4 - p.height)) / zoomOf(el)}px`; };
  useEffect(() => { const o = new ResizeObserver(fit); o.observe(pop.current!); return () => o.disconnect(); }, []);
  return <>
    <button ref={button} type="button" className={`b ${className}`} popoverTarget={id} aria-label={label} title={label}>{trigger}</button>
    <div ref={pop} id={id} popover="auto" className="menu" style={{ width }} role="group" aria-label={label} onBeforeToggle={e => {
      if (e.newState !== 'open') return; onOpen?.();
      const r = button.current!.getBoundingClientRect();
      const right = side && innerWidth > 800, z = zoomOf(pop.current!);
      pop.current!.style.left = `${Math.max(4, Math.min(right ? r.right + 4 : r.left, innerWidth - width * z - 4)) / z}px`;
      pop.current!.style.top = `${(right ? r.top : r.bottom + 4) / z}px`;
    }} onToggle={e => { if (e.newState === 'open') fit(); else onClose?.(); }}>{children(() => pop.current?.hidePopover())}</div>
  </>;
}
