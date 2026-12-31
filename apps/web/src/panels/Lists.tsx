import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { copyName, freeName, isExternalRow, MAX_LIST_ITEMS, MAX_LISTS, sectionTitle, type Instrument, type Notes, type SymbolId, type WatchList } from '@om/shared';
import { codeOf, KIND_LABEL, sourceOf } from '../lib/labels.ts';
import { shift } from '../lib/listOrder.ts';
import { moveTo, pickRows } from '../lib/watch.ts';
import { ContextMenu, type ContextItem } from '../ui/ContextMenu.tsx';
import { Badge, Icon } from '../ui/Icon.tsx';
import { useGrip } from '../ui/useGrip.ts';
import { ImportList, type ImportDone } from './ImportList.tsx';
import { count, DropList, NameBox } from './ListMenu.tsx';
import { NoteDialog } from './Watchlist.tsx';
import { WatchMenu, type RowActs } from './WatchMenu.tsx';

interface Props {
  acts: RowActs; /** 打开着的那张 */ current: WatchList; onOpen: (id: string) => void; onSave: (l: WatchList) => void; onDrop: (ids: readonly string[]) => void; /** 表的先后 */ onOrder: (ids: string[]) => void;
  /** 从每一张表里移除 */ onWipe: (ids: readonly SymbolId[]) => void; onAdd: (spot?: string) => void; onExport: () => void; onForeign: () => void; onImport: (file: File | import('../lib/listFile.ts').LinkPreview) => Promise<ImportDone | string>;
  /** 有几条提醒盯着这几张表 */ watched: (ids: readonly string[]) => number; notes: Notes; onNotes: (notes: Notes) => void;
  /** 刚做完什么。窗口会挡住图下面的提示，所以在这里也写一遍 */ said: { text: string; bad?: boolean; undo?: () => void } | null; onClose: () => void;
}
interface Spot { x: number; y: number }
const below = (e: MouseEvent<HTMLElement>): Spot => { const r = e.currentTarget.getBoundingClientRect(); return { x: r.left, y: r.top - 8 }; };

