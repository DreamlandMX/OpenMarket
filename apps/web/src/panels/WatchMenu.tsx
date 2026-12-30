import { useEffect, useRef, useState } from 'react';
import { FLAG_COLORS, MAX_LIST_ITEMS, MAX_LISTS, type FlagColor, type Flags, type Instrument, type SymbolId, type WatchList } from '@om/shared';
import { codeOf } from '../lib/labels.ts';
import { moveTo, pickRows, type Edge } from '../lib/watch.ts';
import { ContextMenu, type ContextItem, type MenuEntry } from '../ui/ContextMenu.tsx';

export const FLAG_NAMES: Record<FlagColor, string> = { red: '红', orange: '橙', yellow: '黄', green: '绿', cyan: '青', blue: '蓝', pink: '粉' };
/** 对自选品种能做的事，自选列表和放大的整页共用 */
export interface RowActs {
  lists: readonly WatchList[]; /** 打开着哪张 */ at: string; instruments: Map<SymbolId, Instrument>; flags: Flags; onFlags: (flags: Flags) => void;
  /** 能不能加入对比，off 是不能的原因 */ compared: (id: SymbolId) => { on: boolean; off: string }; onCompare: (id: SymbolId) => void; /** 几个一起加入对比，已经在的不动 */ onCompareAll: (ids: readonly SymbolId[]) => void;
  onAlert: (id: SymbolId) => void; /** 加到别的表，这张里还留着。null 是新建一张 */ onCopy: (ids: readonly SymbolId[], to: string | null) => void; /** 换到别的表 */ onMove: (ids: readonly SymbolId[], to: string) => void; onRemove: (ids: readonly string[]) => void; /** 这张表换成新的顺序 */ onOrder: (items: string[]) => void;
}
interface Props { ids: readonly SymbolId[]; x: number; y: number; acts: RowActs; /** 已经写过备注 */ noted: boolean; onNote: (id: SymbolId) => void; /** 现在不是自己排的顺序，不能移 */ fixed: boolean; /** 在它下面加品种 */ onAdd: () => void; /** 在它上方加分组，null 是现在不能加 */ onSection?: (() => void) | null; /** 做完以后，这几件要到图上看 */ onLeave?: () => void; onClose: () => void }

