import { useEffect, useState } from 'react';
import { industryOf, isPair, isUsShare, type Instrument, type SymbolId } from '@om/shared';
import { getIndustries } from './api.ts';
import { KIND_LABEL, sourceOf } from './labels.ts';
import type { GroupBy } from './watch.ts';

/** 取过的一直留着，换表不用重新取 */
const known = new Map<SymbolId, string | null>();
export const NO_INDUSTRY = '其他股票和基金', ASKING = '正在取行业';
/** 取一批股票的行业，取到一些就更新一次。来自美国证监会 */
export function useIndustries(ids: readonly SymbolId[], on: boolean) {
  const [, tick] = useState(0), want = on ? ids.join(' ') : '';
  useEffect(() => {
    const gone = new AbortController(); let timer = 0;
    const go = async () => {
      const ask = want.split(' ').filter(id => id && !known.has(id)); if (!ask.length) return; let left = 1;
      try { const r = await getIndustries(ask, gone.signal); for (const [id, sic] of Object.entries(r.rows)) known.set(id, sic); left = r.left; tick(n => n + 1); } catch { if (gone.signal.aborted) return; left = 9; }
      if (left && !gone.signal.aborted) timer = window.setTimeout(go, left === 9 ? 10_000 : 1500);
    };
    void go(); return () => { gone.abort(); clearTimeout(timer); };
  }, [want]);
}
const OTHER: Partial<Record<Instrument['kind'], string>> = { 'crypto-spot': '加密货币', 'crypto-perp': '加密货币', 'commodity-perp': '商品', 'index-perp': '指数', index: '指数', 'fx-perp': '外汇', future: '期货', otc: '外汇', ratio: '组合品种', spread: '组合品种', calc: '组合品种', share: '组合品种' };
/** 自动分组时，这个品种在哪一组 */
export function headOf(by: GroupBy, id: SymbolId, i: Instrument | undefined): string {
  if (by === 'source') return isPair(id) ? '组合品种' : sourceOf(id); if (!i) return isPair(id) ? '组合品种' : '已下架';
  if (by === 'kind') return isPair(id) ? '组合品种' : KIND_LABEL[i.kind]; const other = OTHER[i.kind]; if (other) return other; if (!isUsShare(i)) return NO_INDUSTRY;
  const sic = known.get(id); return sic === undefined ? ASKING : sic && industryOf(sic) || NO_INDUSTRY;
}
export const LAST_HEADS: ReadonlySet<string> = new Set([NO_INDUSTRY, ASKING, '组合品种', '已下架']);
