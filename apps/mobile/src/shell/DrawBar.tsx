import { useEffect, useState, useSyncExternalStore, type ComponentProps, type ReactNode } from 'react';
import { isOpen, type DrawingTool } from '@om/shared';
import { DrawBar as Desktop, useDrawings } from '../../../web/src/panels/DrawBar.tsx';
import { CURSOR_ICON, CURSORS, type Cursor } from '../../../web/src/chart/cursor.ts';
import { zoom } from '../../../web/src/chart/zoom.ts';
import { GROUPS, TOOLS } from '../../../web/src/panels/tools.ts';
import { Icon, ToolIcon } from '../../../web/src/ui/Icon.tsx';
import type { ToolIcon as Name } from '../../../web/src/ui/toolIcons.ts';
import { useBox } from '../box.ts';
import { finishOpen } from '../finish.ts';
import { desk, layer as open, then } from './state.ts';
import { Sheet, Switch, Tile } from './ui.tsx';
export * from '../../../web/src/panels/DrawBar.tsx';

/** 画线页，和正在画时图下面那一条 */
export function DrawBar(p: ComponentProps<typeof Desktop>) {
  desk.draw = p; const { layer } = p, s = useDrawings(layer), box = useSyncExternalStore(zoom.subscribe, zoom.state), shown = useBox(open) === 'draw';
  const open1 = s.tool && s.tool !== 'eraser' && s.tool !== 'ruler' && isOpen(s.tool) ? s.tool : null, [less, setLess] = useState(0); useEffect(() => { setLess(0); }, [s.tool]);
  const busy = less > 0 ? `还要再点 ${less} 个点` : s.tool ? `${TOOLS[s.tool].name}：${TOOLS[s.tool].hint}` : box.on ? '在图上拖一个框，放大那一段' : '';
  // 手机的键盘上按回车是换行，所以给一个完成按钮。按下时输入框失去焦点，就保存了
  const write = s.editing && (s.editing.tool === 'table' ? '逗号分列，换行就是下一行' : '写好后点完成，或者点一下图');
  return <>{write && !shown && <div className="ph-busy" role="status"><span>{write}</span><button type="button" onClick={() => (document.activeElement as HTMLElement | null)?.blur()}>完成</button></div>}{busy && !shown && <div className="ph-busy" role="status"><span>{busy}</span>{open1 && <button type="button" onClick={() => { const n = finishOpen(open1); setLess(n); if (n) setTimeout(() => setLess(0), 2500); }}>完成</button>}<button type="button" className={open1 ? 'ph-quiet' : ''} onClick={() => { if (s.tool) layer.pick(null); zoom.turn(false); }}>{s.pen || s.keep || s.tool === 'eraser' ? '完成' : '取消'}</button></div>}{shown && <DrawSheet {...p} />}</>;
}
/** 手机上地方小，说明默认不显示，和电脑版的开关分开记 */
const NOTES = 'om.phone.notes';
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, '');
function DrawSheet({ cursor, onCursor, layer, tools: stars, onTools, shown, onShown, extras }: ComponentProps<typeof Desktop>) {
  const s = useDrawings(layer), box = useSyncExternalStore(zoom.subscribe, zoom.state), [tab, setTab] = useState(stars.length ? 'stars' : 'do'), [text, setText] = useState(''), [asking, setAsking] = useState(false), [notes, setNotes] = useState(() => localStorage.getItem(NOTES) === 'on'), q = norm(text), close = () => open.set(null);
  const tabs = [['stars', '收藏'], ['do', '工具'], ...GROUPS.map((g, n) => [String(n), g.name])] as [string, string][], pickable = (t: DrawingTool) => !q || norm(TOOLS[t].name + TOOLS[t].use).includes(q);
  const sections = (q ? GROUPS : tab === 'stars' ? GROUPS : GROUPS.filter((_, n) => String(n) === tab)).flatMap(g => g.sections).map(([name, all]) => [name, all.filter(t => q ? pickable(t) : tab !== 'stars' || stars.includes(t))] as const).filter(x => x[1].length);
  const tile = (icon: Name, name: string, act: () => void, on?: boolean, off?: boolean, star?: ReactNode, use?: string) => <div key={name} className="ph-tool"><button type="button" className={`ph-tile ${on ? 'on' : ''}`} aria-pressed={on} disabled={off} onClick={act}><ToolIcon name={icon} /><span>{name}</span>{use && <small>{use}</small>}</button>{star}</div>;
  const starOf = (t: DrawingTool) => { const on = stars.includes(t); return <button type="button" className={`ph-star ${on ? 'on' : ''}`} aria-pressed={on} aria-label={`${on ? '取消收藏' : '收藏'}${TOOLS[t].name}`} onClick={() => onTools(on ? stars.filter(x => x !== t) : [...stars, t])}><Icon name="star" /></button>; };
  return <Sheet title="画线" onClose={close} tall>
    <label className="ph-find"><Icon name="search" /><input type="search" enterKeyHint="search" placeholder="搜索画线工具" aria-label="搜索画线工具" value={text} onChange={e => setText(e.target.value)} /></label>
    {!q && <div className="ph-tabs" role="tablist" aria-label="分类">{tabs.map(([id, name]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={e => { setTab(id); e.currentTarget.scrollIntoView({ inline: 'center', block: 'nearest' }); }}>{name}</button>)}</div>}
    <div className="ph-scroll">
      {!q && tab === 'do' ? <><h3>看图</h3><div className="ph-grid3">{tile('ruler', '尺子', then(() => layer.pick('ruler')), s.tool === 'ruler', !s.ready)}{tile('zoomin', '框选放大', then(() => { layer.pick(null); zoom.turn(!box.on); }), box.on, !s.ready)}{tile('zoomout', '缩回', then(() => zoom.out()), false, !box.back)}</div>
        <h3>修改</h3><div className="ph-grid3">{tile('eraser', '橡皮擦', then(() => layer.pick('eraser')), s.tool === 'eraser', !s.free)}{tile('trash', '删除全部画线', () => setAsking(!asking), asking, !s.count && !extras.count)}{tile(s.hidden ? 'eyeoff' : 'eye', s.hidden ? '显示画线' : '隐藏画线', () => layer.toggle('hidden'), s.hidden)}</div>
        {asking && <div className="ph-card"><button type="button" className="ph-line" disabled={!s.free} onClick={then(() => layer.clear())}><span>删除 {s.free} 条画线</span></button><button type="button" className="ph-line" disabled={!extras.count} onClick={then(() => extras.onClear())}><span>删除 {extras.count} 个指标和脚本</span></button><button type="button" className="ph-line" onClick={then(() => extras.onClear(true))}><span>画线、指标和脚本都删除</span></button>{s.count > s.free && <button type="button" className="ph-line" onClick={then(() => layer.clear(true))}><span>连锁定的共 {s.count} 条画线都删除</span></button>}</div>}
        <h3>画的时候</h3><div className="ph-card"><Switch name="磁吸" note="靠近 K 线时吸到开高低收" on={s.magnet} set={() => layer.toggle('magnet')} /><Switch name="强磁吸" note="不管多远都吸到开高低收" on={s.magnet && s.strong} set={() => layer.prefer(s.magnet && s.strong ? { strong: false } : { magnet: true, strong: true })} /><Switch name="也吸到指标线" on={s.magnet && s.snap} set={() => layer.prefer(s.magnet && s.snap ? { snap: false } : { magnet: true, snap: true })} /><Switch name="连续画图" note="画完一条接着画下一条" on={s.keep} set={() => layer.toggle('keep')} /><Switch name="锁定全部画线" note="不能移动、修改和删除" on={s.locked} set={() => layer.toggle('locked')} /><Switch name="隐藏指标和脚本" on={extras.veiled} set={() => extras.onVeil(!extras.veiled)} /><Switch name="显示工具的说明" note="写出每个画线工具是做什么用的" on={notes} set={() => { localStorage.setItem(NOTES, notes ? '' : 'on'); setNotes(!notes); }} /></div>
        <h3>按住看价时的光标</h3><div className="ph-grid3">{(Object.keys(CURSORS) as Cursor[]).map(c => <Tile key={c} icon={CURSOR_ICON[c]} name={CURSORS[c]} on={c === cursor} onClick={() => onCursor(c)} />)}</div></>
        : sections.map(([name, all]) => <section key={name}><h3>{name}</h3><div className={notes ? 'ph-grid2' : 'ph-grid3'}>{all.map(t => tile(t, TOOLS[t].name, then(() => layer.pick(t)), s.tool === t, !s.ready, starOf(t), notes ? TOOLS[t].use : undefined))}</div></section>)}
      {q && !sections.length && <p className="ph-note">没有找到这个工具</p>}{!q && tab === 'stars' && !stars.length && <p className="ph-note">还没有收藏。在别的分类里点星标，就会放到这里和图上。</p>}
    </div>
    <div className="ph-foot"><Switch name="在图上显示收藏" on={shown} set={() => onShown(!shown)} /></div>
  </Sheet>;
}
