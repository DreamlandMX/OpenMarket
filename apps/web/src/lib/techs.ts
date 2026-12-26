import { useEffect, useState } from 'react';
import type { SymbolId, Tech } from '@om/shared';
import { scan } from './api.ts';

export type Techs = Readonly<Record<SymbolId, Tech | null>>;
/** 一张表里每个品种按日线算的指标。在后台一个个算，算好一个有一个。没列到的是还在算 */
export function useTechs(ids: readonly SymbolId[], on: boolean): { rows: Techs; left: number; error: string } {
  const key = ids.join(' '), [got, setGot] = useState<{ rows: Techs; left: number; error: string }>({ rows: {}, left: 0, error: '' });
  useEffect(() => {
    if (!on || !key) return; const gone = new AbortController(), all = key.split(' ').slice(0, 1000); let timer = 0;
    const load = async () => {
      let wait = 1500; if (!document.hidden) try { const r = await scan(all, '1d', gone.signal); setGot(o => ({ rows: { ...o.rows, ...r.rows }, left: r.left, error: '' })); if (!r.left) wait = 60_000; } catch (e) { if (gone.signal.aborted) return; setGot(o => ({ ...o, error: (e as Error).message })); wait = 10_000; }
      if (!gone.signal.aborted) timer = window.setTimeout(load, wait);
    };
    void load(); return () => { gone.abort(); clearTimeout(timer); };
  }, [key, on]);
  return got;
}
