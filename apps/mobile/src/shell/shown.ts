import { PHASE_LABEL, type Instrument, type UsPhase } from '@om/shared';
import { useMoved, useSession } from '../../../web/src/lib/closes.ts';
import { useQuote } from '../../../web/src/lib/feed.ts';
import { dayMove, isShare, percentOf, signed, tone } from '../../../web/src/lib/labels.ts';
import { showsPhases } from '../../../web/src/lib/watch.ts';
import { EN } from '../../../web/src/lib/words.ts';
import { desk } from './state.ts';

/** 英文的全名太长，一格放不下 */
const SHORT: Record<UsPhase, string> = { pre: 'Pre', regular: 'Day', post: 'Post', night: 'Night', closed: 'Closed' };
/** 现价和涨跌，和自选那一行同一个算法：美股是正在走的这一段，别的是 24 小时。span 写明是哪一种 */
export function useShown(i: Instrument) {
  const q = useQuote(i.id), { phase } = useSession(), look = desk.top?.view.watch, moved = useMoved(i, q?.last, !!look && showsPhases(look), true), now = moved.find(m => m.to === undefined) ?? (phase === 'closed' ? moved.at(-1) : undefined), diff = dayMove(i, q);
  return now ? { q, span: EN ? SHORT[now.phase] : PHASE_LABEL[now.phase], text: `${signed(now.pct)}%`, tone: tone(now.pct) } : { q, span: diff === undefined ? '' : isShare(i) ? '今天' : '24 小时', text: diff === undefined ? '' : percentOf(i, diff, q!.last - diff), tone: tone(diff ?? 0) };
}
