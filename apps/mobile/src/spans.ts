/** 一屏能看多久，说个大概就行 */
export function about(ms: number): string {
  const m = ms / 6e4, h = m / 60, d = h / 24; const n = (v: number) => Math.max(1, Math.round(v));
  return m < 100 ? `${n(m)} 分钟` : h < 48 ? `${n(h)} 小时` : d < 60 ? `${n(d)} 天` : d < 700 ? `${n(d / 30.4)} 个月` : `${n(d / 365)} 年`;
}
/** 刻度尺：每格多宽，隔几格写一个数 */
export const ruler = (most: number) => most <= 24 ? { step: 34, mark: 1 } : { step: 12, mark: 5 };
export const at = (left: number, step: number, most: number) => Math.max(1, Math.min(most, Math.round(left / step) + 1));
/** 正好等于哪根 K 线的开高低收，就是吸住了 */
export function caught(bars: readonly { open: number; high: number; low: number; close: number }[], p: { dataIndex?: number; value?: number } | undefined): string {
  const b = p?.dataIndex === undefined ? undefined : bars[p.dataIndex]; return b && p!.value !== undefined && [b.open, b.high, b.low, b.close].includes(p!.value) ? `${p!.dataIndex} ${p!.value}` : '';
}
