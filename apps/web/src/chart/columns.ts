/** 画布上一个单位等于几个屏幕像素。图表库把画布凑成整数个像素，和屏幕比例差一点点，按屏幕比例算会留下细缝，所以从画笔上读 */
export const ratioOf = (ctx: CanvasRenderingContext2D) => ctx.getTransform?.()?.a || globalThis.devicePixelRatio || 1;
/** 一条细线多粗，正好是整数个屏幕像素 */
const hair = (ratio: number) => Math.max(1, Math.floor(ratio)) / ratio;
/** 窄到这么多时不留细线，不然缩小以后全是线 */
const THIN = 4;
/** 指标的柱子一根挨一根，中间只留一条细线，一根一根还分得清。左右两边都取和旁边那根的正中间，再对齐到屏幕的像素，
    所以细线一样粗，也不会叠在一起变深。缩得比一个像素还小时，几根共用一个像素，只画其中一根 */
export function columnAt(prev: number, x: number, next: number, ratio: number): { x: number; width: number } {
  const snap = (v: number) => Math.round(v * ratio) / ratio, left = snap((prev + x) / 2), whole = Math.max(0, snap((x + next) / 2) - left);
  return { x: left, width: whole >= THIN ? whole - hair(ratio) : whole };
}
/** 柱子的上下两头。zero 是零线的位置，柱子的底边和零线齐平，正的负的都盖住它，没有毛边 */
export function columnFrom(zero: number, y: number, ratio: number): { y: number; height: number } {
  const { top, size } = zeroAt(zero, ratio), end = Math.round(y * ratio) / ratio;
  return y < zero ? { y: Math.min(end, top), height: top + size - Math.min(end, top) } : { y: top, height: Math.max(end, top + size) - top };
}
/** 零线画在哪里、多粗，对齐到屏幕的像素 */
export const zeroAt = (zero: number, ratio: number) => ({ top: Math.floor(zero * ratio) / ratio, size: hair(ratio) });
