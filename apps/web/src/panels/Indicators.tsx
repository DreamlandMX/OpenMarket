import { useAside } from '../ui/aside.ts';
import { useEffect, useRef, useState } from 'react';
import { canFeed, feedLines, indicatorOf, INTERVALS, sortIntervals, type Interval, PRICES, lineName, paramOk, MAX_SOURCE, type IndicatorDef, type Param, type Script } from '@om/shared';
import { FramePick } from '../chart/IndicatorMenu.tsx';
import { intervalLabel } from '../lib/labels.ts';
import { Check } from '../ui/Check.tsx';
import type { PineLines } from '../pine/looks.ts';
import { ALL, canEvery, canColor, colorOf, defaults, everyName, isOff, nameOf, refuse, sourcesFor, type From, type FromPine, score, widthOf, withLine, type Added, type LineLook, type IndicatorSettings } from '../chart/indicators.ts';
import type { EngineState } from '../pine/engine.ts';
import { ColorMenu } from '../ui/ColorMenu.tsx';
import { Icon, Star } from '../ui/Icon.tsx';
import { Menu } from '../ui/Menu.tsx';
import { pineProblem } from '../lib/community.ts';
import { titleOf, kitKey, LIBRARY, libraryScore, starKey, type LibraryItem } from '../pine/library.ts';

const TABS = ['全部', '收藏', '趋势', '震荡', '成交量', '波动', '财务和资金', '形态识别', '自动画线', '策略', '我的脚本', '从 TradingView 导入'] as const;

/** 这几类是脚本，不能套在别的指标上 */
const OWN = new Set<string>(['形态识别', '自动画线', '策略', '我的脚本', '从 TradingView 导入']);