/** 管理自选表：左边是有哪几张，右边是里面的品种 */
export function Lists({ acts, current, onOpen, onSave, onDrop, onOrder, onWipe, onAdd, onExport, onForeign, onImport, watched, notes, onNotes, said, onClose }: Props) {
  const { lists, instruments, flags } = acts, dialog = useRef<HTMLDialogElement>(null), end = () => dialog.current!.close(), full = lists.length >= MAX_LISTS;
  const [every, setEvery] = useState(false), [inside, setInside] = useState(false), [naming, setNaming] = useState(''), [text, setText] = useState(''), [picked, setPicked] = useState<ReadonlySet<string>>(new Set()), last = useRef('');
  /** 正在勾选几张表，null 是没有 */
  const [some, setSome] = useState<ReadonlySet<string> | null>(null), [dropping, setDropping] = useState<readonly WatchList[] | null>(null), [wiping, setWiping] = useState<readonly SymbolId[] | null>(null), [importing, setImporting] = useState(false), [noting, setNoting] = useState<SymbolId | null>(null);
  const [menu, setMenu] = useState<Spot & ({ kind: 'row'; id: SymbolId } | { kind: 'move' | 'copy' | 'export' }) | null>(null);
  useEffect(() => { dialog.current!.showModal(); /* 不然焦点会落在关闭按钮上 */ dialog.current!.querySelector<HTMLElement>('.mgone.on .mgname')?.focus(); }, []);
  const where = every ? '' : current.id; useEffect(() => { setPicked(new Set()); setText(''); last.current = ''; }, [where]);
  const homes = useMemo(() => { const m = new Map<string, WatchList[]>(); for (const l of lists) for (const id of l.items) if (!id.startsWith('#')) { const own = m.get(id); if (own) own.push(l); else m.set(id, [l]); } return m; }, [lists]);
  const items = every ? [...homes.keys()] : current.items, want = text.trim().toLowerCase(), hit = (id: string) => { const i = instruments.get(id); return `${i?.code ?? codeOf(id)} ${i?.name ?? ''}`.toLowerCase().includes(want); };
  const rows = items.map((id, n) => ({ id, n })).filter(r => !want || !r.id.startsWith('#') && hit(r.id)), ids = rows.flatMap(r => r.id.startsWith('#') ? [] : [r.id]), chosen = ids.filter(id => picked.has(id)), free = !every && !want;
  const clear = () => setPicked(new Set()), group = (n: number) => { const next = items.findIndex((x, k) => k > n && x.startsWith('#')); return items.slice(n + 1, next < 0 ? undefined : next); };
  const click = (id: string, range: boolean) => { setPicked(pickRows(ids, new Set(chosen), id, last.current, range)); last.current = id; };
  /** 有没选的就全选上，都选了就全去掉 */
  const flip = (all: readonly string[]) => { const next = new Set(chosen), on = all.every(id => next.has(id)); for (const id of all) if (on) next.delete(id); else next.add(id); setPicked(next); };
  const open = (id: string | null) => { setInside(true); setEvery(id === null); if (id !== null && id !== current.id) onOpen(id); };
  const add = (l: Omit<WatchList, 'id'>) => { const id = crypto.randomUUID(); onSave({ id, ...l }); onOpen(id); setEvery(false); setNaming(id); };
  const lines = useGrip(lists.length, (from, to) => onOrder(shift(lists.map(l => l.id), from, to))), grips = useGrip(items.length, (from, to) => acts.onOrder(shift(items, from, to)));
  const remove = () => { if (every) setWiping(chosen); else { acts.onRemove(chosen); clear(); } };
  const room = (l: WatchList) => l.items.length + chosen.filter(s => !l.items.includes(s)).length <= MAX_LIST_ITEMS, has = (l: WatchList) => chosen.every(s => l.items.includes(s)), done = (f: () => void) => () => { f(); clear(); };
  const targets = (kind: 'move' | 'copy'): ContextItem[] => kind === 'move' ? lists.filter(l => l.id !== current.id).map(l => ({ icon: 'list', label: l.name, off: !room(l), run: done(() => acts.onMove(chosen, l.id)) }))
    : [...lists.filter(l => every || l.id !== current.id).map((l): ContextItem => ({ icon: has(l) ? 'check' : 'blank', label: l.name, off: has(l) || !room(l), run: done(() => acts.onCopy(chosen, l.id)) })), { icon: 'plus', label: '新建一张表', line: true, off: full, run: done(() => acts.onCopy(chosen, null)) }];
  const top = moveTo(items, chosen, 'top'), can = !!some?.size && some.size < lists.length, total = ids.length, title = every ? '全部' : current.name;
  return <><dialog ref={dialog} className={`mgr ${inside ? 'in' : ''}`} aria-label="管理自选表" onClose={onClose} onClick={e => { if (e.target === dialog.current) end(); }}>
    <div className="dh"><h2>管理自选表</h2><button className="b ic" aria-label="关闭" onClick={end}><Icon name="close" /></button></div>
    <div className="mgbody">
      <nav className="mglists" aria-label="有哪几张表">
        <button className="b mgnew" disabled={full} title={full ? `最多 ${MAX_LISTS} 张` : undefined} onClick={() => add({ name: freeName('新自选表', lists.map(l => l.name)), items: [] })}><Icon name="plus" />新建自选表</button>
        <div className={`mgone all ${every ? 'on' : ''}`}><button className="mgname" aria-current={every || undefined} title="所有表里的品种，重复的只算一次" onClick={() => open(null)}><span>全部</span><small>{homes.size}</small></button></div>
        <ul data-rows>{lists.map((l, n) => { const on = !every && l.id === current.id, ticked = some?.has(l.id) ?? false; return <li key={l.id} data-n={n} className={lines.mark(n)}>
          <div className={`mgone ${on ? 'on' : ''} ${lines.drag?.from === n ? 'held' : ''}`}>
            {some ? <Tick on={ticked} label={`选择 ${l.name}`} onClick={() => { const next = new Set(some); if (!next.delete(l.id)) next.add(l.id); setSome(next); }} /> : <button className="mggrip" aria-label={`挪动 ${l.name}，也能按上下键`} title="按住拖动，换先后" {...lines.grip(n)}><Icon name="grip" /></button>}
            {naming === l.id ? <NameBox list={l} names={lists.map(x => x.name)} onSave={onSave} onEnd={() => setNaming('')} /> : <button className="mgname" aria-current={on || undefined} title={l.name} onClick={() => open(l.id)}><span>{l.name}</span><small>{count(l)}</small></button>}
            {!some && naming !== l.id && <span className="mgacts"><button aria-label={`重命名 ${l.name}`} title="重命名" onClick={() => setNaming(l.id)}><Icon name="edit" /></button><button className="red" disabled={lists.length < 2} aria-label={`删除 ${l.name}`} title={lists.length < 2 ? '至少要留一张' : '删除这张表'} onClick={() => setDropping([l])}><Icon name="trash" /></button></span>}
          </div></li>; })}</ul>
        <div className="mgsome">{some ? <><button className="b" onClick={() => setSome(null)}>取消</button><button className="b red" disabled={!can} title={some.size === lists.length ? '至少要留一张' : undefined} onClick={() => setDropping(lists.filter(l => some.has(l.id)))}>删除选中的 {some.size} 张</button></> : lists.length > 2 && <button className="b" onClick={() => setSome(new Set())}><Icon name="picks" />选几张一起删</button>}</div>
      </nav>
      <section className="mgmain" aria-label={title}>
        <div className="mgbar"><button className="b ic mgback" aria-label="返回，看有哪几张表" onClick={() => setInside(false)}><Icon name="left" /></button><h3 title={title}>{title}</h3><span className="mute" role="status">{want ? `找到 ${total} 个` : `${total} 个品种`}</span>
          <input type="search" value={text} placeholder={every ? '在所有表里找' : '在这张表里找'} aria-label={every ? '在所有表里找' : '在这张表里找'} onChange={e => setText(e.target.value)} />
          {!every && <><button className="b ic" aria-label="添加品种" title="添加品种" onClick={() => onAdd()}><Icon name="pluscircle" /></button><button className="b ic" aria-label="复制这张表" disabled={full} title={full ? `最多 ${MAX_LISTS} 张` : '复制这张表'} onClick={() => add({ name: copyName(current.name, lists.map(l => l.name)), items: [...current.items] })}><Icon name="copy" /></button></>}
          <button className="b ic" aria-label="从链接或文件导入" disabled={full} title={full ? `最多 ${MAX_LISTS} 张` : '从链接或文件导入，会新建一张表'} onClick={() => setImporting(true)}><Icon name="importfile" /></button>
          {!every && <button className="b ic" aria-label="导出这张表" disabled={!current.items.length} title="导出这张表" onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setMenu({ kind: 'export', x: r.left, y: r.bottom + 4 }); }}><Icon name="exportfile" /></button>}</div>
        {!rows.length ? <p className="note">{want ? `没有找到“${text.trim()}”。` : every ? '还没有自选品种。' : '这张表是空的。点上面的加号搜索并加入。'}</p> : <>
          <div className="mgrow mghead"><Tick on={total > 0 && chosen.length === total} half={chosen.length > 0} label="全选" onClick={() => flip(ids)} /><span>代码</span><span>名称</span><span>市场</span><span>{every ? '在哪张表里' : '还在哪张表里'}</span><span /></div>
          <ul className="mgrows" data-rows key={where}>{rows.map(({ id, n }) => {
            const move = free ? <button className="mggrip" aria-label={`挪动 ${id.startsWith('#') ? sectionTitle(id) : instruments.get(id)?.code ?? codeOf(id)}，也能按上下键`} title="按住拖动，换先后" {...grips.grip(n)}><Icon name="grip" /></button> : <span />, held = grips.drag?.from === n ? 'held' : '';
            if (id.startsWith('#')) { const own = group(n), on = own.length > 0 && own.every(x => picked.has(x)); return <li key={id} data-n={n} className={`mgrow mgsec ${grips.mark(n)} ${held}`}><Tick on={on} half={own.some(x => picked.has(x))} off={!own.length} label={`选择“${sectionTitle(id)}”这一组`} onClick={() => flip(own)} /><b>{sectionTitle(id)}</b>{move}</li>; }
            const i = instruments.get(id), code = i?.code ?? codeOf(id), on = picked.has(id), also = (homes.get(id) ?? []).filter(l => every || l.id !== current.id).map(l => l.name).join('、');
            return <li key={id} data-n={n} className={`mgrow ${on ? 'on' : ''} ${grips.mark(n)} ${held}`} onClick={e => click(id, e.shiftKey)} onContextMenu={e => { e.preventDefault(); if (every) return; if (!on) { setPicked(new Set([id])); last.current = id; } setMenu({ kind: 'row', id, x: e.clientX, y: e.clientY }); }}>
              <Tick on={on} label={`选择 ${code}`} onClick={e => { e.stopPropagation(); click(id, e.shiftKey); }} /><span className="mgcode">{flags[id] && <i className="mgflag" style={{ background: `var(--flag-${flags[id]})` }} />}<Badge code={code} id={id} /><b>{code}</b></span><span className="mgcalled">{i ? i.name : isExternalRow(id) ? '暂无独立行情' : ''}</span><span className="mgfrom">{i ? `${KIND_LABEL[i.kind]} · ${sourceOf(id)}` : isExternalRow(id) ? '' : sourceOf(id)}</span><span className="mgalso" title={also || undefined}>{also}</span>{move}</li>;
          })}</ul></>}
        <div className="mgfoot">{chosen.length > 0 ? <><b role="status">已选 {chosen.length} 个</b><button className="b" onClick={clear}>取消选择</button><span className="grow" />
          {free && items.some(x => !x.startsWith('#')) && <button className="b" disabled={top.join() === items.join()} onClick={() => acts.onOrder(top)}><Icon name="totop" />移到最上面</button>}
          {!every && lists.length > 1 && <button className="b" onClick={e => setMenu({ kind: 'move', ...below(e) })}><Icon name="moveto" />移到别的表</button>}<button className="b" onClick={e => setMenu({ kind: 'copy', ...below(e) })}><Icon name="copy" />加到别的表</button><button className="b red" onClick={remove}><Icon name="trash" />移除</button></>
          : said ? <><span className={said.bad ? 'bad' : ''} role={said.bad ? 'alert' : 'status'}>{said.text}</span><span className="grow" />{said.undo && <button className="b" onClick={said.undo}><Icon name="undo" />撤销</button>}</> : <span className="mute">勾选几个，可以一起移动、加到别的表或移除。按住 Shift 点能选一段。</span>}</div>
      </section>
    </div>
    {menu && (menu.kind === 'row' ? <WatchMenu key={`${menu.id} ${menu.x} ${menu.y}`} ids={chosen.length ? chosen : [menu.id]} x={menu.x} y={menu.y} acts={acts} noted={!!notes[menu.id]} fixed={!!want} onNote={setNoting} onAdd={() => onAdd(menu.id)} onLeave={end} onClose={() => setMenu(null)} />
      : <ContextMenu key={`${menu.kind} ${menu.x} ${menu.y}`} x={menu.x} y={menu.y} label={menu.kind === 'export' ? '导出这张表' : menu.kind === 'move' ? '移到别的表' : '加到别的表'} onClose={() => setMenu(null)} items={menu.kind === 'export' ? [{ icon: 'exportfile', label: '导出这张表', run: onExport }, { icon: 'exportfile', label: '导出给 TradingView 用', run: onForeign }] : targets(menu.kind)} />)}
  </dialog>
    {importing && <ImportList market={instruments} onImport={async f => { const got = await onImport(f); if (typeof got !== 'string') { setEvery(false); setInside(true); } return got; }} onClose={() => setImporting(false)} />}
    {dropping && <DropList gone={dropping} lists={lists} alerts={watched(dropping.map(l => l.id))} onDrop={() => { onDrop(dropping.map(l => l.id)); setSome(null); }} onClose={() => setDropping(null)} />}
    {wiping && <Wipe homes={lists.filter(l => wiping.some(id => l.items.includes(id)))} name={wiping.length > 1 ? `${wiping.length} 个品种` : instruments.get(wiping[0]!)?.code ?? codeOf(wiping[0]!)} onYes={() => { onWipe(wiping); clear(); }} onClose={() => setWiping(null)} />}
    {noting && <NoteDialog key={noting} code={instruments.get(noting)?.code ?? codeOf(noting)} value={notes[noting] ?? ''} onSave={v => { const { [noting]: _, ...rest } = notes; onNotes(v ? { ...rest, [noting]: v } : rest); }} onClose={() => setNoting(null)} />}
  </>;
}

