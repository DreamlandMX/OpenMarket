import { useEffect, useRef, useState, type RefObject } from 'react';
import { OPEN } from './popover.ts';

interface Tip { name: string; key: string; use: string; at: DOMRect; side: boolean }
const WAIT = 300, WARM = 400;

/** 鼠标停在画图工具上时，在旁边写出名字、快捷键和用途。
    文字写在按钮上：aria-label（或 data-name）是名字，data-key 是快捷键，data-use 是用途。notes 关了就只写名字 */
export function ToolTip({ box, notes }: { box: RefObject<HTMLElement | null>; notes: boolean }) {
  const [tip, setTip] = useState<Tip | null>(null), pop = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current!; let timer = 0, now: HTMLElement | null = null, left = 0;
    const hide = () => { clearTimeout(timer); if (now) left = performance.now(); now = null; setTip(null); };
    const show = (b: HTMLElement) => { const r = el.getBoundingClientRect(); setTip({ name: b.dataset.name ?? b.getAttribute('aria-label') ?? '', key: b.dataset.key ?? '', use: b.dataset.use ?? '', at: b.getBoundingClientRect(), side: r.height > r.width }); };
    const find = (e: Event) => (e.target as Element).closest<HTMLElement>('button[data-use]');
    const over = (e: PointerEvent) => { if (e.pointerType !== 'mouse' || e.buttons) return; const b = find(e); if (b === now) return; const warm = performance.now() - left < WARM || now !== null; hide(); if (!b) return; now = b; timer = window.setTimeout(() => show(b), warm ? 60 : WAIT); };
    const focus = (e: FocusEvent) => { const b = find(e); if (b?.matches(':focus-visible')) { hide(); now = b; show(b); } };
    el.addEventListener('pointerover', over); el.addEventListener('pointerleave', hide); el.addEventListener('pointerdown', hide); el.addEventListener('click', hide); el.addEventListener('scroll', hide); el.addEventListener('focusin', focus); el.addEventListener('focusout', hide); addEventListener('keydown', hide);
    return () => { clearTimeout(timer); el.removeEventListener('pointerover', over); el.removeEventListener('pointerleave', hide); el.removeEventListener('pointerdown', hide); el.removeEventListener('click', hide); el.removeEventListener('scroll', hide); el.removeEventListener('focusin', focus); el.removeEventListener('focusout', hide); removeEventListener('keydown', hide); };
  }, [box]);
  useEffect(() => {
    const p = pop.current!; if (!tip) { if (p.matches(OPEN)) p.hidePopover(); return; }
    if (!p.matches(OPEN)) p.showPopover();
    const { at, side } = tip, w = p.offsetWidth, h = p.offsetHeight, below = at.bottom + 8 + h <= innerHeight - 4;
    p.style.left = `${Math.max(4, Math.min(side ? at.right + 14 : at.left + at.width / 2 - w / 2, innerWidth - w - 4))}px`;
    p.style.top = `${side ? Math.max(4, Math.min(at.top + at.height / 2 - h / 2, innerHeight - h - 4)) : below ? at.bottom + 8 : at.top - h - 8}px`;
  }, [tip, notes]);
  return <div ref={pop} popover="manual" className="tooltip" role="tooltip">{tip && <><b>{tip.name}{tip.key && <kbd>{tip.key}</kbd>}</b>{notes && tip.use && <span>{tip.use}</span>}</>}</div>;
}
