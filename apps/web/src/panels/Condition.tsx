import { alertLines, comma, CROSS_ABOUT, canAlert, canOwn, type Interval, CROSS_LABEL, drawCrosses, feedPath, fitsList, isFlat, isTimeless, isZone, indicatorOf, INDICATORS, isChannel, isMove, isSpread, lineName, MAX_MOVE_BARS, paramOk, PRICE_LINE, isOrders, ORDER_SIGNALS, scriptName, signalsOf, SOURCE_LINE, type AlertRule, type Cross, type Drawing, type Feed, type Instrument, type Script } from '@om/shared';
import { useRef, useState } from 'react';
import { pineOf, score, type Added } from '../chart/indicators.ts';
import { Icon } from '../ui/Icon.tsx';
import { Menu } from '../ui/Menu.tsx';
import { alertFeed, type PineLines } from '../pine/looks.ts';
import { describe } from '../chart/drawingText.ts';
import { TOOLS } from './tools.ts';

/** 正在填的一个条件，数字先按文字存 */
export interface Draft {
  kind: AlertRule['kind']; cross: Cross; /** 价格条件的价格，通道的上边和下边 */ value: string; low: string; /** 涨跌多少，几根内 */ amount: string; bars: string;
  code: string; params: string[]; /** 套着的指标从哪来 */ feed: Feed | undefined; line: string; /** 和哪条线比，空的是和数值比 */ target: string; lowTarget: string; level: string; lowLevel: string;
  /** 用列表里的哪个脚本。空的是提醒里原来那份代码 */ from: string; saved?: AlertRule & { kind: 'script' | 'plot' }; signal: string; /** 脚本画的哪条线。空的是用脚本里写好的提醒 */ plot: string;
  /** 哪条画线，以及提醒里原来存的 */ drawing: string; drawn?: DrawnRule;
  /** 自己看哪个周期，空的跟着提醒 */ every?: Interval | undefined;
}
type DrawnRule = AlertRule & { kind: 'drawing' };
export interface Source { indicators: Added[]; scripts: Script[]; /** 图上的脚本画了哪些线 */ lines: readonly PineLines[]; /** 填进去的价格，没有就空着 */ price: number | undefined; /** 现价，只写在旁边 */ now?: number | undefined; digits: number; /** 图上能建提醒的画线，新的在前 */ drawings?: readonly Drawing[]; /** 图用的是对数坐标 */ log?: boolean }
const num = (s: string) => s.trim() === '' ? NaN : Number(s), text = (v: number | string | undefined) => typeof v === 'number' ? String(v) : '';
const firstLine = (code: string, feed?: Feed) => { const d = indicatorOf(code)!; return d.main ? typeof feed === 'object' ? SOURCE_LINE : PRICE_LINE : d.lines[0]!.key; };
const firstTarget = (code: string) => { const d = indicatorOf(code)!; return d.main ? d.lines[0]!.key : ''; };
const nearby = (v: number, digits: number) => Number.isFinite(v) ? String(+(v - Math.abs(v) * 0.01).toFixed(digits)) : '';
const pickCode = (code: string, { indicators }: Source, feed?: Feed) => { const d = indicatorOf(code)!, level = String(d.levels?.[0] ?? 0); return { code, feed, params: (indicators.find(a => a.code === code && !a.from)?.params ?? d.params.map(p => p.value)).map(String), line: firstLine(code, feed), target: firstTarget(code), level, lowTarget: '', lowLevel: nearby(+level, 4) }; };

/** 图上的某个指标，参数和来源都按图上的 */
const pickAdded = (a: Added, s: Source) => ({ ...pickCode(a.code, s, alertFeed(a, s)), params: a.params.map(String) });
export const draftOn = (a: Added, s: Source): Draft => ({ ...draftOf(undefined, s), kind: 'indicator', ...pickAdded(a, s) });
/** 在图上的脚本上点的新建 */
export const draftOnScript = (id: string, s: Source): Draft => ({ ...draftOf(undefined, s), kind: 'script', from: id, target: '', level: '0' });
/** 在画线上点的新建 */
export const draftOnDrawing = (x: Drawing, s: Source): Draft => ({ ...draftOf(undefined, s), kind: 'drawing', drawing: x.id, cross: drawCrosses(x.tool)[0]! });
/** 换成能盯整张表的条件。每个品种价格不同，固定的价格换成涨跌百分比 */
export function fitList(d: Draft, s: Source): Draft {
  if (d.kind === 'price') return isMove(d.cross) && d.cross.endsWith('P') ? d : { ...d, cross: 'riseP', amount: '5', bars: '1' };
  const rule = d.kind === 'indicator' ? ruleOf(d, s, '') : ''; return typeof rule === 'object' && fitsList(rule) || d.kind === 'indicator' && !d.feed ? d : { ...draftOf(undefined, s), kind: 'indicator', ...pickCode('RSI', s) };
}
const fedName = (code: string, params: readonly (string | number)[], feed: Feed) => `${[code, ...params].join(' ')} · ${feedPath(feed)}`;

