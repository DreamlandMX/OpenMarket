/* 编辑自选时拖动排序。行高要和 style.css 里一样 */
const ROW = 72, HEAD = 48;
/** 排序时每一行多高 */
export const tall = (id: string) => id.startsWith('#') ? HEAD : ROW;
/** 第 from 行拖了 y 那么远，松手后排第几。盖过下一行一半才算过去 */
export function slotOf(items: readonly string[], from: number, y: number): number {
  let top = items.slice(0, from).reduce((n, x) => n + tall(x), 0) + y, n = 0; for (const x of items.filter((_, k) => k !== from)) { if (top < tall(x) / 2) break; top -= tall(x); n++; } return n;
}
