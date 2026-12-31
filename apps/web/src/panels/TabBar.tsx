import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { ContextMenu } from '../ui/ContextMenu.tsx';
import type { Instrument, SymbolId, Template } from '@om/shared';
import { useQuote } from '../lib/feed.ts';
import { withKey, useKeys } from '../lib/keys.ts';
import { codeOf, dayMove, fixed, percentOf, tone } from '../lib/labels.ts';
import type { Grid } from '../lib/panes.ts';
import { chartsOf, MAX_TABS } from '../lib/tabs.ts';
import { Badge, Icon } from '../ui/Icon.tsx';
import { Menu } from '../ui/Menu.tsx';

export interface TabView { id: string; grid: Grid; /** 自己起的名字，或者存好的布局的名字 */ name: string | undefined; /** 名字是自己起的 */ own?: boolean }
/** 对标签页能做的事 */
export interface TabTools { list: readonly TabView[]; at: string; go: (id: string) => void; add: () => void; copy: () => void; close: (id: string) => void; move: (id: string, to: number) => void; /** 起个名字，空的就是用品种的代码 */ rename?: (id: string, name: string) => void; /** 重新打开刚关的那个。没有关过时没有 */ reopen?: (() => void) | undefined }
interface Props { tabs: readonly TabView[]; at: string; instruments: Map<SymbolId, Instrument>; onGo: (id: string) => void; onClose: (id: string) => void; onMove: (id: string, to: number) => void; onNew: () => void; /** 只有成交量的 */ onBlank: () => void; onCopy: (id?: string) => void; onRename: (id: string, name: string) => void; onReopen: (() => void) | undefined; /** 还没在别的标签页里打开的布局 */ layouts: readonly Template[]; about: (t: Template) => string; onLayout: (t: Template) => void; onAll: () => void }

/** 放得下时每个多宽。宽度固定，价格跳动时不会跟着晃 */
const wide = (t: TabView) => t.name || chartsOf(t.grid) > 1 ? 280 : 210;
/** 最上面的一排标签页，每个是一整套图 */
export function TabBar({ tabs, at, instruments, onGo, onClose, onMove, onNew, onBlank, onCopy, onRename, onReopen, layouts, about, onLayout, onAll }: Props) {
  useKeys(); const row = useRef<HTMLDivElement>(null), full = tabs.length >= MAX_TABS, [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null), [naming, setNaming] = useState<string | null>(null);
  useEffect(() => { row.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [at, tabs.length]);
  /** 按住拖动换位置。越过旁边那个的一半就换 */
  const grab = (id: string) => (e: PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('.tabx') || tabs.length < 2) return; const el = e.currentTarget as HTMLElement, x = e.clientX; let on = false;
    const move = (m: globalThis.PointerEvent) => {
      if (!on && Math.abs(m.clientX - x) < 6) return; if (!on) { on = true; el.setPointerCapture(m.pointerId); el.classList.add('held'); }
      const all = [...row.current!.querySelectorAll<HTMLElement>('.tab')], i = all.indexOf(el), to = all.findIndex((t, n) => { const r = t.getBoundingClientRect(), mid = r.left + r.width / 2; return n < i ? m.clientX < mid : n > i && m.clientX > mid && !(all[n + 1] && m.clientX > (b => b.left + b.width / 2)(all[n + 1]!.getBoundingClientRect())); });
      if (to >= 0) onMove(id, to);
    }, stop = () => { el.classList.remove('held'); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', stop); el.removeEventListener('pointercancel', stop); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', stop); el.addEventListener('pointercancel', stop);
  };
  return <div className="tabbar">
    <div className="tabrow" role="tablist" aria-label="标签页" ref={row} style={{ flexBasis: tabs.reduce((n, t) => n + wide(t) + 2, 4) }} onWheel={e => { if (!e.deltaX) row.current!.scrollLeft += e.deltaY; }}>
      {tabs.map((t, i) => <OneTab key={t.id} tab={t} on={t.id === at} alone={tabs.length < 2} instruments={instruments} hint={i < 9 ? `Alt + ${i + 1}` : ''} onMenu={e => { e.preventDefault(); setMenu({ id: t.id, x: e.clientX, y: e.clientY }); }} naming={naming === t.id} onName={v => { setNaming(null); if (v !== null) onRename(t.id, v.trim()); }} onNaming={() => setNaming(t.id)} onDown={grab(t.id)} onGo={() => onGo(t.id)} onClose={() => onClose(t.id)}
        onKey={k => { const to = k === 'ArrowLeft' ? i - 1 : k === 'ArrowRight' ? i + 1 : k === 'Home' ? 0 : k === 'End' ? tabs.length - 1 : i, next = tabs[to]; if (!next || to === i) return false; onGo(next.id); requestAnimationFrame(() => row.current?.querySelector<HTMLElement>('[aria-selected=true]')?.focus()); return true; }} />)}
    </div>
    <Menu label="新开标签页" width={272} className="ic" trigger={<Icon name="plus" />}>{close => { const act = (f: () => void) => () => { close(); f(); }; return <>
      <div className="item"><button disabled={full} title={full ? `最多开 ${MAX_TABS} 个标签页` : withKey('品种、周期和指标照着现在这张图', 'newTab')} onClick={act(onNew)}><Icon name="plus" />新开一张图</button></div>
      <div className="item"><button disabled={full} title="只有成交量，指标从头加" onClick={act(onBlank)}><Icon name="eraser" />新开一张空图</button></div>
      <div className="item"><button disabled={full} onClick={act(() => onCopy())}><Icon name="copy" />复制现在这个标签页</button></div>
      {onReopen && <div className="item"><button disabled={full} onClick={act(onReopen)}><Icon name="undo" />重新打开刚关的</button></div>}
      {layouts.length > 0 && <><hr /><h4>打开布局</h4>{layouts.slice(0, 8).map(t => <div key={t.id} className="item two"><button disabled={full} onClick={act(() => onLayout(t))}><span>{t.name}<small>{about(t)}</small></span></button></div>)}
        {layouts.length > 8 && <div className="item"><button disabled={full} onClick={act(onAll)}>全部布局…</button></div>}</>}
      {full && <p className="note">最多开 {MAX_TABS} 个标签页，先关掉几个。</p>}
    </>; }}</Menu>
    {menu && (() => { const i = tabs.findIndex(t => t.id === menu.id), t = tabs[i]; if (!t) return null; const alone = tabs.length < 2; return <ContextMenu x={menu.x} y={menu.y} label="标签页" onClose={() => setMenu(null)} items={[
      { icon: 'edit', label: '重命名', run: () => setNaming(t.id) }, ...(t.own ? [{ icon: 'undo' as const, label: '去掉自己起的名字', run: () => onRename(t.id, '') }] : []), { icon: 'copy', label: '复制', off: full, run: () => onCopy(t.id) },
      { icon: 'left', label: '往左移', off: !i, line: true, run: () => onMove(t.id, i - 1) }, { icon: 'right', label: '往右移', off: i === tabs.length - 1, run: () => onMove(t.id, i + 1) },
      { icon: 'close', label: '关闭', off: alone, line: true, run: () => onClose(t.id) }, { icon: 'close', label: '关闭其他', off: alone, run: () => { onGo(t.id); for (const x of tabs) if (x.id !== t.id) onClose(x.id); } },
      ...(onReopen ? [{ icon: 'undo' as const, label: '重新打开刚关的', off: full, run: onReopen }] : [])]} />; })()}
  </div>;
}

