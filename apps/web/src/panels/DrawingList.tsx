import { useZone } from '../lib/dates.ts';
import { memo, useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { canAlert, MAX_DRAWING_NAME, MAX_GROUP_NAME, type Drawing } from '@om/shared';
import { describe } from '../chart/drawingText.ts';
import { defaultColor, type DrawingLayer, type DrawingState } from '../chart/drawings.ts';
import { cleanGroup, groupNames, join, leaveGroup, moveTo, newGroup, renameGroup, step, toEdge, treeOf } from '../chart/drawOrder.ts';
import { ContextMenu, type ContextItem } from '../ui/ContextMenu.tsx';
import { Check } from '../ui/Check.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Menu } from '../ui/Menu.tsx';
import { toStart } from '../ui/stick.ts';
import { useDrawings } from './DrawBar.tsx';
import { TOOLS } from './tools.ts';

/** 全部删除按钮的说明。锁定的留着，隐藏的也会删，要写清楚 */
export const clearLabel = (s: Pick<DrawingState, 'free' | 'count' | 'freeHidden'>) =>
  `${s.free < s.count ? `删除没锁定的画线（${s.free} 条` : `删除这个品种的全部画线（${s.count} 条`}${s.freeHidden ? `，其中 ${s.freeHidden} 条隐藏着` : ''}），可以撤销`;

type Where = { id: string; below: boolean };
interface Hand { open: (key: string, at: { x: number; y: number }) => void; pick: (d: Drawing, e: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }) => void; name: (key: string, text: string) => void; drag: (key: string) => void; over: (key: string, below: boolean) => void; drop: () => void; end: () => void; step: (key: string, up: boolean) => void }
/** 组的编号，不会和画线的编号重 */
const G = 'g/';

/** 拖动排序要的几个事件。放在这一行的上半边还是下半边，决定插在上面还是下面 */
const dragging = (key: string, hand: Hand) => ({
  onDragStart: (e: DragEvent) => { e.stopPropagation(); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', key); hand.drag(key); },
  onDragOver: (e: DragEvent) => { e.preventDefault(); e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); hand.over(key, e.clientY > r.top + r.height / 2); },
  onDrop: (e: DragEvent) => { e.preventDefault(); e.stopPropagation(); hand.drop(); }, onDragEnd: () => hand.end(),
});
const NameBox = ({ value, label, max, onDone }: { value: string; label: string; max: number; onDone: (v: string) => void }) => <input className="dedit" autoFocus maxLength={max} defaultValue={value} aria-label={label} onFocus={e => e.target.select()} onBlur={e => onDone(e.target.value)}
  onKeyDown={e => { e.stopPropagation(); if (e.nativeEvent.isComposing) return; if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = value; e.currentTarget.blur(); } }} />;

