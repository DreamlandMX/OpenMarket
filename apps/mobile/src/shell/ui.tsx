import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Icon, type IconName } from '../../../web/src/ui/Icon.tsx';
import { ghost } from '../pull.ts';

/** 从底下升起来的一层。往下拖标题或点外面关掉 */
export function Sheet({ title, onClose, children, tall, left, head, kind = '' }: { title: string; onClose: () => void; children: ReactNode; tall?: boolean; /** 标题左边的按钮 */ left?: ReactNode; /** 换掉标题那一行，关闭按钮还在 */ head?: ReactNode; kind?: string }) {
  const box = useRef<HTMLDialogElement>(null);
  // 往下拖和关掉的动画在 pull.ts
  useLayoutEffect(() => { const d = box.current!; return () => { ghost(d); dispatchEvent(new Event('om-sheet-off')); }; }, []);
  useEffect(() => { const d = box.current!; if (!d.open) d.showModal(); }, []);
  return <dialog ref={box} className={`ph-sheet ${tall ? 'ph-tall' : ''} ${kind}`} aria-label={title} onCancel={e => { if (e.target !== e.currentTarget) return; e.preventDefault(); onClose(); }} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <header>{head ?? <>{left ?? <span className="ph-round ph-ghost" />}<h2>{title}</h2></>}<button type="button" className="ph-round" aria-label="关闭" onClick={onClose}><Icon name="close" /></button></header>{children}</dialog>;
}
export const Tile = ({ icon, name, onClick, on, off, badge, children }: { icon?: IconName; name: string; onClick?: () => void; on?: boolean; off?: boolean; badge?: boolean; children?: ReactNode }) => <button type="button" className={`ph-tile ${on ? 'on' : ''}`} aria-pressed={on} disabled={off} onClick={onClick}>{icon ? <Icon name={icon} /> : children}<span>{name}</span>{badge && <i className="ph-badge" />}</button>;
export const Line = ({ icon, name, note, onClick, off }: { icon?: IconName; name: string; note?: string | undefined; onClick: () => void; off?: boolean }) => <button type="button" className="ph-line" disabled={off} onClick={onClick}>{icon && <Icon name={icon} />}<span>{name}{note && <small>{note}</small>}</span><Icon name="right" /></button>;
export const Switch = ({ name, note, on, set }: { name: string; note?: string; on: boolean; set: () => void }) => <button type="button" className="ph-line" role="switch" aria-checked={on} onClick={set}><span>{name}{note && <small>{note}</small>}</span><i className="ph-switch" /></button>;
export const Choice = <T extends string>({ name, value, all, set }: { name: string; value: T; all: readonly (readonly [T, string])[]; set: (v: T) => void }) => <div className="ph-line"><span>{name}</span><div className="ph-seg" role="group" aria-label={name}>{all.map(([v, text]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => set(v)}>{text}</button>)}</div></div>;
