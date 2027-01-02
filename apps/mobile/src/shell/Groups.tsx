import { useEffect, useState } from 'react';
import type { Instrument, SymbolId } from '@om/shared';
import { useQuote } from '../../../web/src/lib/feed.ts';
import { codeOf, dayMove, fixed, percentOf, shortInterval, tone } from '../../../web/src/lib/labels.ts';
import { chartsOf, MAX_TABS } from '../../../web/src/lib/tabs.ts';
import type { TabTools, TabView } from '../../../web/src/panels/TabBar.tsx';
import { Badge, Icon } from '../../../web/src/ui/Icon.tsx';
import { slotOf, tall } from '../order.ts';
import { allNames } from './names.ts';
import { layer } from './state.ts';
import { Line, Sheet } from './ui.tsx';

type All = ReadonlyMap<SymbolId, Instrument>;
const codesOf = (t: TabView, all?: All) => t.grid.panes.slice(0, chartsOf(t.grid)).map(p => all?.get(p.symbol)?.code ?? codeOf(p.symbol));
const paneOf = (t: TabView) => t.grid.panes[t.grid.active] ?? t.grid.panes[0]!;
export const groupName = (t: TabView, all?: All) => { const p = paneOf(t); return t.name ?? `${all?.get(p.symbol)?.code ?? codeOf(p.symbol)} · ${shortInterval(p.interval)}`; };

/** 电脑上最上面那一排标签页，手机上是一张列表。每一个是一整套图 */
export function Groups({ tabs }: { tabs: TabTools }) {
  const { list, at } = tabs, [all, setAll] = useState<All>(new Map()), [editing, setEditing] = useState(false), full = list.length >= MAX_TABS, close = () => layer.set(null), then = (f: () => void) => () => { close(); f(); };
  useEffect(() => { void allNames().then(setAll, () => {}); }, []);
  return <Sheet title="标签页" onClose={close} tall left={<button type="button" className="ph-round" aria-label="返回" onClick={() => layer.set('hub')}><Icon name="left" /></button>}><div className="ph-scroll">
    {editing ? <Order tabs={tabs} all={all} /> : <><div className="ph-card">{list.map(t => <Row key={t.id} tab={t} all={all} on={t.id === at} onClick={then(() => tabs.go(t.id))} />)}</div>
      <div className="ph-card ph-gap"><Line icon="copy" name="复制正在看的标签页" off={full} onClick={then(tabs.copy)} />{tabs.reopen && <Line icon="undo" name="重新打开刚关的标签页" off={full} onClick={then(tabs.reopen)} />}</div>
      <p className="ph-note">每个标签页是一整套图：几张图、品种、周期、指标都分开记。{full && `最多 ${MAX_TABS} 个。`}</p></>}
  </div><div className="ph-foot ph-pair"><button type="button" className="ph-second" onClick={() => setEditing(!editing)}>{editing ? '完成' : '改名和整理'}</button><button type="button" className="ph-main" disabled={full} onClick={then(tabs.add)}>新建标签页</button></div></Sheet>;
}
function Row({ tab, all, on, onClick }: { tab: TabView; all: All; on: boolean; onClick: () => void }) {
  const { symbol } = paneOf(tab), i = all.get(symbol), q = useQuote(symbol), diff = i && dayMove(i, q), codes = codesOf(tab, all);
  return <button type="button" className="ph-line ph-set" aria-current={on || undefined} onClick={onClick}><Badge code={i?.code ?? codeOf(symbol)} id={symbol} /><span><b>{groupName(tab, all)}</b><small>{codes.length > 1 ? `${codes.length} 张图：${[...new Set(codes)].join('、')}` : i?.name ?? '一张图'}</small></span>
    {i && q && <span className="ph-now"><b>{fixed(q.last, i.pricePrecision)}</b>{diff !== undefined && <small className={tone(diff)}>{percentOf(i, diff, q.prev)}</small>}</span>}<Icon name={on ? 'check' : 'right'} /></button>;
}
function Order({ tabs, all }: { tabs: TabTools; all: All }) {
  const { list } = tabs, ids = list.map(t => t.id), [drag, setDrag] = useState<{ id: string; from: number; to: number; y: number; start: number }>(), [sure, setSure] = useState(''), [naming, setNaming] = useState('');
  const drop = () => { if (!drag) return; setDrag(undefined); if (drag.to !== drag.from && ids[drag.from] === drag.id) tabs.move(drag.id, drag.to); };
  return <ul className="ph-rows ph-sets">{list.map((t, n) => {
    const mine = drag?.from === n, shift = !drag || mine ? 0 : n > drag.from && n <= drag.to ? -tall('') : n < drag.from && n >= drag.to ? tall('') : 0, { symbol } = paneOf(t), name = groupName(t, all);
    return <li key={t.id} className={mine ? 'ph-lifted' : ''} style={{ height: tall(''), transform: mine ? `translateY(${drag.y}px)` : shift ? `translateY(${shift}px)` : undefined }}>
      <button type="button" className="ph-drop" disabled={list.length < 2} aria-label={`关闭 ${name}`} onClick={() => setSure(sure === t.id ? '' : t.id)}><Icon name="minus" /></button><Badge code={all.get(symbol)?.code ?? codeOf(symbol)} id={symbol} />{naming === t.id && tabs.rename ? <input className="ph-name" autoFocus enterKeyHint="done" maxLength={20} aria-label={`给 ${name} 改名`} placeholder="空着就用品种的代码" defaultValue={t.name ?? ''} onFocus={e => e.target.select()} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.stopPropagation(); setNaming(''); } }} onBlur={e => { const v = e.target.value.trim(); setNaming(''); if (v !== (t.name ?? '')) tabs.rename!(t.id, v); }} />
        : <button type="button" className="ph-rename" aria-label={`给 ${name} 改名`} onClick={() => setNaming(t.id)}><b>{name}<Icon name="edit" /></b><small>{[...new Set(codesOf(t, all))].join('、')}</small></button>}
      {sure === t.id ? <button type="button" className="ph-sure" onClick={() => { setSure(''); tabs.close(t.id); }}>确定关闭</button> : <span className="ph-grip" role="button" tabIndex={0} aria-label={`移动 ${name}，按上下键`} onKeyDown={e => { const to = n + (e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0); if (to === n || to < 0 || to >= list.length) return; e.preventDefault(); tabs.move(t.id, to); }}
        onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); setDrag({ id: t.id, from: n, to: n, y: 0, start: e.clientY }); }} onPointerMove={e => { if (mine) { const y = e.clientY - drag.start; setDrag({ ...drag, y, to: slotOf(ids, n, y) }); } }} onPointerUp={drop} onPointerCancel={() => setDrag(undefined)}><Icon name="grip" /></span>}</li>;
  })}</ul>;
}