interface RowProps { d: Drawing; layer: DrawingLayer; digits: number; whole: boolean; on: boolean; dim: boolean; /** 全部锁定了 */ all: boolean; onGo: (d: Drawing) => void; hand: Hand; /** 正在改名 */ naming: boolean; /** 多选时有没有勾上，null 是没在多选 */ picked: boolean | null; mark: '' | 'before' | 'after'; inside: boolean; /** 建了提醒 */ bell: boolean }
const Row = memo(function Row({ d, layer, digits, whole, on, dim, all, onGo, hand, naming, picked, mark, inside, bell }: RowProps) {
  useZone(); const row = useRef<HTMLLIElement>(null), { name: kind } = TOOLS[d.tool], text = describe(d, digits, whole), name = d.name ?? kind, full = d.name ? `${name}（${kind} ${text}）` : `${kind} ${text}`, locked = all || d.locked === true, solid = d.tool === 'long' || d.tool === 'short', away = layer.away(d);
  // 在图上点了一条，列表滚到那一行
  useEffect(() => { if (on) row.current?.scrollIntoView({ block: 'nearest' }); }, [on]);
  const icon = <span style={{ color: solid ? undefined : d.color ?? `var(${defaultColor(d.tool)})` }}><Icon name={d.tool} /></span>;
  return <li ref={row} className={`drow one ${on ? 'on' : ''} ${dim || away ? 'off' : ''} ${picked ? 'picked' : ''} ${inside ? 'inside' : ''} ${mark}`} draggable={!naming} {...dragging(d.id, hand)} onContextMenu={e => { if (naming) return; e.preventDefault(); hand.open(d.id, { x: e.clientX, y: e.clientY }); }}>
    {naming ? <span className="dmain">{icon}<NameBox value={d.name ?? ''} label={`${kind}的名字`} max={MAX_DRAWING_NAME} onDone={v => hand.name(d.id, v)} /></span>
      : <button className="dmain" role={picked === null ? undefined : 'checkbox'} aria-checked={picked === null ? undefined : picked} aria-current={on || undefined} title={`${full}\n点一下在图上找到它，拖动能排序，右键有更多操作\n按住 Ctrl 或 Shift 点能选多条`}
        onKeyDown={e => { const up = e.key === 'ArrowUp'; if (e.altKey && (up || e.key === 'ArrowDown')) { e.preventDefault(); e.nativeEvent.stopImmediatePropagation(); hand.step(d.id, up); } if (e.key === 'F2') { e.preventDefault(); hand.name(d.id, '\n'); } }}
        onClick={e => { if (picked !== null || e.ctrlKey || e.metaKey || e.shiftKey) return hand.pick(d, e); layer.select(d.id); onGo(d); }}>
        {picked !== null && <i className="ckb">{picked && <Icon name="check" />}</i>}{icon}<span className="dname">{name} <small>{away ? '这个周期不显示' : text}</small></span>{bell && <i className="dbell" title="建了提醒"><Icon name="bell" /></i>}
      </button>}
    <button className={`dact ${d.hidden ? 'keep' : ''}`} aria-pressed={!!d.hidden} aria-label={`隐藏 ${full}`} title={d.hidden ? '显示' : '隐藏'} onClick={() => layer.hide(d.id)}><Icon name={d.hidden ? 'eyeoff' : 'eye'} /></button>
    <button className={`dact ${locked ? 'keep' : ''}`} aria-pressed={locked} aria-label={`锁定 ${full}`} title={all ? '全部已锁定，要先点上面的锁解锁' : d.locked ? '解锁' : '锁定：不能移动、修改和删除'} disabled={all} onClick={() => layer.lock(d.id)}><Icon name={locked ? 'lock' : 'unlock'} /></button>
    <button className="dact" aria-label={`删除 ${full}`} title={locked ? '锁定的不能删除，要先解锁' : '删除，可以撤销'} disabled={locked} onClick={() => layer.remove(d.id)}><Icon name="trash" /></button>
  </li>;
});

