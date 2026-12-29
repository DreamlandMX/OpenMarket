import { useEffect, useState, useSyncExternalStore } from 'react';
import { isUsStock, PHASE_LABEL, usOpen, usParts, usPhaseEnd, usSession, type Instrument, type SymbolId, type UsPart, type UsPhase } from '@om/shared';
import { getPage } from './api.ts';

/** 美股现在的时段，全页共用一个计时 */
const read = () => { const t = Date.now(); return { ...usSession(t), open: usOpen(t), parts: usParts(t) }; };
let now = read(); const seen = new Set<() => void>();
setInterval(() => { const n = read(); if (n.phase !== now.phase || n.close !== now.close) { now = n; seen.forEach(f => f()); } }, 10_000);
export const useSession = () => useSyncExternalStore(f => { seen.add(f); return () => { seen.delete(f); }; }, () => now);

/** 合约在美股收盘或开盘那一刻的价格。每个品种每一刻只取一次，最多同时取三个 */
const kept = new Map<string, number>(), jobs = new Map<string, Promise<number | undefined>>(), waiting: (() => void)[] = []; let running = 0;
async function load(id: SymbolId, t: number): Promise<number | undefined> {
  if (running >= 3) await new Promise<void>(r => waiting.push(r)); running++;
  try {
    // 那一刻前最后一根 5 分钟线。没人成交的时候会缺，往前多看几根
    const bar = (await getPage(id, '5m', t + 3e5, undefined, 12, true)).candles.filter(c => c.time < t && c.time >= t - 36e5).at(-1); if (bar) kept.set(`${id} ${t}`, bar.close); return bar?.close;
  } catch { return undefined; } finally { running--; waiting.shift()?.(); }
}
const keyOf = (i: Instrument, t: number) => `${i.id} ${t}`;
/** 合约在某一刻的价格，t 空着就不取 */
function usePoint(i: Instrument, t: number | undefined): number | undefined {
  const on = t !== undefined && isUsStock(i), key = keyOf(i, t ?? 0), [, redraw] = useState(0);
  useEffect(() => {
    if (!on || kept.has(key)) return;
    let gone = false, timer: number;
    const go = () => { const job = jobs.get(key) ?? load(i.id, t).finally(() => jobs.delete(key)); jobs.set(key, job); void job.then(v => { if (gone) return; if (v === undefined) timer = window.setTimeout(go, 60_000); else redraw(n => n + 1); }); };
    timer = window.setTimeout(go, 200); return () => { gone = true; clearTimeout(timer); };
  }, [on, key]);
  return on ? kept.get(key) : undefined;
}
/** 盘外涨跌的比较基准。盘中和不是美股的没有 */
export const useClose = (i: Instrument): number | undefined => { const s = useSession(); return usePoint(i, s.phase === 'regular' ? undefined : s.close); };
/** 盘外涨跌的百分比。盘外时跟着现价变，盘中是今天盘前最后涨跌了多少 */
export function extOf(i: Instrument, last: number | undefined): number | undefined {
  if (!isUsStock(i)) return undefined;
  const from = kept.get(keyOf(i, now.close)), to = now.phase === 'regular' ? kept.get(keyOf(i, now.open)) : last; return from && to ? (to / from - 1) * 100 : undefined;
}
export function useExt(i: Instrument, last: number | undefined, want: boolean): number | undefined {
  const s = useSession(); usePoint(i, want ? s.close : undefined); usePoint(i, want && s.phase === 'regular' ? s.open : undefined); return want ? extOf(i, last) : undefined;
}
export interface Moved extends UsPart { /** 那一段最后的价 */ price: number; diff: number; pct: number }
const movedOf = (i: Instrument, last: number | undefined, parts: readonly UsPart[]): Moved[] => parts.flatMap(p => { const from = kept.get(keyOf(i, p.from)), price = p.to === undefined ? last : kept.get(keyOf(i, p.to)); return from && price ? [{ ...p, price, diff: price - from, pct: (price / from - 1) * 100 }] : []; });
/** 自选里一行写两段：正在走的这一段，和它前面最要紧的一段（盘中，或者开盘前的盘前） */
const pair = (parts: readonly UsPart[]): UsPart[] => { const now = parts.at(-1)!; return now.phase === 'regular' ? parts.slice(-2) : [parts[0]!, now]; };
/** 美股每一段涨跌多少。还没取到的那一段先没有 */
export function useMoved(i: Instrument, last: number | undefined, want: boolean, two = false): Moved[] {
  const { parts } = useSession(), use = two ? pair(parts) : parts, at = want ? [...new Set(use.flatMap(p => p.to === undefined ? [p.from] : [p.from, p.to]))] : [];
  usePoint(i, at[0]); usePoint(i, at[1]); usePoint(i, at[2]); usePoint(i, at[3]); usePoint(i, at[4]); return want && isUsStock(i) ? movedOf(i, last, use) : [];
}
/** 正在走的那一段，排序用 */
export const movedNow = (i: Instrument, last: number | undefined): number | undefined => isUsStock(i) ? movedOf(i, last, now.parts.slice(-1))[0]?.pct : undefined;
/** 盘外那一列现在叫什么 */
export const extName = (phase: UsPhase) => phase === 'regular' ? '盘前' : phase === 'closed' ? '盘外' : PHASE_LABEL[phase];
/** 美股这个时段还有多久结束，下一段是什么 */
export function usePhaseEnd(): string {
  const { phase } = useSession(), [, tick] = useState(0); useEffect(() => { const t = setInterval(() => tick(n => n + 1), 10_000); return () => clearInterval(t); }, []);
  const now = Date.now(), end = usPhaseEnd(now), next = usSession(end).phase; return `${spell(end - now)}后${next === 'regular' ? '开盘' : phase === 'regular' ? '收盘' : `转${PHASE_LABEL[next]}`}`;
}
/** 还有多久，例如 1 小时 54 分 */
export const spell = (ms: number) => { const m = Math.max(1, Math.ceil(ms / 6e4)), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60); return d ? `${d} 天${h ? ` ${h} 小时` : ''}` : h ? `${h} 小时${m % 60 ? ` ${m % 60} 分` : ''}` : `${m} 分钟`; };
