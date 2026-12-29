import { useState, type ComponentProps, type MouseEvent } from 'react';
import { sectionTitle, type SymbolId } from '@om/shared';
import { codeOf, sourceOf } from '../../../web/src/lib/labels.ts';
import { Watchlist as Desktop } from '../../../web/src/panels/Watchlist.tsx';
import { Badge, Icon } from '../../../web/src/ui/Icon.tsx';
import { slotOf, tall } from '../order.ts';
import { Mini } from './Mini.tsx';
import { go } from './state.ts';
export * from '../../../web/src/panels/Watchlist.tsx';

type Props = ComponentProps<typeof Desktop>;
/** 列表就是电脑版那份。手机上不能按住一行直接拖，所以另外有一个排顺序的样子 */
export function Watchlist(p: Props) {
  const [editing, setEditing] = useState(false), [many, setMany] = useState(false), items = p.current?.items ?? [];
  /** 电脑上按住 Ctrl 点才是多选，手机上开着多选时替它按住 */
  const pick = (e: MouseEvent<HTMLDivElement>) => { const row = (e.target as Element).closest('button.row'); if (!many || !row || e.ctrlKey) return; e.preventDefault(); e.stopPropagation(); row.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true })); };
  return <div className={`ph-list ${many ? 'ph-many' : ''}`} onClickCapture={pick}>{!editing && <button type="button" className={`b ic ph-pick ${many ? 'on' : ''}`} aria-pressed={many} aria-label={many ? '结束多选' : '多选'} disabled={!items.length} onClick={() => { if (many) document.querySelector<HTMLElement>('.ph-list .pickbar .ic')?.click(); setMany(!many); }}><Icon name="check" /></button>}<button type="button" className={`b ic ph-edit ${editing ? 'on' : ''}`} aria-label={editing ? '完成' : '排顺序和删除'} disabled={!editing && !items.length} onClick={() => setEditing(!editing)}><Icon name={editing ? 'check' : 'order'} /></button>
    {editing ? <section className="panel" aria-label="编辑自选"><div className="ph"><h2>排顺序和删除</h2></div><Editing items={items} acts={p.acts} onChange={p.onChange} /></section> : <Desktop {...p} onPick={id => { p.onPick(id); go('chart'); }} />}{!editing && !many && <Mini id={p.active} items={items} instruments={p.acts.instruments} />}</div>;
}
function Editing({ items, acts, onChange }: { items: SymbolId[] } & Pick<Props, 'acts' | 'onChange'>) {
  const [drag, setDrag] = useState<{ from: number; to: number; y: number; start: number }>();
  const drop = () => { if (!drag) return; setDrag(undefined); if (drag.to === drag.from) return; const next = items.filter((_, k) => k !== drag.from); next.splice(drag.to, 0, items[drag.from]!); onChange(next); };
  return <ul className="ph-rows scroll">{items.map((id, n) => {
    const head = id.startsWith('#'), i = acts.instruments.get(id), mine = drag?.from === n, shift = !drag || mine ? 0 : n > drag.from && n <= drag.to ? -tall(items[drag.from]!) : n < drag.from && n >= drag.to ? tall(items[drag.from]!) : 0, name = head ? sectionTitle(id) : i?.code ?? codeOf(id);
    return <li key={id} className={`${head ? 'ph-group' : ''} ${mine ? 'ph-lifted' : ''}`} style={{ height: tall(id), transform: mine ? `translateY(${drag.y}px)` : shift ? `translateY(${shift}px)` : undefined }}>
      <button type="button" className="ph-drop" aria-label={`删除 ${name}`} onClick={() => onChange(items.filter((_, k) => k !== n))}><Icon name="minus" /></button>
      {!head && <Badge code={name} id={id} />}<span><b>{name}</b>{!head && <small>{i ? `${i.name} · ` : ''}{sourceOf(id)}</small>}</span>
      <span className="ph-grip" role="button" tabIndex={0} aria-label={`移动 ${name}，按上下键`} onKeyDown={e => { const to = n + (e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0); if (to === n || to < 0 || to >= items.length) return; e.preventDefault(); const next = [...items]; next.splice(to, 0, ...next.splice(n, 1)); onChange(next); }}
        onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); setDrag({ from: n, to: n, y: 0, start: e.clientY }); }} onPointerMove={e => { if (mine) { const y = e.clientY - drag.start; setDrag({ ...drag, y, to: slotOf(items, n, y) }); } }} onPointerUp={drop} onPointerCancel={() => setDrag(undefined)}><Icon name="grip" /></span></li>;
  })}</ul>;
}
