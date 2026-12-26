import { useEffect, useState } from 'react';
import type { Chart } from 'klinecharts';
import { isScaled, resetScale } from './axis.ts';
import { keyText } from '../lib/keys.ts';

/** 鼠标移到价格轴上时，最下边出现的两个按钮：自动缩放和对数坐标 */
export function AxisButtons({ chart: k, box, left, width, bottom, log, fixed, onLog }: { chart: Chart; box: HTMLElement; /** 价格轴在左边 */ left: boolean; width: number; /** K 线那一格的下边 */ bottom: number; log: boolean; /** 不能换坐标 */ fixed: boolean; onLog: () => void }) {
  const [near, setNear] = useState(false), [auto, setAuto] = useState(true);
  useEffect(() => {
    const move = (e: PointerEvent) => { const r = box.getBoundingClientRect(), x = left ? e.clientX - r.left : r.right - e.clientX, y = e.clientY - r.top; setNear(!e.buttons && x >= 0 && x <= width && y < bottom); setAuto(!isScaled(k)); }, out = () => setNear(false), home = box.parentElement!;
    home.addEventListener('pointermove', move); home.addEventListener('pointerleave', out); return () => { home.removeEventListener('pointermove', move); home.removeEventListener('pointerleave', out); };
  }, [k, box, left, width, bottom]);
  const key = keyText('log');
  return <div className={`axisbtns ${near ? 'near' : ''}`} role="group" aria-label="价格轴" style={{ [left ? 'left' : 'right']: Math.max(0, width - 42), top: bottom - 54 }}>
    <button className={auto ? 'on' : ''} disabled={auto} title={auto ? '价格轴正跟着 K 线自动缩放' : '恢复自动缩放'} onClick={() => { resetScale(k); setAuto(true); }}>自动</button>
    <button className={log ? 'on' : ''} aria-pressed={log} disabled={fixed} title={key ? `对数坐标（${key}）` : '对数坐标'} onClick={onLog}>对数</button>
  </div>;
}
