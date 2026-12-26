import { useEffect, useRef } from 'react';
import type { Chart } from 'klinecharts';
import { Icon } from '../ui/Icon.tsx';
import { frameOf, plotOf, priceAt } from './axis.ts';

const SIZE = 20;
/** 价格轴旁边跟着光标上下走的加号。held 是菜单开着，先停在原处 */
export function AxisPlus({ chart, digits, any, side, crossAt, held, onOpen }: { chart: Chart; digits: number; /** 零和负数也行 */ any: boolean; /** 价格轴在左边 */ side: boolean; /** 竖线锁住时画在哪 */ crossAt: () => number | undefined; held: boolean; /** left 是加号左边在屏幕上的位置 */ onOpen: (price: number, left: number, top: number) => void }) {
  const button = useRef<HTMLButtonElement>(null), y = useRef(0), stay = useRef(held); stay.current = held;
  useEffect(() => { if (!held) button.current!.hidden = true; }, [held]);
  useEffect(() => {
    const el = button.current!, area = el.parentElement!, canvas = area.querySelector('.canvas')!, hide = () => { if (!stay.current) el.hidden = true; };
    const move = (e: MouseEvent) => {
      const at = e.target as Node; if (stay.current || el.contains(at)) return;
      const { top, height } = frameOf(chart), plot = plotOf(chart); y.current = e.clientY - area.getBoundingClientRect().top - top;
      // 按着鼠标时是在拖图或画线
      const price = e.buttons || !canvas.contains(at) || y.current < 0 || y.current >= height ? undefined : priceAt(chart, y.current, digits, any); if (price === undefined) return hide();
      el.hidden = false; el.style.left = `${side ? plot.left : plot.left + plot.width - SIZE}px`; el.style.top = `${top + Math.max(0, Math.min(height - SIZE, y.current - SIZE / 2))}px`; el.title = `在 ${price.toFixed(digits)} 建提醒或画水平线`;
    };
    area.addEventListener('mousemove', move); area.addEventListener('mousedown', move); area.addEventListener('mouseleave', hide);
    return () => { area.removeEventListener('mousemove', move); area.removeEventListener('mousedown', move); area.removeEventListener('mouseleave', hide); };
  }, [chart, digits, any, side]);
  // 光标移到加号上就离开了图，十字线会消失，这里把它留住
  const cross = (on: boolean) => requestAnimationFrame(() => { if (on && !button.current) return; chart.executeAction('onCrosshairChange', (on ? { x: crossAt() ?? (side ? SIZE / 2 : plotOf(chart).width - SIZE / 2), y: y.current, paneId: 'candle_pane' } : undefined) as unknown as { x: number }); });
  return <button ref={button} className="axisplus" hidden tabIndex={-1} aria-label="在这个价建提醒或画水平线" onMouseEnter={() => cross(true)} onMouseLeave={e => { if (!(e.relatedTarget instanceof Element && e.relatedTarget.closest('.canvas'))) cross(false); }}
    onClick={e => { const price = priceAt(chart, y.current, digits, any), r = e.currentTarget.getBoundingClientRect(); if (price !== undefined) onOpen(price, r.left, r.top); }}><Icon name="plus" /></button>;
}
