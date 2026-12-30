import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { allSymbols, GRADE_LABEL, MAX_SCAN, MAX_SCRIPT_SCAN, SCAN_INTERVALS, scriptName, signalsOf, type Instrument, type QuoteBoard, type ScanInterval, type Script, type SymbolId, type WatchList } from '@om/shared';
import { getQuotes, scan, scanScript } from '../lib/api.ts';
import { compact, fixed, intervalLabel, PROVIDER_LABEL, signed, sourceOf, tone } from '../lib/labels.ts';
import { countOf, merged, BANDS, FIRST, FLOORS, LIST_ALL, LIST_NOW, GRADES, MACDS, PEAKS, SURGES, TECH_KEYS, kindOf, KINDS, MAS, MOVES, everyName, FIELDS, parseFilters, RSIS, rowsOf, ruleReady, ruleText, ruleValue, screen, sift, tiles, type Cover, type Filters, type Got, type Rule, type Kind, type MoveFilter, type ScreenRow, type SortKey, type TechFilters, scriptKey, screenWith, type ScreenAsk } from '../lib/screen.ts';
import { useElsewhere } from '../lib/elsewhere.ts';
import { ScreenMenu } from './ScreenMenu.tsx';
import { NEW, ScreenRules } from './ScreenRules.tsx';
import { Badge, Icon, Star } from '../ui/Icon.tsx';

