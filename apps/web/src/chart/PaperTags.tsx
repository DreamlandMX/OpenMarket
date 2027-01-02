import type { Instrument } from '@om/shared';
import { fixed, signed, tone } from '../lib/labels.ts';
import { paper, useBest, usePaperQuote } from '../lib/paper.ts';
import { actName, amount, sideName } from '../lib/paperText.ts';
import { Icon } from '../ui/Icon.tsx';
import type { PaperLines, PaperRow } from './paperLines.ts';
import '../paper.css';

const nameOf = (r: PaperRow) => r.what === 'hold' ? `${sideName(r.side)} ${amount(r.qty)}` : r.what === 'stop' ? '止损' : r.what === 'take' ? '止盈' : `${r.trigger ? '触发' : '限价'}${actName(r.side)} ${amount(r.qty)}`;
const shutName = (r: PaperRow) => r.what === 'hold' ? '平仓' : r.what === 'stop' ? '去掉止损' : r.what === 'take' ? '去掉止盈' : '撤单';
/** 横线右边的标签：数量或者止损止盈，赚亏多少，一个叉 */
export function PaperTags({ rows, lines, top, right, onShut }: { rows: readonly PaperRow[]; lines: PaperLines; /** K 线那一格的上边 */ top: number; /** 价格轴多宽 */ right: number; onShut: (r: PaperRow, what: string) => void }) {
  return <>{rows.map(r => <div key={r.id} ref={el => lines.tag(r.id, el)} className={`tv t-ln ${r.what}`} style={{ '--c': `var(--${r.tone})`, '--k': r.tone === 'up' || r.tone === 'down' ? 'var(--ontone)' : '#fff', top: `calc(${top}px + var(--y,0px))`, right: right + 12, visibility: 'hidden' } as React.CSSProperties}><span>{nameOf(r)}</span>{r.made !== undefined && <span className={tone(r.made)}>{signed(r.made)}</span>}{r.shut && <button type="button" aria-label={shutName(r)} title={shutName(r)} onClick={() => onShut(r, shutName(r))}><Icon name="close" /></button>}</div>)}</>;
}
/** 图左上角的卖出、价差、买入。点了在右边打开填好的下单，还要再按一次才成交 */
export function QuickTrade({ instrument: i }: { instrument: Instrument }) {
  const q = usePaperQuote(i.id, true), best = useBest(i, q && 'price' in q ? q.price : undefined), d = i.pricePrecision; if (!best) return null;
  return <div className="tv t-quick" role="group" aria-label="模拟买卖">{([-1, 1] as const).map(s => <button type="button" key={s} className={s > 0 ? 't-buy' : 't-sell'} style={{ order: s }} title={`打开模拟${actName(s)}`} onClick={() => paper.want(i.id, s)}><b>{fixed(s > 0 ? best.ask : best.bid, d)}</b>{actName(s)}</button>)}{best.real && <span title="买一和卖一差多少">{fixed(best.ask - best.bid, d)}</span>}</div>;
}
