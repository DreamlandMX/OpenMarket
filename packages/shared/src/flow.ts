/** 每个价位上买了多少、卖了多少。一分钟一份，价位用第几格表示，一格 step 这么高 */
export interface FlowPage {
  /** 一格多高 */ step: number;
  /** 从这个时间起，存过的真实成交都在里面。还没有数据时是 null */ since: number | null;
  /** 往前还能不能再取 */ more: boolean;
  /** 每一项是一分钟：开始时间，然后每三个数一组，第几格、买、卖 */ minutes: [time: number, cells: number[]][];
  /** 哪几段时间的成交是全的，从早到晚。最后一段一直到现在，中间空着的是服务没开的时候 */ spans: [from: number, to: number][];
}
/** 1、2、5、10、20 这样整齐的数里，不小于 v 的最小一个 */
export function niceStep(v: number): number { const base = 10 ** Math.floor(Math.log10(v) + 1e-9); for (const n of [1, 2, 5]) if (base * n >= v * (1 - 1e-9)) return tidy(base * n); return tidy(base * 10); }
const tidy = (v: number) => Number(v.toPrecision(12));
/** 存的时候一格多高：大约是价格的万分之一，不会比最小变动还小 */
export const flowStep = (price: number, tick: number): number => { const v = niceStep(price * 5e-5); return v > tick ? tidy(Math.max(1, Math.round(v / tick)) * tick) : tick; };
/** 在第几格。小数相除会差一点点，所以多加一点再取整 */
export const cellOf = (price: number, step: number): number => Math.floor(price / step + 1e-6);
