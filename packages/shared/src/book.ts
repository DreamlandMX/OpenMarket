import { providerOf, type SymbolId } from './types.ts';

export type Level = [price: number, size: number];
/** 两边都从最优价往外排。near 是前几档更新得快，之后的档位停在 deep 这个时间 */
export interface Book { bids: Level[]; asks: Level[]; /** 没合并过的价差 */ spread?: number; near?: number; deep?: number }
/** buy 表示主动买入 */
export interface Trade { id: string; time: number; price: number; size: number; buy: boolean }

export const BOOK_ROWS = 25, MAX_TRADES = 500;

/** 用“完整快照 + 之后的改动”维护的盘口 */
export class OrderBook {
  bids: Level[] = []; asks: Level[] = [];
  reset(bids: Level[], asks: Level[]) { this.bids = bids.filter(l => l[1] > 0).sort((a, b) => b[0] - a[0]); this.asks = asks.filter(l => l[1] > 0).sort((a, b) => a[0] - b[0]); }
  /** 数量是新的总量，0 表示这一档没了 */
  set(side: 'bids' | 'asks', price: number, size: number) {
    const list = this[side], dir = side === 'bids' ? -1 : 1;
    let lo = 0, hi = list.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if ((list[m]![0] - price) * dir < 0) lo = m + 1; else hi = m; }
    if (list[lo]?.[0] === price) { if (size > 0) list[lo] = [price, size]; else list.splice(lo, 1); } else if (size > 0) list.splice(lo, 0, [price, size]);
  }
  /** 买价不低于卖价，说明漏了数据 */
  get crossed() { return !!this.bids[0] && !!this.asks[0] && this.bids[0][0] >= this.asks[0][0]; }
}

/** 按 step 合并价格。买单往下归，卖单往上归，这样合并后两边不会重叠 */
export function mergeLevels(levels: Level[], step: number, side: 'bids' | 'asks', rows = BOOK_ROWS): Level[] {
  const out: Level[] = [], bid = side === 'bids'; let at = NaN, full = false;
  for (const [price, size] of levels) {
    // 小数除法会差一点点，例如 0.3 / 0.1
    const n = bid ? Math.floor(price / step + 1e-6) : Math.ceil(price / step - 1e-6);
    if (n !== at) { if (out.length === rows) { full = true; break; } at = n; out.push([Number((n * step).toPrecision(12)), 0]); }
    out[out.length - 1]![1] += size;
  }
  // 数据到头时，最后一档可能只收到一部分
  const edge = levels.at(-1)?.[0], last = out.at(-1)?.[0];
  if (!full && out.length > 1 && edge !== undefined && last !== undefined && (bid ? last < edge - step * 1e-6 : last > edge + step * 1e-6)) out.pop();
  for (const l of out) l[1] = Number(l[1].toPrecision(12));
  return out;
}

/** 快的只有前几档，慢的有更多档。接在一起时去掉重叠的部分 */
export function joinBooks(fast: Book, slow: Book, deep: number): Book {
  const join = (a: Level[], b: Level[], bid: boolean) => { const end = a.at(-1)?.[0]; return end === undefined ? b : [...a, ...b.filter(l => bid ? l[0] < end : l[0] > end)]; };
  return { bids: join(fast.bids, slow.bids, true), asks: join(fast.asks, slow.asks, false), ...(fast.spread !== undefined && { spread: fast.spread }), near: Math.max(fast.bids.length, fast.asks.length), deep };
}

/** 深度图可选的范围，离中间价多远。0 是自动 */
export const DEPTH_RANGES = [0, 0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1] as const, DEPTH_POINTS = 150, AUTO_MAX = 0.05;
/** 深度图：每一档是“到这个价为止一共挂了多少”。bidEnd、askEnd 是数据到头的价格，没有就是超出了范围 */
export interface DepthView { mid: number; range: number; bids: Level[]; asks: Level[]; bidEnd?: number; askEnd?: number; deep?: number }
const middle = (b: Book) => { const bid = b.bids[0]?.[0], ask = b.asks[0]?.[0]; return bid !== undefined && ask !== undefined ? (bid + ask) / 2 : bid ?? ask; };

