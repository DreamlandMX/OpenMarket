import { createContext, useState, type ReactNode } from 'react';
import { isListName, MAX_TEMPLATES, type Template } from '@om/shared';
import { same } from '../lib/templates.ts';
import { Icon } from '../ui/Icon.tsx';
import { Menu } from '../ui/Menu.tsx';

/** 存、改名、覆盖和删除。都是后台存好了才算数 */
export interface TemplateActions { all: Template[]; /** 还没从后台取到 */ off: boolean; save: (t: Template) => void; drop: (t: Template) => void }
/** 图上的工具条离得远，从这里拿 */
export const Shelf = createContext<TemplateActions | null>(null);
/** 图表右键菜单里直接换模板。now 是现在的样子，还没准备好时是空的；keep 是存成新的一个，名字自动取 */
export interface QuickActions { now: (kind: 'look' | 'indicators') => Template['body'] | null; use: (t: Template) => void; keep: (kind: 'look' | 'indicators') => void }
export const QuickTemplates = createContext<QuickActions | null>(null);
interface Props { kind: Template['kind']; actions: TemplateActions; className: string; trigger: ReactNode; /** 要存的是什么 */ what: string; now: () => Template['body']; detail: (t: Template) => ReactNode; onUse: (t: Template) => void; /** 列表下面多放的东西 */ more?: ReactNode; }
type Doing = { id: string; what: 'name' | 'cover' | 'drop' } | null;

/** 模板菜单，外观和指标共用 */
export function TemplateMenu({ kind, actions, className, trigger, what, now, detail, onUse, more }: Props) {
  const [doing, setDoing] = useState<Doing>(null), [text, setText] = useState(''), list = actions.all.filter(t => t.kind === kind), full = list.length >= MAX_TEMPLATES, name = text.trim();
  const wrong = (v: string, own?: string) => !v ? '' : !isListName(v) ? '名字最多 20 个字' : v !== own && list.some(t => t.name === v) ? `已经有同名的模板` : '', bad = full ? `最多 ${MAX_TEMPLATES} 个，请先删除一些` : wrong(name), label = kind === 'look' ? '外观模板' : kind === 'drawstyle' ? '画线样式模板' : '指标模板', word = '模板';
  return <Menu label={label} width={296} className={className} trigger={trigger}>{close => {
    const body = now(), end = () => { setDoing(null); close(); };
    return <div className="tpls">
      <h4>{label}</h4>
      {list.length ? <div className="lists">{list.map(t => {
        if (doing?.id === t.id && doing.what === 'name') return <Rename key={t.id} from={t.name} wrong={v => wrong(v, t.name)} onDone={v => { setDoing(null); if (v && v !== t.name) actions.save({ ...t, name: v }); }} />;
        if (doing?.id === t.id) { const cover = doing.what === 'cover'; return <div key={t.id} className="tplask" role="group" aria-label={cover ? '确认覆盖' : '确认删除'}><p>{cover ? `用${what}覆盖“${t.name}”？` : `删除“${t.name}”？不能恢复。`}</p><button className="b text" autoFocus onClick={() => setDoing(null)}>取消</button><button className="primary" onClick={() => { end(); if (cover) actions.save({ ...t, body }); else actions.drop(t); }}>{cover ? '覆盖' : '删除'}</button></div>; }
        const equal = same(kind, t.body, body), tool = (icon: 'update' | 'edit' | 'trash', w: 'cover' | 'name' | 'drop', tip: string) => <button className="tplact" aria-label={`${tip}：${t.name}`} title={tip} onClick={() => setDoing({ id: t.id, what: w })}><Icon name={icon} /></button>;
        return <div key={t.id} className={`item ${equal ? 'on' : ''}`}><button aria-current={equal || undefined} title={equal ? `${t.name}，正在用` : `换成“${t.name}”`} onClick={() => { end(); onUse(t); }}><span>{t.name}</span>{detail(t)}</button>{!equal && tool('update', 'cover', `用${what}覆盖`)}{tool('edit', 'name', '改名')}{tool('trash', 'drop', '删除')}</div>;
      })}</div> : <p className="note">还没有{word}。在下面取个名字，把{what}存起来，以后点一下就能换回来。</p>}
      <hr />
      <form className="addiv" onSubmit={e => { e.preventDefault(); if (!name || bad) return; actions.save({ id: crypto.randomUUID(), kind, name, body }); setText(''); end(); }}>
        <input aria-label={`新${word}的名字`} placeholder={`给${what}取个名字`} maxLength={40} disabled={actions.off} value={text} aria-invalid={!!wrong(name)} onChange={e => setText(e.target.value)} /><button className="primary" disabled={actions.off || !name || !!bad}>保存</button>
      </form>
      {bad && <p className="note bad" role="alert">{bad}</p>}{more}
    </div>;
  }}</Menu>;
}
export function Rename({ from, wrong, onDone }: { from: string; wrong: (v: string) => string; onDone: (v: string) => void }) {
  return <div className="naming"><input autoFocus maxLength={40} defaultValue={from} aria-label="模板名字" onFocus={e => e.target.select()} onInput={e => e.currentTarget.setCustomValidity('')} onBlur={e => { const v = e.target.value.trim(); onDone(wrong(v) ? '' : v); }}
    onKeyDown={e => {
      if (e.nativeEvent.isComposing) return; const el = e.currentTarget;
      if (e.key === 'Escape') { e.preventDefault(); el.value = from; el.blur(); }
      if (e.key === 'Enter') { e.preventDefault(); const v = el.value.trim(); el.setCustomValidity(v ? wrong(v) : '名字不能空着'); if (el.reportValidity()) el.blur(); }
    }} /></div>;
}