interface ListProps { layer: DrawingLayer; digits: number; whole: boolean; /** 建了提醒的画线 */ belled: ReadonlySet<string>; onGo: (d: Drawing) => void; onAlert: (id: string) => void }
/** 图上内容里的画线部分，最上层的在最上面，新画的总在最上层。bar 是最上面的工具条，rows 和指标排在同一张列表里 */
export function useDrawingRows({ layer, digits, whole, belled, onGo, onAlert }: ListProps): { bar: ReactNode; rows: ReactNode; tail: ReactNode } {
  const s = useDrawings(layer), go = useRef(onGo); go.current = onGo;
  const goTo = useRef((d: Drawing) => go.current(d)).current;
  const [picks, setPicks] = useState<ReadonlySet<string> | null>(null), [naming, setNaming] = useState<string | null>(null), [shut, setShut] = useState<readonly string[]>([]), [menu, setMenu] = useState<{ key: string; x: number; y: number; joining?: boolean } | null>(null), [drag, setDrag] = useState<{ key: string; over: Where | null } | null>(null), last = useRef<string | null>(null);
  const nodes = useMemo(() => treeOf(s.items), [s.items]), names = groupNames(s.items), order = nodes.flatMap(n => n.kind === 'one' ? [n.d] : n.all), chosen = new Set(order.filter(d => picks?.has(d.id)).map(d => d.id));
  const group = (key: string) => key.startsWith(G) ? key.slice(G.length) : undefined, idsOf = (key: string): ReadonlySet<string> => { const g = group(key); return g === undefined ? picks?.has(key) ? chosen : new Set([key]) : new Set(order.filter(d => d.group === g).map(d => d.id)); };
  const place = (key: string) => { const g = group(key); return g === undefined ? key : { group: g }; };
  const rename = (key: string, text: string) => {
    if (text === '\n') return setNaming(key); setNaming(null); const g = group(key); if (g === undefined) return layer.rename(key, text);
    const name = cleanGroup(text); if (name && name !== g && !names.includes(name)) { layer.arrange(a => renameGroup(a, g, name)); setShut(x => x.map(v => v === g ? name : v)); }
  };
  const makeGroup = (ids: ReadonlySet<string>) => { const name = newGroup(s.items); layer.arrange(a => join(a, ids, name)); setPicks(null); setNaming(G + name); };
  // 每行都记着自己不重画，所以传进去的必须一直是同一份
  const live = useRef<Hand>(null!); live.current = {
    open: (key, at) => setMenu({ key, ...at }), name: rename, drag: key => setDrag({ key, over: null }), over: (id, below) => setDrag(d => !d || d.over?.id === id && d.over.below === below ? d : { ...d, over: { id, below } }), end: () => setDrag(null), step: (key, up) => layer.arrange(a => step(a, place(key), up)),
    drop: () => { if (drag?.over) { const ids = idsOf(drag.key), { id, below } = drag.over; if (!(group(id) === undefined ? ids.has(id) : drag.key === id)) layer.arrange(a => moveTo(a, ids, place(id), below)); } setDrag(null); },
    pick: (d, e) => {
      const now = new Set(chosen), from = order.findIndex(x => x.id === last.current), to = order.findIndex(x => x.id === d.id);
      if (e.shiftKey && from >= 0) for (const x of order.slice(Math.min(from, to), Math.max(from, to) + 1)) now.add(x.id); else if (!now.delete(d.id)) now.add(d.id);
      last.current = d.id; setPicks(now);
    },
  };
  const hand = useRef<Hand>({ open: (k, a) => live.current.open(k, a), pick: (d, e) => live.current.pick(d, e), name: (k, t) => live.current.name(k, t), drag: k => live.current.drag(k), over: (k, b) => live.current.over(k, b), drop: () => live.current.drop(), end: () => live.current.end(), step: (k, u) => live.current.step(k, u) }).current;
  const mark = (key: string) => drag?.over?.id === key && drag.key !== key ? drag.over.below ? 'after' as const : 'before' as const : '' as const;
  const row = (d: Drawing) => <Row key={d.id} d={d} layer={layer} digits={digits} whole={whole} on={s.selected?.id === d.id || s.picked.has(d.id)} dim={s.hidden || d.hidden === true} all={s.locked} onGo={goTo} hand={hand} naming={naming === d.id} picked={picks ? picks.has(d.id) : null} mark={mark(d.id)} inside={!!d.group} bell={belled.has(d.id)} />;
  const every = (ids: ReadonlySet<string>, key: 'locked' | 'hidden') => ids.size > 0 && order.every(d => !ids.has(d.id) || d[key]), free = (ids: ReadonlySet<string>) => order.some(d => ids.has(d.id) && !layer.fixed(d));
  const rowMenu = ({ key, x, y, joining }: NonNullable<typeof menu>) => {
    const ids = idsOf(key), g = group(key), many = ids.size > 1, d = order.find(v => ids.has(v.id)); if (!d) return null; const end = () => setMenu(null), title = g ?? (many ? `选中的 ${ids.size} 条` : d.name ?? TOOLS[d.tool].name), hidden = every(ids, 'hidden'), locked = every(ids, 'locked');
    if (joining) return <ContextMenu key="join" x={x} y={y} label="放进哪一组" onClose={end} items={[...names.filter(n => n !== g && !(d.group === n && !many)).map(n => ({ icon: 'group' as const, label: n, run: () => { layer.arrange(a => join(a, ids, n)); setPicks(null); } })), { icon: 'plus', label: '新的一组', run: () => makeGroup(ids) }]}><h3>放进哪一组</h3></ContextMenu>;
    const one = g !== undefined || !many, items: ContextItem[] = [], add = (when: boolean, i: ContextItem) => { if (when) items.push(i); };
    add(one, { icon: 'edit', label: '改名', keys: 'F2', run: () => setNaming(key) });
    add(g === undefined, names.length ? { icon: 'group', label: '放进一组', run: () => setMenu({ key, x, y, joining: true }) } : { icon: 'group', label: '放进新的一组', run: () => makeGroup(ids) });
    add(one && g === undefined && canAlert(d.tool), { icon: 'bell', label: '建提醒', run: () => onAlert(d.id) });
    add(g !== undefined, { icon: 'ungroup', label: '拆开这一组', run: () => layer.arrange(a => leaveGroup(a, g!)) });
    add(g === undefined && order.some(v => ids.has(v.id) && v.group), { icon: 'ungroup', label: '移出这一组', run: () => layer.arrange(a => leaveGroup(a, ids)) });
    add(true, { icon: 'above', label: '放到最上层', run: () => layer.arrange(a => toEdge(a, ids, true)) });
    add(one, { icon: 'higher', label: '上移一层', keys: 'Alt + ↑', run: () => layer.arrange(a => step(a, place(key), true)) });
    add(one, { icon: 'lower', label: '下移一层', keys: 'Alt + ↓', run: () => layer.arrange(a => step(a, place(key), false)) });
    add(true, { icon: 'below', label: '放到最下层', run: () => layer.arrange(a => toEdge(a, ids, false)) });
    add(true, { icon: hidden ? 'eye' : 'eyeoff', label: hidden ? '显示' : '隐藏', run: () => layer.flag(ids, 'hidden', !hidden) });
    add(true, { icon: locked ? 'unlock' : 'lock', label: locked ? '解锁' : '锁定', off: s.locked, run: () => layer.flag(ids, 'locked', !locked) });
    add(true, { icon: 'trash', label: g === undefined ? '删除' : '删除组里的画线', off: !free(ids), run: () => layer.removeMany(ids) });
    return <ContextMenu key="row" x={x} y={y} label={title} onClose={end} items={items}><h3>{title}</h3></ContextMenu>;
  };
  /** 工具条管的：勾上的几条，没有就是图上选中的那条 */
  const held: ReadonlySet<string> = chosen.size ? chosen : new Set(s.selected ? [s.selected.id] : []), none = !held.size, all = order.length, only = held.size === 1 ? order.find(d => held.has(d.id)) : undefined, reorder = (label: string, icon: 'above' | 'higher' | 'lower' | 'below', f: (a: readonly Drawing[]) => Drawing[], off = false) => <div className="item"><button disabled={off} onClick={() => layer.arrange(f)}><Icon name={icon} /><span>{label}</span></button></div>;
  const bar = <div className="treebar" role="toolbar" aria-label="画线的操作">
    <button className="b ic" aria-label="放进一组" title={none ? '先选中画线，再放进一组' : '放进一组'} disabled={none} onClick={e => { const r = e.currentTarget.getBoundingClientRect(); if (names.length) setMenu({ key: [...held][0]!, x: r.left, y: r.bottom + 4, joining: true }); else makeGroup(held); }}><Icon name="newgroup" /></button>
    <button className="b ic" aria-label="复制一条" title={only ? '复制一条' : '先选中一条画线，再复制'} disabled={!only} onClick={() => layer.duplicate(only)}><Icon name="copy" /></button>
    <fieldset disabled={none}><Menu label={none ? '先选中画线，再调次序' : '调次序'} width={196} className="ic" trigger={<Icon name="order" />}>{() => <>
      {reorder('放到最上层', 'above', a => toEdge(a, held, true))}{reorder('上移一层', 'higher', a => step(a, only!.id, true), !only)}{reorder('下移一层', 'lower', a => step(a, only!.id, false), !only)}{reorder('放到最下层', 'below', a => toEdge(a, held, false))}
    </>}</Menu></fieldset>
    <span className="grow" />
    <Menu label="管理画线" width={228} className="ic" trigger={<Icon name="manage" />}>{close => <>
      <h4>画线{all > 0 && ` ${all} 条`}</h4>
      <Check on={!!picks} name="多选" off={!all} onClick={() => { setPicks(picks ? null : new Set()); last.current = null; close(); }} />
      <Check on={s.hidden} name="全部隐藏" onClick={() => layer.toggle('hidden')} />
      <Check on={s.locked} name="全部锁定" onClick={() => layer.toggle('locked')} />
      <hr /><div className="item"><button disabled={!s.free} title={clearLabel(s)} onClick={() => { close(); layer.clear(); }}><Icon name="trash" /><span>全部删除</span></button></div>
    </>}</Menu>
  </div>;
  const tail = <>
    {menu && rowMenu(menu)}
  </>;
  const rows = <>
    {picks && all > 0 && <li className="picking-bar" role="toolbar" aria-label="选中的画线"><button className="b text" onClick={() => setPicks(chosen.size === all ? new Set() : new Set(order.map(d => d.id)))}>{chosen.size === all ? '全不选' : '全选'}</button><span role="status">{chosen.size} 条</span>
      <button className="b ic" aria-label="隐藏或显示选中的" title={every(chosen, 'hidden') ? '显示' : '隐藏'} disabled={!chosen.size} onClick={() => layer.flag(chosen, 'hidden', !every(chosen, 'hidden'))}><Icon name={every(chosen, 'hidden') ? 'eyeoff' : 'eye'} /></button>
      <button className="b ic" aria-label="锁定或解锁选中的" title={every(chosen, 'locked') ? '解锁' : '锁定'} disabled={!chosen.size || s.locked} onClick={() => layer.flag(chosen, 'locked', !every(chosen, 'locked'))}><Icon name={every(chosen, 'locked') ? 'lock' : 'unlock'} /></button>
      <button className="b ic" aria-label="删除选中的" title="删除选中的，锁定的留着，可以撤销" disabled={!free(chosen)} onClick={() => layer.removeMany(chosen)}><Icon name="trash" /></button>
      <button className="b ic" aria-label="退出多选" title="退出多选" onClick={() => setPicks(null)}><Icon name="close" /></button></li>}
    {s.hidden && all > 0 && <li className="note">画线全部隐藏着。<button className="link" onClick={() => layer.toggle('hidden')}>显示画线</button></li>}
    {!s.ready && <li className="note" role="status">{s.error || '正在读取画线'}</li>}
    {nodes.map(n => {
      if (n.kind === 'one') return row(n.d);
      const key = G + n.name, closed = shut.includes(n.name), ids = new Set(n.all.map(d => d.id)), hidden = every(ids, 'hidden'), locked = s.locked || every(ids, 'locked');
      return <li key={key} className="dgroup"><div className={`drow one head stick ${hidden || s.hidden ? 'off' : ''} ${mark(key)}`} draggable={naming !== key} {...dragging(key, hand)} onContextMenu={e => { if (naming === key) return; e.preventDefault(); setMenu({ key, x: e.clientX, y: e.clientY }); }}>
        {naming === key ? <span className="dmain"><span><Icon name="group" /></span><NameBox value={n.name} label="组的名字" max={MAX_GROUP_NAME} onDone={v => rename(key, v)} /></span>
          : <button className="dmain" aria-expanded={!closed} title={`${n.name}\n点一下${closed ? '展开' : '收起'}，拖动能排序，右键有更多操作`} onClickCapture={e => { if (!picks) toStart(e.currentTarget); }} onKeyDown={e => { const up = e.key === 'ArrowUp'; if (e.altKey && (up || e.key === 'ArrowDown')) { e.preventDefault(); e.nativeEvent.stopImmediatePropagation(); hand.step(key, up); } if (e.key === 'F2') { e.preventDefault(); setNaming(key); } }} onClick={() => { if (picks) return setPicks(n.all.every(d => chosen.has(d.id)) ? new Set([...chosen].filter(id => !ids.has(id))) : new Set([...chosen, ...ids])); setShut(x => closed ? x.filter(v => v !== n.name) : [...x, n.name]); }}><span><Icon name={closed ? 'right' : 'down'} /></span><span className="dname">{n.name} <small>{n.all.length} 条</small></span></button>}
        <button className={`dact ${hidden ? 'keep' : ''}`} aria-pressed={hidden} aria-label={`隐藏 ${n.name}`} title={hidden ? '显示这一组' : '隐藏这一组'} onClick={() => layer.flag(ids, 'hidden', !hidden)}><Icon name={hidden ? 'eyeoff' : 'eye'} /></button>
        <button className={`dact ${locked ? 'keep' : ''}`} aria-pressed={locked} aria-label={`锁定 ${n.name}`} title={locked ? '解锁这一组' : '锁定这一组'} disabled={s.locked} onClick={() => layer.flag(ids, 'locked', !locked)}><Icon name={locked ? 'lock' : 'unlock'} /></button>
        <button className="dact" aria-label={`删除 ${n.name} 里的画线`} title="删除组里的画线，锁定的留着，可以撤销" disabled={!free(ids)} onClick={() => layer.removeMany(ids)}><Icon name="trash" /></button>
      </div>{!closed && <ul>{n.all.map(row)}</ul>}</li>;
    })}
  </>;
  return { bar, rows, tail };
}
