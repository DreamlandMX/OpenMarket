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
interface ListProps { kind: Template['kind']; actions: TemplateActions; /** 要存的是什么 */ what: string; now: () => Template['body']; detail: (t: Template) => ReactNode; onUse: (t: Template) => void; /** 列表下面多放的东西 */ more?: ReactNode; /** 图跟着哪一个一起变。空的是没有跟着的 */ linked?: string | undefined }
interface Props extends Omit<ListProps, 'more'> { className: string; trigger: ReactNode; more?: ReactNode | ((close: () => void) => ReactNode) }
type Doing = { id: string; what: 'name' | 'cover' | 'drop' } | null;
const LABEL: Record<Exclude<Template['kind'], 'layout'>, string> = { look: '外观模板', drawstyle: '画线样式模板', indicators: '指标布局' };

/** 模板菜单，外观和指标共用 */
export function TemplateMenu({ className, trigger, more, ...list }: Props) { return <Menu label={LABEL[list.kind as keyof typeof LABEL]} width={296} className={className} trigger={trigger}>{close => <TemplateList {...list} more={typeof more === 'function' ? more(close) : more} close={close} />}</Menu>; }
/** 菜单里的内容，布局菜单里也有一份 */
export function TemplateList({ kind, actions, what, now, detail, onUse, more, linked, close }: ListProps & { close: () => void }) {
  const [doing, setDoing] = useState<Doing>(null), [text, setText] = useState(''), list = actions.all.filter(t => t.kind === kind), full = list.length >= MAX_TEMPLATES, name = text.trim(), marks = kind === 'indicators';
  const label = LABEL[kind as keyof typeof LABEL], word = marks ? label : '模板', wrong = (v: string, own?: string) => !v ? '' : !isListName(v) ? '名字最多 20 个字' : v !== own && list.some(t => t.name === v) ? `已经有同名的${word}` : '', bad = full ? `最多 ${MAX_TEMPLATES} 个，请先删除一些` : wrong(name);
  const body = now(), end = () => { setDoing(null); close(); };
  return <div className="tpls">
    <h4>{label}</h4>
    {list.length ? <div className="lists">{list.map(t => {
      if (doing?.id === t.id && doing.what === 'name') return <Rename key={t.id} from={t.name} wrong={v => wrong(v, t.name)} onDone={v => { setDoing(null); if (v && v !== t.name) actions.save({ ...t, name: v }); }} />;
      if (doing?.id === t.id) { const cover = doing.what === 'cover'; return <div key={t.id} className="tplask" role="group" aria-label={cover ? '确认覆盖' : '确认删除'}><p>{cover ? `用${what}覆盖“${t.name}”？` : `删除“${t.name}”？图上现在的内容不变。`}</p><button className="b text" autoFocus onClick={() => setDoing(null)}>取消</button><button className="primary" onClick={() => { end(); if (cover) actions.save({ ...t, body }); else actions.drop(t); }}>{cover ? '覆盖' : '删除'}</button></div>; }
      const equal = same(kind, t.body, body), on = marks ? t.id === linked : equal, tool = (icon: 'update' | 'edit' | 'trash', w: 'cover' | 'name' | 'drop', tip: string) => <button className="tplact" aria-label={`${tip}：${t.name}`} title={tip} onClick={() => setDoing({ id: t.id, what: w })}><Icon name={icon} /></button>;
      return <div key={t.id} className={`item ${on ? 'on' : ''}`}><button aria-current={on || undefined} title={on ? `${t.name}，正在用` : `换成“${t.name}”`} onClick={() => { end(); if (!on || !marks) onUse(t); }}><span>{t.name}</span>{detail(t)}</button>{!equal && !on && tool('update', 'cover', `用${what}覆盖`)}{tool('edit', 'name', '改名')}{tool('trash', 'drop', '删除')}</div>;
    })}</div> : <p className="note">{marks ? '把这张图的指标存成一套，去别的图点一下就能用上。以后在一张图上改，用这一套的图都跟着变。' : <>还没有{word}。在下面取个名字，把{what}存起来，以后点一下就能换回来。</>}</p>}
    {more}<hr />
    <form className="addiv" onSubmit={e => { e.preventDefault(); if (!name || bad) return; actions.save({ id: crypto.randomUUID(), kind, name, body }); setText(''); end(); }}>
      <input aria-label={`新${word}的名字`} placeholder={`给${what}取个名字`} maxLength={40} disabled={actions.off} value={text} aria-invalid={!!wrong(name)} onChange={e => setText(e.target.value)} /><button className="primary" disabled={actions.off || !name || !!bad}>保存</button>
    </form>
    {bad && <p className="note bad" role="alert">{bad}</p>}
  </div>;
}
/** 正在用一个指标布局时，能做的另外两件事 */
export const Linked = ({ name, others, onAll, onStop }: { name: string; /** 还有别的标签页没用上它 */ others: boolean; onAll: () => void; onStop: () => void }) => <div className="linked"><p className="note">这张图在用“{name}”，改了指标会自动存，用它的图一起变。</p>
  {others && <div className="item"><button onClick={onAll}><Icon name="layers" /><span>所有标签页都用这一套</span></button></div>}<div className="item"><button onClick={onStop}><Icon name="part" /><span>这张图不再跟着变</span></button></div></div>;
export function Rename({ from, wrong, onDone }: { from: string; wrong: (v: string) => string; onDone: (v: string) => void }) {
  return <div className="naming"><input autoFocus maxLength={40} defaultValue={from} aria-label="模板名字" onFocus={e => e.target.select()} onInput={e => e.currentTarget.setCustomValidity('')} onBlur={e => { const v = e.target.value.trim(); onDone(wrong(v) ? '' : v); }}
    onKeyDown={e => {
      if (e.nativeEvent.isComposing) return; const el = e.currentTarget;
      if (e.key === 'Escape') { e.preventDefault(); el.value = from; el.blur(); }
      if (e.key === 'Enter') { e.preventDefault(); const v = el.value.trim(); el.setCustomValidity(v ? wrong(v) : '名字不能空着'); if (el.reportValidity()) el.blur(); }
    }} /></div>;
}
