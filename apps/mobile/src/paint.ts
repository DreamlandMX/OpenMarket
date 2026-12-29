/** 图表页被别的页盖住时，图先不画，回来再一次画好。数据照常更新 */
let covered = false, resting = false; const held = new Set<() => void>();
export function paint(f: () => void, canvas: Element): number { if (!resting && !covered || !resting && !canvas.closest('.stage')) return requestAnimationFrame(f); held.add(f); return 2 ** 31 - 1; }
export function cover(on: boolean) { covered = on; again(); }
/** 软件切到后台但还在盯盘：什么图都不用画 */
export function rest(on: boolean) { resting = on; again(); }
function again() { if (covered || resting) return; const all = [...held]; held.clear(); for (const f of all) f(); }
(globalThis as { __omPaint?: typeof paint }).__omPaint = paint;
