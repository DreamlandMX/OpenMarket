/** 右边的标签高度都是 size，排开不重叠，也不出画面。keep 是现价标签占的地方和现价的位置：不能盖住，比现价高的排在上面，低的排在下面。实在放不下的是 null，先去掉不要紧的，再去掉离现价最远的 */
export function arrange(ys: readonly number[], size: number, keep: readonly [top: number, bottom: number, at: number] | null, height: number, prime: readonly boolean[] = []): (number | null)[] {
  const out: (number | null)[] = ys.map(() => null), order = ys.map((_, i) => i).sort((a, b) => ys[a]! - ys[b]!), mid = keep ? keep[2] : -Infinity;
  const side = (ids: number[], top: number, bottom: number, near: 'top' | 'bottom') => {
    const room = Math.max(0, Math.floor((bottom - top) / size)); if (ids.length > room) { const far = near === 'top' ? ids.toReversed() : ids, drop = new Set([...far.filter(i => !prime[i]), ...far.filter(i => prime[i])].slice(0, ids.length - room)); ids = ids.filter(i => !drop.has(i)); }
    // 先往下推开，碰到底再往回推
    let floor = top + size / 2; for (const i of ids) { out[i] = Math.max(ys[i]!, floor); floor = out[i]! + size; }
    let roof = bottom - size / 2; for (const i of ids.toReversed()) { out[i] = Math.min(out[i]!, roof); roof = out[i]! - size; }
  };
  side(order.filter(i => ys[i]! < mid), 0, keep?.[0] ?? 0, 'bottom'); side(order.filter(i => ys[i]! >= mid), keep?.[1] ?? 0, height, 'top');
  return out;
}
