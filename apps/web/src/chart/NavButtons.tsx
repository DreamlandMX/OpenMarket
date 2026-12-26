import { useEffect, useState } from 'react';
import type { Chart } from 'klinecharts';
import { Icon } from '../ui/Icon.tsx';

/** 鼠标移到图的下边时出现的缩放和移动按钮 */
export function NavButtons({ chart: k, box, left, width, bottom, stay, onReset }: { chart: Chart; box: HTMLElement; left: number; width: number; /** K 线那一格的下边 */ bottom: number; /** 一直显示 */ stay: boolean; onReset: () => void }) {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const move = (e: PointerEvent) => { const y = e.clientY - box.getBoundingClientRect().top; setNear(!e.buttons && y > bottom - 110 && y < bottom); }, out = () => setNear(false), home = box.parentElement!;
    home.addEventListener('pointermove', move); home.addEventListener('pointerleave', out); return () => { home.removeEventListener('pointermove', move); home.removeEventListener('pointerleave', out); };
  }, [box, bottom]);
  if (width < 260) return null; const slide = (n: number) => k.scrollByDistance(n * k.getBarSpace().bar, 120);
  return <div className={`navs ${near || stay ? 'near' : ''}`} role="group" aria-label="缩放和移动" style={{ left: left + width / 2, top: bottom - 46 }}>
    {([['minus', '缩小', () => k.zoomAtCoordinate(1 / 1.25, undefined, 120)], ['plus', '放大', () => k.zoomAtCoordinate(1.25, undefined, 120)], ['left', '往左看更早的', () => slide(10)], ['right', '往右', () => slide(-10)], ['reset', '恢复默认的缩放和位置', onReset]] as const).map(([icon, name, run]) => <button key={icon} aria-label={name} title={name} onClick={run}><Icon name={icon} /></button>)}
  </div>;
}
