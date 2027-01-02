import type { PaperFill, PaperSide, PaperWhy } from './paper.ts';
import type { SymbolId } from './types.ts';

/* 从成交记录整理出每笔交易、余额和统计。电脑、网页、手机用同一份，数字才会一样 */

/** 从空仓到平完算一笔 */
export interface PaperTrade {
  group: string; account: string; /** 重置以前最早的那个账户 */ root: string; symbol: SymbolId; side: PaperSide; /** 一共开了多少 */ qty: number; /** 平均开仓价和平仓价 */ entry: number; exit: number; from: number; to: number;
  /** 扣掉来回手续费以后的盈亏 */ made: number; fee: number; /** 开仓一共用了多少钱 */ cost: number; /** 第一次开仓和最后一次平仓的委托编号 */ into: number; out: number; why: PaperWhy;
}
/** 收益率，0.1 是 10% */
export const tradeRate = (t: Pick<PaperTrade, 'made' | 'cost'>) => t.cost ? t.made / t.cost : 0;
export type TradeEnd = 'win' | 'lose' | 'even';
/** 不到一分钱算打平 */
export const tradeEnd = (t: Pick<PaperTrade, 'made'>): TradeEnd => t.made >= 0.005 ? 'win' : t.made <= -0.005 ? 'lose' : 'even';

/** 平完的交易，按平完的先后。fills 从旧到新 */
export function paperTrades(fills: readonly PaperFill[], account: string, root = account): PaperTrade[] {
  const open = new Map<string, { t: PaperTrade; left: number; got: number; shut: number; split: number }>(), out: PaperTrade[] = [];
  for (const f of fills) {
    let w = open.get(f.group); if (!w) { if (!f.open) continue; open.set(f.group, w = { t: { group: f.group, account, root, symbol: f.symbol, side: f.side, qty: 0, entry: 0, exit: 0, from: f.at, to: f.at, made: 0, fee: 0, cost: 0, into: f.no ?? f.n, out: 0, why: f.why }, left: 0, got: 0, shut: 0, split: 1 }); }
    // 中间拆过股：前面的数量换成现在的股数，不然开的和平的对不上
    const by = (f.split ?? 1) / w.split; if (by !== 1) { w.split *= by; w.t.qty *= by; w.left *= by; w.shut *= by; }
    const { t } = w; t.fee += f.fee; if (f.open) { t.qty += f.qty; t.cost += f.qty * f.price; w.left += f.qty; continue; }
    w.left -= f.qty; w.got += f.qty * f.price; w.shut += f.qty; t.made += f.profit ?? 0; if (w.left > t.qty * 1e-7) continue;
    open.delete(f.group); out.push({ ...t, entry: t.cost / t.qty, exit: w.got / w.shut, to: f.at, out: f.no ?? f.n, why: f.why });
  }
  return out;
}

/** 一笔成交让余额变了多少 */
export const fillChange = (f: PaperFill) => f.open ? -f.fee : -f.side * (f.price - (f.entry ?? f.price)) * f.qty - f.fee;

export interface PaperStats { count: number; wins: number; losses: number; /** 0.6 是 60% */ rate: number; /** 赚的加起来除以亏的加起来。没有亏过就没有 */ factor?: number; net: number; avg: number; avgWin: number; avgLoss: number; /** 平均赚和平均亏之比 */ ratio?: number; /** 累计盈亏从最高点掉下来最多多少美元 */ drop: number; fee: number; best: number; worst: number; /** 每平完一笔以后的累计盈亏 */ line: [at: number, sum: number][] }
/** trades 按平完的先后 */
export function paperStats(trades: readonly PaperTrade[]): PaperStats {
  let net = 0, fee = 0, up = 0, down = 0, wins = 0, losses = 0, top = 0, drop = 0, best = 0, worst = 0; const line: [number, number][] = [];
  for (const t of trades) { net += t.made; fee += t.fee; const e = tradeEnd(t); if (e === 'win') { wins++; up += t.made; } else if (e === 'lose') { losses++; down -= t.made; } top = Math.max(top, net); drop = Math.max(drop, top - net); best = Math.max(best, t.made); worst = Math.min(worst, t.made); line.push([t.to, net]); }
  const count = trades.length, avgWin = wins ? up / wins : 0, avgLoss = losses ? down / losses : 0;
  return { count, wins, losses, rate: count ? wins / count : 0, ...(down > 0 && { factor: up / down }), net, avg: count ? net / count : 0, avgWin, avgLoss, ...(avgWin && avgLoss && { ratio: avgWin / avgLoss }), drop, fee, best, worst, line };
}
/** 不到这么多笔，看不出好坏 */
export const FEW_TRADES = 30;

export interface PaperDaySum { date: string; made: number; fee: number; count: number; wins: number }
/** 一天一行。一笔交易算在全部平完的那一天 */
export function paperDays(trades: readonly PaperTrade[], day: (at: number) => string): Map<string, PaperDaySum> {
  const out = new Map<string, PaperDaySum>(); for (const t of trades) { const date = day(t.to), d = out.get(date) ?? { date, made: 0, fee: 0, count: 0, wins: 0 }; d.made += t.made; d.fee += t.fee; d.count++; if (tradeEnd(t) === 'win') d.wins++; out.set(date, d); } return out;
}
/** 按某一样分开看。一笔可以同时在几类里，比如有两个标签 */
export function splitTrades(trades: readonly PaperTrade[], keys: (t: PaperTrade) => readonly string[]): { key: string; stats: PaperStats }[] {
  const by = new Map<string, PaperTrade[]>(); for (const t of trades) for (const k of keys(t)) { const l = by.get(k); if (l) l.push(t); else by.set(k, [t]); } return [...by].map(([key, l]) => ({ key, stats: paperStats(l) })).sort((a, b) => b.stats.count - a.stats.count || (a.key < b.key ? -1 : 1));
}

/** 存成表格文件。等号开头的会被 Excel 当成公式，前面加个单引号 */
export function toCsv(rows: readonly (readonly (string | number | undefined)[])[]): string {
  const cell = (v: string | number | undefined) => { if (v === undefined) return ''; if (typeof v === 'number') return String(v); const s = /^[=+\-@\t\r]/.test(v) && !/^[+-]?[\d,.]+%?$/.test(v) ? `'${v}` : v; return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };
  return `\ufeff${rows.map(r => r.map(cell).join(',')).join('\r\n')}\r\n`;
}