const KEY = 'om.screen', HEIGHT = 'om.screenheight', EVERY = 15_000, PAGE = 100, TILES = 80;
const COLUMNS: [SortKey, string, string][] = [['last', '现价', ''], ['change', '24h 涨跌', '和 24 小时前比'], ['swing', '24h 振幅', '24 小时最高到最低，占现价百分之几。Hyperliquid 和 Gate 不提供，写“无”'], ['place', '高低位置', '现价在 24 小时最低和最高之间的位置，100% 就是最高，0% 就是最低。Hyperliquid 和 Gate 不提供，写“无”'], ['turnover', '24h 成交额', '换算成美元'], ['funding', '资金费率', '换算成每 8 小时。正数是多头付给空头']];
const TECH_COLUMNS: [SortKey, string, string][] = [['rsi', 'RSI', '14 根。70 以上是超买，30 以下是超卖'], ['off20', '离 20 均线', '现价比 20 根均线高或低百分之几'], ['band', '布林位置', '收盘价在布林带里的位置，0% 是下轨，100% 是上轨。20 根，2 倍'], ['surge', '量比', '最近两根里量大的那根，是它前面 20 根平均的几倍'], ['score', '技术评级', '十几条均线和十一个震荡指标投票的结果']];
const Pick = <K extends string>({ name, all, value, onPick }: { name: string; all: Record<K, string>; value: K; onPick: (k: K) => void }) => <label>{name}<select value={value} onChange={e => onPick(e.target.value as K)}>{(Object.entries(all) as [K, string][]).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>;
interface Props { instruments: Instrument[]; /** 自己存的脚本 */ scripts: readonly Script[]; /** 正在看的那张自选表里的 */ watch: ReadonlySet<SymbolId>; lists: readonly WatchList[]; active: SymbolId; /** 从别处点了“用此脚本筛选” */ ask?: ScreenAsk | undefined; onAsked: () => void; onPick: (id: SymbolId) => void; onToggle: (id: SymbolId) => void; onClose: () => void }
/** 全部品种按涨跌、成交额筛选和排序，或者看热力图。停在图的下面，点一个就换到那个品种，不关掉 */
export function Screener({ instruments, scripts, watch, lists, active, ask: wanted, onAsked, onPick, onToggle, onClose }: Props) {
  const panel = useRef<HTMLElement>(null), /** 盖住图，占满中间 */ [tall, setTall] = useState(false), /** 展开了哪几个品种的别的来源 */ [opened, setOpened] = useState<ReadonlySet<string>>(new Set()), [height, setHeight] = useState(() => Number(localStorage.getItem(HEIGHT)) || 340), [f, setF] = useState(() => parseFilters(localStorage.getItem(KEY))), [board, setBoard] = useState<QuoteBoard | null>(null), [error, setError] = useState(''), [most, setMost] = useState(PAGE), put = (v: Partial<Filters>) => { setF(o => ({ ...o, ...v })); setMost(PAGE); };
  // 别的窗口改了条件，只换内容，不整块重画
  useElsewhere(keys => { if (keys.has(KEY)) setF(old => { const now = { ...parseFilters(localStorage.getItem(KEY)), text: old.text }; return JSON.stringify(now) === JSON.stringify(old) ? old : now; }); if (keys.has(HEIGHT)) setHeight(Number(localStorage.getItem(HEIGHT)) || 340); });
  const resize = (v: number) => { const h = Math.round(Math.max(200, Math.min(v, innerHeight * 0.7))); localStorage.setItem(HEIGHT, String(h)); setHeight(h); };
  const drag = (e: PointerEvent) => {
    const from = e.clientY, start = panel.current!.offsetHeight, el = e.currentTarget; el.setPointerCapture(e.pointerId);
    const move = (m: Event) => resize(start + from - (m as globalThis.PointerEvent).clientY), stop = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', stop); el.removeEventListener('pointercancel', stop); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', stop); el.addEventListener('pointercancel', stop);
  };
  useEffect(() => { const { text: _, ...keep } = f; localStorage.setItem(KEY, JSON.stringify(keep)); }, [f]);
  useEffect(() => {
    const gone = new AbortController(); let timer = 0;
    // 切到别的标签页时不取
    const load = async () => { if (!document.hidden) try { const b = await getQuotes(gone.signal); setBoard(b); setError(''); } catch (e) { if (gone.signal.aborted) return; setError((e as Error).message); } if (!gone.signal.aborted) { clearTimeout(timer); timer = window.setTimeout(load, EVERY); } };
    // 切回来马上取，不用等下一轮
    const back = () => { if (!document.hidden) { clearTimeout(timer); void load(); } }; document.addEventListener('visibilitychange', back);
    void load(); return () => { document.removeEventListener('visibilitychange', back); gone.abort(); clearTimeout(timer); };
  }, []);
  const rows = useMemo(() => board ? rowsOf(instruments, board.quotes) : [], [board, instruments]), mine = useMemo(() => f.mine === LIST_NOW || !f.mine ? watch : new Set(f.mine === LIST_ALL ? allSymbols(lists) : lists.find(l => l.id === f.mine)?.items ?? []), [f.mine, watch, lists]), plain = useMemo(() => screen(rows, f, mine), [rows, f, mine]), tech = f.tech, { every } = tech, turn = (v: Partial<TechFilters>) => put({ tech: { ...tech, ...v } });
  // 指标和脚本要一个个品种取 K 线来算，所以先用别的条件筛，再算成交额最高的那些
  const [got, setGot] = useState<Got>({ techs: {}, scripts: {} }), [scanBad, setScanBad] = useState(''), { found: kept, ask, cover } = useMemo(() => sift(plain, f, got), [plain, f, got]), asking = useRef(ask); asking.current = ask;
  const work = ask.symbols.length > 0 || ask.scripts.some(s => s.symbols.length > 0), kinds = JSON.stringify([ask.every, ask.scripts.map(s => s.key)]);
  useEffect(() => {
    if (!work) return; const gone = new AbortController(); let timer = 0;
    const load = async () => {
      let left = 0; if (document.hidden) left = 1; else try {
        const { every, symbols, scripts: codes } = asking.current, techs: Got['techs'] = {}, ran: Got['scripts'] = {};
        await Promise.all([...every.map(async e => { const r = techs[e] = await scan(symbols, e, gone.signal); left += r.left; }), ...codes.filter(s => s.symbols.length).map(async s => { const r = ran[s.key] = await scanScript(s.script, s.symbols, s.every, gone.signal); left += r.left; })]);
        setGot({ techs, scripts: ran }); setScanBad('');
      } catch (e) { if (gone.signal.aborted) return; left = 1; setScanBad((e as Error).message); }
      if (!gone.signal.aborted) timer = window.setTimeout(load, left ? 1500 : 30_000);
    };
    void load(); return () => { gone.abort(); clearTimeout(timer); };
  }, [work, kinds, f.kind, f.move, f.floor, f.mine, f.text, f.rules]);
  const found = useMemo(() => screen(kept, f, mine), [kept, f, mine]), [gone, setGone] = useState<Rule[]>([]), /** 用脚本筛以前的条件 */ [before, setBefore] = useState<Filters | null>(null), queued = useMemo(() => new Set(ask.symbols), [ask]), ready = f.rules.filter(ruleReady).length;
  useEffect(() => { if (!wanted) return; setGone([]); setBefore(o => o ?? f); setF(screenWith(wanted)); setMost(PAGE); onAsked(); }, [wanted]);
  // 脚本里没写提醒的，等它算出有哪些线，先选第一条
  useEffect(() => { if (!before) return; const n = f.rules.findIndex(r => r.what === 'script' && !r.out), r = f.rules[n], line = r?.what === 'script' ? got.scripts[scriptKey(r)]?.lines[0] : undefined; if (r?.what === 'script' && line) put({ rules: f.rules.map((x, i) => i === n ? { ...r, out: `l:${line.key}`, outName: line.name } : x) }); }, [got, before]);
  const slow = ask.every.length > 0 || ask.scripts.length > 0, left = ask.every.reduce((n, e) => n + (got.techs[e]?.left ?? ask.symbols.length), 0) + ask.scripts.reduce((n, s) => n + (got.scripts[s.key]?.left ?? s.symbols.length), 0);
  const columns = tech.on ? [...COLUMNS.slice(0, 2), ...TECH_COLUMNS, ...COLUMNS.slice(4)] : COLUMNS;
  // 条件里看的数，表里还没有的另外放一列
  const extra = f.rules.filter((r): r is Exclude<Rule, { is: string }> => ruleReady(r) && !('is' in r) && !(r.what === 'script' && r.out.startsWith('s:')) && (r.what === 'script' || 'every' in FIELDS[r.what] && !(tech.on && r.every === every && TECH_KEYS.includes(r.what as SortKey))));
  const groups = useMemo(() => f.merge ? merged(found) : found.map(row => ({ row, rest: [] as ScreenRow[], key: row.i.id })), [found, f.merge]), lines = groups.slice(0, most).flatMap(g => [{ r: g.row, more: g.rest.length, key: g.key, sub: false }, ...opened.has(g.key) ? g.rest.map(r => ({ r, more: 0, key: g.key, sub: true })) : []]), flip = (key: string) => setOpened(o => { const next = new Set(o); if (!next.delete(key)) next.add(key); return next; });
  const leads = groups.map(g => g.row), ups = leads.filter(r => r.change > 0).length, downs = leads.filter(r => r.change < 0).length, on = countOf(f);
  /** 照刚才的快慢估还要多久 */
  const pace = useRef({ left: 0, at: 0, rest: 0 }); if (!left) pace.current = { left: 0, at: 0, rest: 0 }; else if (!pace.current.at || left > pace.current.left) pace.current = { left, at: Date.now(), rest: 0 }; else if (left < pace.current.left && Date.now() - pace.current.at > 5000) pace.current = { left, at: Date.now(), rest: (Date.now() - pace.current.at) / (pace.current.left - left) * left }; const { rest } = pace.current;
  return <section ref={panel} className={`pine screener ${tall ? 'tall' : ''}`} style={{ height }} aria-label="筛选器">
    <div className="grip" role="separator" aria-orientation="horizontal" aria-label="调整筛选器高度" aria-valuenow={height} tabIndex={0} onPointerDown={drag} onKeyDown={e => { const d = { ArrowUp: 20, ArrowDown: -20 }[e.key]; if (d) { e.preventDefault(); resize(height + d); } }} />
    <div className="ph"><h2>筛选器</h2><span className="mute" role="status">{board ? <>{groups.length} 个，涨 {ups}，跌 {downs}</> : error ? '' : '正在取行情'}</span>{on > 0 && <span className="fon" role="status">现在有 {on} 个条件<button className="textlink" onClick={() => { setGone([]); setBefore(null); setF(o => ({ ...FIRST, sort: o.sort, down: o.down, map: o.map, merge: o.merge })); setMost(PAGE); }}>全部去掉</button></span>}<span className="grow" /><button className="b ic" aria-pressed={tall} aria-label={tall ? '缩回图的下面' : '放大，盖住图'} title={tall ? '缩回图的下面' : '放大，盖住图'} onClick={() => setTall(!tall)}><Icon name={tall ? 'shrink' : 'grow'} /></button><button className="b ic" aria-label="关闭筛选器" title="关闭" onClick={onClose}><Icon name="close" /></button></div>
    <div className="sbar">
      <input type="search" value={f.text} placeholder="代码或名称" aria-label="搜代码或名称" onChange={e => put({ text: e.target.value })} />
      <div className="choice" role="group" aria-label="种类">{(Object.keys(KINDS) as Kind[]).map(k => <button key={k} className={k === f.kind ? 'on' : ''} aria-pressed={k === f.kind} onClick={() => put({ kind: k })}>{KINDS[k]}</button>)}</div>
      <label>涨跌<select value={f.move} onChange={e => put({ move: e.target.value as MoveFilter })}>{Object.entries(MOVES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
      <label>成交额<select value={f.floor} onChange={e => put({ floor: +e.target.value })}>{Object.entries(FLOORS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
      <label>范围<select className="scope" value={f.mine} onChange={e => put({ mine: e.target.value })}><option value="">全部品种</option><option value={LIST_NOW}>正在看的自选表</option>{lists.length > 1 && <option value={LIST_ALL}>全部自选表</option>}{lists.length > 1 && <optgroup label="自选表">{lists.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</optgroup>}{f.mine && f.mine !== LIST_NOW && f.mine !== LIST_ALL && !lists.some(l => l.id === f.mine) && <option value={f.mine}>已删除的自选表</option>}</select></label>
      <button className={`b text ${tech.on ? 'on' : ''}`} aria-pressed={tech.on} title="按 RSI、均线、MACD、布林带、新高新低、放量和技术评级筛" onClick={() => put({ tech: { ...tech, on: !tech.on }, ...(tech.on && TECH_KEYS.includes(f.sort) && { sort: 'turnover', down: true }) })}><Icon name="indicator" />技术指标</button>
      <button className={`b text ${f.rules.length ? 'on' : ''}`} aria-expanded={f.rules.length > 0 && f.open} title={!f.rules.length ? '自己填数值，用不同周期的指标，或者用自己的 Pine 脚本筛' : f.open ? '收起来，条件照样有效' : '展开'} onClick={() => { setGone([]); put(f.rules.length ? { open: !f.open } : { rules: [NEW], open: true }); }}><Icon name="edit" />自定义条件{f.rules.length > 0 && <span className="count">{ready}</span>}{f.rules.length > 0 && <Icon name={f.open ? 'up' : 'down'} />}</button>
      <ScreenMenu now={f} onUse={v => { setGone([]); setF(o => ({ ...v, text: '', map: o.map, open: o.open })); setMost(PAGE); }} />
      <button className={`b text ${f.merge ? 'on' : ''}`} aria-pressed={f.merge} title="同一个品种在几家交易所都有时，只列成交额最高的那一家，别的点数字展开" onClick={() => put({ merge: !f.merge })}><Icon name="group" />合并同一品种</button>
      <div className="choice view" role="group" aria-label="怎么看">{([[false, '列表'], [true, '热力图']] as const).map(([v, t]) => <button key={t} className={v === f.map ? 'on' : ''} aria-pressed={v === f.map} onClick={() => put({ map: v })}>{t}</button>)}</div>
    </div>
    {before && <p className="note cleared" role="status">正在用脚本筛自选表{f.rules.some(r => r.what === 'script' && !r.out) && '，在下面选看脚本的哪一样'}。<button className="textlink" onClick={() => { setF({ ...before, text: '' }); setBefore(null); }}>恢复原来的条件</button><button className="b ic" aria-label="不用恢复" title="不用恢复" onClick={() => setBefore(null)}><Icon name="close" /></button></p>}
    {tech.on && <div className="sbar tech">
      <label>周期<select value={every} onChange={e => turn({ every: e.target.value as TechFilters['every'] })}>{SCAN_INTERVALS.map(i => <option key={i} value={i}>{intervalLabel(i)}</option>)}</select></label>
      <Pick name="RSI" all={RSIS} value={tech.rsi} onPick={rsi => turn({ rsi })} /><Pick name="均线" all={MAS} value={tech.ma} onPick={ma => turn({ ma })} /><Pick name="MACD" all={MACDS} value={tech.macd} onPick={macd => turn({ macd })} /><Pick name="布林带" all={BANDS} value={tech.band} onPick={band => turn({ band })} /><Pick name="新高新低" all={PEAKS} value={tech.peak} onPick={peak => turn({ peak })} /><Pick name="放量" all={SURGES} value={tech.surge} onPick={surge => turn({ surge })} /><Pick name="技术评级" all={GRADES} value={tech.grade} onPick={grade => turn({ grade })} />
    </div>}
    {f.rules.length > 0 && f.open && <ScreenRules rules={f.rules} any={f.any} scripts={scripts} got={got.scripts} onAny={any => put({ any })} onClear={() => { setGone(f.rules); put({ rules: [] }); }} onChange={rules => { if (!rules.length) setGone(f.rules); put({ rules }); }} />}
    {!f.rules.length && gone.length > 0 && <p className="note cleared" role="status">清空了 {gone.length} 个自定义条件。<button className="textlink" onClick={() => { put({ rules: gone, open: true }); setGone([]); }}>撤销</button></p>}
    {slow && board && <p className={`note scanning ${scanBad ? 'bad' : ''}`} role="status">{scanBad ? `没有算成，会自动重试：${scanBad}` : <><b>{groups.length} 个符合</b>{cover.tech && <Covered what="指标" c={cover.tech} />}{cover.script && <Covered what="脚本" c={cover.script} />}{left > 0 && <span>正在算{rest > 0 && `，大约还要 ${rest < 55_000 ? '不到 1 分钟' : `${Math.ceil(rest / 60_000)} 分钟`}`}</span>}</>}</p>}
    {(error || !!board?.failed.length) && <p className="note bad" role="alert">{error ? `行情没有取到，会自动重试：${error}` : `${board!.failed.map(p => PROVIDER_LABEL[p] ?? p).join('、')} 的行情这次没取到，显示的可能是之前的。`}</p>}
    {board && !found.length ? <p className="note">{slow && left ? '正在算，算好一个就显示一个。' : '没有符合条件的品种，放宽条件再试试。'}</p> : f.map ? <HeatMap rows={found} active={active} onPick={onPick} onList={() => put({ map: false })} /> : <div className="scroll stable"><table>
      <thead><tr><th aria-sort={f.sort === 'code' ? f.down ? 'descending' : 'ascending' : undefined}><button onClick={() => put({ sort: 'code', down: f.sort === 'code' ? !f.down : false })}>品种{f.sort === 'code' && <Icon name={f.down ? 'down' : 'up'} />}</button></th>
        {columns.map(([k, name, tip]) => <th key={k} title={tip || undefined} aria-sort={f.sort === k ? f.down ? 'descending' : 'ascending' : undefined}><button onClick={() => put({ sort: k, down: f.sort === k ? !f.down : true })}>{name}{f.sort === k && <Icon name={f.down ? 'down' : 'up'} />}</button></th>)}{extra.map((r, n) => <th key={`x${n}`} title={ruleText(r)}>{r.what === 'script' ? r.outName : `${everyName(r.every)} ${FIELDS[r.what].name}`}</th>)}</tr></thead>
      <tbody>{lines.map(({ r, more, key, sub }) => { const { i, q } = r, none = <span className="mute">无</span>, blank = (key: ScanInterval) => <span className="mute">{Object.hasOwn(got.techs[key]?.rows ?? {}, i.id) ? '无' : queued.has(i.id) ? '在算' : '没算'}</span>, wait = blank(every); return <tr key={i.id} className={`${i.id === active ? 'on' : ''} ${sub ? 'kin' : ''}`}>
        <td><div className="sname"><Star on={watch.has(i.id)} label={i.code} hint={['加到自选', '从自选移除']} onClick={() => onToggle(i.id)} /><button onClick={() => onPick(i.id)} title={`打开 ${i.code}`}><Badge code={i.code} id={i.id} /><span><b>{i.code}</b><small>{i.name !== i.code && `${i.name} · `}{sourceOf(i.id)}</small></span></button>{more > 0 && <button className="gmore" aria-expanded={opened.has(key)} aria-label={`${i.code} 还有 ${more} 个来源`} title={opened.has(key) ? '收起' : '看别的交易所'} onClick={() => flip(key)}>+{more}<Icon name={opened.has(key) ? 'up' : 'down'} /></button>}</div></td>
        <td>{fixed(q.last, i.pricePrecision)}</td><td className={tone(r.change)}>{signed(r.change)}%</td>{tech.on ? <><td>{r.tech?.rsi === undefined ? wait : fixed(r.tech.rsi, 1)}</td><td className={r.tech?.off20 === undefined ? '' : tone(r.tech.off20)}>{r.tech?.off20 === undefined ? wait : `${signed(r.tech.off20)}%`}</td><td>{r.tech?.band === undefined ? wait : `${Math.round(r.tech.band)}%`}</td><td>{r.tech?.surge === undefined ? wait : `${fixed(r.tech.surge, 1)} 倍`}</td><td className={r.tech?.grade === undefined ? '' : tone(r.tech.grade)}>{r.tech?.grade === undefined ? wait : GRADE_LABEL[r.tech.grade]}</td></> : <><td>{r.swing === undefined ? none : `${fixed(r.swing, 2)}%`}</td><td>{r.place === undefined ? none : `${Math.round(r.place)}%`}</td></>}<td>{Number.isNaN(r.turnover) ? none : compact(r.turnover)}</td><td className={r.funding === undefined ? '' : tone(r.funding)}>{r.funding === undefined ? none : `${signed(r.funding, 4)}%`}</td>{extra.map((c, n) => { const v = ruleValue(c, r), unit = c.what === 'script' ? '' : FIELDS[c.what].unit; return <td key={`x${n}`}>{v === undefined ? c.what === 'script' ? <span className="mute">{Object.hasOwn(got.scripts[scriptKey(c)]?.rows ?? {}, i.id) ? '无' : '在算'}</span> : blank(c.every) : `${c.what === 'script' ? +v.toPrecision(7) : fixed(v, 2)}${unit === '%' ? '%' : unit && ` ${unit}`}`}</td>; })}
      </tr>; })}</tbody>
    </table>{groups.length > most && <button className="b text more" onClick={() => setMost(n => n + PAGE)}>再显示 {Math.min(PAGE, groups.length - most)} 个</button>}</div>}
  </section>;
}
/** 一共几个，算到哪了，有没有没算到的 */
function Covered({ what, c }: { what: string; c: Cover }) {
  return <span title={`${what}一次最多算成交额最高的 ${what === '脚本' ? MAX_SCRIPT_SCAN : MAX_SCAN} 个。没算成的多半是上市太短，K 线不够。`}>{what}：候选 {c.all} 个，算好 {c.done}{c.left > 0 && `，还剩 ${c.left}`}{c.failed > 0 && `，没算成 ${c.failed}`}{c.skipped > 0 && <em>，还有 {c.skipped} 个成交额太低，没有算。加上种类或成交额条件，候选变少就都能算到</em>}</span>;
}
/** 块越大成交额越高，颜色越深涨跌越多，5% 到顶 */
function HeatMap({ rows, active, onPick, onList }: { rows: readonly ScreenRow[]; active: SymbolId; onPick: (id: SymbolId) => void; onList: () => void }) {
  const box = useRef<HTMLDivElement>(null), [size, setSize] = useState({ w: 0, h: 0 }), seen = new Set<string>(), top = rows.filter(r => r.turnover > 0).sort((a, b) => b.turnover - a.turnover).filter(r => { const k = `${kindOf(r.i)} ${r.i.underlying}`; return !seen.has(k) && !!seen.add(k); }).slice(0, TILES);
  useEffect(() => { const o = new ResizeObserver(([e]) => setSize({ w: e!.contentRect.width, h: e!.contentRect.height })); o.observe(box.current!); return () => o.disconnect(); }, []);
  // 开方以后再排，不然最大的几个会占满
  return <><div className="heat" ref={box}>{tiles(top, r => Math.sqrt(r.turnover), size.w, size.h).map(({ item: r, x, y, w, h }) => <button key={r.i.id} className={r.i.id === active ? 'on' : ''} style={{ left: x, top: y, width: Math.max(0, w - 2), height: Math.max(0, h - 2), background: `color-mix(in srgb,var(${r.change >= 0 ? '--up' : '--down'}) ${Math.round(12 + Math.min(1, Math.abs(r.change) / 5) * 58)}%,var(--raise))` }} title={`${r.i.code}（${sourceOf(r.i.id)}）\n现价 ${fixed(r.q.last, r.i.pricePrecision)}\n24h 涨跌 ${signed(r.change)}%\n24h 成交额 ${compact(r.turnover)} 美元`} onClick={() => onPick(r.i.id)}>{w > 44 && h > 30 && <><b>{r.i.code}</b><span>{signed(r.change)}%</span></>}</button>)}</div>
    <p className="note">成交额最高的 {top.length} 个。块越大成交额越高，颜色越深涨跌越多。同一个品种有几个市场时只放成交额最高的。点一下打开。{rows.length > top.length && <button className="textlink" onClick={onList}>在列表里看全部 {rows.length} 个</button>}</p></>;
}