interface Props { /** 用自己的脚本筛自选表 */ onScreen: (s: Script) => void; settings: IndicatorSettings; onAdd: (code: string) => void; /** 从图上去掉 */ onTake: (id: string) => void; /** 图现在的周期 */ interval?: Interval; onStar: (code: string) => void; scripts: EngineState; panes: number; /** 加在哪个指标上，只列得出能套的 */ on?: Added | FromPine | undefined; /** 放到图上，返回不能放的原因 */ onScript: (s: Script) => string; onCode: (id: string | null) => void; /** 整个删掉，不只是从图上拿掉 */ onDrop: (id: string) => void; onClose: () => void }
export function IndicatorDialog({ settings: { items, favorites }, onAdd, onTake, interval, onStar, scripts, panes, on, onScript, onCode, onDrop, onScreen, onClose }: Props) {
  const [bad, setBad] = useState(false), dialog = useRef<HTMLDialogElement>(null), listBox = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState(''), [tab, setTab] = useState<typeof TABS[number]>('全部'), [at, setAt] = useState(0), [message, setMessage] = useState(''), /** 正在问要不要删的脚本 */ [asking, setAsking] = useState<string | null>(null);
  useEffect(() => { dialog.current!.showModal(); input.current!.focus(); }, []);
  const tabs = on ? TABS.filter(t => !OWN.has(t) && t !== '成交量' && t !== '财务和资金') : TABS;
  const shown = ALL.filter(d => (!on || canFeed(d.code)) && (tab === '全部' || (tab === '收藏' ? favorites.includes(d.code) : d.group === tab))).map(d => ({ d, s: score(d, q) })).filter(x => x.s >= 0).sort((a, b) => a.s - b.s).map(x => x.d);
  const liked = (key: string) => favorites.includes(key);
  /** 自带的加过以后也存成自己的一份。没改过的和上面那条是同一个，不列两遍 */
  const own = on ? [] : tab === '全部' || tab === '我的脚本' || tab === '收藏' ? scripts.scripts.filter(s => (tab !== '收藏' || liked(`pine:${s.id}`)) && titleOf(s.source).toLowerCase().includes(q.trim().toLowerCase())) : [];
  const kits = on || tab === '我的脚本' ? [] : LIBRARY.filter(i => tab === '全部' ? q.trim() : tab === '收藏' ? liked(kitKey(i)) : i.group === tab).map(i => ({ i, s: libraryScore(i, q) })).filter(x => x.s >= 0).sort((a, b) => a.s - b.s).map(x => x.i), asIs = (s: Script) => kits.some(i => s.source.trim() === i.source.trim()), mine = own.filter(s => !asIs(s)), total = shown.length + kits.length + mine.length;
  const copyOf = (i: LibraryItem) => scripts.scripts.find(s => s.source.trim() === i.source.trim());
  /** 自带的脚本，放到图上时存成自己的一份；以前放过、没改过代码的接着用 */
  const addKit = (i: LibraryItem) => { if (scripts.ready) addScript(copyOf(i) ?? { id: crypto.randomUUID(), source: i.source.trim(), on: false, hidden: false, inputs: {} }); else setMessage('正在读取脚本，请稍等'); };
  const addScript = (s: Script) => setMessage(s.on ? '这个脚本已经在图上' : onScript(s) || `已添加${titleOf(s.source)}`);
  /** 刚从别处粘来的脚本，留着显示算得怎么样 */
  const [came, setCame] = useState<string | null>(null), run = came ? scripts.runs[came] : undefined, arrived = scripts.scripts.find(s => s.id === came);
  const take = (raw: string) => {
    const source = raw.replace(/\r\n?/g, '\n').trim(), no = pineProblem(source, MAX_SOURCE); setTab('从 TradingView 导入'); setQ('');
    if (no) { setCame(null); setMessage(no); return; }
    const s = scripts.scripts.find(x => x.source.trim() === source) ?? { id: crypto.randomUUID(), source, on: false, hidden: false, inputs: {} }, bad = s.on ? '' : onScript(s);
    setCame(bad ? null : s.id); setMessage(bad || (s.on ? '这个脚本已经在图上' : `已添加${titleOf(source)}`));
  };
  const paste = async () => { let text: string; try { text = await navigator.clipboard.readText(); } catch { setMessage('浏览器没让读剪贴板。直接按 Ctrl + V 也可以'); return; } take(text); };
  useEffect(() => { setAt(0); setAsking(null); }, [q, tab]);
  const drop = (s: Script) => { const name = titleOf(s.source); if (liked(`pine:${s.id}`)) onStar(`pine:${s.id}`); onDrop(s.id); setAsking(null); setMessage(`已删除 ${name}`); input.current!.focus(); };
  useEffect(() => { listBox.current?.children[at]?.scrollIntoView({ block: 'nearest' }); }, [at]);
  const add = (d: IndicatorDef) => { const no = refuse(d.code, items, panes); setMessage(no || (/^VWAPB?$/.test(d.code) && interval && /[dwM]$/.test(interval) ? `已添加${d.name}。它每天重新算，在日线和更大的周期上没有意义，请换成分钟或小时` : `已添加${d.name}`)); setBad(!!no); if (!no) onAdd(d.code); };

  return <dialog ref={dialog} className="tall" aria-label="指标" onClose={onClose} onClick={e => { if (e.target === dialog.current) dialog.current!.close(); }}
    onPaste={e => { if (on) return; const text = e.clipboardData.getData('text'); if (tab === '从 TradingView 导入' && e.target !== input.current || !pineProblem(text, Infinity)) { e.preventDefault(); take(text); } }}>
    <div className="dh"><h2>{on ? `在 ${'pine' in on ? on.name : nameOf(on, items)} 上加指标` : '指标'}</h2><span className={message ? bad ? 'bad said' : 'said' : 'mute'} role="status">{message}</span><button className="b ic" aria-label="关闭" onClick={() => dialog.current!.close()}><Icon name="close" /></button></div>
    <div className="sf">
      <input ref={input} value={q} placeholder="名称或代码，例如 均线、MACD、布林" aria-label="搜索指标" onChange={e => { setQ(e.target.value); if (e.target.value.trim()) setTab('全部'); }} onKeyDown={e => {
        const d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
        if (d) { e.preventDefault(); setAt(a => Math.max(0, Math.min(total - 1, a + d))); }
        else if (e.key === 'Enter' && !e.nativeEvent.isComposing) { /* 加完会换成设置窗口，不拦的话这次回车会按到它的关闭 */ e.preventDefault(); if (shown[at]) add(shown[at]); else if (kits[at - shown.length]) addKit(kits[at - shown.length]!); else if (mine[at - shown.length - kits.length]) addScript(mine[at - shown.length - kits.length]!); }
      }} />
    </div>
    <div className="ibody"><nav className="cats" aria-label="指标分类">{tabs.map(t => <button key={t} className={t === tab ? 'on' : ''} aria-pressed={t === tab} onClick={() => { setTab(t); setMessage(''); if (t === '从 TradingView 导入') setQ(''); }}>{t}</button>)}</nav>
    <div className="scroll results" ref={listBox}>
      {shown.map((d, n) => { const count = items.filter(a => a.code === d.code).length; return <div key={d.code} className={`res ${n === at ? 'on' : ''}`} onMouseMove={() => { if (n !== at) setAt(n); }}>
        <Star on={liked(d.code)} label={d.name} hint={['收藏', '取消收藏']} onClick={() => onStar(d.code)} />
        <button className="row r ir" onClick={() => add(d)} title={`添加${d.name}`}><span><b>{d.name}</b><em>{d.code}</em><small>{d.about}</small></span><span className="count">{count ? `图上有 ${count} 个` : ''}</span><Icon name="plus" /></button>{count > 0 && !on && <button className="star show" aria-label={`去掉一个 ${d.name}`} title={count > 1 ? '去掉最后加的那个' : '从图上去掉'} onClick={() => { onTake(items.findLast(a => a.code === d.code)!.id); setMessage(`已去掉 ${d.name}`); }}><Icon name="trash" /></button>}
      </div>; })}
      {kits.map((k, i) => { const n = shown.length + i; return <div key={k.name} className={`res ${n === at ? 'on' : ''}`} onMouseMove={() => { if (n !== at) setAt(n); }}>
        <Star on={liked(kitKey(k))} label={k.name} hint={['收藏', '取消收藏']} onClick={() => onStar(kitKey(k))} />
        <button className="row r ir" onClick={() => addKit(k)} title={`添加${k.name}`}><span><b>{k.name}</b><em>{k.group}</em><small>{k.about}</small></span><span className="count">{copyOf(k)?.on ? '在图上' : ''}</span><Icon name="plus" /></button>
      </div>; })}
      {mine.map((s, i) => { const n = shown.length + kits.length + i, name = titleOf(s.source); return <div key={s.id} className={`res ${n === at ? 'on' : ''}`} onMouseMove={() => { if (n !== at) setAt(n); }}>{asking === s.id ? <div className="askrow" role="group" aria-label={`删除 ${name}`} onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setAsking(null); input.current!.focus(); } }}><span><b>删除“{name}”？</b><small>{s.on ? '会从图上一起拿掉，代码也删掉，不能撤销' : '代码会删掉，不能撤销'}</small></span><button className="b text" autoFocus onClick={() => { setAsking(null); input.current!.focus(); }}>取消</button><button className="b text bad" onClick={() => drop(s)}>确认删除</button></div> : <>
        <Star on={liked(starKey(s))} label={name} hint={['收藏', '取消收藏']} onClick={() => onStar(starKey(s))} />
        <button className="row r ir" onClick={() => addScript(s)} title={`添加${name}`}><span><b>{name}</b><em>Pine</em></span><span className="count">{s.on ? '在图上' : ''}</span><Icon name="plus" /></button>
        <button className="star show" aria-label={`编辑 ${name}`} title="编辑代码" onClick={() => onCode(s.id)}><Icon name="code" /></button>
        <button className="star show" aria-label={`用此脚本筛选：${name}`} title="用此脚本筛选" onClick={() => onScreen(s)}><Icon name="filter" /></button>
        <button className="star show" aria-label={`删除 ${name}`} title="删除脚本" onClick={() => setAsking(s.id)}><Icon name="trash" /></button></>}
      </div>; })}
      {tab === '我的脚本' && <button className="b text write" onClick={() => onCode(null)}><Icon name="plus" />写新脚本</button>}
      {tab === '从 TradingView 导入' && <div className="hub">
        <ol><li><b>去 TradingView 挑一个</b><p>列表上方选 Open-source only，只看公开代码的。</p><a className="b text" href="https://www.tradingview.com/scripts/" target="_blank" rel="noopener noreferrer"><Icon name="indicator" />打开 TradingView 脚本库</a></li>
          <li><b>复制代码</b><p>打开脚本，点 Source code，再点代码右上角的复制按钮。</p></li>
          <li><b>回到这里添加</b><p>也可以直接按 Ctrl + V。</p><button className="primary" disabled={!scripts.ready} onClick={() => void paste()}>粘贴并添加到图上</button></li></ol>
        {arrived && <p className={`came ${run?.error ? 'bad' : ''}`} role="status"><b>{titleOf(arrived.source)}</b>{run?.error ? `没能画出来：${run.error.text}` : scripts.paused ? '已保存。这种图形上不算脚本，换回普通 K 线就会算' : run?.result && !run.busy && !run.done ? '已画到图上' : `正在计算${run?.done ? ` ${Math.floor(run.done * 100)}%` : ''}`}<button className="b text" onClick={() => onCode(arrived.id)}>查看代码</button></p>}
        <p className="note">作者没公开代码的脚本拿不过来。公开的也不是每个都能跑，用到这里还不支持的功能时会写明原因。</p>
      </div>}
      {!total && tab !== '从 TradingView 导入' && <p className="note">{tab === '我的脚本' && !q ? '还没有脚本。可以从左边的“从 TradingView 导入”添加，或者自己写。' : tab === '收藏' && !q ? '还没有收藏。点名称前面的星标就能收藏，指标、策略和脚本都行。' : '没有找到匹配的指标'}</p>}
    </div></div>
  </dialog>;
}

