import { keyText } from '../lib/keys.ts';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { copyName, freeName, isListName, MAX_TEMPLATES, type Template } from '@om/shared';
import { recentLayouts } from '../lib/layouts.ts';
import { Check } from '../ui/Check.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Menu } from '../ui/Menu.tsx';
import { Rename } from './TemplateMenu.tsx';

/** save 是给还没存过的取名，copy 是另存一份，fresh 是从一张空图开始，name 是改名，open 是全部布局 */
export type LayoutAsk = 'save' | 'copy' | 'fresh' | 'name' | 'open';
interface Shared { all: readonly Template[]; current: Template | undefined; /** 两行里的第二行 */ about: (t: Template) => string; onOpen: (t: Template) => void; onRename: (t: Template, name: string) => void; onDrop: (t: Template) => void }
interface MenuProps extends Shared { off: boolean; auto: boolean; onAuto: (on: boolean) => void; /** 和存着的不一样了 */ changed: () => boolean; recent: readonly string[]; onSave: () => void; onAsk: (what: LayoutAsk) => void; /** 只把它的指标搬到现在这张图 */ onMarks: (t: Template) => void; /** 下面的指标布局 */ sets: (close: () => void) => ReactNode }

/** 顶栏的布局名字，点开是保存、复制、改名、新建和最近用过的 */
export function LayoutsMenu({ all, current, about, onOpen, off, auto, onAuto, changed, recent, onSave, onAsk, onRename, onDrop, onMarks, sets }: MenuProps) {
  // 打开菜单的那一刻再看有没有改动
  const [dirty, setDirty] = useState(false), last = recentLayouts(all, recent), [doing, setDoing] = useState<{ id: string; what: 'name' | 'drop' } | null>(null);
  return <Menu label="布局" width={292} className="text layouts" onOpen={() => { setDirty(changed()); setDoing(null); }} trigger={<><span className="lname">{current?.name ?? '布局'}</span><Icon name="down" /></>}>{close => {
    const act = (f: () => void) => () => { close(); f(); }, item = (label: string, run: () => void, no = false, keys = '', why = '') => <div className="item"><button disabled={no || off} title={no ? why : undefined} onClick={act(run)}><span>{label}</span>{keys && <kbd>{keys}</kbd>}</button></div>;
    return <div className="lays">
      {current ? item(auto && !dirty ? '已自动保存' : '保存布局', onSave, !dirty, keyText('save'), '没有新的改动') : item('保存布局…', () => onAsk('save'), false, keyText('save'))}
      <Check on={auto && !!current} off={!current} why="先保存一次布局，之后的改动才能自动存进去" name={current ? '自动保存' : '自动保存（先保存一次）'} onClick={() => onAuto(!auto)} />
      {item('复制一份…', () => onAsk('copy'), !current, '', '先保存布局')}{item('重命名…', () => onAsk('name'), !current, '', '先保存布局')}
      <hr />{item('新建布局…', () => onAsk('fresh'))}
      {last.length > 0 && <><hr /><h4>最近用过</h4>{last.map(t => {
        const on = t.id === current?.id; if (doing?.id === t.id) return doing.what === 'name' ? <RenameLayout key={t.id} t={t} all={all} onDone={v => { setDoing(null); if (v) onRename(t, v); }} />
          : <div key={t.id} className="tplask" role="group" aria-label="确认删除"><p>删除“{t.name}”？图上现在的内容不变。</p><button className="b text" autoFocus onClick={() => setDoing(null)}>取消</button><button className="primary" onClick={() => { setDoing(null); close(); onDrop(t); }}>删除</button></div>;
        return <div key={t.id} className={`item two ${on ? 'on' : ''}`}><button aria-current={on || undefined} title={on ? dirty ? `回到“${t.name}”存着的样子` : `${t.name}，正在用` : `打开“${t.name}”`} disabled={off} onClick={act(() => onOpen(t))}><span>{t.name}<small>{about(t)}</small></span></button>
          {!on && <button className="tplact" disabled={off} aria-label={`只用“${t.name}”的指标`} title="只用它的指标，品种和周期不变" onClick={act(() => onMarks(t))}><Icon name="indicator" /></button>}<button className="tplact" aria-label={`改名：${t.name}`} title="改名" onClick={() => setDoing({ id: t.id, what: 'name' })}><Icon name="edit" /></button><button className="tplact" aria-label={`删除 ${t.name}`} title="删除" onClick={() => setDoing({ id: t.id, what: 'drop' })}><Icon name="trash" /></button></div>;
      })}</>}
      <hr />{item('打开布局…', () => onAsk('open'), !all.length, '句号键', '还没有保存过布局')}
      <hr />{sets(close)}
    </div>;
  }}</Menu>;
}

