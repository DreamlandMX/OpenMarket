import { useEffect, type RefObject } from 'react';

const HEAD = 48;
/** 参数窗口靠边放：右侧面板开着就盖在面板上，否则放在图的左下。拖标题可以挪开 */
export function useAside(ref: RefObject<HTMLDialogElement | null>, /** 总是放在图的左下，不挡价格轴 */ left = false) {
  useEffect(() => {
    const el = ref.current!; el.showModal();
    const put = (x: number, y: number) => { el.style.left = `${Math.max(4, Math.min(x, innerWidth - el.offsetWidth - 4))}px`; el.style.top = `${Math.max(4, Math.min(y, innerHeight - HEAD))}px`; };
    el.style.margin = '0'; el.style.right = 'auto'; el.style.bottom = 'auto';
    const side = document.querySelector('.side')?.getBoundingClientRect(), main = document.querySelector('.main')?.getBoundingClientRect();
    if (!left && side && side.top < 100) put(side.left, side.top + 4); else put((main?.left ?? 0) + 8, Math.max(HEAD, innerHeight - el.offsetHeight - 52));
    const down = (e: PointerEvent) => {
      // 窗口里换一页，标题也换了，所以到按下时才找
      const head = (e.target as HTMLElement).closest<HTMLElement>('.dh'); if (e.button || !head || (e.target as HTMLElement).closest('button')) return;
      const r = el.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top; head.setPointerCapture(e.pointerId);
      const move = (m: PointerEvent) => put(m.clientX - dx, m.clientY - dy), stop = () => { head.removeEventListener('pointermove', move); head.removeEventListener('pointerup', stop); head.removeEventListener('pointercancel', stop); };
      head.addEventListener('pointermove', move); head.addEventListener('pointerup', stop); head.addEventListener('pointercancel', stop);
    };
    el.classList.add('grab'); el.addEventListener('pointerdown', down);
    // 内容变多、窗口变高后底下的按钮不能掉到屏幕外面
    const grow = new ResizeObserver(() => { const r = el.getBoundingClientRect(); if (r.height && r.bottom > innerHeight - 4) el.style.top = `${Math.max(4, innerHeight - r.height - 4)}px`; }); grow.observe(el);
    return () => { grow.disconnect(); el.removeEventListener('pointerdown', down); };
  }, []);
}