export const draftOf = (old: AlertRule | undefined, s: Source): Draft => ({ ...plainDraft(old, s), ...(old?.every && { every: old.every }) });
function plainDraft(old: AlertRule | undefined, s: Source): Draft {
  const base: Draft = { kind: 'price', cross: 'any', value: s.price === undefined ? '' : String(s.price), low: '', amount: '1', bars: '1', ...pickCode(s.indicators.find(a => a.code !== 'VOL' && !a.from && !indicatorOf(a.code)!.needs && indicatorOf(a.code)!.lines.length)?.code ?? 'RSI', s), from: (s.scripts.find(x => x.on) ?? s.scripts[0])?.id ?? '', signal: '', plot: '', drawing: s.drawings?.[0]?.id ?? '' };
  if (!old) return base;
  if (old.kind === 'script') return { ...base, kind: 'script', from: '', saved: old, signal: old.signal };
  if (old.kind === 'drawing') return { ...base, kind: 'drawing', drawing: old.drawing, drawn: old, cross: old.cross };
  const move = isMove(old.cross), shared = { ...base, kind: old.kind === 'plot' ? 'script' as const : old.kind, cross: old.cross, ...(move && { amount: String(old.value), bars: String(old.bars ?? 1) }) };
  if (old.kind === 'price') return { ...shared, ...(!move && { value: String(old.value), low: text(old.low) }) };
  return { ...shared, ...(old.kind === 'plot' ? { from: '', saved: old, plot: old.line } : { ...pickCode(old.code, s, old.feed), params: old.params.map(String), line: old.line }), ...(!move && { target: typeof old.value === 'string' ? old.value : '', ...(typeof old.value === 'number' && { level: String(old.value) }), lowTarget: typeof old.low === 'string' ? old.low : '', ...(typeof old.low === 'number' && { lowLevel: String(old.low) }) }) };
}
/** 脚本条件用的代码，以及里面能选的信号和线。only 是要和别的条件一起满足，信号不行 */
function scriptOf(d: Draft, { scripts, lines: drawn }: Pick<Source, 'scripts' | 'lines'>, only: boolean) {
  const chosen = d.from ? scripts.find(s => s.id === d.from) : undefined, source = d.from ? chosen?.source ?? '' : d.saved?.source ?? '', found = signalsOf(source);
  const inputs = (d.from ? chosen?.inputs : d.saved?.inputs) ?? {}, choices = only ? [] : [...found.titles.map(t => [t, t]), ...(found.any ? [['', '脚本里的 alert()']] : []), ...(found.orders ? Object.entries(ORDER_SIGNALS) : [])] as [string, string][];
  // 建提醒时的那份代码，图上还有一样的就能选它全部的线，没有就只认得存下的
  const same = d.from || scripts.find(s => s.source === source && JSON.stringify(s.inputs) === JSON.stringify(inputs))?.id, live = drawn.find(p => p.id === same)?.lines.map(l => ({ key: l.line, name: l.name, main: l.main })) ?? [], kept = !d.from && d.saved?.kind === 'plot' ? d.saved : undefined;
  const lines = [...live, ...Object.entries(kept?.names ?? {}).filter(([k]) => !live.some(l => l.key === k)).map(([key, name]) => ({ key, name, main: kept!.main }))];
  // 旧的提醒看的是线，就算那份代码里也写了信号，还是看线
  const plot = lines.some(l => l.key === d.plot) || d.plot === PRICE_LINE && kept ? d.plot : choices.length ? '' : lines[0]?.key ?? '';
  return { source, inputs, choices, lines, plot, signal: choices.some(([k]) => k === d.signal) ? d.signal : choices[0]?.[0] ?? '' };
}
/** 选中的画线。已经不在图上的，用提醒里原来存的 */
function drawingOf(d: Draft, { drawings = [], log }: Pick<Source, 'drawings' | 'log'>): Omit<DrawnRule, 'cross'> | undefined {
  const x = drawings.find(v => v.id === d.drawing), old = d.drawn?.drawing === d.drawing ? d.drawn : undefined; if (!x) return old;
  return { kind: 'drawing', drawing: x.id, name: x.name ?? TOOLS[x.tool].name, tool: x.tool, points: x.points, ...(x.extend && { extend: x.extend }), ...((old ? old.log : log && !isFlat(x.tool)) && { log: true }) };
}
const crossFor = (d: Draft, tool: Drawing['tool']) => { const all = drawCrosses(tool); return all.includes(d.cross) ? d.cross : all[0]!; };
/** 填好了返回条件，没填好返回原因 */
export function ruleOf(d: Draft, from: Pick<Source, 'scripts' | 'lines' | 'drawings' | 'log'>, symbol: string, only = false): AlertRule | string { const r = bareRule(d, from, symbol, only); return typeof r === 'object' && only && d.every && canOwn(r) ? { ...r, every: d.every } : r; }
function bareRule(d: Draft, from: Pick<Source, 'scripts' | 'lines' | 'drawings' | 'log'>, symbol: string, only = false): AlertRule | string {
  if (d.kind === 'drawing') { const x = drawingOf(d, from); return x ? { ...x, cross: crossFor(d, x.tool) } : '图上还没有能建提醒的画线，先画一条趋势线、水平线、通道或矩形'; }
  const code = d.kind === 'script' ? scriptOf(d, from, only) : undefined, name = code ? scriptName(code.source).slice(0, 200) : '';
  if (code && !code.source) return '还没有脚本，请先在 Pine 脚本里添加';
  if (code && !code.plot) return code.choices.length ? { kind: 'script', name, source: code.source, inputs: code.inputs, signal: code.signal } : NO_LINES;
  const { cross } = d, bars = num(d.bars), amount = num(d.amount), any = isSpread(symbol);
  if (isMove(cross)) { if (!(amount > 0)) return '涨跌幅度要大于 0'; if (!Number.isInteger(bars) || bars < 1 || bars > MAX_MOVE_BARS) return `K 线根数要在 1 到 ${MAX_MOVE_BARS} 之间`; }
  if (d.kind === 'price') {
    if (isMove(cross)) return { kind: 'price', cross, value: amount, bars };
    const good = (v: number) => any ? Number.isFinite(v) : v > 0, v = num(d.value), low = num(d.low); if (!good(v) || isChannel(cross) && !good(low)) return any ? '请填写价格' : '请填写大于 0 的价格';
    return !isChannel(cross) ? { kind: 'price', cross, value: v } : low >= v ? '上边要比下边高' : { kind: 'price', cross, value: v, low };
  }
  if (code) {
    const main = code.lines.find(l => l.key === code.plot)?.main ?? true, line = code.plot, used = (...keys: unknown[]) => Object.fromEntries(code.lines.filter(l => keys.includes(l.key)).map(l => [l.key, l.name])), rule = { kind: 'plot' as const, name, source: code.source, inputs: code.inputs, line, cross, main };
    if (isMove(cross)) return { ...rule, value: amount, bars, names: used(line) }; const t = targetsOf(d, cross, line); if (typeof t === 'string') return t;
    if ([t.value, t.low].some(k => typeof k === 'string' && k !== PRICE_LINE && !code.lines.some(l => l.key === k))) return '选的那条线已经没有了，请重新选';
    return { ...rule, ...t, names: used(line, t.value, t.low) };
  }
  const def = indicatorOf(d.code)!, params = d.params.map(num), wrong = def.params.find((x, i) => !paramOk(x, params[i])); if (wrong) return `${wrong.label}要在 ${wrong.min} 到 ${wrong.max} 之间`;
  const rule = { kind: 'indicator' as const, code: d.code, params, line: d.line, cross, ...(d.feed && { feed: d.feed }) }; if (isMove(cross)) return { ...rule, value: amount, bars };
  const t = targetsOf(d, cross, d.line); return typeof t === 'string' ? t : { ...rule, ...t };
}
const NO_LINES = '这个脚本里没有写提醒，图上也没有它画的线。把它放到图上，算完就能选线';
/** 和什么比。没填好返回原因 */
function targetsOf(d: Draft, cross: Cross, line: string): { value: number | string; low?: number | string } | string {
  const value = d.target || num(d.level), low = d.lowTarget || num(d.lowLevel), bad = (v: number | string) => typeof v === 'number' && !Number.isFinite(v);
  if (bad(value) || isChannel(cross) && bad(low)) return '请填写数值'; if (value === line || isChannel(cross) && low === line) return '两条线不能相同';
  return !isChannel(cross) ? { value } : low === value || typeof low === 'number' && typeof value === 'number' && low > value ? '上边要比下边高' : { value, low };
}

