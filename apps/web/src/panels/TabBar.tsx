import { useEffect, useRef, type PointerEvent } from 'react';
import type { Instrument, SymbolId, Template } from '@om/shared';
import { useQuote } from '../lib/feed.ts';
import { withKey, useKeys } from '../lib/keys.ts';
import { codeOf, dayMove, fixed, percentOf, tone } from '../lib/labels.ts';
import type { Grid } from '../lib/panes.ts';
import { chartsOf, MAX_TABS } from '../lib/tabs.ts';
import { Badge, Icon } from '../ui/Icon.tsx';
import { Menu } from '../ui/Menu.tsx';

export interface TabView { id: string; grid: Grid; /** 存好的布局的名字 */ name: string | undefined }
/** 对标签页能做的事 */
export interface TabTools { list: readonly TabView[]; at: string; go: (id: string) => void; add: () => void; copy: () => void; close: (id: string) => void; move: (id: string, to: number) => void }
interface Props { tabs: readonly TabView[]; at: string; instruments: Map<SymbolId, Instrument>; onGo: (id: string) => void; onClose: (id: string) => void; onMove: (id: string, to: number) => void; onNew: () => void; onCopy: () => void; /** 还没在别的标签页里打开的布局 */ layouts: readonly Template[]; about: (t: Template) => string; onLayout: (t: Template) => void; onAll: () => void }

/** 放得下时每个多宽。宽度固定，价格跳动时不会跟着晃 */
const wide = (t: TabView) => t.name || chartsOf(t.grid) > 1 ? 280 : 210;
/** 最上面的一排标签页，每个是一整套图 */
export function TabBar({ tabs, at, instruments, onGo, onClose, onMove, onNew, onCopy, layouts, about, onLayout, onAll }: Props) {
  useKeys(); const row = useRef<HTMLDivElement>(null), full = tabs.length >= MAX_TABS;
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
      {tabs.map((t, i) => <OneTab key={t.id} tab={t} on={t.id === at} alone={tabs.length < 2} instruments={instruments} hint={i < 9 ? `Alt + ${i + 1}` : ''} onDown={grab(t.id)} onGo={() => onGo(t.id)} onClose={() => onClose(t.id)}
        onKey={k => { const to = k === 'ArrowLeft' ? i - 1 : k === 'ArrowRight' ? i + 1 : k === 'Home' ? 0 : k === 'End' ? tabs.length - 1 : i, next = tabs[to]; if (!next || to === i) return false; onGo(next.id); requestAnimationFrame(() => row.current?.querySelector<HTMLElement>('[aria-selected=true]')?.focus()); return true; }} />)}
    </div>
    <Menu label="新开标签页" width={272} className="ic" trigger={<Icon name="plus" />}>{close => { const act = (f: () => void) => () => { close(); f(); }; return <>
      <div className="item"><button disabled={full} title={full ? `最多开 ${MAX_TABS} 个标签页` : withKey('新开一张图', 'newTab')} onClick={act(onNew)}><Icon name="plus" />新开一张图</button></div>
      <div className="item"><button disabled={full} onClick={act(onCopy)}><Icon name="copy" />复制现在这个标签页</button></div>
      {layouts.length > 0 && <><hr /><h4>打开布局</h4>{layouts.slice(0, 8).map(t => <div key={t.id} className="item two"><button disabled={full} onClick={act(() => onLayout(t))}><span>{t.name}<small>{about(t)}</small></span></button></div>)}
        {layouts.length > 8 && <div className="item"><button disabled={full} onClick={act(onAll)}>全部布局…</button></div>}</>}
      {full && <p className="note">最多开 {MAX_TABS} 个标签页，先关掉几个。</p>}
    </>; }}</Menu>
  </div>;
}

function OneTab({ tab, on, alone, instruments, hint, onDown, onGo, onClose, onKey }: { tab: TabView; on: boolean; alone: boolean; instruments: Map<SymbolId, Instrument>; hint: string; onDown: (e: PointerEvent) => void; onGo: () => void; onClose: () => void; onKey: (key: string) => boolean }) {
  const { grid } = tab, { symbol } = grid.panes[grid.active]!, i = instruments.get(symbol), code = i?.code ?? codeOf(symbol), q = useQuote(symbol), last = q?.last, diff = i && dayMove(i, q), way = tone(diff ?? 0), n = chartsOf(grid);
  const side = tab.name ?? (n > 1 ? `${n} 张图` : ''), codes = [...new Set(grid.panes.slice(0, n).map(p => instruments.get(p.symbol)?.code ?? codeOf(p.symbol)))].join('、');
  return <div className={`tab ${on ? 'on' : ''} ${way}`} style={{ flexBasis: wide(tab) }} onPointerDown={onDown} onAuxClick={e => { if (e.button === 1 && !alone) { e.preventDefault(); onClose(); } }} onMouseDown={e => { if (e.button === 1) e.preventDefault(); }}>
    <button className="tabgo" role="tab" aria-selected={on} tabIndex={on ? 0 : -1} title={[tab.name, codes, hint].filter(Boolean).join('\n')} onClick={e => { onGo(); if (e.detail) e.currentTarget.blur(); }} onKeyDown={e => { if (e.key === 'Delete' && !alone) { e.preventDefault(); e.stopPropagation(); onClose(); } else if (onKey(e.key)) { e.preventDefault(); e.stopPropagation(); } }}>
      <Badge code={code} id={symbol} /><b>{code}</b>{i && last !== undefined && <span className="tabp now">{fixed(last, i.pricePrecision)}</span>}{i && diff !== undefined && <span className={`tabp ${way}`}>{percentOf(i, diff, q!.prev)}</span>}{side && <small>{side}</small>}
    </button>
    {!alone && <button className="tabx" tabIndex={-1} aria-label={`关闭标签页 ${tab.name ?? code}`} title="关闭标签页" onClick={onClose}><Icon name="close" /></button>}
  </div>;
}
