/** 离边多近开始滚，和拖到列表外面多远还算 */
const EDGE = 56, OUT = 72, SLOW = 90, FAST = 1100;
/** 每秒滚多少，负数是往上。y 是指针，top 和 bottom 是列表的上下边。越靠边越快 */
export function dragSpeed(y: number, top: number, bottom: number): number {
  const edge = Math.min(EDGE, (bottom - top) / 3), pace = (d: number) => SLOW + (FAST - SLOW) * Math.min(1, d / edge) ** 2;
  if (y < top - OUT || y > bottom + OUT) return 0;
  return y < top + edge ? -pace(top + edge - y) : y > bottom - edge ? pace(y - bottom + edge) : 0;
}
/** 拖着一行靠近列表的上下边时，列表跟着滚。能滚的列表里能拖的都管 */
export function followDrag() {
  let box: HTMLElement | undefined, frame = 0, at: { x: number; y: number } | undefined, last = 0, rest = 0;
  const end = () => { cancelAnimationFrame(frame); box = undefined; at = undefined; };
  const step = (now: number) => {
    if (!box?.isConnected) return end(); const ms = Math.min(50, now - last), r = box.getBoundingClientRect(); last = now;
    const v = at && at.x >= r.left && at.x <= r.right ? dragSpeed(at.y, r.top, r.bottom) : 0;
    // 不满一个像素的攒着
    if (v) { rest += v * ms / 1000; const whole = Math.trunc(rest); if (whole) { rest -= whole; box.scrollTop += whole; } } else rest = 0;
    frame = requestAnimationFrame(step);
  };
  document.addEventListener('dragstart', e => { end(); const list = (e.target as Element | null)?.closest?.('li')?.closest<HTMLElement>('.scroll'); if (!list) return; box = list; rest = 0; last = performance.now(); frame = requestAnimationFrame(step); });
  // 指到“移到另一张表”上时不滚
  document.addEventListener('dragover', e => { at = (e.target as Element | null)?.closest?.('.dropto') ? undefined : { x: e.clientX, y: e.clientY }; });
  for (const k of ['dragend', 'drop'] as const) document.addEventListener(k, end, true);
}