/** 改动立刻显示在图上，所以背景不变暗 */
export function IndicatorEditor({ item, items, lines = [], own, overlay = false, title, interval, custom = [], onRival, frames, onFrames, onChange, onClose }: { item: Added; /** 图上的全部指标，选来源用。对比品种上的没有这一项 */ items?: readonly Added[]; /** 图上的脚本画了哪些线，也能当来源 */ lines?: readonly PineLines[]; /** 没选过颜色时用的颜色，不给就按指标自己的 */ own?: string | undefined; /** 画在 K 线上的对比指标：总是虚线，每条线都能换颜色 */ overlay?: boolean; title?: string; /** 图现在的周期。给了才能换周期算 */ interval?: Interval; custom?: readonly Interval[]; /** 换一个品种来比 */ onRival?: () => void; frames?: string | undefined; /** 画在 K 线上的对比指标没有这一项 */ onFrames?: ((v: string | undefined) => void) | undefined; onChange: (a: Added) => void; onClose: () => void }) {
  /** 双击指标名时，第二下会按到窗口外面，不能当成要关 */ const born = useRef(0), dialog = useRef<HTMLDialogElement>(null), [round, setRound] = useState(0), d = indicatorOf(item.code)!;
  useAside(dialog); useEffect(() => { born.current = Date.now(); }, []);
  return <dialog ref={dialog} className="small" aria-label={`${d.name}设置`} onClose={onClose} onClick={e => { if (e.target === dialog.current && Date.now() - born.current > 500) dialog.current!.close(); }}>
    <div className="dh"><h2>{title ?? d.name}</h2><button className="b ic" aria-label="关闭" onClick={() => dialog.current!.close()}><Icon name="close" /></button></div>
    <div className="form">
      {items && canFeed(item.code) && <SourceField item={item} items={items} lines={lines} onPick={from => { const { from: _, ...rest } = item; onChange(from ? { ...rest, from } : rest); }} />}
      {item.with && onRival && <div className="field"><span>和谁比</span><button type="button" className="b text rival" onClick={onRival}>{item.with.code}<Icon name="search" /></button></div>}
      {interval && items && canEvery(item, items) && <><label className="field"><span>用哪个周期算</span><select aria-label="用哪个周期算" value={item.every ?? ''} onChange={e => { const { every: _, ...rest } = item, every = e.target.value as Interval | ''; onChange(every ? { ...rest, every } : rest); }}><option value="">跟着图（{intervalLabel(interval)}）</option>{sortIntervals([...INTERVALS, ...custom, ...item.every ? [item.every] : []]).map(i => <option key={i} value={i}>{everyName(i)}</option>)}</select></label>
        {item.every && item.every !== interval && <p className="note flush">只用已经收盘的{everyName(item.every)} K 线，所以画好以后不会再变。还没收完的那一根不算在里面。</p>}</>}
      {d.params.map((p, i) => <NumberField key={`${round}-${i}`} p={p} value={item.params[i]!} onChange={v => onChange({ ...item, params: item.params.map((x, n) => n === i ? v : x) })} />)}
      {d.lines.map((l, i) => { const name = d.lines.length > 1 ? lineName(l, item.params) : '线', off = isOff(item, i), paint = overlay || canColor(l), look = item.lines?.[i], width = widthOf(item, i), put = (v: LineLook) => onChange(withLine(item, i, v)); return <div key={l.key} className="field lineset">
        <span>{d.lines.length > 1 ? <Check on={!off} name={name} onClick={() => put({ off: !off })} /> : '颜色'}</span>
        {!off && !l.type && <Menu label={`${name} 粗细`} width={140} trigger={<i className={`stroke ${look?.dash ? 'dashed' : ''}`} style={{ height: width }} />}>{close => <>{[1, 2, 3, 4].map(w => <div key={w} className={`item ${w === width ? 'on' : ''}`}><button aria-pressed={w === width} onClick={() => { put({ width: w }); close(); }}><i className="stroke" style={{ height: w }} />{w}px</button></div>)}{!overlay && <Check on={!!look?.dash} name="虚线" onClick={() => put({ dash: !look?.dash })} />}</>}</Menu>}
        {!off && paint && <ColorMenu label={`${lineName(l, item.params)} 颜色`} value={item.colors[i]!} own={own ?? colorOf(d, { ...item, colors: [] }, i)} onPick={c => onChange({ ...item, colors: item.colors.map((x, n) => n === i ? c : x) })} />}</div>; })}
      {onFrames && <section><h3>在这些周期显示</h3><FramePick value={frames} onPick={onFrames} /><p className="note flush">{frames ? '没点亮的周期上不画它' : '五个都点亮了，所有周期都显示。点一下可以去掉'}</p></section>}
    </div>
    <div className="df"><button className="b" onClick={() => { const { lines: _, every: __, ...rest } = item; if (typeof rest.from === 'string') delete rest.from; onChange({ ...rest, ...defaults(d) }); onFrames?.(undefined); setRound(n => n + 1); }}>恢复默认</button><span className="grow" /><button className="primary" onClick={() => dialog.current!.close()}>完成</button></div>
  </dialog>;
}