const WORDS: Record<Exclude<LayoutAsk, 'open'>, [title: string, button: string, note: string]> = {
  save: ['保存布局', '保存', '存下现在这几张图的排法、品种、周期、指标和脚本。画线跟着品种走，不用存。'], copy: ['复制一份布局', '复制', '照着现在的图另存一份，存好后接着改的是新的这份。'],
  fresh: ['新建布局', '新建', '从一张只有成交量的图开始，现在的布局会先存好。'], name: ['重命名布局', '保存', ''],
};
const RenameLayout = ({ t, all, onDone }: { t: Template; all: readonly Template[]; onDone: (name: string) => void }) => <Rename from={t.name} wrong={v => !isListName(v) ? '名字最多 20 个字' : v !== t.name && all.some(x => x.name === v) ? '已经有同名的布局' : ''} onDone={v => onDone(v === t.name ? '' : v)} />;
/** 取个名字 */
export function LayoutName({ what, all, current, onDone, onClose }: { what: Exclude<LayoutAsk, 'open'>; all: readonly Template[]; current: Template | undefined; onDone: (name: string) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), names = all.filter(t => what !== 'name' || t.id !== current?.id).map(t => t.name), [text, setText] = useState(() => what === 'name' ? current?.name ?? '' : what === 'copy' && current ? copyName(current.name, names) : freeName('布局', names)), name = text.trim(), [title, button, note] = WORDS[what];
  const full = what !== 'name' && all.length >= MAX_TEMPLATES, bad = full ? `最多 ${MAX_TEMPLATES} 套布局，请先删除一些` : !name ? '' : !isListName(name) ? '名字最多 20 个字' : names.includes(name) ? '已经有同名的布局' : '';
  useEffect(() => { dialog.current!.showModal(); dialog.current!.querySelector('input')!.select(); }, []);
  const done = (e: FormEvent) => { e.preventDefault(); if (!name || bad) return; dialog.current!.close(); onDone(name); };
  return <dialog ref={dialog} className="small" aria-label={title} onClose={onClose}><form onSubmit={done}>
    <div className="dh"><h2>{title}</h2><button type="button" className="b ic" aria-label="关闭" onClick={() => dialog.current!.close()}><Icon name="close" /></button></div>
    <div className="layname"><input aria-label="布局名字" maxLength={40} value={text} aria-invalid={!!bad} onChange={e => setText(e.target.value)} />{bad ? <p className="note bad" role="alert">{bad}</p> : note && <p className="note">{note}</p>}</div>
    <div className="lfoot"><i /><button type="button" className="b text" onClick={() => dialog.current!.close()}>取消</button><button className="primary" disabled={!name || !!bad}>{button}</button></div>
  </form></dialog>;
}

/** 全部存好的布局，能搜、改名和删除 */
export function LayoutList({ all, current, about, onOpen, onRename, onDrop, recent, onClose }: Shared & { recent: readonly string[]; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), [q, setQ] = useState(''), [at, setAt] = useState(0), [asking, setAsking] = useState<string | null>(null), [naming, setNaming] = useState(''), word = q.trim().toLowerCase(), list = recentLayouts(all, recent, Infinity), found = list.filter(t => !word || `${t.name} ${about(t)}`.toLowerCase().includes(word));
  useEffect(() => { dialog.current!.showModal(); dialog.current!.querySelector('input')!.focus(); }, []); useEffect(() => setAt(0), [q]);
  const go = (t: Template | undefined) => { if (!t) return; dialog.current!.close(); onOpen(t); };
  return <dialog ref={dialog} className="tall" aria-label="打开布局" onClose={onClose} onClick={e => { if (e.target === dialog.current) dialog.current!.close(); }}>
    <div className="dh"><h2>打开布局</h2><span className="mute">{all.length} 套</span><button className="b ic" aria-label="关闭" onClick={() => dialog.current!.close()}><Icon name="close" /></button></div>
    <div className="sf"><input value={q} placeholder="布局名字或品种" aria-label="搜布局" onChange={e => setQ(e.target.value)} onKeyDown={e => { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); setAt(a => Math.max(0, Math.min(found.length - 1, a + d))); } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); go(found[at]); } }} /></div>
    <div className="scroll results">{found.map((t, n) => naming === t.id ? <RenameLayout key={t.id} t={t} all={all} onDone={v => { setNaming(''); if (v) onRename(t, v); }} /> : asking === t.id ? <div key={t.id} className="tplask" role="group" aria-label="确认删除"><p>删除“{t.name}”？图上现在的内容不变。</p><button className="b text" autoFocus onClick={() => setAsking(null)}>取消</button><button className="primary" onClick={() => { setAsking(null); onDrop(t); }}>删除</button></div>
      : <div key={t.id} className={`res ${n === at ? 'on' : ''}`} onMouseMove={() => { if (n !== at) setAt(n); }}><button className="row r cmd" onClick={() => go(t)}><span><b>{t.name}</b></span><small>{t.id === current?.id ? '正在用 · ' : ''}{about(t)}</small></button><button className="tplact" aria-label={`改名：${t.name}`} title="改名" onClick={() => setNaming(t.id)}><Icon name="edit" /></button><button className="tplact" aria-label={`删除 ${t.name}`} title="删除" onClick={() => setAsking(t.id)}><Icon name="trash" /></button></div>)}
      {!found.length && <p className="note">{all.length ? '没有找到这个布局。' : '还没有保存过布局。'}</p>}</div>
  </dialog>;
}