function OneTab({ tab, on, alone, instruments, hint, onMenu, naming, onName, onNaming, onDown, onGo, onClose, onKey }: { tab: TabView; on: boolean; alone: boolean; instruments: Map<SymbolId, Instrument>; hint: string; onMenu: (e: MouseEvent) => void; /** 正在改名字 */ naming: boolean; onName: (v: string | null) => void; onNaming: () => void; onDown: (e: PointerEvent) => void; onGo: () => void; onClose: () => void; onKey: (key: string) => boolean }) {
  const { grid } = tab, { symbol } = grid.panes[grid.active]!, i = instruments.get(symbol), code = i?.code ?? codeOf(symbol), q = useQuote(symbol), last = q?.last, diff = i && dayMove(i, q), way = tone(diff ?? 0), n = chartsOf(grid);
  const side = tab.name ? code : n > 1 ? `${n} 张图` : '', codes = [...new Set(grid.panes.slice(0, n).map(p => instruments.get(p.symbol)?.code ?? codeOf(p.symbol)))].join('、');
  return <div className={`tab ${on ? 'on' : ''} ${way}`} style={{ flexBasis: wide(tab) }} onContextMenu={onMenu} onDoubleClick={e => { if (!(e.target as HTMLElement).closest('.tabx')) onNaming(); }} onPointerDown={naming ? undefined : onDown} onAuxClick={e => { if (e.button === 1 && !alone) { e.preventDefault(); onClose(); } }} onMouseDown={e => { if (e.button === 1) e.preventDefault(); }}>
    {naming ? <input className="tabname" autoFocus maxLength={20} defaultValue={tab.name ?? ''} aria-label="标签页的名字" placeholder={code} onFocus={e => e.target.select()} onBlur={e => onName(e.target.value)} onKeyDown={e => { e.stopPropagation(); if (e.nativeEvent.isComposing) return; if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') onName(null); }} /> : <button className="tabgo" role="tab" aria-selected={on} tabIndex={on ? 0 : -1} title={[tab.name, codes, hint].filter(Boolean).join('\n')} onClick={e => { onGo(); if (e.detail) e.currentTarget.blur(); }} onKeyDown={e => { if (e.key === 'Delete' && !alone) { e.preventDefault(); e.stopPropagation(); onClose(); } else if (onKey(e.key)) { e.preventDefault(); e.stopPropagation(); } }}>
      <Badge code={code} id={symbol} /><b>{tab.name ?? code}</b>{i && last !== undefined && <span className="tabp now">{fixed(last, i.pricePrecision)}</span>}{i && diff !== undefined && <span className={`tabp ${way}`}>{percentOf(i, diff, q!.prev)}</span>}{side && <small>{side}</small>}
    </button>}
    {!alone && <button className="tabx" tabIndex={-1} aria-label={`关闭标签页 ${tab.name ?? code}`} title="关闭标签页" onClick={onClose}><Icon name="close" /></button>}
  </div>;
}
