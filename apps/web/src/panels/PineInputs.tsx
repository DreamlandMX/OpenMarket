import { titleOf } from '../pine/library.ts';
import { useAside } from '../ui/aside.ts';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { INTERVALS, TEXT_SIZES, type Interval, type PlotLook, type Script, type TextSize } from '@om/shared';
import { currentZone, inputStamp, isWhole, parseStamp, stamp } from '../lib/dates.ts';
import { intervalLabel } from '../lib/labels.ts';
import { useHold, type ScriptEngine } from '../pine/engine.ts';
import { fromTimeframe, toTimeframe } from '../pine/market.ts';
import type { Input, Plot } from '../pine/result.ts';
import { artKey, ARTS, artsOf, dropLook, inkOfPlot, MAX_ONES, onesOf, partsOf, withLook, type ArtPart, type One } from '../pine/looks.ts';
import { Check } from '../ui/Check.tsx';
import { ColorMenu } from '../ui/ColorMenu.tsx';
import { Menu } from '../ui/Menu.tsx';
import { Tabs, useTab } from '../ui/Tabs.tsx';
import { FramePick } from '../chart/IndicatorMenu.tsx';
import { DatePick } from '../ui/DatePick.tsx';
import { Icon } from '../ui/Icon.tsx';

type Value = string | number | boolean;
const SOURCES: Record<string, string> = { open: '开盘价', high: '最高价', low: '最低价', close: '收盘价', hl2: '（高+低）/2', hlc3: '（高+低+收）/3', hlcc4: '（高+低+收+收）/4', ohlc4: '（开+高+低+收）/4' };

const PAGES = ['inputs', 'looks'] as const, DASHES = { solid: '实线', dashed: '虚线', dotted: '点线' } as const;
/** 脚本用 input 声明的参数，改了马上重算；还有每条线的样子，改了不用重算 */
export function PineInputs({ engine, id, frames, onFrames, onArt, nameOf, onClose }: { engine: ScriptEngine; id: string; /** 单独改某一个图形 */ onArt: (mark: string) => void; /** 品种怎么叫 */ nameOf: (symbol: string) => string; frames: string | undefined; onFrames: (v: string | undefined) => void; onClose: () => void }) {
  const { scripts, runs } = useSyncExternalStore(engine.subscribe, engine.state), dialog = useRef<HTMLDialogElement>(null), [round, setRound] = useState(0), [page, pick] = useTab('om.pineset', PAGES);
  const script = scripts.find(s => s.id === id), run = runs[id], inputs = run?.inputs ?? []; useHold(engine, [id]);
  useAside(dialog);
  const set = (i: Input, v: Value) => {
    if (!script) return;
    const { [i.key]: _, ...rest } = script.inputs;
    engine.put({ ...script, inputs: v === i.defval ? rest : { ...rest, [i.key]: v } });
  };
  const groups = [...new Set(inputs.map(i => i.group))], name = script ? titleOf(script.source) : '';
  return <dialog ref={dialog} className="small" aria-label={`${name}设置`} onClose={onClose} onClick={e => { if (e.target === dialog.current) dialog.current!.close(); }}>
    <div className="dh"><h2>{name}</h2><button className="b ic" aria-label="关闭" onClick={() => dialog.current!.close()}><Icon name="close" /></button></div>
    <div className="form">
      <Tabs label="切换" value={page} onPick={pick} items={[{ id: 'inputs', name: '参数' }, { id: 'looks', name: '样式' }]} />
      {run?.error && <p className="note bad" role="alert">{run.error.text}</p>}
      {page === 'looks' ? script && <LooksPage engine={engine} script={script} onArt={onArt} nameOf={nameOf} /> : <>{groups.map(g => <section key={g}>{g && <h3>{g}</h3>}{inputs.filter(i => i.group === g).map(i => <Field key={`${round} ${i.key}`} input={i} value={(script?.inputs[i.key] ?? i.defval) as Value} onChange={v => set(i, v)} />)}</section>)}
      {!inputs.length && <p className="note">{run?.error ? '修好脚本后才能改参数' : run?.result ? '这个脚本没有可以改的参数' : '正在计算'}</p>}</>}
      <section><h3>在这些周期显示</h3><FramePick value={frames} onPick={onFrames} /></section>
    </div>
    <div className="df"><button className="b" disabled={!script || !(page === 'looks' ? script.looks : Object.keys(script.inputs).length)} onClick={() => { if (page === 'looks') { const { looks: _, ...rest } = script!; engine.put(rest); return; } engine.put({ ...script!, inputs: {} }); setRound(n => n + 1); }}>恢复默认</button><span className="grow" /><button className="primary" onClick={() => dialog.current!.close()}>完成</button></div>
  </dialog>;
}

