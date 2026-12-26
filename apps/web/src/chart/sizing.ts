import type { Sizing } from '@om/shared';

/** 照能接受的亏损倒推买多少：亏损 ÷ 每一份从开仓到止损亏的钱。不算手续费和滑点 */
export function sizeOf(entry: number, target: number, stop: number, s: Sizing) {
  const loss = s.unit === 'pct' ? s.cash * s.risk / 100 : s.risk, gap = Math.abs(entry - stop); if (!gap || !(loss > 0) || !Number.isFinite(gap)) return null;
  const count = loss / gap, cost = count * Math.abs(entry); return { count, cost, loss, gain: count * Math.abs(target - entry), /** 要用几倍的本金 */ times: cost / s.cash };
}
/** 数量和金额怎么写：大的留两位，小的留四位有效数字 */
export const amount = (v: number) => Math.abs(v) >= 100 ? v.toLocaleString('en-US', { maximumFractionDigits: 2 }) : v.toLocaleString('en-US', { maximumSignificantDigits: 4 });