/** 数值从哪来：价格，图上别的指标，或者脚本的一条线 */
function SourceField({ item, items, lines, onPick }: { item: Added; items: readonly Added[]; lines: readonly PineLines[]; onPick: (f: From | undefined) => void }) {
  const f = item.from, all = sourcesFor(item, items), value = !f ? '' : typeof f === 'string' ? f : 'pine' in f ? `~${f.pine} ${f.line}` : `${f.id} ${f.line}`, drawn = lines.flatMap(p => p.lines), lost = typeof f === 'object' && 'pine' in f && !drawn.some(l => l.pine === f.pine && l.line === f.line) ? f : undefined;
  return <label className="field"><span>来源</span><select aria-label="来源" value={value} onChange={e => { const v = e.target.value, at = v.lastIndexOf(' '); if (v.startsWith('~')) { const l = drawn.find(x => `~${x.pine} ${x.line}` === v); if (l) onPick(l); return; } onPick(!v ? undefined : at < 0 ? v as From : { id: v.slice(0, at), line: v.slice(at + 1) }); }}>
    <optgroup label="价格"><option value="">收盘价</option>{Object.entries(PRICES).map(([k, name]) => <option key={k} value={k}>{name}</option>)}</optgroup>
    {all.map(a => { const o = indicatorOf(a.code)!, own = feedLines(o); return <optgroup key={a.id} label={nameOf(a, items)}>{own.map(l => <option key={l.key} value={`${a.id} ${l.key}`}>{o.lines.length > 1 ? `${a.code} ${lineName(l, a.params)}` : nameOf(a, items)}</option>)}</optgroup>; })}
    {lost && <optgroup label="脚本"><option value={value}>{lost.name}（现在没有数值）</option></optgroup>}
    {lines.map(p => <optgroup key={p.id} label={`脚本 ${p.name}`}>{p.lines.map(l => <option key={l.line} value={`~${l.pine} ${l.line}`}>{l.name}</option>)}</optgroup>)}
  </select></label>;
}

/** 输入到一半时可能不合规，先不改图，只提示 */
function NumberField({ p, value, onChange }: { p: Param; value: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(value)), typed = text.trim() === '' ? NaN : Number(text), bad = !paramOk(p, typed);
  return <label className="field"><span>{p.label}</span><span>
    <input type="number" inputMode={p.step === 1 ? 'numeric' : 'decimal'} min={p.min} max={p.max} step={p.step} value={text} aria-invalid={bad} onChange={e => { setText(e.target.value); const v = e.target.value.trim() === '' ? NaN : Number(e.target.value); if (paramOk(p, v)) onChange(v); }} />
    {bad && <small className="bad" role="alert">填 {p.min} 到 {p.max} 的{p.step === 1 ? '整数' : '数字'}</small>}
  </span></label>;
}
