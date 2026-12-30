import { useEffect, useRef, useState } from 'react';
import { copyName, freeName, isListName, MAX_LISTS, type WatchList } from '@om/shared';
import { ImportList, type ImportDone } from './ImportList.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Menu } from '../ui/Menu.tsx';

interface Props { market: ReadonlyMap<string, import('@om/shared').Instrument>; lists: WatchList[]; current: WatchList | undefined; onOpen: (id: string) => void; onSave: (l: WatchList) => void; onDrop: (id: string) => void; onExport: () => void; /** 导出成 TradingView 能导入的样子 */ onForeign?: (() => void) | undefined; onImport: (file: File | import('../lib/listFile.ts').LinkPreview) => Promise<ImportDone | string>; /** 给整张表建提醒 */ onAlert: (id: string) => void; /** 加一条分组线。自动分组时不能加，是空的 */ onSection: (() => void) | null }
const count = (l: WatchList) => l.items.filter(s => !s.startsWith('#')).length;

/** 自选表的名字，点开能换一张，也能新建、改名、复制和删除 */
export function ListMenu({ market, lists, current, onOpen, onSave, onDrop, onExport, onForeign, onImport, onAlert, onSection }: Props) {
  const [importing, setImporting] = useState(false), [naming, setNaming] = useState(''), [dropping, setDropping] = useState<WatchList | null>(null), [emptying, setEmptying] = useState<WatchList | null>(null), names = lists.map(l => l.name), full = lists.length >= MAX_LISTS;
  if (!current) return <h2>自选列表</h2>;
  const add = (l: Omit<WatchList, 'id'>) => { const id = crypto.randomUUID(); onSave({ id, ...l }); onOpen(id); setNaming(id); };
  if (naming === current.id) {
    const problem = (v: string) => { const name = v.trim(); return !name ? '名字不能空着' : !isListName(name) ? '最多 20 个字' : name !== current.name && names.includes(name) ? '已经有同名的自选表' : ''; };
    return <div className="title naming"><input key={current.id} autoFocus maxLength={40} defaultValue={current.name} aria-label="自选表名字" onFocus={e => e.target.select()} onInput={e => e.currentTarget.setCustomValidity('')}
      onBlur={e => { const v = e.target.value; setNaming(''); if (!problem(v) && v.trim() !== current.name) onSave({ ...current, name: v.trim() }); }}
      onKeyDown={e => {
        if (e.nativeEvent.isComposing) return; const el = e.currentTarget;
        if (e.key === 'Escape') { el.value = current.name; el.blur(); }
        if (e.key === 'Enter') { el.setCustomValidity(problem(el.value)); if (el.reportValidity()) el.blur(); }
      }} /></div>;
  }
  return <div className="title">
    <Menu label={`自选表：${current.name}`} width={248} className="which-list" trigger={<><span>{current.name}</span><Icon name="down" /></>}>{close => {
      const act = (f: () => void) => () => { close(); f(); };
      return <>
        <div className="lists" role="radiogroup" aria-label="切换自选表">{lists.map(l => <div key={l.id} className={`item ${l === current ? 'on' : ''}`}><button role="radio" aria-checked={l === current} title={l.name} onClick={act(() => onOpen(l.id))}><span>{l.name}</span><small>{count(l)}</small></button></div>)}</div>
        <hr />
        <div className="item"><button disabled={full} title={full ? `最多 ${MAX_LISTS} 张` : undefined} onClick={act(() => add({ name: freeName('新自选表', names), items: [] }))}><Icon name="plus" /><span>新建自选表</span></button></div>
        <div className="item"><button onClick={act(() => setNaming(current.id))}><Icon name="edit" /><span>重命名</span></button></div>
        <div className="item"><button disabled={full} title={full ? `最多 ${MAX_LISTS} 张` : undefined} onClick={act(() => add({ name: copyName(current.name, names), items: [...current.items] }))}><Icon name="copy" /><span>复制这张表</span></button></div>
        <div className="item"><button disabled={!onSection} title={onSection ? '加在正在看的品种上面，名字可以马上改' : '现在是自动分组，换回自己分的组才能加'} onClick={act(() => onSection?.())}><Icon name="section" /><span>添加分组</span></button></div>
        <div className="item"><button disabled={!count(current)} title={count(current) ? '设一次条件，表里的品种一起盯' : '这张表是空的'} onClick={act(() => onAlert(current.id))}><Icon name="bell" /><span>给整张表建提醒</span></button></div>
        <div className="item"><button disabled={!current.items.length} title={current.items.length ? '存成文本文件，颜色和备注也在里面' : '这张表是空的'} onClick={act(onExport)}><Icon name="exportfile" /><span>导出这张表</span></button></div>{onForeign && <div className="item"><button disabled={!current.items.length} title="存成 TradingView 的“导入列表”认得的样子。颜色和备注它不收" onClick={act(onForeign)}><Icon name="exportfile" /><span>导出给 TradingView 用</span></button></div>}
        <div className="item"><button disabled={full} title={full ? `最多 ${MAX_LISTS} 张` : '从 TradingView 公开链接或文件新建自选表'} onClick={act(() => setImporting(true))}><Icon name="importfile" /><span>从链接或文件导入</span></button></div>
        <hr />
        <div className="item"><button disabled={!current.items.length} title={current.items.length ? undefined : '已经是空的'} onClick={act(() => setEmptying(current))}><Icon name="eraser" /><span>清空这张表</span></button></div>
        <div className="item"><button disabled={lists.length < 2} title={lists.length < 2 ? '至少要留一张' : undefined} onClick={act(() => setDropping(current))}><Icon name="trash" /><span>删除这张表</span></button></div>
      </>;
    }}</Menu>
    {importing && <ImportList market={market} onImport={onImport} onClose={() => setImporting(false)} />}
    {emptying && <DropList list={emptying} clear onDrop={() => onSave({ ...emptying, items: [] })} onClose={() => setEmptying(null)} />}
    {dropping && <DropList list={dropping} onDrop={() => onDrop(dropping.id)} onClose={() => setDropping(null)} />}
  </div>;
}

function DropList({ list, clear = false, onDrop, onClose }: { list: WatchList; /** 只清空，表还留着 */ clear?: boolean; onDrop: () => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), end = () => dialog.current!.close(), n = count(list);
  useEffect(() => { dialog.current!.showModal(); /* 不然焦点会落在关闭按钮上 */ dialog.current!.querySelector<HTMLElement>('.go .b')!.focus(); }, []);
  return <dialog ref={dialog} className="small droplist" aria-label={clear ? '清空自选表' : '删除自选表'} onClose={onClose} onClick={e => { if (e.target === dialog.current) end(); }}>
    <div className="dh"><h2>{clear ? '清空' : '删除'}“{list.name}”？</h2><button className="b ic" aria-label="关闭" onClick={end}><Icon name="close" /></button></div>
    <p>{n ? `里面有 ${n} 个品种。` : clear ? '里面只有分组。' : '这是一张空表。'}{clear ? '品种和分组都会移走，表的名字留着。清空后不能恢复。' : '删除后不能恢复。'}画线和提醒不受影响。</p>
    <div className="go"><button className="b" autoFocus onClick={end}>取消</button><button className="primary" onClick={() => { end(); onDrop(); }}>{clear ? '清空' : '删除'}</button></div>
  </dialog>;
}