/** 每条线开不开、什么颜色、多粗、虚不虚。填充、背景和标记只能开关。方框、文字这些按种类一起改 */
function LooksPage({ engine, script, onArt, nameOf }: { engine: ScriptEngine; script: Script; onArt: (mark: string) => void; nameOf: (symbol: string) => string }) {
  const run = useSyncExternalStore(engine.subscribe, engine.state).runs[script.id], raw = run?.raw; if (!raw) return run?.error ? null : <p className="note">正在计算，算完才知道有哪些线</p>;
  const parts = partsOf(raw), arts = artsOf(raw), ones = onesOf(script.looks), put = (key: string, v: Partial<Record<keyof PlotLook, unknown>>) => { const { looks: _, ...rest } = script, looks = withLook(script.looks, key, v); engine.put(looks ? { ...rest, looks } : rest); };
  return <>{parts.map(({ layer: l, name }) => { const look = script.looks?.[l.key], off = !!look?.off, line = l.kind === 'plot' ? l : undefined; return <div key={`${l.kind} ${l.key}`} className="field lineset">
    <span><Check on={!off} name={name} onClick={() => put(l.key, { off: !off })} /></span>
    {!off && line && <LineMenu name={name} line={line} look={look} onPick={v => put(l.key, v)} />}
    {!off && line && <ColorMenu label={`${name} 颜色`} value={look?.color ?? null} own={inkOfPlot(line)} onPick={color => put(l.key, { color })} />}</div>; })}
    {arts.length > 0 && <section><h3>画的图形</h3>{arts.map(a => <ArtRow key={a.art} part={a} title={`${a.name}（${a.count} 个）`} look={script.looks?.[artKey(a.art)]} onPick={v => put(artKey(a.art), v)} />)}
      <p className="note flush">同一种的一起改，原来多透明还是多透明。只想改其中一个，在图上对着它点右键。</p></section>}
    {ones.length > 0 && <section><h3>单独改过的</h3>{ones.map(o => { const name = titleOfOne(o, nameOf), here = !!engine.art(script.id, o.key); return <div key={o.key} className="field cmpline"><span title={name}>{script.looks![o.key]!.off && '已隐藏 · '}{name}</span><span>
      {here && <button className="b ic" aria-label={`改 ${name}`} title="改样子" onClick={() => onArt(o.key)}><Icon name="settings" /></button>}
      <button className="b ic" aria-label={`恢复 ${name}`} title="恢复原来的样子" onClick={() => { const { looks: _, ...rest } = script, looks = dropLook(script.looks, o.key); engine.put(looks ? { ...rest, looks } : rest); }}><Icon name="undo" /></button></span></div>; })}</section>}
    {!parts.length && !arts.length && <p className="note">这个脚本现在没有画东西。</p>}</>;
}
/** 一种或者一个图形能改的：显示、字号、文字颜色、粗细虚实、颜色 */
function ArtRow({ part: { name, color, text, ink, line }, title, look, onPick }: { part: ArtPart; title: string; look: PlotLook | undefined; onPick: (v: Partial<Record<keyof PlotLook, unknown>>) => void }) {
  const off = !!look?.off; return <div className="field lineset">
    <span><Check on={!off} name={title} onClick={() => onPick({ off: !off })} /></span>
    {!off && text && <SizeMenu name={name} value={look?.size} onPick={size => onPick({ size })} />}
    {!off && ink !== null && <ColorMenu label={`${name} 文字颜色`} letter value={look?.ink ?? null} own={ink} onPick={c => onPick({ ink: c })} />}
    {!off && line && <LineMenu name={name} line={line} look={look} onPick={onPick} />}
    {!off && color !== null && <ColorMenu label={`${name} 颜色`} value={look?.color ?? null} own={color} onPick={c => onPick({ color: c })} />}</div>;
}
const CORNERS: Record<string, string> = { top_left: '左上', top_center: '上方', top_right: '右上', middle_left: '左侧', middle_center: '中间', middle_right: '右侧', bottom_left: '左下', bottom_center: '下方', bottom_right: '右下' };
/** 例如：方框 · NVDA 15 分钟 · 2026-12-24 10:00 */
function titleOfOne({ art, place, start, back }: One, nameOf: (symbol: string) => string) {
  if (!place) return `${ARTS[art]} · ${CORNERS[start] ?? start}`; const at = place.lastIndexOf(' '), interval = place.slice(at + 1) as Interval, time = Number(start);
  return `${ARTS[art]} · ${nameOf(place.slice(0, at))} ${intervalLabel(interval)} · ${Number.isFinite(time) ? stamp(time, isWhole(interval)) : `最新一根右边第 ${-(back ?? 0)} 根`}`;
}
/** 只改脚本画的某一个图形，别的不动 */
export function ArtEditor({ engine, id, mark, onClose }: { engine: ScriptEngine; id: string; mark: string; onClose: () => void }) {
  const { scripts } = useSyncExternalStore(engine.subscribe, engine.state), dialog = useRef<HTMLDialogElement>(null), script = scripts.find(s => s.id === id), raw = engine.art(id, mark), look = script?.looks?.[mark], kind = raw && script?.looks?.[artKey(raw.art)];
  // 整种都改过时，这一个没单独改的地方跟着那一种
  const part = raw && { ...raw, color: raw.color && (kind?.color ?? raw.color), ink: raw.ink && (kind?.ink ?? raw.ink), line: raw.line && { ...raw.line, ...(kind?.width && { width: kind.width }), ...(kind?.dash && { dash: kind.dash }) } };
  useAside(dialog); const ones = onesOf(script?.looks), full = !look && ones.length >= MAX_ONES, title = part ? `这个${part.name}` : '脚本图形', put = (looks: Script['looks']) => { const { looks: _, ...rest } = script!; engine.put(looks ? { ...rest, looks } : rest); };
  return <dialog ref={dialog} className="small" aria-label={`${title}的样子`} onClose={onClose} onClick={e => { if (e.target === dialog.current) dialog.current!.close(); }}>
    <div className="dh"><h2>{title}的样子</h2><button className="b ic" aria-label="关闭" onClick={() => dialog.current!.close()}><Icon name="close" /></button></div>
    <div className="form">{!script || !part ? <p className="note">图上现在没有这个图形了，可能是脚本重算后去掉了。</p> : kind?.off ? <p className="note">{part.name}已经整种隐藏了。先在脚本设置的样式里把它打开。</p> : full ? <p className="note">最多单独改 {MAX_ONES} 个。先在脚本设置的样式里恢复一些。</p>
      : <><ArtRow part={part} title="显示" look={look} onPick={v => put(withLook(script.looks, mark, v))} />
        <p className="note flush">{part.art === 'tables' ? '只改这一个表格。' : '只改这一个，只在现在这个品种和周期上。'}隐藏以后，可以在脚本设置的样式里找回来。</p></>}</div>
    <div className="df"><button className="b" disabled={!look} onClick={() => put(dropLook(script!.looks, mark))}>恢复默认</button><span className="grow" /><button className="primary" onClick={() => dialog.current!.close()}>完成</button></div>
  </dialog>;
}
function SizeMenu({ name, value, onPick }: { name: string; value: TextSize | undefined; onPick: (v: TextSize | undefined) => void }) {
  return <Menu label={`${name} 字号`} width={140} trigger={<small>{value ? TEXT_SIZES[value] : '字号'}</small>}>{close => <>{([undefined, ...Object.keys(TEXT_SIZES)] as (TextSize | undefined)[]).map(k => <div key={k ?? '-'} className={`item ${k === value ? 'on' : ''}`}><button aria-pressed={k === value} onClick={() => { onPick(k); close(); }}>{k ? TEXT_SIZES[k] : '默认'}</button></div>)}</>}</Menu>;
}
function LineMenu({ name, line, look, onPick }: { name: string; line: Pick<Plot, 'width' | 'dash' | 'style'>; look: PlotLook | undefined; onPick: (v: PlotLook) => void }) {
  const width = look?.width ?? line.width, dash = look?.dash ?? (/dash/.test(line.dash) ? 'dashed' : /dot/.test(line.dash) ? 'dotted' : 'solid'), thick = line.style !== 'columns', dashed = ['line', 'step', 'stepline', 'hline', 'area'].includes(line.style); if (!thick) return null;
  return <Menu label={`${name} 粗细`} width={140} trigger={<i className={`stroke ${dash === 'solid' ? '' : 'dashed'}`} style={{ height: Math.min(4, width) }} />}>{close => <>
    {[1, 2, 3, 4].map(w => <div key={w} className={`item ${w === width ? 'on' : ''}`}><button aria-pressed={w === width} onClick={() => { onPick({ width: w }); close(); }}><i className="stroke" style={{ height: w }} />{w}px</button></div>)}
    {dashed && <><hr />{(Object.keys(DASHES) as (keyof typeof DASHES)[]).map(k => <div key={k} className={`item ${k === dash ? 'on' : ''}`}><button aria-pressed={k === dash} onClick={() => { onPick({ dash: k }); close(); }}>{DASHES[k]}</button></div>)}</>}</>}</Menu>;
}

