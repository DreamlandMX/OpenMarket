type Bar = { open: number; high: number; low: number; close: number; volume?: number | undefined };
export interface VolumeProfile { low: number; high: number; up: number[]; down: number[]; /** 成交最多的那一档 */ peak: number; /** 那一档中间的价格 */ price: number }
/** 把每根 K 线的成交量平均摊到它经过的价位上。没有逐笔数据，只能这样估算 */
export function profile(data: readonly Bar[], from: number, to: number, rows = 28): VolumeProfile {
  const bars = data.slice(from, to + 1);
  let low = Infinity, high = -Infinity;
  for (const b of bars) { low = Math.min(low, b.low); high = Math.max(high, b.high); }
  const n = high > low ? rows : 1, step = (high - low) / n || 1, up = Array<number>(n).fill(0), down = Array<number>(n).fill(0), row = (v: number) => Math.min(n - 1, Math.floor((v - low) / step));
  for (const b of bars) {
    const i = row(b.low), j = row(b.high), side = b.close >= b.open ? up : down;
    for (let r = i; r <= j; r++) side[r]! += (b.volume ?? 0) / (j - i + 1);
  }
  const sums = up.map((v, i) => v + down[i]!), peak = sums.indexOf(Math.max(...sums));
  return { low, high, up, down, peak, price: low + (peak + 0.5) * (high - low) / n };
}
/** 从成交最多的那一档往两边扩，直到包住七成成交量。返回最低和最高那一档，以及它们外侧的价格 */
export function valueArea(p: VolumeProfile, share = 0.7) {
  const sums = p.up.map((v, i) => v + p.down[i]!), whole = sums.reduce((a, b) => a + b, 0), step = (p.high - p.low) / sums.length; let from = p.peak, to = p.peak, got = sums[p.peak]!;
  while (got < whole * share && (from > 0 || to < sums.length - 1)) { const below = sums[from - 1] ?? -1, above = sums[to + 1] ?? -1; if (above >= below) got += sums[++to]!; else got += sums[--from]!; }
  return { from, to, low: p.low + from * step, high: p.low + (to + 1) * step };
}
const DAY = 864e5;
/** 成交量分布按什么分段：日线以下按天，日线到周线以下按月，再大按年 */
export function spans(bars: readonly { timestamp: number }[]): { from: number; to: number }[] {
  let step = Infinity; for (let i = 1; i < Math.min(bars.length, 200); i++) step = Math.min(step, bars[i]!.timestamp - bars[i - 1]!.timestamp);
  const key = (t: number) => { if (step < DAY) return Math.floor(t / DAY); const d = new Date(t); return step < 7 * DAY ? d.getUTCFullYear() * 12 + d.getUTCMonth() : d.getUTCFullYear(); }, out: { from: number; to: number }[] = []; let last = NaN;
  bars.forEach((b, i) => { const k = key(b.timestamp); if (k === last) out.at(-1)!.to = i; else { out.push({ from: i, to: i }); last = k; } });
  return out;
}
