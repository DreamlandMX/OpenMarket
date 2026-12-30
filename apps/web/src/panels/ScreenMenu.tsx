import { useState } from 'react';
import { isListName } from '@om/shared';
import { aboutScreen, MAX_SCREENS, parseScreens, sameScreen, type Filters, type Screen } from '../lib/screen.ts';
import { Icon } from '../ui/Icon.tsx';
import { Menu } from '../ui/Menu.tsx';
import { Rename } from './TemplateMenu.tsx';

const KEY = 'om.screens';
/** 存几套筛选条件，点一下换过去 */
export function ScreenMenu({ now, onUse }: { now: Filters; onUse: (f: Filters) => void }) {
  const [all, setAll] = useState(() => parseScreens(localStorage.getItem(KEY))), [doing, setDoing] = useState<{ id: string; what: 'name' | 'cover' | 'drop' } | null>(null), [text, setText] = useState(''), name = text.trim(), current = all.find(s => sameScreen(s.f, now));
  const keep = (list: Screen[]) => { setAll(list); localStorage.setItem(KEY, JSON.stringify(list)); }, wrong = (v: string, own?: string) => !v ? '' : !isListName(v) ? '名字最多 20 个字' : v !== own && all.some(s => s.name === v) ? '已经有同名的条件' : '', bad = all.length >= MAX_SCREENS ? `最多 ${MAX_SCREENS} 套，请先删除一些` : wrong(name), body = { ...now, text: '' };
  return <Menu label="存好的筛选条件" width={312} className="text screens" trigger={<><Icon name="bookmark" /><span>{current?.name ?? '存好的条件'}</span><Icon name="down" /></>} onClose={() => setDoing(null)}>{close => <div className="tpls">
    <h4>存好的筛选条件</h4>
    {all.length ? <div className="lists">{all.map(s => {
      if (doing?.id === s.id && doing.what === 'name') return <Rename key={s.id} from={s.name} wrong={v => wrong(v, s.name)} onDone={v => { setDoing(null); if (v && v !== s.name) keep(all.map(x => x.id === s.id ? { ...x, name: v } : x)); }} />;
      if (doing?.id === s.id) { const cover = doing.what === 'cover'; return <div key={s.id} className="tplask" role="group" aria-label={cover ? '确认覆盖' : '确认删除'}><p>{cover ? `用现在的条件覆盖“${s.name}”？` : `删除“${s.name}”？不能恢复。`}</p><button className="b text" autoFocus onClick={() => setDoing(null)}>取消</button><button className="primary" onClick={() => { setDoing(null); keep(cover ? all.map(x => x.id === s.id ? { ...x, f: body } : x) : all.filter(x => x.id !== s.id)); }}>{cover ? '覆盖' : '删除'}</button></div>; }
      const on = s === current, about = aboutScreen(s.f), tool = (icon: 'update' | 'edit' | 'trash', what: 'cover' | 'name' | 'drop', tip: string) => <button className="tplact" aria-label={`${tip}：${s.name}`} title={tip} onClick={() => setDoing({ id: s.id, what })}><Icon name={icon} /></button>;
      return <div key={s.id} className={`item ${on ? 'on' : ''}`}><button aria-current={on || undefined} title={about} onClick={() => { close(); onUse(s.f); }}><span>{s.name}</span><small>{about}</small></button>{!on && tool('update', 'cover', '用现在的条件覆盖')}{tool('edit', 'name', '改名')}{tool('trash', 'drop', '删除')}</div>;
    })}</div> : <p className="note">还没有存过。选好条件以后在下面取个名字，以后点一下就能换回来。</p>}
    <hr />
    <form className="addiv" onSubmit={e => { e.preventDefault(); if (!name || bad) return; keep([...all, { id: crypto.randomUUID(), name, f: body }]); setText(''); close(); }}>
      <input aria-label="新条件的名字" placeholder="给现在的条件取个名字" maxLength={40} value={text} aria-invalid={!!wrong(name)} onChange={e => setText(e.target.value)} /><button className="primary" disabled={!name || !!bad}>保存</button>
    </form>
    {bad && <p className="note bad" role="alert">{bad}</p>}
  </div>}</Menu>;
}