function Field({ input: i, value, onChange }: { input: Input; value: Value; onChange: (v: Value) => void }) {
  const choice = i.options?.length ? i.options.map((o, n): [Value, string] => [o, i.names?.[n] ?? (i.type === 'source' ? SOURCES[o] ?? String(o) : String(o))]) : i.type === 'timeframe' ? frames(String(value)) : null;
  const control = choice ? <select value={String(value)} onChange={e => onChange(choice.find(([v]) => String(v) === e.target.value)![0])}>{choice.map(([v, t]) => <option key={String(v)} value={String(v)}>{t}</option>)}</select>
    : i.type === 'bool' ? <input type="checkbox" checked={value === true} onChange={e => onChange(e.target.checked)} />
    : i.type === 'color' ? <ColorField value={typeof value === 'string' ? value : ''} onChange={onChange} />
    : i.type === 'time' ? <DatePick key={currentZone()} whole={false} label={i.title || '时间'} value={inputStamp(Number(value))} onChange={v => { const t = parseStamp(v, false); if (Number.isFinite(t)) onChange(t); }} />
    : ['int', 'float', 'price'].includes(i.type) ? <NumberField input={i} value={Number(value)} onChange={onChange} />
    : i.type === 'text_area' ? <textarea rows={3} value={String(value ?? '')} onChange={e => onChange(e.target.value)} />
    : <input type="text" value={String(value ?? '')} onChange={e => onChange(e.target.value)} />;
  return <label className="field" title={i.tooltip || undefined}><span>{i.title}</span>{control}</label>;
}
const frames = (now: string): [string, string][] => { const all = INTERVALS.map((i): [string, string] => [toTimeframe(i), intervalLabel(i)]); return [['', '跟随图表'], ...(now && !fromTimeframe(now) ? [[now, `${now}（不支持）`] as [string, string]] : []), ...(now && fromTimeframe(now) && !all.some(([v]) => v === now) ? [[now, intervalLabel(fromTimeframe(now)!)] as [string, string]] : []), ...all]; };