const Tick = ({ on, half = false, off = false, label, onClick }: { on: boolean; half?: boolean; off?: boolean; label: string; onClick: (e: MouseEvent) => void }) => <button type="button" role="checkbox" className="mgtick" aria-checked={on ? true : half ? 'mixed' : false} disabled={off} aria-label={label} onClick={onClick}><i>{on ? <Icon name="check" /> : half && <Icon name="minus" />}</i></button>;

/** 在“全部”里移除，会动到好几张表，先说清楚是哪几张 */
function Wipe({ homes, name, onYes, onClose }: { homes: readonly WatchList[]; name: string; onYes: () => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), end = () => dialog.current!.close(), names = homes.map(l => `“${l.name}”`);
  useEffect(() => { dialog.current!.showModal(); dialog.current!.querySelector<HTMLElement>('.go .b')!.focus(); }, []);
  return <dialog ref={dialog} className="small droplist" aria-label="从所有表里移除" onClose={onClose} onClick={e => { if (e.target === dialog.current) end(); }}>
    <div className="dh"><h2>从所有表里移除 {name}？</h2><button className="b ic" aria-label="关闭" onClick={end}><Icon name="close" /></button></div>
    <p>{names.length > 5 ? `会从 ${names.length} 张表里移走：${names.slice(0, 5).join('、')} 等。移除后还能撤销。` : `会从 ${names.length} 张表里移走：${names.join('、')}。移除后还能撤销。`}</p>
    <div className="go"><button className="b" onClick={end}>取消</button><button className="primary" onClick={() => { end(); onYes(); }}>移除</button></div>
  </dialog>;
}