/** 自选品种的右键菜单。选中几个时一起处理 */
export function WatchMenu({ ids, x, y, acts, noted, fixed, onNote, onAdd, onSection, onLeave = () => {}, onClose }: Props) {
  const id = ids[0]!, many = ids.length > 1, { flags, instruments, lists, at } = acts, own = lists.find(l => l.id === at)?.items ?? [], others = lists.filter(l => l.id !== at), i = instruments.get(id), code = i?.code ?? codeOf(id), { on, off } = acts.compared(id);
  const same = ids.every(s => flags[s] === flags[id]) ? flags[id] : undefined, marked = own.some(s => flags[s]), known = ids.filter(s => instruments.has(s)), can = known.filter(s => { const c = acts.compared(s); return !c.on && !c.off; });
  const room = (l: WatchList) => l.items.length + ids.filter(s => !l.items.includes(s)).length <= MAX_LIST_ITEMS, all = (l: WatchList) => ids.every(s => l.items.includes(s));
  const paint = (c: FlagColor) => { const next = { ...flags }; for (const s of ids) if (c === same) delete next[s]; else next[s] = c; acts.onFlags(next); onClose(); };
  // 移到最上面、最下面。分了组时，和整张表的结果不一样才另外列出本组的
  const to = (edge: Edge) => moveTo(own, ids, edge), same2 = (a: string[], b: readonly string[]) => a.every((x, n) => x === b[n]), top = to('top'), bottom = to('bottom'), above = to('groupTop'), below = to('groupBottom');
  const place = (icon: 'totop' | 'tobottom', label: string, next: string[], line = false): ContextItem => ({ icon, label, line, off: fixed || same2(next, own), run: () => acts.onOrder(next) }), oneGroup = !same2(above, own) || !same2(below, own);
  const places = own.length > 1 ? [place('totop', '移到最上面', top, true), ...(oneGroup && !same2(above, top) ? [place('totop', '移到本组最上面', above)] : []), ...(oneGroup && !same2(below, bottom) ? [place('tobottom', '移到本组最下面', below)] : []), place('tobottom', '移到最下面', bottom)] : [];
  const items: MenuEntry[] = [
    ...(marked ? [{ icon: 'eraser', label: '清除全部颜色', run: () => acts.onFlags(Object.fromEntries(Object.entries(flags).filter(([s]) => !own.includes(s)))) }] as const : []),
    ...(many ? [{ icon: 'compare', label: '一起加入对比', off: !can.length, run: () => { acts.onCompareAll(can); onLeave(); } }] as const
      : [...(i ? [{ icon: 'compare', label: on ? '取消对比' : '加入对比', off: !!off, run: () => { acts.onCompare(id); onLeave(); } }, { icon: 'bell', label: '新建提醒', run: () => { onLeave(); acts.onAlert(id); } }] as const : []),
        { icon: 'memo', label: noted ? '改备注' : '写备注', run: () => onNote(id) } as const]),
    ...places,
    { icon: 'copy', label: '加到另一张表', line: true, sub: [
      ...others.map((l): ContextItem => ({ icon: all(l) ? 'check' : 'blank', label: l.name, off: all(l) || !room(l), run: () => acts.onCopy(ids, l.id) })),
      { icon: 'plus', label: '新建一张表', line: others.length > 0, off: lists.length >= MAX_LISTS, run: () => acts.onCopy(ids, null) }] },
    ...(others.length ? [{ icon: 'moveto', label: '移到另一张表', sub: others.map((l): ContextItem => ({ icon: 'list', label: l.name, off: !room(l), run: () => acts.onMove(ids, l.id) })) }] as const : []),
    ...(many ? [] : [...(onSection === undefined ? [] : [{ icon: 'section', label: '在上方添加分组', line: true, off: !onSection, run: () => onSection?.() }] as const), { icon: 'plus', label: '添加品种', line: onSection === undefined, run: onAdd } as const]),
    { icon: 'trash', label: many ? `从自选移除这 ${ids.length} 个` : '从自选移除', line: true, run: () => acts.onRemove(ids) }];
  return <ContextMenu x={x} y={y} label={many ? `选中的 ${ids.length} 个品种` : code} onClose={onClose} items={items}>
    <h3>{many ? `选中的 ${ids.length} 个品种` : code}</h3>
    <div className="flags" role="group" aria-label="颜色标记">{FLAG_COLORS.map(c => <button key={c} className={c === same ? 'on' : ''} aria-pressed={c === same} aria-label={`标成${FLAG_NAMES[c]}色`} title={c === same ? '取消标记' : `标成${FLAG_NAMES[c]}色`} onClick={() => paint(c)}><i style={{ background: `var(--flag-${c})` }} /></button>)}</div>
    {!many && off && <p className="note">{off}</p>}{fixed && <p className="note">现在不是自己排的顺序，换回来才能移动位置。</p>}
  </ContextMenu>;
}

interface Click { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }
/** 多选。rows 是现在从上到下显示的品种，收起来的、筛掉的不算在内。key 变了就重新来 */
export function usePicks(rows: readonly SymbolId[], key: string) {
  const [set, setSet] = useState<ReadonlySet<string>>(new Set()), last = useRef(''), chosen = rows.filter(id => set.has(id));
  const clear = () => setSet(s => s.size ? new Set() : s); useEffect(clear, [key]);
  return {
    chosen, has: (id: string) => set.has(id), clear,
    /** 是多选就返回 true，不要再当成换品种 */
    click: (id: SymbolId, e: Click) => { const more = e.ctrlKey || e.metaKey || e.shiftKey, from = last.current; last.current = id; if (more) setSet(pickRows(rows, new Set(chosen), id, from, e.shiftKey)); else clear(); return more; },
    /** 右键点在选中的上面，是全部一起；点在别的上面，只管那一个 */
    of: (id: SymbolId) => { if (set.has(id)) return chosen; clear(); return [id]; },
  };
}
