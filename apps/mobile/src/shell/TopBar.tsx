import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ComponentProps, type ReactElement } from 'react';
import { cover } from '../paint.ts';
import { fadeIn } from '../feel.ts';
import { wanted } from '../push.ts';
import { chartMenu } from '../touch.ts';
import { isExternalRow, isInterval, isListName, sortIntervals, type Instrument, type SymbolId, type Template, type WatchList } from '@om/shared';
import { SCALES, type Scale } from '../../../web/src/chart/axis.ts';
import { RANGES } from '../../../web/src/chart/range.ts';
import { CHART_TYPES, type ChartType } from '../../../web/src/chart/styles.ts';
import { getWatchlists } from '../../../web/src/lib/api.ts';
import { codeOf, intervalLabel, shortInterval } from '../../../web/src/lib/labels.ts';
import { LAYOUTS, type Layout } from '../../../web/src/lib/panes.ts';
import type { Timeline } from '../../../web/src/lib/timeline.ts';
import { feed } from '../../../web/src/lib/feed.ts';
import { LayoutIcon, SYNCS } from '../../../web/src/panels/LayoutMenu.tsx';
import type { LayoutsMenu } from '../../../web/src/panels/LayoutsMenu.tsx';
import type { TemplateMenu } from '../../../web/src/panels/TemplateMenu.tsx';
import { TemplateMenu as Templates } from '../../../web/src/panels/TemplateMenu.tsx';
import { TopBar as Desktop } from '../../../web/src/panels/TopBar.tsx';
import { Badge, Icon } from '../../../web/src/ui/Icon.tsx';
import { useBox } from '../box.ts';
import { More } from './More.tsx';
import { desk, go, layer, leave, more, pageOf, run, shut, then, wide, type Page } from './state.ts';
import { Choice, Line, Sheet, Switch, Tile } from './ui.tsx';
import { allNames } from './names.ts';
import { APK, SITE } from '../apk.ts';
import { makeLink } from './link.ts';
import { canShare, giveLink, nextShare } from './picture.ts';
import { groupName, Groups } from './Groups.tsx';
import { openPaper, Stake } from './Paper.tsx';
import { Times } from './Times.tsx';
import { Wheel } from './Wheel.tsx';
export * from '../../../web/src/panels/TopBar.tsx';

type Props = ComponentProps<typeof Desktop>;
const TABS = [['list', '自选', 'list'], ['chart', '图表', 'candle_solid'], ['alerts', '提醒', 'bell'], ['more', '更多', 'dots']] as const;
const TITLES: Partial<Record<Page, string>> = { details: '品种详情', objects: '图上内容', book: '盘口和成交', dues: '财经日历' };

/** 手机的外壳：图表页底下的两个胶囊、各页的标签，和从底下升起来的几层 */
export function TopBar(p: Props) {
  desk.top = p; const { view } = p, page = pageOf(view, useBox(more)), open = useBox(layer); document.documentElement.dataset.page = page;
  const both = useBox(wide); useLayoutEffect(() => cover(page !== 'chart' && !both), [page, both]); useEffect(() => { if (both && page === 'chart') go('chart'); }, [both, page]);
  const first = useRef(true); useEffect(() => { if (first.current) { first.current = false; return; } fadeIn(); }, [view.symbol, view.interval, view.type, p.tabs.at]);
  // 点了通知进来的，换到那张图
  const to = useBox(wanted); useEffect(() => { if (!to) return; void allNames().then(l => { if (!l.has(to.symbol)) return; go('chart'); desk.top!.set({ symbol: to.symbol, ...(isInterval(to.interval) && { interval: to.interval }) }); }, () => {}).finally(() => { /* 等的时候又点了另一条，那条还要用 */ if (wanted.get() === to) wanted.set(null); }); }, [to]);
  return <>
    {both && <Capsules {...p} />}{page === 'chart' && !both ? <><button type="button" className="ph-round ph-leave" aria-label="收起图表" onClick={leave}><Icon name="down" /></button><Capsules {...p} /></> : TITLES[page] && <button type="button" className="ph-round ph-shut" aria-label={`关闭${TITLES[page]}`} onClick={shut}><Icon name="close" /></button>}
      {(both || page !== 'chart' && !TITLES[page]) && <nav className="ph-nav" aria-label="页面">{TABS.filter(([id]) => !both || id !== 'chart').map(([id, name, icon]) => <button key={id} type="button" aria-current={page === id ? 'page' : undefined} onClick={() => go(id)}><Icon name={icon} /><span>{name}</span></button>)}</nav>}
    {(both || page === 'chart') && !p.replaying && <Stake symbol={p.instrument?.id ?? view.symbol} code={p.instrument?.code} />}{page === 'more' && <More {...p} />}
    {open === 'hub' && <Hub {...p} />}{open === 'intervals' && <Times {...p} />}{open === 'types' && <Types {...p} />}{open === 'layout' && <Plans {...p} />}{open === 'saved' && <Saved {...p} />}{open === 'axis' && <Axis {...p} />}{open === 'shot' && <Shots {...p} />}{open === 'groups' && <Groups tabs={p.tabs} />}
  </>;
}