/** 自动范围：刚好放下现有的数据，最多 5%。差得不多就沿用上次的，免得来回跳 */
export function autoRange(b: Book, was?: number): number {
  const mid = middle(b); if (!mid) return was ?? AUTO_MAX;
  const cover = Math.min(AUTO_MAX, Math.max(...[b.bids, b.asks].map(l => Math.abs((l.at(-1)?.[0] ?? mid) - mid) / mid)));
  if (was !== undefined && cover <= was * 1.02 && cover >= was * 0.4) return was;
  return [0.0005, 0.001, 0.002, 0.003, 0.005, 0.01, 0.015, 0.02, 0.03, 0.04].find(r => r >= cover) ?? AUTO_MAX;
}
/** 把盘口变成累计曲线。只留范围里的，太密时按价格分段，每段留最后一档，累计数仍然准确 */
export function depthView(b: Book, range: number, points = DEPTH_POINTS): DepthView | null {
  const mid = middle(b); if (!mid) return null;
  const width = mid * range / points;
  const side = (levels: Level[]) => {
    const out: Level[] = []; let sum = 0, at = -1, more = false;
    for (const [price, size] of levels) {
      const far = Math.abs(price - mid); if (far > mid * range * (1 + 1e-9)) { more = true; break; }
      const n = Math.floor(far / width); sum += size;
      const l: Level = [price, Number(sum.toPrecision(12))]; if (n === at) out[out.length - 1] = l; else { at = n; out.push(l); }
    }
    return { out, end: more ? undefined : levels.at(-1)?.[0] };
  };
  const bids = side(b.bids), asks = side(b.asks);
  return { mid, range, bids: bids.out, asks: asks.out, ...(bids.end !== undefined && { bidEnd: bids.end }), ...(asks.end !== undefined && { askEnd: asks.end }), ...(b.deep !== undefined && { deep: b.deep }) };
}
/** 到 price 为止的累计。数据没到那么远时不知道 */
export function depthAt(v: DepthView, price: number): number | undefined {
  const bid = price < v.mid, list = bid ? v.bids : v.asks, end = bid ? v.bidEnd : v.askEnd;
  if (!list.length || (end !== undefined && (bid ? price < end : price > end))) return undefined;
  let sum = 0; for (const [p, s] of list) { if (bid ? p < price : p > price) break; sum = s; }
  return sum;
}

/** 可以按多大的价格合并。Hyperliquid 由交易所合并，只支持固定几种 */
export function bookSteps(id: SymbolId, tick: number, price: number): number[] {
  const unit = 10 ** (Math.floor(Math.log10(price)) - 4), clean = (v: number) => Number(v.toPrecision(12));
  const all = providerOf(id) === 'hl' ? [2, 5, 10, 100].map(n => clean(n * unit)).filter(s => s > tick * 1.5) : Array.from({ length: 8 }, (_, k) => [5, 10].map(n => clean(tick * n * 10 ** k))).flat();
  return [clean(tick), ...all.filter(s => s <= price * 0.0025)];
}
/** 默认合并到价格的万分之一左右，免得全是零碎的档位 */
export const defaultStep = (steps: number[], price: number) => steps.reduce((a, b) => Math.abs(Math.log(b / (price * 1e-4))) < Math.abs(Math.log(a / (price * 1e-4))) ? b : a);

/** 把新的成交并进列表，最新的在前。补历史时会有重复，按编号去掉 */
export function mergeTrades(list: Trade[], add: Trade[], max = MAX_TRADES): Trade[] {
  const known = new Set(list.map(t => t.id)), fresh: Trade[] = [];
  for (const t of add) if (!known.has(t.id)) { known.add(t.id); fresh.push(t); }
  if (!fresh.length) return list;
  return [...fresh.reverse(), ...list].sort((a, b) => b.time - a.time).slice(0, max);
}
