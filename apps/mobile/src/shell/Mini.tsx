import { useRef, useState, type TouchEvent } from 'react';
import type { Instrument, SymbolId } from '@om/shared';
import { sparkLine, useSpark } from '../../../web/src/lib/sparks.ts';
import { moneyOf } from '../../../web/src/lib/labels.ts';
import { Badge, Icon } from '../../../web/src/ui/Icon.tsx';
import { TickPrice } from '../../../web/src/ui/TickPrice.tsx';
import { Peek } from './Peek.tsx';
import { readPeek, type Peeked } from './peeked.ts';
import { useShown } from './shown.ts';
import { desk, go } from './state.ts';

const W = 84, H = 30, KEY = 'om.phone.peek';
/** 自选页底部的迷你行情，点一下或往上拉就打开半屏小图 */
export function Mini({ id, items, instruments }: { id: SymbolId; items: readonly string[]; instruments: ReadonlyMap<SymbolId, Instrument> }) {
  const [saved, setSaved] = useState(() => readPeek(localStorage.getItem(KEY), id)), [open, setOpen] = useState(false), at = saved.base === id ? saved : { ...saved, base: id, symbol: id }, i = instruments.get(at.symbol) ?? instruments.get(id); if (!i) return null;
  const save = (v: Partial<Peeked>) => { const next = { ...at, symbol: i.id, ...v }; localStorage.setItem(KEY, JSON.stringify(next)); setSaved(next); }, mine = items.flatMap(x => instruments.get(x) ?? []), all = mine.some(x => x.id === i.id) ? mine : [i, ...mine];
  const big = () => { setOpen(false); save({ base: i.id }); go('chart'); desk.top!.set({ symbol: i.id, interval: at.interval }); };
  return <><Live i={i} onOpen={() => setOpen(true)} />{open && <Peek i={i} interval={at.interval} all={all} onSymbol={symbol => save({ symbol })} onSpan={interval => save({ interval })} onClose={() => setOpen(false)} onBig={big} />}</>;
}
function Live({ i, onOpen }: { i: Instrument; onOpen: () => void }) {
  const { id, code } = i, money = moneyOf(i), { q, span, text, tone: t } = useShown(i), line = sparkLine(useSpark(id), q?.last, W, H), from = useRef<number>(undefined);
  const move = (e: TouchEvent) => { if (from.current !== undefined && from.current - e.touches[0]!.clientY > 14) { from.current = undefined; onOpen(); } };
  return <button type="button" className="ph-mini" aria-haspopup="dialog" aria-label={`打开 ${code} 的小图`} onClick={onOpen} onTouchStart={e => { from.current = e.touches[0]!.clientY; }} onTouchMove={move}><Badge code={code} id={id} /><span className="ph-mininame"><b>{code}</b><small>{i.name}</small></span>
    <svg className={t} viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true">{line && <><polygon points={`1,${H} ${line} ${W - 1},${H}`} /><polyline points={line} /></>}</svg>
    <span className="ph-minival"><b>{q ? <TickPrice key={id} value={q.last} digits={i.pricePrecision} /> : '—'}{q && money && <em className="ph-unit">{money.unit}</em>}</b><small>{span} <i className={t}>{text}</i></small></span><Icon name="up" /></button>;
}