/** 底部左边胶囊里要滑动的品种，跟着打开的那张自选表 */
function useRows(list: string, current: SymbolId) {
  const [lists, setLists] = useState<WatchList[]>([]), [all, setAll] = useState<ReadonlyMap<SymbolId, Instrument>>(new Map());
  const load = () => { void getWatchlists().then(setLists, () => {}); void allNames().then(setAll, () => {}); };
  useEffect(() => { load(); return feed.changed.on(load); }, [list]);
  const rows = (lists.find(l => l.id === list) ?? lists[0])?.items.filter(x => !x.startsWith('#') && !isExternalRow(x)) ?? []; /* 正在看的不在自选里时排在最前面，换走以后也留着，方便滑回来 */
  const guest = useRef<SymbolId>(undefined); if (lists.length && !rows.includes(current)) guest.current = current; const first = rows.includes(current) ? guest.current : current; return { rows: first && !rows.includes(first) ? [first, ...rows] : rows, all, load };
}
function Capsules({ instrument, view, set, onSearch, onIndicators, history }: Props) {
  const id = instrument?.id ?? view.symbol, { rows, all, load } = useRows(view.list, id), { line, onUndo, onRedo } = (history as ReactElement<{ line: Timeline; onUndo: () => void; onRedo: () => void }>).props, step = useSyncExternalStore(line.subscribe, line.state);
  const name = (x: SymbolId) => x === id ? instrument?.code ?? codeOf(x) : all.get(x)?.code ?? codeOf(x), intervals = sortIntervals([...new Set([...view.favorites, ...view.custom, view.interval])]);
  // 收藏栏关掉时说一句怎么再打开
  const [tip, setTip] = useState(false), shown = useRef(view.showTools); useEffect(() => { const hid = shown.current && !view.showTools; shown.current = view.showTools; setTip(hid); if (!hid) return; const t = setTimeout(() => setTip(false), 3500); return () => clearTimeout(t); }, [view.showTools]);
  return <>{tip && <div className="ph-say" role="status">收藏栏已隐藏，点下面的星标再显示</div>}<div className="ph-bar"><div className="ph-cap ph-what">
    <Wheel label={`品种 ${name(id)}，上下滑动换品种`} className="ph-sym" wide all={rows} value={id} disabled={!instrument} set={symbol => set({ symbol })} show={x => <><Badge code={name(x)} id={x} /><b>{name(x)}</b><small>{all.get(x)?.name}</small></>} head={close => <button type="button" className="ph-more" onClick={() => { close(); onSearch(); }}><Icon name="search" />搜索全部品种</button>} onTouch={load}><span className="ph-hit"><Badge code={name(id)} id={id} /><b className={name(id).length > 6 ? 'ph-long' : ''}>{name(id)}</b></span></Wheel>
    <Wheel label={`周期 ${intervalLabel(view.interval)}，上下滑动换周期，点一下看全部`} className="ph-iv" all={intervals} value={view.interval} set={interval => set({ interval })} show={x => <b>{shortInterval(x)}</b>} onTap={() => layer.set('intervals')}>{shortInterval(view.interval)}</Wheel></div>
    <div className="ph-cap ph-acts">{step.undo && <button type="button" aria-label="撤销" onClick={onUndo}><Icon name="undo" /></button>}{step.redo && <button type="button" aria-label="重做" onClick={onRedo}><Icon name="redo" /></button>}<button type="button" aria-label="画线" onClick={() => layer.set('draw')}><Icon name="pen" /></button><button type="button" aria-label={view.showTools ? '隐藏收藏栏' : '显示收藏栏'} aria-pressed={view.showTools} onClick={() => set({ showTools: !view.showTools })}><Icon name="star" /></button><button type="button" aria-label="指标" onClick={onIndicators}><Icon name="indicator" /></button><button type="button" aria-label="分析中心" onClick={() => layer.set('hub')}><Icon name="dots" /></button></div></div></>;
}

