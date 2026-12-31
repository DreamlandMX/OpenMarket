import { useKeys, withKey } from '../lib/keys.ts';
import { CHART_TYPES, TYPE_NOTES, type ChartType } from '../chart/styles.ts';
import { intervalLabel, shortInterval } from '../lib/labels.ts';
import { LAYOUTS, type Grid, type Layout, type Sync } from '../lib/panes.ts';
import type { View } from '../lib/view.ts';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { baseOf, INTERVALS, intervalOf, MAX_SPAN, sortIntervals, type Instrument, type Interval, type Unit } from '@om/shared';
import { Icon, Star } from '../ui/Icon.tsx';
import { Menu } from '../ui/Menu.tsx';
import type { DrawingLayer } from '../chart/drawings.ts';
import type { TabTools } from './TabBar.tsx';
import { LayoutMenu } from './LayoutMenu.tsx';

export type Shot = 'copy' | 'save' | 'pen';
const GROUPS: [string, RegExp][] = [['分钟', /m$/], ['小时', /h$/], ['日、周、月', /[dwM]$/]];
const toggle = <T,>(all: readonly T[], on: T[], v: T) => all.filter(x => x === v ? !on.includes(x) : on.includes(x));

/** 放不下时一级一级收紧，样式在 style.css 的 data-tight。按实际宽度量，语言、字号和布局名字多长都管得到。每次最多量五遍 */
function useFit() {
  const top = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = top.current!, fit = () => { for (let n = 0; n <= 4; n++) { el.dataset.tight = String(n); if (el.scrollWidth <= el.clientWidth) return; } };
    // 只看宽度和里面的字，不看属性，所以自己改 data-tight 不会再叫醒自己
    const size = new ResizeObserver(fit), words = new MutationObserver(fit); fit(); size.observe(el); words.observe(el, { childList: true, characterData: true, subtree: true }); return () => { size.disconnect(); words.disconnect(); };
  }, []);
  return top;
}
export function TopBar({ history, templates, layouts, menu, onSetup, instrument, view, set, onSearch, onIndicators, onCompare, comparing, onAlert, pine, onPine, replaying, onReplay, grid, onLayout, onSync, onShot, onLink, onShare, onFill }: { /** 手机版用，电脑上在顶上那一排 */ tabs: TabTools; /** 撤销和重做 */ history: ReactNode; templates: ReactNode; /** 保存的布局 */ layouts: ReactNode; /** 左上角的主菜单 */ menu: ReactNode; onSetup: () => void; instrument: Instrument | undefined; view: View; set: (v: Partial<View>) => void; onSearch: () => void; onIndicators: () => void; onCompare: () => void; comparing: number; onAlert: () => void; pine: boolean; onPine: () => void; replaying: boolean; onReplay: () => void; grid: Grid; onLayout: (l: Layout) => void; onSync: (v: Partial<Sync>) => void; onShot: (how: Shot, all: boolean) => void; onLink: () => void; /** 复制别人也能打开的链接 */ onShare?: () => void; onFill?: () => void }) {
  useKeys();
  /** 菜单开着时先不动顶栏，不然点一下星标，按钮就从鼠标下面跑开 */
  const [held, hold] = useState<{ iv: Interval[]; types: ChartType[] } | null>(null), stay = { onOpen: () => hold({ iv: view.favorites, types: view.favoriteTypes }), onClose: () => hold(null) };
  const [every, setEvery] = useState(false), many = LAYOUTS[grid.layout].count > 1;
  const types = Object.keys(CHART_TYPES) as ChartType[];
  const all = sortIntervals([...INTERVALS, ...view.custom, view.interval]), shown = all.filter(i => (held?.iv ?? view.favorites).includes(i) || i === view.interval);
  const shownTypes = types.filter(t => (held?.types ?? view.favoriteTypes).includes(t) || t === view.type);
  return <header className="top" ref={useFit()}>
    {menu}
    <button className="search" onClick={onSearch} title="直接输入字母也能搜索"><Icon name="search" />{instrument?.code ?? '搜索品种'}</button>
    <button className={`b ${comparing ? 'on add' : 'ic'}`} disabled={!instrument} onClick={onCompare} aria-label="对比" title="对比：在图上叠加别的品种，比涨跌幅"><Icon name="pluscircle" />{comparing > 0 && comparing}</button>
    <span className="sep" />
    {shown.map((i: Interval) => <button key={i} className={`b iv ${i === view.interval ? 'on' : ''}`} aria-pressed={i === view.interval} aria-label={intervalLabel(i)} title={intervalLabel(i)} onClick={() => set({ interval: i })}>{shortInterval(i)}</button>)}
    <Menu label="选择周期" {...stay} width={272} className="caret" trigger={<Icon name="down" />}>{close => <>
      <h3>周期</h3>
      {GROUPS.map(([name, re]) => <section key={name}><h4>{name}</h4><div className="grid4">{all.filter(i => re.test(i)).map(i => <div key={i} className={`cell ${i === view.interval ? 'on' : ''}`}>
        <button onClick={() => { set({ interval: i }); close(); }}>{intervalLabel(i)}</button>
        {view.custom.includes(i) && <button className="del" aria-label={`删除${intervalLabel(i)}`} title="删除这个周期" onClick={() => set({ custom: view.custom.filter(x => x !== i), favorites: view.favorites.filter(x => x !== i) })}><Icon name="close" /></button>}
        <Star on={view.favorites.includes(i)} label={intervalLabel(i)} onClick={() => set({ favorites: toggle(all, view.favorites, i) })} />
      </div>)}</div></section>)}
      <AddInterval have={all} onAdd={i => { set({ interval: i, custom: all.includes(i) ? view.custom : sortIntervals([...view.custom, i]), favorites: sortIntervals([...view.favorites, i]) }); close(); }} />
      <p className="note">点星标，把常用周期放到顶栏。</p><p className="note">更快的办法：直接在图上打数字。打 15 再按回车是 15 分，4h 是 4 小时，1d 是日线。</p>
    </>}</Menu>
    <span className="sep" />
    {shownTypes.map(t => <button key={t} className={`b ic ${t === view.type ? 'on' : ''}`} aria-pressed={t === view.type} aria-label={CHART_TYPES[t]} title={TYPE_NOTES[t] ? `${CHART_TYPES[t]}：${TYPE_NOTES[t]}` : CHART_TYPES[t]} onClick={() => set({ type: t })}><Icon name={t} /></button>)}
    <Menu label="选择图形" {...stay} width={300} className="caret" trigger={<Icon name="down" />}>{close => types.map(t => <div key={t} className={`item ${t === view.type ? 'on' : ''}`}>
      <button onClick={() => { set({ type: t }); close(); }}><Icon name={t} />{CHART_TYPES[t]}{TYPE_NOTES[t] && <small className="kindnote">{TYPE_NOTES[t]}</small>}</button>
      <Star on={view.favoriteTypes.includes(t)} label={CHART_TYPES[t]} onClick={() => set({ favoriteTypes: toggle(types, view.favoriteTypes, t) })} />
    </div>)}</Menu>
    <span className="sep" />
    <button className="b text indbtn" onClick={onIndicators} title={withKey('指标', 'indicators')}><Icon name="indicator" />指标</button>
    {templates}
    <button className={`b text ${pine ? 'on' : ''}`} aria-pressed={pine} onClick={onPine} title={pine ? '收起脚本编辑器' : '打开脚本编辑器'}><Icon name="code" />Pine 脚本</button>
    <button className="b text" disabled={!instrument} onClick={onAlert} title="给当前品种建一条提醒"><Icon name="bell" />提醒</button>
    <button className={`b text ${replaying ? 'on' : ''}`} aria-pressed={replaying} disabled={!instrument} onMouseDown={e => e.preventDefault()} onClick={onReplay} title={replaying ? '退出回放' : '从过去某一根 K 线开始，一根一根重放'}><Icon name="replay" />回放</button>
    <span className="sep" />{history}
    <span className="grow" />
    {layouts}<LayoutMenu grid={grid} onLayout={onLayout} onSync={onSync} onFill={onFill} />
    <Menu label="截图" width={216} className="ic" trigger={<Icon name="camera" />}>{close => <>
      {many && <><h4>截哪些图</h4><Choice value={every ? 'all' : 'one'} options={[['one', '选中的这张'], ['all', '全部']]} onPick={v => setEvery(v === 'all')} /></>}
      {([['copy', '复制图片'], ['save', '保存图片'], ['pen', '涂改后再保存']] as const).map(([how, name]) => <div key={how} className="item"><button disabled={!instrument} onClick={() => { close(); onShot(how, many && every); }}><Icon name={how} />{name}</button></div>)}
      <hr />{onShare && <div className="item"><button disabled={!instrument} title="打开的是介绍网站上的手机版，品种、周期、图形和指标都在里面。画线和脚本不在" onClick={() => { close(); onShare(); }}><Icon name="link" />复制链接（发给别人）</button></div>}<div className="item"><button disabled={!instrument} title="打开链接就是现在这几张图。服务只在本机运行，所以链接只能在这台电脑上打开" onClick={() => { close(); onLink(); }}><Icon name="link" />复制链接（本机用）</button></div>
    </>}</Menu>
    <button className="b ic" aria-label="设置" title="设置" onClick={onSetup}><Icon name="settings" /></button>
  </header>;
}
/** 除不尽一天 */
const short = (i: Interval) => /[mh]$/.test(i) && 1440 % (parseInt(i) * (i.endsWith('h') ? 60 : 1)) !== 0;
const UNITS = { m: '分钟', h: '小时', d: '天', w: '周', M: '个月' } as const;
function AddInterval({ have, onAdd }: { have: Interval[]; onAdd: (i: Interval) => void }) {
  const [text, setText] = useState(''), [unit, setUnit] = useState<Unit>('m'), made = intervalOf(text.trim() === '' ? NaN : Number(text), unit), bad = text !== '' && !made;
  return <section><h4>自己加一个</h4><form className="addiv" onSubmit={e => { e.preventDefault(); if (made) { onAdd(made); setText(''); } }}>
    <input inputMode="numeric" aria-label="数字" placeholder="例如 45" value={text} aria-invalid={bad} onChange={e => setText(e.target.value)} />
    <select aria-label="单位" value={unit} onChange={e => setUnit(e.target.value as Unit)}>{(Object.keys(UNITS) as Unit[]).map(u => <option key={u} value={u}>{UNITS[u]}</option>)}</select>
    <button className="primary" disabled={!made}>{made && have.includes(made) ? '打开' : '添加'}</button>
  </form>
    {bad && <p className="note bad" role="alert">请填 1 到 {MAX_SPAN[unit]} 的整数</p>}
    {made && !have.includes(made) && (baseOf(made) === '1m' || short(made)) && <p className="note">{short(made) ? '每天 UTC 0 点重新起算，当天最后一根会短一些。' : ''}{baseOf(made) === '1m' ? 'Hyperliquid 只能往前看三天多，另外两家长得多。' : ''}</p>}
  </section>;
}
function Choice<T extends string>({ value, options, onPick }: { value: T; options: [T, string][]; onPick: (v: T) => void }) {
  return <div className="choice">{options.map(([v, t]) => <button key={v} className={v === value ? 'on' : ''} aria-pressed={v === value} onClick={() => onPick(v)}>{t}</button>)}</div>;
}
