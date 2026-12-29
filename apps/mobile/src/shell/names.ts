import type { Instrument, SymbolId } from '@om/shared';
import { getInstruments } from '../../../web/src/lib/api.ts';
import { feed } from '../../../web/src/lib/feed.ts';

export type Names = ReadonlyMap<SymbolId, Instrument>;
const FRESH = 60_000; let kept: Promise<Names> | undefined, at = 0;
// 又连上一家交易所，名单会变长
feed.changed.on(({ what }) => { if (what === 'instruments' || what === 'all') kept = undefined; });
/** 全部品种，几处共用一份。几千个，每次重新取要占住手机一会儿 */
export function allNames(): Promise<Names> {
  if (kept && Date.now() - at < FRESH) return kept; at = Date.now();
  const got: Promise<Names> = getInstruments().then(l => new Map(l.map(i => [i.id, i]))); kept = got; got.then(m => { if (!m.size && kept === got) kept = undefined; }, () => { if (kept === got) kept = undefined; }); return got;
}