function Hub(p: Props) {
  const { view, grid } = p, saved = (p.layouts as ReactElement<ComponentProps<typeof LayoutsMenu>>).props, tpl = (p.templates as ReactElement<ComponentProps<typeof TemplateMenu>>).props, { more } = tpl, close = () => layer.set(null), foot = desk.foot;
  const now = p.tabs.list.find(t => t.id === p.tabs.at) ?? p.tabs.list[0]!;
  return <Sheet title="分析中心" onClose={close} tall left={<button type="button" className="ph-round" aria-label="搜功能" onClick={() => run('find')}><Icon name="search" /></button>}><div className="ph-scroll">
    <div className="ph-grid3"><Tile icon="indicator" name="指标" onClick={then(p.onIndicators)} /><Templates {...tpl} className={`ph-tile ${tpl.linked ? 'on' : ''}`} trigger={<><Icon name="style" /><span>指标布局</span></>} onUse={t => { close(); tpl.onUse(t); }} more={typeof more === 'function' ? shutMenu => more(() => { shutMenu(); close(); }) : more} /><Tile icon="bell" name="新建提醒" onClick={then(p.onAlert)} /><Tile icon="replay" name={p.replaying ? '退出回放' : 'K 线回放'} on={p.replaying} onClick={then(p.onReplay)} />
      <Tile icon="compare" name="对比" on={p.comparing > 0} onClick={then(p.onCompare)} /><Tile icon={view.type} name={CHART_TYPES[view.type]} onClick={() => layer.set('types')} /></div>
    {foot && <div className="ph-card ph-gap"><Line icon="trade" name="模拟交易" note="用虚拟的钱，按真实行情买卖" onClick={then(openPaper)} /><Line icon="memo" name="交易日记" note="写计划和复盘，看哪天赚、哪天亏" onClick={() => run('journal')} />{foot.testing !== undefined && <Line icon="chart" name="策略回测" note="看策略赚了多少、每一笔成交" onClick={then(foot.onTest)} />}{foot.docking !== undefined && <Line icon="table" name="脚本表格" note="脚本自己画的表格" onClick={then(foot.onDock!)} />}</div>}
    <h3>看哪一段</h3><div className="ph-chips">{RANGES.map(r => <button key={r.label} type="button" onClick={then(() => foot?.onRange(r.interval, r.from(Date.now())))}>{r.label}</button>)}<button type="button" onClick={then(() => foot?.onGoTo())}>跳到日期</button></div>
    <h3>这个品种</h3><div className="ph-card"><Line icon="details" name="品种详情和评级" onClick={() => go('details')} /><Line icon="book" name="盘口和成交" onClick={() => go('book')} /><Line icon="table" name="数据表格" onClick={then(() => foot?.onTable())} /></div>
    <h3>图和布局</h3><div className="ph-card"><Line icon="group" name="标签页" note={`${groupName(now)}，一共 ${p.tabs.list.length} 个`} onClick={() => layer.set('groups')} /><Line icon="full" name="一屏几张图" note={LAYOUTS[grid.layout].name} onClick={() => layer.set('layout')} /><Line icon="manage" name="存好的布局" note={saved.current?.name ?? '新建、保存和打开'} onClick={() => layer.set('saved')} /><Line icon="layers" name="图上内容" note="指标、画线和提醒，在这里改和删" onClick={() => go('objects')} /></div>
    <h3>更多</h3><div className="ph-grid3 ph-thin"><Tile icon="camera" name="截图和分享" onClick={() => layer.set('shot')} /><Tile icon="code" name="写指标" on={p.pine} onClick={then(p.onPine)} /><Tile icon="settings" name="图表设置" onClick={then(p.onSetup)} />
      <Tile icon={`scale_${view.scale === 'index' ? 'index' : view.scale}` as 'scale_log'} name="价格轴" onClick={() => layer.set('axis')} /><Tile icon="reset" name="恢复缩放" onClick={() => run('reset')} /><Tile icon="more" name="图表菜单" onClick={then(() => setTimeout(chartMenu))} /></div>
    <div className="ph-card ph-gap"><Line icon="calendar" name="市场工具" note="今日概览、筛选器、财经日历、国债收益率、期权链" onClick={() => go('more')} /></div>
  </div></Sheet>;
}
const back = <button type="button" className="ph-round" aria-label="返回" onClick={() => layer.set('hub')}><Icon name="left" /></button>, close = () => layer.set(null);
function Types({ view, set }: Props) {
  const all = Object.keys(CHART_TYPES) as ChartType[], liked = all.filter(t => view.favoriteTypes.includes(t)), rest = all.filter(t => !liked.includes(t));
  const grid = (list: ChartType[]) => <div className="ph-grid3">{list.map(t => { const on = liked.includes(t); return <div key={t} className="ph-tool"><Tile icon={t} name={CHART_TYPES[t]} on={t === view.type} onClick={then(() => set({ type: t }))} /><button type="button" className={`ph-star ${on ? 'on' : ''}`} aria-pressed={on} aria-label={`${on ? '取消收藏' : '收藏'}${CHART_TYPES[t]}`} onClick={() => set({ favoriteTypes: all.filter(x => x === t ? !on : view.favoriteTypes.includes(x)) })}><Icon name="star" /></button></div>; })}</div>;
  return <Sheet title="图形" onClose={close} left={back} tall><div className="ph-scroll">{liked.length > 0 && <><h3>收藏</h3>{grid(liked)}<h3>其他</h3></>}{grid(rest)}</div></Sheet>;
}
function Plans({ grid, onLayout, onSync }: Props) {
  const all = Object.keys(LAYOUTS) as Layout[], few = all.filter(l => LAYOUTS[l].count <= 4), many = all.filter(l => LAYOUTS[l].count > 4), [every, setEvery] = useState(LAYOUTS[grid.layout].count > 4), tiles = (list: Layout[]) => <div className="ph-grid4">{list.map(l => <Tile key={l} name={LAYOUTS[l].name} on={l === grid.layout} onClick={then(() => onLayout(l))}><LayoutIcon layout={l} /></Tile>)}</div>;
  return <Sheet title="一屏几张图" onClose={close} left={back} tall><div className="ph-scroll">{tiles(few)}{every ? <><h3>五张以上，适合平板</h3>{tiles(many)}</> : <div className="ph-card ph-gap"><Line name="更多排法" note="五张到十六张，手机上会很小" onClick={() => setEvery(true)} /></div>}
    {LAYOUTS[grid.layout].count > 1 && <div className="ph-card ph-gap"><Line icon="full" name="放大选中的这张图" note="再点一次回到几张图" onClick={() => run('solo')} /></div>}
    <h3>几张图一起变</h3><div className="ph-card">{SYNCS.map(([k, name]) => <Switch key={k} name={name} on={grid.sync[k]} set={() => onSync({ [k]: !grid.sync[k] })} />)}</div></div></Sheet>;
}
function Saved({ layouts }: Props) {
  const m = (layouts as ReactElement<ComponentProps<typeof LayoutsMenu>>).props;
  return <Sheet title="存好的布局" onClose={close} left={back}><div className="ph-scroll"><div className="ph-card"><Line icon="plus" name="新建布局" off={m.off} onClick={then(() => m.onAsk('fresh'))} />{m.current && <Line icon="save" name={`保存“${m.current.name}”`} off={m.off} onClick={then(m.onSave)} />}<Line icon="copy" name={m.current ? '复制一份' : '保存现在的布局'} off={m.off} onClick={then(() => m.onAsk(m.current ? 'copy' : 'save'))} />{m.current && <Line icon="edit" name="重命名" off={m.off} onClick={then(() => m.onAsk('name'))} />}<Switch name="自动保存" note="打开着的布局有改动时自己存" on={m.auto} set={() => m.onAuto(!m.auto)} /></div>
    {m.all.length > 0 ? <><h3>存好的布局</h3><div className="ph-card">{m.all.slice(0, 8).map(t => <Kept key={t.id} t={t} m={m} />)}{m.all.length > 8 && <Line name="全部布局" note={`${m.all.length} 套`} onClick={then(() => m.onAsk('open'))} />}</div></> : <p className="ph-note">布局会记下几张图的排法、品种、周期、指标和脚本。画线跟着品种走，不用存。</p>}</div></Sheet>;
}
/** 一套存好的布局。点名字打开，点右边三个点再选别的 */
function Kept({ t, m }: { t: Template; m: ComponentProps<typeof LayoutsMenu> }) {
  const [doing, setDoing] = useState<'' | 'more' | 'name' | 'drop'>(''), on = t.id === m.current?.id, wrong = (v: string) => !isListName(v) ? '名字最多 20 个字' : m.all.some(x => x.id !== t.id && x.name === v) ? '已经有同名的布局' : '';
  if (doing === 'name') return <div className="ph-kept"><input className="ph-name" autoFocus enterKeyHint="done" maxLength={20} aria-label={`给 ${t.name} 改名`} defaultValue={t.name} onFocus={e => e.target.select()} onInput={e => e.currentTarget.setCustomValidity('')} onKeyDown={e => { if (e.nativeEvent.isComposing) return; if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setDoing(''); } if (e.key === 'Enter') { e.preventDefault(); const bad = wrong(e.currentTarget.value.trim()); e.currentTarget.setCustomValidity(bad); if (e.currentTarget.reportValidity()) e.currentTarget.blur(); } }} onBlur={e => { const v = e.target.value.trim(); setDoing(''); if (v !== t.name && !wrong(v)) m.onRename(t, v); }} /></div>;
  return <><div className="ph-kept"><button type="button" className="ph-line" disabled={m.off} aria-current={on || undefined} onClick={then(() => m.onOpen(t))}><span>{t.name}<small>{m.about(t)}</small></span>{on && <Icon name="check" />}</button><button type="button" className="ph-round" disabled={m.off} aria-expanded={doing !== ''} aria-label={`${t.name}：更多`} onClick={() => setDoing(doing ? '' : 'more')}><Icon name="dots" /></button></div>
    {doing && <div className="ph-does">{!on && <button type="button" onClick={then(() => m.onMarks(t))}><Icon name="indicator" />只用指标</button>}<button type="button" onClick={() => setDoing('name')}><Icon name="edit" />改名</button><button type="button" className={doing === 'drop' ? 'on' : ''} onClick={doing === 'drop' ? then(() => m.onDrop(t)) : () => setDoing('drop')}><Icon name="trash" />{doing === 'drop' ? '确定删除' : '删除'}</button></div>}</>;
}
function Axis({ view, set }: Props) {
  return <Sheet title="价格轴" onClose={close} left={back}><div className="ph-scroll"><div className="ph-grid2">{(Object.keys(SCALES) as Scale[]).map(s => <Tile key={s} icon={`scale_${s}`} name={SCALES[s]} on={s === view.scale} onClick={() => run(`scale:${s}`)} />)}</div><div className="ph-card ph-gap"><Switch name="上下翻转" on={view.flip} set={() => set({ flip: !view.flip })} /><Switch name="价格轴放在左边" on={view.look.axisLeft} set={() => set({ look: { ...view.look, axisLeft: !view.look.axisLeft } })} /></div></div></Sheet>;
}
function Shots({ onShot, onLink, grid }: Props) {
  const url = () => makeLink(grid, APK ? SITE : `${location.origin}${location.pathname}`);
  const many = LAYOUTS[grid.layout].count > 1, [every, setEvery] = useState<'one' | 'all'>('one'), all = many && every === 'all';
  return <Sheet title="截图和分享" onClose={close} left={back}><div className="ph-scroll"><div className="ph-card">{many && <Choice name="截哪些图" value={every} all={[['one', '选中的这张'], ['all', '全部']]} set={setEvery} />}{canShare && <Line icon="exportfile" name="分享图片" note="发到微信或别的软件" onClick={then(() => { nextShare(); onShot('save', all); })} />}<Line icon="save" name={APK ? '存进相册' : '保存图片'} onClick={then(() => onShot('save', all))} /><Line icon="copy" name="复制图片" onClick={then(() => onShot('copy', all))} /><Line icon="pen" name="涂改后再保存" onClick={then(() => onShot('pen', all))} /></div>
    <div className="ph-card ph-gap">{(APK || 'share' in navigator) && <Line icon="exportfile" name="分享链接" note="打开就是现在的品种、周期和指标，不含画线和脚本" onClick={then(() => void giveLink(url()))} />}<Line icon="link" name="复制链接" onClick={then(onLink)} /></div></div></Sheet>;
}
