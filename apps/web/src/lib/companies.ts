import { useEffect, useState } from 'react';
import type { Company, SymbolId } from '@om/shared';
import { getCompany } from './api.ts';

/** 取过的公司资料，整个页面共用。null 是没有 */
const kept = new Map<SymbolId, Company | null>();
/** 一张表里各家公司的资料。一家一家取，不一下子问很多，取到一家就显示一家 */
export function useCompanies(ids: readonly SymbolId[], want: boolean): Readonly<Record<SymbolId, Company | null>> {
  const [, turn] = useState(0), key = ids.join(' ');
  useEffect(() => {
    if (!want) return; const gone = new AbortController(); let timer = 0;
    void (async () => { for (const id of key.split(' ')) { if (!id || kept.has(id)) continue; if (gone.signal.aborted) return; try { kept.set(id, await getCompany(id, gone.signal)); } catch { if (gone.signal.aborted) return; /* 这一家没取到，先跳过，下次打开再取 */ await new Promise(r => { timer = window.setTimeout(r, 1500); }); } turn(n => n + 1); } })();
    return () => { gone.abort(); clearTimeout(timer); };
  }, [key, want]);
  return want ? Object.fromEntries(ids.flatMap(id => kept.has(id) ? [[id, kept.get(id)!] as const] : [])) : {};
}