function NumberField({ input: i, value, onChange }: { input: Input; value: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(value)), min = i.min ?? -Infinity, max = i.max ?? Infinity;
  const read = (s: string) => s.trim() === '' ? NaN : Number(s), ok = (v: number) => Number.isFinite(v) && v >= min && v <= max && (i.type !== 'int' || Number.isInteger(v)), bad = !ok(read(text));
  const range = Number.isFinite(min) && Number.isFinite(max) ? `${min} 到 ${max} 的` : Number.isFinite(min) ? `不小于 ${min} 的` : Number.isFinite(max) ? `不大于 ${max} 的` : '';
  return <span><input type="number" min={i.min} max={i.max} step={i.step ?? (i.type === 'int' ? 1 : 'any')} value={text} aria-invalid={bad} onChange={e => { setText(e.target.value); const v = read(e.target.value); if (ok(v)) onChange(v); }} />{bad && <small className="bad" role="alert">填{range}{i.type === 'int' ? '整数' : '数字'}</small>}</span>;
}
/** Pine 的颜色是 #RRGGBBAA，最后两位是不透明度 */
function ColorField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(value), rgb = m ? m[1]! : '808080', alpha = m?.[2] ? Math.round(parseInt(m[2], 16) / 2.55) : 100;
  const make = (c: string, a: number) => `#${c}${a < 100 ? Math.round(a * 2.55).toString(16).padStart(2, '0') : ''}`.toUpperCase();
  return <span className="colorf"><input type="range" min={0} max={100} value={alpha} aria-label="不透明度" title={`不透明度 ${alpha}%`} onChange={e => onChange(make(rgb, Number(e.target.value)))} /><input type="color" value={`#${rgb}`} aria-label="颜色" onChange={e => onChange(make(e.target.value.slice(1), alpha))} /></span>;
}
