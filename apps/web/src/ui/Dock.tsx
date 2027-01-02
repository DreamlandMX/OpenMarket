import type { ReactNode } from 'react';
import { Grip, useHeight } from './Grip.tsx';


/** 图下面的面板，拖上边改高矮。tall 是盖住图，占满中间 */
export function Dock({ name, save, usual, tall, className, children }: { name: string; /** 高矮记在哪里 */ save: string; usual: number; tall: boolean; className: string; children: ReactNode }) {
  const size = useHeight(save, usual, 240);
  return <section className={`pine ${className} ${tall ? 'tall' : ''}`} style={{ height: size.height }} aria-label={name}><Grip label={`调整${name}的高矮`} at={size} />{children}</section>;
}