const COMMON: Cross[] = ['any', 'up', 'down'], MORE = (Object.keys(CROSS_LABEL) as Cross[]).filter(c => !COMMON.includes(c)), RATES: Cross[] = ['moveP', 'riseP', 'fallP'];
const ZONE_LABEL: Partial<Record<Cross, string>> = { enter: '进入里面', exit: '离开', inside: '在里面', outside: '在外面' };
export function Condition({ draft: d, symbol, instrument, source, only, wide = false, onChange }: { /** 盯整张自选表 */ wide?: boolean; draft: Draft; symbol: string; instrument: Instrument | undefined; source: Source; /** 一起满足的条件不能是脚本里写好的提醒 */ only: boolean; onChange: (d: Draft) => void }) {
  const put = (v: Partial<Draft>) => onChange({ ...d, ...v }), def = indicatorOf(d.code)!, { scripts } = source, script = d.kind === 'script' ? scriptOf(d, source, only) : undefined;
  const names = script ? [...(script.lines.find(l => l.key === script.plot)?.main ?? true ? [[PRICE_LINE, '价格'] as [string, string]] : []), ...script.lines.map(l => [l.key, l.name] as [string, string])] : alertLines(d.code, d.feed).map(k => [k, k === PRICE_LINE ? '价格' : k === SOURCE_LINE ? feedPath(d.feed!) : def.lines.length === 1 && d.feed ? [d.code, ...d.params].join(' ') : lineName(def.lines.find(l => l.key === k)!, d.params.map(Number))] as [string, string]), options = names.map(([k, t]) => <option key={k} value={k}>{t}</option>);
  const swap = (plot: string) => put({ plot, target: '', lowTarget: '' });
  // 换成通道时下边先填一个，免得空着
  const turn = (cross: Cross) => put({ cross, ...(isChannel(cross) && !d.low && { low: nearby(num(d.value), instrument?.pricePrecision ?? source.digits) }) });
  const min = isSpread(symbol) ? undefined : 0, channel = isChannel(d.cross), input = (label: string, value: string, set: (v: string) => void, first = false) => <input type="number" step="any" min={d.kind === 'price' ? min : undefined} aria-label={label} value={value} autoFocus={first} onChange={e => set(e.target.value)} />;
  const beside = (label: string, target: string, setTarget: (v: string) => void, level: string, setLevel: (v: string) => void) => <div className="field"><span>{label}</span><div className="pair"><select aria-label={label} value={target} onChange={e => setTarget(e.target.value)}><option value="">数值</option>{options}</select>{!target && input(`${label}的数值`, level, setLevel)}</div></div>;
  // 图上套着的指标。正在用的那份图上已经没有了，或者参数改过，就单独列出来
  const same = (a: Added) => a.code === d.code && a.params.join() === d.params.map(Number).join() && JSON.stringify(alertFeed(a, source)) === JSON.stringify(d.feed), /* 来源的脚本不在图上的不列 */ nested = source.indicators.filter(a => { if (wide && typeof alertFeed(a, source) === 'object' && JSON.stringify(alertFeed(a, source)).includes('"plot"')) return false; const f = a.from && pineOf(a, source.indicators); return a.from && (!f || scripts.some(s => s.id === f.pine)); }), now = d.feed && nested.find(same), chosen = !d.feed ? d.code : now ? `#${now.id}` : '#';
  const pick = (v: string) => { const a = nested.find(x => `#${x.id}` === v); if (a) put(pickAdded(a, source)); else if (v !== '#') put(pickCode(v, source)); };
  return <>
    <label className="field"><span>条件</span><select aria-label="条件" value={d.kind} onChange={e => { const kind = e.target.value as Draft['kind']; put({ kind, ...(d.kind === 'drawing' && { cross: 'any' }), ...(wide && kind === 'price' && { cross: 'riseP', amount: '5' }) }); }}><option value="price">{wide ? '涨跌百分比' : '价格'}</option><option value="indicator">指标</option>{!wide && <><option value="drawing">画线</option><option value="script">Pine 脚本</option></>}</select></label>
    {d.kind === 'drawing' && <DrawingFields draft={d} source={source} digits={instrument?.pricePrecision ?? source.digits} put={put} />}
    {d.kind === 'indicator' && <>
      <div className="field"><span>指标</span><PickIndicator name={d.feed ? now ? fedName(now.code, now.params, alertFeed(now, source)!) : fedName(d.code, d.params, d.feed) : `${d.code} ${def.name}`} at={chosen} nested={nested.map(a => ({ key: `#${a.id}`, name: fedName(a.code, a.params, alertFeed(a, source)!) }))} onPick={pick} /></div>
      {def.params.map((p, i) => <label key={`${d.code} ${i}`} className="field"><span>{p.label}</span><input type="number" min={p.min} max={p.max} step={p.step} value={d.params[i] ?? ''} onChange={e => put({ params: d.params.map((x, j) => j === i ? e.target.value : x) })} /></label>)}
      <label className="field"><span>哪条线</span><select aria-label="哪条线" value={d.line} onChange={e => put({ line: e.target.value })}>{options}</select></label>
      {d.feed && <p className="note flush">按现在的参数和来源提醒，以后改图上的指标不影响它。</p>}
    </>}
    {script && <>
      <label className="field"><span>脚本</span><select aria-label="脚本" value={d.from} onChange={e => put({ from: e.target.value, plot: '', target: '', lowTarget: '' })}>{d.saved && <option value="">{d.saved.name}（建提醒时的代码）</option>}{!d.saved && !scripts.length && <option value="">还没有脚本</option>}{scripts.map(s => <option key={s.id} value={s.id}>{scriptName(s.source)}</option>)}</select></label>
      {script.choices.length + script.lines.length > 0 ? <label className="field"><span>看什么</span><select aria-label="看什么" value={script.plot ? `~${script.plot}` : script.signal} onChange={e => { const v = e.target.value; if (v.startsWith('~')) swap(v.slice(1)); else put({ plot: '', signal: v }); }}>
        {script.choices.some(([k]) => isOrders(k)) && <optgroup label="策略的买卖信号">{script.choices.filter(([k]) => isOrders(k)).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</optgroup>}
        {script.choices.some(([k]) => !isOrders(k)) && <optgroup label="脚本里写好的提醒">{script.choices.filter(([k]) => !isOrders(k)).map(([k, t]) => <option key={k || '-'} value={k}>{t}</option>)}</optgroup>}
        {script.lines.length > 0 && <optgroup label="画的线">{script.lines.map(l => <option key={l.key} value={`~${l.key}`}>{l.name}</option>)}</optgroup>}{script.plot === PRICE_LINE && <option value={`~${PRICE_LINE}`}>价格</option>}</select></label> : script.source && <p className="note flush bad">{NO_LINES}。</p>}
      <p className="note flush">按现在的代码和参数提醒，以后改脚本不影响它。每根 K 线收盘后判断。{!script.plot && isOrders(script.signal) && '只通知，不会下单。信号是按最近 4000 根 K 线算的，和回测的起点不同，少数策略会有出入。'}</p>
    </>}
    {d.kind !== 'drawing' && (!script || script.plot) && <>
      <label className="field"><span>方式</span><select aria-label="方式" value={d.cross} onChange={e => turn(e.target.value as Cross)}>{(wide && d.kind === 'price' ? RATES : COMMON).map(c => <option key={c} value={c}>{CROSS_LABEL[c]}</option>)}{!(wide && d.kind === 'price') && <optgroup label="更多">{MORE.map(c => <option key={c} value={c}>{CROSS_LABEL[c]}</option>)}</optgroup>}</select></label><p className="note flush">{CROSS_ABOUT[d.cross]}</p>
      {isMove(d.cross) ? <div className="field"><span>幅度</span><div className="moves">{input('涨跌多少', d.amount, amount => put({ amount }), true)}<span>{d.cross.endsWith('P') ? '%，' : '，'}在</span><input type="number" min={1} max={MAX_MOVE_BARS} step={1} aria-label="几根 K 线内" value={d.bars} onChange={e => put({ bars: e.target.value })} /><span>根 K 线内</span></div></div>
        : d.kind === 'price' ? channel ? <><div className="field"><span>上边</span>{input('上边', d.value, value => put({ value }), true)}</div><div className="field"><span>下边</span>{input('下边', d.low, low => put({ low }))}</div></> : <><label className="field"><span>价格</span>{input('价格', d.value, value => put({ value }), true)}</label><NowNote value={num(d.value)} now={source.now} onUse={v => put({ value: v })} digits={instrument?.pricePrecision ?? source.digits} /></>
        : <>{beside(channel ? '上边' : '目标', d.target, target => put({ target }), d.level, level => put({ level }))}{channel && beside('下边', d.lowTarget, lowTarget => put({ lowTarget }), d.lowLevel, lowLevel => put({ lowLevel }))}</>}
    </>}
  </>;
}
/** 填的价和现价差多少。空着时写现价，点一下填进去 */
function NowNote({ value, now, digits, onUse }: { value: number; now: number | undefined; digits: number; onUse: (v: string) => void }) {
  if (now === undefined) return null; const text = comma(+now.toFixed(digits)); if (!Number.isFinite(value)) return <p className="note flush">现在是 {text}<button type="button" className="textlink" onClick={() => onUse(String(+now.toFixed(digits)))}>填这个价</button></p>;
  const d = now > 0 ? (value / now - 1) * 100 : NaN; if (Math.abs(value - now) < 10 ** -digits / 2) return <p className="note flush bad">这就是现在的价格，建好几乎马上就会响。</p>;
  return <p className="note flush">现在是 {text}{Number.isFinite(d) && `，这个价要再${d > 0 ? '涨' : '跌'} ${Math.abs(d) < 0.01 ? '不到 0.01' : comma(+Math.abs(d).toPrecision(3))}%`}</p>;
}
/** 选指标，能搜 */
function PickIndicator({ name, at, nested, onPick }: { name: string; at: string; nested: { key: string; name: string }[]; onPick: (key: string) => void }) {
  const [q, setQ] = useState(''), input = useRef<HTMLInputElement>(null), all = INDICATORS.filter(x => x.lines.length && !x.needs).map(x => ({ x, s: score(x, q) })).filter(x => x.s >= 0).sort((a, b) => a.s - b.s).map(x => x.x);
  return <Menu label={`指标：${name}`} width={300} className="totell pickind" onOpen={() => { setQ(''); setTimeout(() => input.current?.focus()); }} trigger={<><span>{name}</span><Icon name="down" /></>}>{close => <>
    <input ref={input} type="search" aria-label="搜指标" placeholder="搜名称或代码" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); if (all[0]) { onPick(all[0].code); close(); } } }} />
    <div className="pinds">{!q && nested.length > 0 && <><h4>图上套着的指标</h4>{nested.map(n => <div key={n.key} className={`item slim ${n.key === at ? 'on' : ''}`}><button type="button" onClick={() => { onPick(n.key); close(); }}>{n.name}</button></div>)}</>}
      {all.map((x, i) => <div key={x.code} className={`item slim ${x.code === at ? 'on' : ''}`}>{!q && x.group !== all[i - 1]?.group && <h4>{x.group}</h4>}<button type="button" onClick={() => { onPick(x.code); close(); }}><span>{x.name}</span><small>{x.code}</small></button></div>)}
      {!all.length && <p className="note">没有找到</p>}</div>
  </>}</Menu>;
}
/** 选哪条画线，碰到、穿过还是进出 */
function DrawingFields({ draft: d, source, digits, put }: { draft: Draft; source: Source; digits: number; put: (v: Partial<Draft>) => void }) {
  const all = (source.drawings ?? []).filter(x => canAlert(x.tool)), now = drawingOf(d, source), label = (x: Pick<Drawing, 'tool' | 'points' | 'name'>) => `${x.name ?? TOOLS[x.tool].name} ${describe({ id: '', color: null, width: 1, dash: false, ...x }, digits, false)}`;
  if (!now) return <p className="note flush bad">图上还没有能建提醒的画线。先画一条趋势线、水平线、通道或矩形。</p>;
  return <>
    <label className="field"><span>画线</span><select aria-label="画线" value={d.drawing} onChange={e => put({ drawing: e.target.value })}>{!all.some(x => x.id === d.drawing) && <option value={d.drawing}>{label(now)}（已经不在图上）</option>}{all.map(x => <option key={x.id} value={x.id}>{label(x)}</option>)}</select></label>
    <label className="field"><span>价格</span><select aria-label="方式" value={crossFor(d, now.tool)} onChange={e => put({ cross: e.target.value as Cross })}>{drawCrosses(now.tool).map(c => <option key={c} value={c}>{isZone(now.tool) ? ZONE_LABEL[c] : `${CROSS_LABEL[c]}这条线`}</option>)}</select></label>
    <p className="note flush">{isTimeless({ ...now, cross: 'any' }) ? '' : '按这条线一直往右延长来算。'}以后拖动画线，提醒会跟着走。</p>
  </>;
}
