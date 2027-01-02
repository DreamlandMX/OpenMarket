import { PHASE_LABEL, type Instrument } from '@om/shared';
import { useMoved, useSession } from '../lib/closes.ts';
import { useQuote } from '../lib/feed.ts';
import { changeText, dayMove, isShare, signed, tone } from '../lib/labels.ts';
/** 单独一块，行情跳动时不用重画整张图的文字 */
export function DayChange({ instrument: i }: { instrument: Instrument }) {
  const q = useQuote(i.id), diff = dayMove(i, q), { phase } = useSession(), moved = useMoved(i, q?.last, true, true), now = moved.find(m => m.to === undefined) ?? (phase === 'closed' ? moved.at(-1) : undefined);
  // 美股按最近一次收盘算，和别的软件的“今日涨跌”对得上
  if (now) return <small className="day" title={`和最近一次美股收盘比${diff === undefined ? '' : `。和 24 小时前比是 ${changeText(i, diff, q!.prev)}`}`}>{PHASE_LABEL[now.phase]} <b className={tone(now.diff)}>{signed(now.diff, i.pricePrecision)}（{signed(now.pct)}%）</b></small>;
  if (diff !== undefined && isShare(i)) return <small className="day" title="和前一天收盘比">今天 <b className={tone(diff)}>{changeText(i, diff, q!.prev)}</b></small>;
  return diff === undefined ? null : <small className="day" title="和 24 小时前比">24 小时 <b className={tone(diff)}>{changeText(i, diff, q!.prev)}</b></small>;
}
