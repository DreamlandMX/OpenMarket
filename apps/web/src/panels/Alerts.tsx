import { inputOf } from '../lib/alerts.ts';
import { ALERT_SORTS, arrangeAlerts, forEach, isAlertSort, MAX_POPS, popsNow, type AlertSort } from '../lib/alertList.ts';
import { useAside } from '../ui/aside.ts';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { alertText, comma, PRICE_LINE, canOwn, isMixed, shortest, HOURS_LABEL, INTERVALS, fitsList, isChannel, isEvent, isMove, isTimeless, MAX_LIST_ALERTS, MAX_LIST_WATCHED, isTone, isUsStock, needsScript, MAX_CONDITIONS, MAX_MESSAGE, PLACEHOLDERS, rulesOf, ruleText, sortIntervals, TONES, TONE_SECONDS, WHEN_LABEL, type Tone, type Alert, type AlertEvent, type AlertHours, type AlertRule, type AlertWhen, type Instrument, type Interval, type Script, type SymbolId, type Drawing, type WatchList } from '@om/shared';
import type { Added } from '../chart/indicators.ts';
import type { Alerts } from '../lib/alerts.ts';
import { getRemind, putRemind, clearEvents, deleteAlert, playTone, putAlert, stopTone, testAlert } from '../lib/api.ts';
import { seconds, showDay } from '../lib/dates.ts';
import { feed } from '../lib/feed.ts';
import { fixed, intervalLabel, sourceOf } from '../lib/labels.ts';
import { Check } from '../ui/Check.tsx';
import { Badge, Icon } from '../ui/Icon.tsx';
import { ContextMenu } from '../ui/ContextMenu.tsx';
import { Menu } from '../ui/Menu.tsx';
import { Tabs, useTab } from '../ui/Tabs.tsx';
import { Condition, draftOf, draftOn, draftOnDrawing, draftOnScript, fitList, ruleOf, type Draft, type Source } from './Condition.tsx';
import type { PineLines } from '../pine/looks.ts';
import { SentTo, useSent } from './Outside.tsx';
import { Expiry } from './Expiry.tsx';

type Pick = (symbol: SymbolId, interval: Interval) => void;
const itemsOf = (l: WatchList) => l.items.filter(s => !s.startsWith('#')), countOf = (l: WatchList) => itemsOf(l).length;
const clock = (t: number) => `${showDay(t, false, false)} ${seconds(t)}`;

const SORT = 'om.alertsort';
export function AlertPanel({ active, state, instruments, lists, onNew, onEdit, onPick, onList, onDropped }: { /** 删掉以后，给用户放回来的机会 */ onDropped?: (a: Alert) => void; /** 图上正在看的品种 */ active: Instrument | undefined; lists: readonly WatchList[]; /** 打开一张自选表 */ onList: (id: string) => void; state: Alerts; instruments: Map<SymbolId, Instrument>; onNew: () => void; onEdit: (a: Alert) => void; onPick: Pick }) {
  const [error, setError] = useState(''), [sent, setSent] = useState(''), [tab, pick] = useTab('om.alerttab', ['list', 'log'] as const);
  // 打开记录就算看过了；刚建好的提醒要看得到
  const { seen, events, fresh } = state, count = state.alerts.length, before = useRef(count); useEffect(() => { if (tab === 'log') seen(); }, [tab, events, seen]);
  useEffect(() => { if (state.loaded && count > before.current && before.current > 0) pick('list'); before.current = count; }, [count, state.loaded]);
  const [sentLogs] = useSent(tab === 'log'), sentOf = new Map(sentLogs.flatMap(l => l.event === undefined ? [] : [[l.event, l] as const]));
  const run = (job: Promise<unknown>) => { setError(''); job.catch(e => setError((e as Error).message)); };
  const turned = (a: Alert) => { const { until, ...rest } = inputOf(a); return putAlert({ ...rest, on: !a.on, ...(until !== undefined && (a.on || until > Date.now()) && { until }) }); }, toggle = (a: Alert) => run(turned(a));
  const code = (id: SymbolId) => instruments.get(id)?.code ?? id;
  const status = (a: Alert) => a.error ? '出错' : a.on ? '运行中' : a.until !== undefined && a.until <= Date.now() ? '已到期' : a.hit !== undefined && a.when === 'once' ? '响过了，已停' : a.hit !== undefined ? '响过，后来手动停的' : '手动停的';
  const [text, setText] = useState(''), [mine, setMine] = useState(false), [sort, setSort] = useState<AlertSort>(() => { const v = localStorage.getItem(SORT); return isAlertSort(v) ? v : 'new'; }), [asking, setAsking] = useState(false), [busy, setBusy] = useState(''), /** 刚才一起暂停的，能一次开回来 */ [paused, setPaused] = useState<readonly string[]>([]);
  const whoOf = (a: Alert) => a.list ? lists.find(l => l.id === a.list)?.name ?? '已删除的自选表' : code(a.symbol), going = state.alerts.filter(a => a.on), idle = state.alerts.filter(a => !a.on), back = idle.filter(a => paused.includes(a.id));
  const shown = arrangeAlerts(state.alerts, { text, sort, only: mine && active ? active.id : '' }, a => `${whoOf(a)} ${a.list ? '' : a.symbol} ${a.name ?? ''} ${a.note ?? ''} ${alertText(a)} ${intervalLabel(a.interval)} ${status(a)}`, whoOf, (a, id) => !!lists.find(l => l.id === a.list)?.items.includes(id)), narrowed = shown.length !== count;
  /** 右键点的是哪一条 */
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null), here = menu && state.alerts.find(a => a.id === menu.id);
  const pauseAll = () => { setPaused(going.map(a => a.id)); many('正在暂停', going, turned); }, startAll = () => { setPaused([]); many('正在启用', idle, turned); };
  /** 照着新建一条，编号是新的，在窗口里点了新建才算 */
  const copy = (a: Alert) => { const { until, ...rest } = inputOf(a); onEdit({ ...rest, ...(until !== undefined && until > Date.now() && { until }), id: crypto.randomUUID(), created: Date.now() }); };
  const many = (what: string, all: readonly Alert[], job: (a: Alert) => Promise<unknown>) => { setAsking(false); setError(''); setBusy(what); void forEach(all, job).then(no => { setBusy(''); if (no) setError(no); }); };
  return <section className="panel alerts" aria-label="提醒">
    <Tabs label="切换" value={tab} onPick={pick} items={[{ id: 'list', name: '提醒' }, { id: 'log', name: '记录', badge: tab === 'log' ? 0 : fresh }]} />
    <div className="ph">{tab === 'log' ? <><h2 className="mute">{events.length} 条记录</h2>{events.length > 0 && <button className="b" onClick={() => run(clearEvents())}>清空</button>}</> : <><h2 className="mute" role="status">{busy || (narrowed ? `${shown.length} / ${count} 条提醒` : `${count} 条提醒`)}</h2>
      <button className="b" title="发一条桌面通知，看看能不能收到" onClick={() => { setSent('正在发送'); testAlert().then(r => setSent(r.error ? '' : '已发送，请看屏幕右下角'), e => { setSent(''); setError((e as Error).message); }); }}>测试通知</button>
      <Menu label="排序和一起改" width={248} className="ic" trigger={<Icon name="dots" />}>{close => <><h4>排序</h4>{(Object.entries(ALERT_SORTS) as [AlertSort, string][]).map(([k, name]) => <div key={k} className={`item slim ${k === sort ? 'on' : ''}`}><button aria-pressed={k === sort} onClick={() => { setSort(k); localStorage.setItem(SORT, k); close(); }}><span>{name}</span></button></div>)}<hr />
        <div className="item slim"><button disabled={!going.length || !!busy} onClick={() => { close(); pauseAll(); }}><Icon name="pause" /><span>暂停全部{going.length > 0 && `（${going.length} 条）`}</span></button></div>
        <div className="item slim"><button disabled={!idle.length || !!busy} onClick={() => { close(); startAll(); }}><Icon name="play" /><span>全部重新启用{idle.length > 0 && `（${idle.length} 条）`}</span></button></div>
        <div className="item slim"><button disabled={!idle.length || !!busy} onClick={() => { close(); setAsking(true); }}><Icon name="trash" /><span>删除全部没在运行的{idle.length > 0 && `（${idle.length} 条）`}</span></button></div></>}</Menu>
      <button className="b ic" onClick={onNew} aria-label="新建提醒" title="新建提醒"><Icon name="plus" /></button></>}
    </div>
    {tab === 'list' && count > 0 && <div className="afind"><input type="search" value={text} placeholder="搜品种、名字或条件" aria-label="搜提醒" onChange={e => setText(e.target.value)} /><button className={`b ${mine ? 'on' : ''}`} aria-pressed={mine} disabled={!active} title={active ? `只看 ${active.code} 的提醒` : undefined} onClick={() => setMine(!mine)}>只看当前品种</button></div>}
    {tab === 'list' && asking && <div className="aask" role="alertdialog" aria-label="确认删除"><p>删除 {idle.length} 条没在运行的提醒？已停用、已触发和已到期的都算。删掉以后不能撤销。</p><button className="b" autoFocus onClick={() => setAsking(false)}>不删</button><button className="primary" onClick={() => many('正在删除', idle, a => deleteAlert(a.id))}>删除 {idle.length} 条</button></div>}
    {tab === 'list' && !busy && back.length > 0 && <div className="aask"><p>刚才暂停了 {back.length} 条。</p><button className="b" onClick={() => setPaused([])}>不用了</button><button className="primary" onClick={() => { setPaused([]); many('正在开启', back, turned); }}>全部开回来</button></div>}
    <div className="scroll">
      {(error || state.error) && <p className="note bad" role="alert">{error || state.error}</p>}
      {state.toast ? <p className="note bad" role="alert">{state.toast}</p> : sent && <p className="note" role="status">{sent}</p>}
      {tab === 'list' && state.gap && state.gap.to - state.gap.from >= 60_000 && Date.now() - state.gap.to < 864e5 && <p className="note" role="status">{`${clock(state.gap.from).slice(5, -3)} 到 ${clock(state.gap.to).slice(5, -3)} 行情中断，没有在看。`}{state.gap.hits ? `补查到 ${state.gap.hits} 条到过价，写在记录里。` : '能补查的都没有到过价。'}{state.gap.left > 0 && `有 ${state.gap.left} 条没法补查。`}</p>}
      {tab === 'list' && state.loaded && !state.alerts.length && <p className="note">还没有提醒。点加号新建，条件满足时会弹出桌面通知，网页关掉也有效。</p>}
      {tab === 'list' && count > 0 && !shown.length && <p className="note">没有符合的提醒。</p>}
      {tab === 'list' && <ul>{shown.map(a => { const list = a.list ? lists.find(l => l.id === a.list) : undefined, total = list ? countOf(list) : 0, left = list ? itemsOf(list).slice(MAX_LIST_WATCHED) : [], told = Object.values(a.marks ?? {}).filter(m => m[0]).length, who = a.list ? `${list?.name ?? '已删除的自选表'}` : code(a.symbol), all = alertText(a), text = a.name || a.note || all, s = status(a); return <li key={a.id} className={`arow ${a.on ? '' : 'off'}`} onContextMenu={e => { e.preventDefault(); setMenu({ id: a.id, x: e.clientX, y: e.clientY }); }}>
        <button className="amain" onClick={() => a.list ? list && onList(list.id) : onPick(a.symbol, a.interval)} title={a.list ? `打开自选表 ${who}` : `打开 ${who} 的图表`}>
          <span><b>{who}</b> <span className="mute">{a.list && `监控 ${total - left.length}／${total}，`}{intervalLabel(a.interval)}</span><em className={a.error ? 'bad' : a.on ? 'up' : ''}>{s}</em></span>
          <span className="atext">{text}</span>
          <small className="mute">{text !== all && `${all}，`}{a.list && a.when === 'once' ? '每个品种一次' : WHEN_LABEL[a.when]}{a.list && told > 0 && `，${told} 个提醒过`}{a.until !== undefined && `，${clock(a.until).slice(0, -3)} 到期`}</small>
          {a.error && <small className="bad" role="alert">{a.error}</small>}
        </button>
        {left.length > 0 && <details className="uncov"><summary>还有 {left.length} 个没盯</summary><p>一条提醒只盯表里最前面的 {MAX_LIST_WATCHED} 个。把想盯的拖到前面，或者分成两张表。</p><p>{left.map(code).join('、')}</p></details>}
        <span className="acts">
          <button aria-label={`${a.on ? '停用' : '启用'} ${text}`} title={a.on ? '停用' : '启用'} onClick={() => toggle(a)}><Icon name={a.on ? 'pause' : 'play'} /></button>
          <button aria-label={`编辑 ${text}`} title="编辑" onClick={() => onEdit(a)}><Icon name="edit" /></button>
          <button aria-label={`删除 ${text}`} title="删除" onClick={() => run(deleteAlert(a.id).then(() => onDropped?.(a)))}><Icon name="close" /></button>
        </span>
      </li>; })}</ul>}
      {tab === 'log' && !state.events.length && <p className="note">还没有触发过。提醒触发后，时间和价格会记在这里。</p>}
      {tab === 'log' && <ul>{state.events.map(e => <li key={e.id} className="arow"><button className="amain" onClick={() => onPick(e.symbol, e.interval)} title={`打开 ${code(e.symbol)} 的图表`}>
          <span className="atext">{e.title}</span>{e.text && <small className="atext">{e.text}</small>}
          <small className="mute">{clock(e.time)}，价格 {fixed(e.price, instruments.get(e.symbol)?.pricePrecision ?? 2)}</small>
          {sentOf.has(e.id) && <SentTo log={sentOf.get(e.id)!} />}
        </button></li>)}</ul>}
    </div>
    {menu && here && <ContextMenu key={`${menu.id} ${menu.x} ${menu.y}`} x={menu.x} y={menu.y} label="提醒" onClose={() => setMenu(null)} items={[
      { icon: here.on ? 'pause' : 'play', label: here.on ? '停用' : '启用', off: !!busy, run: () => toggle(here) }, { icon: 'edit', label: '编辑', run: () => onEdit(here) }, { icon: 'copy', label: '复制一条', run: () => copy(here) }, { icon: 'trash', label: '删除', run: () => run(deleteAlert(here.id).then(() => onDropped?.(here))) },
      { icon: 'play', label: '全部重新启用', line: true, off: !idle.length || !!busy, run: startAll }, { icon: 'pause', label: '暂停全部', off: !going.length || !!busy, run: pauseAll }, { icon: 'trash', label: '删除全部没在运行的', off: !idle.length || !!busy, run: () => setAsking(true) }]}><h3>{whoOf(here)}</h3></ContextMenu>}
  </section>;
}

/** 桌面通知发不出去时，页面自己响一声 */
function beep(volume: number) {
  if (volume <= 0) return;
  try {
    const c = new AudioContext(), o = c.createOscillator(), g = c.createGain(), t = c.currentTime;
    o.frequency.value = 880; g.gain.setValueAtTime(0.15 * (volume / 100) ** 2, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    o.connect(g).connect(c.destination); o.start(); o.stop(t + 0.5); o.onended = () => void c.close();
  } catch { /* 没有声音设备 */ }
}
/** 提醒触发时从左下角弹出来，一直留到点掉。最新的在最前面，多了叠起来，可以全部展开 */
export function AlertPopups({ instruments, alerts, toast, volume, hide, onPick, onEdit }: { volume: number; /** 过一会儿自己收起来 */ hide: boolean; instruments: Map<SymbolId, Instrument>; alerts: Alert[]; toast: string; onPick: Pick; onEdit: (a: Alert) => void }) {
  const [list, setList] = useState<AlertEvent[]>([]), [all, setAll] = useState(false), broken = useRef({ toast, alerts, volume, hide }); broken.current = { toast, alerts, volume, hide };
  const drop = (id: number) => setList(l => l.filter(e => e.id !== id)), hush = () => void stopTone().catch(() => {});
  useEffect(() => { const timers = new Set<number>(), off = feed.fired.on(e => { if (e.quiet) return; setList(l => [e, ...l].slice(0, MAX_POPS)); const a = broken.current.alerts.find(x => x.id === e.alert); if (broken.current.toast && a?.sound && !a.tone) beep(broken.current.volume);
    // 声音还在响的时候不收
    if (broken.current.hide) timers.add(window.setTimeout(() => drop(e.id), Math.max(12, (a?.sound && a.tone && a.seconds || 0) + 2) * 1000)); }); return () => { off(); timers.forEach(clearTimeout); }; }, []);
  useEffect(() => { if (list.length < 2) setAll(false); }, [list.length]); if (!list.length) return null;
  const { shown, more } = popsNow(list, all);
  return <div className="pops" role="status">
    {list.length > 1 && <div className="popall"><button className="more" aria-expanded={all} onClick={() => setAll(v => !v)}>{all ? '收起' : <>显示更多<span>{more > 99 ? '99+' : more}</span></>}</button><button className="shut" aria-label="全部关闭，声音也停掉" title="全部关闭，声音也停掉" onClick={() => { setList([]); hush(); }}><Icon name="close" /></button></div>}
    <div className={`poplist ${more ? 'stack' : ''}`}>{shown.map(e => { const i = instruments.get(e.symbol), a = alerts.find(x => x.id === e.alert); return <article key={e.id} className="pop">
      <span className="popside"><Icon name="bell" /></span>
      <div className="popbody">
        <header><b>提醒</b><button className="popsym" title="在图上打开" onClick={() => onPick(e.symbol, e.interval)}><Badge code={i?.code ?? e.symbol} id={e.symbol} />{i?.code ?? e.symbol}</button><button className="b ic" aria-label="关闭，声音也停掉" title="关闭，声音也停掉" onClick={() => { drop(e.id); hush(); }}><Icon name="close" /></button></header>
        <p>{e.title}{e.text && e.text !== e.title && <><br />{e.text}</>}</p>
        <footer>{a ? <button onClick={() => onEdit(a)}>编辑提醒</button> : <button onClick={() => onPick(e.symbol, e.interval)}>在图上打开</button>}<span>{fixed(e.price, i?.pricePrecision ?? 2)}</span><time>{seconds(e.time)}</time></footer>
      </div></article>; })}</div>
  </div>;
}

/** system 是以前建的提醒，用 Windows 自己的通知声 */
type Ring = Tone | 'system';
const lasting = (n: number) => n === 0 ? '一次' : n === 60 ? '1 分钟' : `${n} 秒`;
const RING = 'om.ring';
const WHEN_ABOUT: Record<AlertWhen, string> = { once: '条件满足时提醒一次，之后停用', bar: '一根 K 线里最多提醒一次', close: '等 K 线收盘后再判断', minute: '满足时提醒，一分钟最多一次' };
/** 新建时用上次的通知设置 */
interface Told { desktop: boolean; popup: boolean; sound: boolean; ring: Ring; seconds: number; hours: AlertHours | ''; /** 也发到邮箱、手机这些地方 */ away: boolean }
function lastTold(): Told {
  let v: Partial<Record<keyof Told, unknown>> = {}; try { v = JSON.parse(localStorage.getItem(RING) ?? '{}') ?? {}; } catch { /* 存坏了就用默认 */ }
  return { desktop: v.desktop !== false, popup: v.popup !== false, sound: v.sound !== false && v.ring !== 'off', ring: isTone(v.ring) ? v.ring : 'chime', seconds: TONE_SECONDS.includes(v.seconds as number) ? v.seconds as number : 3, hours: typeof v.hours === 'string' && Object.hasOwn(HOURS_LABEL, v.hours) ? v.hours as AlertHours : '', away: v.away === true };
}
const toldOf = (a: Alert): Told => ({ desktop: a.desktop !== false, popup: a.popup !== false, sound: a.sound, ring: a.tone ?? 'system', seconds: a.seconds === undefined || !TONE_SECONDS.includes(a.seconds) ? 3 : a.seconds, hours: a.hours ?? '', away: a.away === true });
const toldText = (t: Told) => `${[t.desktop && '桌面', t.popup && '网页', t.sound && '声音', t.away && '外部'].filter(Boolean).join('、') || '只记在记录里'}${t.hours && `，${HOURS_LABEL[t.hours]}`}`;

/** 通知设置单独一页，点应用才生效 */
function Notices({ value, onSetup, onApply, onBack, onClose }: { value: Told; /** 去填邮箱这些 */ onSetup: () => void; onApply: (t: Told) => void; onBack: () => void; onClose: () => void }) {
  const [t, setT] = useState(value), [heard, setHeard] = useState<string | null>(null), playing = useRef(false), put = (v: Partial<Told>) => setT(x => ({ ...x, ...v }));
  const hush = () => { if (playing.current) void stopTone().catch(() => {}); };
  useEffect(() => hush, []);
  const hear = () => { if (playing.current) return hush(); if (!isTone(t.ring)) return; playing.current = true; setHeard(''); playTone(t.ring, t.seconds).then(r => setHeard(r.error || null), e => setHeard((e as Error).message)).finally(() => { playing.current = false; }); };
  return <>
    <div className="dh"><button className="b ic back" aria-label="返回" title="返回，改过的会留着" autoFocus onClick={() => onApply(t)}><Icon name="right" /></button><h2>通知</h2><button className="b ic" aria-label="关闭" onClick={onClose}><Icon name="close" /></button></div>
    <div className="form notices">
      <Check on={t.desktop} name="桌面通知" onClick={() => put({ desktop: !t.desktop })} /><p>在屏幕右下角弹出，网页关掉也能收到。</p>
      <Check on={t.popup} name="网页弹窗" onClick={() => put({ popup: !t.popup })} /><p>打开着网页时，在页面角落弹出。</p>
      <Check on={t.sound} name="播放声音" onClick={() => { hush(); put({ sound: !t.sound }); }} /><p>触发时响，网页关掉也会响。关掉网页弹窗，声音就停。</p>
      {t.sound && <div className="tonelen"><select aria-label="声音" value={t.ring} onChange={e => { hush(); put({ ring: e.target.value as Ring }); setHeard(null); }}>{t.ring === 'system' && <option value="system">Windows 通知声</option>}{Object.entries(TONES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
        {isTone(t.ring) && <><select aria-label="响多久" value={t.seconds} onChange={e => put({ seconds: +e.target.value })}>{TONE_SECONDS.map(n => <option key={n} value={n}>{lasting(n)}</option>)}</select><button type="button" className="b" onClick={hear}>{heard === '' ? '停止' : '试听'}</button></>}</div>}
      {heard && <p className="bad" role="alert">{heard}</p>}
      <Check on={t.away} name="外部通知" onClick={() => put({ away: !t.away })} /><p>发到邮箱、手机、Webhook、Telegram 或 Discord，要先填好。<button type="button" className="textlink" onClick={onSetup}>去设置</button></p>
      <hr /><label className="field"><span>通知时段</span><select value={t.hours} onChange={e => put({ hours: e.target.value as Told['hours'] })}><option value="">全天</option>{Object.entries(HOURS_LABEL).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label><p>别的时间触发时不通知，只记在记录里。</p>
    </div>
    <div className="df"><button className="b" onClick={onBack}>取消</button><span className="grow" /><button className="primary" onClick={() => onApply(t)}>应用</button></div>
  </>;
}

/** 名称和消息也是单独一页，点应用才生效 */
function Message({ value, title, onApply, onBack, onClose }: { value: { name: string; note: string }; title: string; onApply: (v: { name: string; note: string }) => void; onBack: () => void; onClose: () => void }) {
  const [name, setName] = useState(value.name), [note, setNote] = useState(value.note), area = useRef<HTMLTextAreaElement>(null);
  const add = (k: string) => { const el = area.current!, word = `{{${k}}}`, at = el.selectionStart, next = note.slice(0, at) + word + note.slice(el.selectionEnd); if (next.length > MAX_MESSAGE) return; setNote(next); requestAnimationFrame(() => { el.focus(); el.setSelectionRange(at + word.length, at + word.length); }); };
  return <>
    <div className="dh"><button className="b ic back" aria-label="返回" title="返回，改过的会留着" onClick={() => onApply({ name: name.trim(), note: note.trim() })}><Icon name="right" /></button><h2>编辑消息</h2><button className="b ic" aria-label="关闭" onClick={onClose}><Icon name="close" /></button></div>
    <div className="form message">
      <label htmlFor="alertname">提醒名称</label><input id="alertname" type="text" maxLength={100} placeholder={title} value={name} onChange={e => setName(e.target.value)} />
      <label htmlFor="alertnote">消息</label><textarea ref={area} id="alertnote" autoFocus rows={6} maxLength={MAX_MESSAGE} value={note} onChange={e => setNote(e.target.value)} />
      <Menu label="插入占位符" width={280} className="place" trigger="插入占位符">{close => (Object.keys(PLACEHOLDERS) as (keyof typeof PLACEHOLDERS)[]).map(k => <div key={k} className="item"><button type="button" onClick={() => { close(); add(k); }}><span>{PLACEHOLDERS[k]}</span><small>{`{{${k}}}`}</small></button></div>)}</Menu>
      <p>都可以不填。占位符在触发时换成当时的内容，例如 {'{{close}}'} 换成当时的价格。</p>
    </div>
    <div className="df"><button className="b" onClick={onBack}>取消</button><span className="grow" /><button className="primary" onClick={() => onApply({ name: name.trim(), note: note.trim() })}>应用</button></div>
  </>;
}

/** 有几个条件时，加一个或改一个也是单独一页 */
function EditCondition({ start, fresh, check, children, onApply, onRemove, onBack, onClose }: { start: Draft; fresh: boolean; check: (d: Draft) => string; children: (d: Draft, set: (d: Draft) => void) => ReactNode; onApply: (d: Draft) => void; onRemove: () => void; onBack: () => void; onClose: () => void }) {
  const [d, setD] = useState(start), [error, setError] = useState('');
  return <>
    <div className="dh"><button className="b ic back" aria-label="返回" title={fresh ? '返回，不加' : '返回，改过的会留着'} onClick={() => { if (fresh || JSON.stringify(d) === JSON.stringify(start)) return onBack(); const no = check(d); if (no) setError(no); else onApply(d); }}><Icon name="right" /></button><h2>{fresh ? '加条件' : '编辑条件'}</h2><button className="b ic" aria-label="关闭" onClick={onClose}><Icon name="close" /></button></div>
    <form className="form" id="condition" onSubmit={e => { e.preventDefault(); const bad = check(d); if (bad) setError(bad); else onApply(d); }}>{children(d, v => { setD(v); setError(''); })}{error && <p className="note flush bad" role="alert">{error}</p>}</form>
    <div className="df">{!fresh && <button className="b ic" aria-label="删除这个条件" title="删除这个条件" onClick={onRemove}><Icon name="trash" /></button>}<span className="grow" /><button className="b" onClick={onBack}>取消</button><button className="primary" type="submit" form="condition">{fresh ? '加上' : '应用'}</button></div>
  </>;
}

/** 不用自己填的几种。没有 draft 的不是一条提醒，是一个开关 */
const READY = (us: boolean, wide: boolean): { name: string; about: string; draft?: Partial<Draft>; interval?: Interval; when: AlertWhen }[] => [
  { name: '一天涨跌超过 5%', about: '和昨天的收盘比，涨或跌超过 5% 时提醒', draft: { kind: 'price', cross: 'moveP', amount: '5', bars: '1' }, interval: '1d', when: 'once' },
  { name: '创 52 周新高', about: us ? '价格高过最近 252 个交易日的最高价时提醒' : '价格高过最近 365 天的最高价时提醒', draft: { kind: 'indicator', code: 'DC', params: [us ? '252' : '365'], feed: undefined, line: PRICE_LINE, cross: 'up', target: 'up' }, interval: '1d', when: 'once' },
  { name: '成交量突然变大', about: '这根 K 线的成交量是平时的 2 倍以上时提醒，收盘后判断', draft: { kind: 'indicator', code: 'RVOL', params: ['20'], feed: undefined, line: 'v', cross: 'above', target: '', level: '2' }, when: 'close' },
  ...(us || wide ? [{ name: '财报前一天', about: '自选里的美股，预计公布财报的前一天提醒', when: 'once' as const }] : []),
];
interface DialogProps { /** 照着别的复制来的，还没存 */ copied: boolean; alert: Alert | null; instrument: Instrument | undefined; interval: Interval; /** 指标按别的周期算时，提醒也用那个周期 */ first?: Interval | undefined; /** 自己加的周期 */ custom: Interval[]; price: number | undefined; /** 在图上点的价格 */ at?: number; /** 在图上哪个指标或脚本上点的新建 */ on?: Added | Script | Drawing | undefined; /** 直接盯这张自选表 */ to?: string | undefined; lists: readonly WatchList[]; drawings: readonly Drawing[]; /** 图用的是对数坐标 */ log: boolean; indicators: Added[]; scripts: Script[]; /** 图上的脚本画了哪些线 */ lines: readonly PineLines[]; /** 打开外部通知的设置 */ onAway: () => void; onSaved: () => void; onClose: () => void }
export function AlertDialog({ alert, copied, instrument, interval: now, first: every, custom, price, at, on, to, lists, drawings, log, indicators, scripts, lines, onAway, onSaved, onClose }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null), symbol = alert?.symbol ?? instrument?.id ?? '', source: Source = { indicators, scripts, lines, price: at, now: price, digits: instrument?.pricePrecision ?? 2, drawings, log };
  const [list, setList] = useState(alert ? alert.list ?? '' : to ?? ''), wide = !!list;
  const [drafts, setDrafts] = useState<Draft[]>(() => { if (alert) return rulesOf(alert).map(r => draftOf(r, source)); const d = !on ? draftOf(undefined, source) : 'tool' in on ? draftOnDrawing(on, source) : 'code' in on ? draftOn(on, source) : draftOnScript(on.id, source); return [to ? fitList({ ...d, kind: 'indicator' }, source) : d]; }), [interval, setInterval] = useState(alert?.interval ?? every ?? now), kind = drafts[0]!.kind;
  const [when, setWhen] = useState<AlertWhen>(alert?.when ?? (to || on && !('tool' in on) ? 'close' : 'once')), [until, setUntil] = useState(alert?.until);
  const [{ name, note }, setWords] = useState({ name: alert?.name ?? '', note: alert?.note ?? '' }), [told, setTold] = useState<Told>(() => alert ? toldOf(alert) : lastTold()), [page, setPage] = useState<'' | 'told' | 'note' | number>(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  useAside(dialog, true);

  // 换了条件种类，触发方式跟着换成合适的
  const first = (d: Draft) => { if (d.kind !== kind) { if (!alert) setWhen(d.kind === 'price' || d.kind === 'drawing' ? 'once' : 'close'); } setDrafts([d]); };
  /** 换成盯整张表时，不合适的条件先换掉 */
  const aim = (id: string) => { setList(id); setError(''); if (id) setDrafts(l => { const next = l.map(d => fitList(d, source)); return next.every((d, i) => d === l[i]) ? l : next; }); };
  /** 离现价太远，多半是多打或少打了几个零。问一次，再点就照样建 */
  const [sure, setSure] = useState(''), far = (r: AlertRule | string) => { if (typeof r === 'string' || r.kind !== 'price' || isMove(r.cross) || !price || price <= 0 || !(r.value > 0)) return ''; const k = r.value / price; return k > 1.6 || k < 0.4 ? `${r.value}` : ''; };
  const save = async () => {
    const wrong = rules.find(r => typeof r === 'string'); if (wrong !== undefined) return setError(wrong as string); const { interval, rules: [rule, ...also] } = plan!;
    if (wide && ![rule!, ...also].every(fitsList)) return setError('盯整张表时，只能用指标或涨跌百分比');
    if (until !== undefined && !(until > Date.now())) return setError('到期时间要在现在之后');
    const off = plan!.rules.map(far).find(Boolean); if (off && sure !== off) { setSure(off); const k = Number(off) / price!; return setError(k > 1 ? `这个价是现价 ${comma(price!)} 的 ${comma(+k.toPrecision(3))} 倍，是不是多打了几个零？没错的话再点一次` : `这个价只有现价 ${comma(price!)} 的 ${comma(+(k * 100).toPrecision(3))}%，是不是少打了几个零？没错的话再点一次`); }
    setBusy(true); setError('');
    try { await putAlert({ id: alert?.id ?? crypto.randomUUID(), symbol, ...(list && { list }), interval, rule: rule!, ...(also.length && { also }), ...(name && { name }), when: use, ...(until !== undefined && { until }), note: note.trim(), sound: told.sound, ...(isTone(told.ring) && { tone: told.ring, seconds: told.seconds }), desktop: told.desktop, popup: told.popup, away: told.away, ...(told.hours && { hours: told.hours }), on: true }); if (told.ring !== 'system') localStorage.setItem(RING, JSON.stringify(told)); onSaved(); }
    catch (e) { setError((e as Error).message); setBusy(false); }
  };
  const several = drafts.length > 1, rules = drafts.map(d => ruleOf(d, source, symbol, several)), /** 按最短的周期判断 */ plan = rules.every(r => typeof r !== 'string') ? shortest(interval, rules as AlertRule[]) : undefined, mixed = !!plan && isMixed({ interval: plan.interval, rule: plan.rules[0]!, also: plan.rules.slice(1) }), said = (r: AlertRule) => mixed && !r.every && canOwn(r) ? `${interval} ${ruleText(r)}` : ruleText(r), good = rules.filter(r => typeof r !== 'string'), /* 要跑脚本的只在收盘后判断 */ slow = kind === 'script' || good.length > 0 && needsScript({ rule: good[0]!, also: good.slice(1) }), use = slow && (when === 'bar' || when === 'minute') ? 'close' : when, /* 脚本里写好的提醒只能单独用 */ alone = typeof rules[0] === 'object' && rules[0].kind === 'script', whole = plan ? plan.rules.map(ruleText).join('，并且 ') : '', title = [wide ? lists.find(l => l.id === list)?.name : instrument?.code ?? symbol, intervalLabel(plan?.interval ?? interval), whole].filter(Boolean).join(' ');
  /** 只看有没有穿过一个价格时，和周期没关系 */
  const only = rules[0], timeless = drafts.length === 1 && (kind === 'price' && isEvent(drafts[0]!.cross) && !isChannel(drafts[0]!.cross) || typeof only === 'object' && isTimeless(only)) && when !== 'bar' && when !== 'close';
  // 大于、在通道内这类，现在就满足的话不用等
  const atOnce = !slow && when !== 'close' && !rules.some((r, i) => isEvent(typeof r === 'object' && r.kind !== 'script' ? r.cross : drafts[i]!.cross)) && !(kind === 'price' && isMove(drafts[0]!.cross) && wide);
  const fields = (d: Draft, set: (d: Draft) => void, only: boolean) => <Condition draft={d} symbol={symbol} instrument={instrument} source={source} only={only} wide={wide} onChange={set} />, frames = sortIntervals([...INTERVALS, ...custom, interval]),
    /** 几个条件时，每个能看自己的周期 */ pickEvery = (d: Draft, set: (d: Draft) => void) => { const r = ruleOf({ ...d, every: undefined }, source, symbol, true); return typeof r === 'object' && !canOwn(r) ? null : <label className="field"><span>K 线周期</span><select aria-label="这个条件的周期" value={d.every ?? ''} onChange={e => set({ ...d, every: (e.target.value || undefined) as Interval | undefined })}><option value="">和提醒一样（{intervalLabel(interval)}）</option>{frames.map(i => <option key={i} value={i}>{intervalLabel(i)}</option>)}</select></label>; };
  const [earned, setEarned] = useState(''), remindEarnings = async () => { try { const r = await getRemind(); await putRemind({ ...r, earn: true }); setEarned('已打开：自选里的美股，预计公布财报的前一天会提醒。日期是按去年同一季推算的。在右边“日历”的“经济数据”里能关掉'); } catch (e) { setError((e as Error).message); } };
  const whenName = (w: AlertWhen) => wide && w === 'once' ? '每个品种一次' : slow && w === 'close' ? '每次收盘后' : WHEN_LABEL[w];
  return <dialog ref={dialog} className="small wide alarm" aria-label={copied ? '复制提醒' : alert ? '编辑提醒' : '新建提醒'} onClose={onClose} onCancel={e => { if (page !== '') { e.preventDefault(); setPage(''); } }}>
    {page === 'told' ? <Notices onSetup={onAway} value={told} onApply={t => { setTold(t); setPage(''); }} onBack={() => setPage('')} onClose={() => dialog.current!.close()} /> : page === 'note' ? <Message value={{ name, note }} title={title} onApply={v => { setWords(v); setPage(''); }} onBack={() => setPage('')} onClose={() => dialog.current!.close()} />
      : typeof page === 'number' ? <EditCondition start={drafts[page] ?? { ...draftOf(undefined, source), cross: 'above' }} fresh={page >= drafts.length} check={d => { const r = ruleOf(d, source, symbol, true); return typeof r === 'string' ? r : ''; }} onApply={d => { setDrafts(l => page >= l.length ? [...l, d] : l.map((x, i) => i === page ? d : x)); setPage(''); }} onRemove={() => { setDrafts(l => l.filter((_, i) => i !== page)); setPage(''); }} onBack={() => setPage('')} onClose={() => dialog.current!.close()}>{(d, set) => <>{fields(d, set, true)}{pickEvery(d, set)}</>}</EditCondition> : <>
    <div className="dh"><h2>{copied ? '复制提醒' : alert ? '编辑提醒' : '新建提醒'}</h2><button className="b ic" aria-label="关闭" onClick={() => dialog.current!.close()}><Icon name="close" /></button></div>
    <form className="form" id="alert" onSubmit={e => { e.preventDefault(); void save(); }}>
      <label className="field"><span>品种</span><select aria-label="品种" value={list} onChange={e => aim(e.target.value)}><option value="">{instrument ? `${instrument.code} · ${sourceOf(instrument.id)}` : alert?.symbol}</option><optgroup label="整张自选表">{list && !lists.some(l => l.id === list) && <option value={list}>已删除的自选表</option>}{lists.map(l => <option key={l.id} value={l.id} disabled={!countOf(l)}>{l.name}（{countOf(l)} 个）</option>)}</optgroup></select></label>
      {!alert && !on && drafts.length === 1 && <div className="field readymade"><span>现成的</span><div>{READY(!!instrument && isUsStock(instrument), wide).map(r => <button key={r.name} type="button" className="b text" title={r.about} onClick={() => { if (!r.draft) { void remindEarnings(); return; } setError(''); setDrafts([{ ...draftOf(undefined, source), ...r.draft }]); if (r.interval) setInterval(r.interval); setWhen(r.when); }}>{r.name}</button>)}</div></div>}
      {earned && <p className="note flush" role="status">{earned}</p>}
      {wide && <p className="note flush">表里每个品种分开判断，以后加进来的也会盯。{countOf(lists.find(l => l.id === list) ?? { id: '', name: '', items: [] }) > MAX_LIST_WATCHED && `只盯前 ${MAX_LIST_WATCHED} 个。`}最多同时开 {MAX_LIST_ALERTS} 条。</p>}
      {drafts.length === 1 ? fields(drafts[0]!, first, false) : <div className="field conds"><span>条件</span><ul>{drafts.map((_, i) => { const r = rules[i]!, text = typeof r === 'string' ? r : said(r); return <li key={i}>{i > 0 && <small>并且</small>}<div><button type="button" title={text} onClick={() => setPage(i)}>{text}</button><button type="button" className="b ic" aria-label={`编辑条件：${text}`} title="编辑" onClick={() => setPage(i)}><Icon name="edit" /></button><button type="button" className="b ic" aria-label={`删除条件：${text}`} title="删除" onClick={() => setDrafts(l => l.filter((_x, k) => k !== i))}><Icon name="trash" /></button></div></li>; })}</ul></div>}
      {!timeless && <label className="field" title="这个条件看哪种 K 线。例如“收盘时”是指这种 K 线收盘"><span>K 线周期</span><select aria-label="K 线周期" value={interval} onChange={e => setInterval(e.target.value as Interval)}>{frames.map(i => <option key={i} value={i}>{intervalLabel(i)}{i === now ? '（和图一样）' : ''}</option>)}</select></label>}
      {!alone && drafts.length < MAX_CONDITIONS && <div className="field"><span /><button type="button" className="b addcond" title="几个条件同时满足才提醒" disabled={drafts.length === 1 && typeof rules[0] === 'string'} onClick={() => setPage(drafts.length)}><Icon name="plus" />加条件</button></div>}
      {good.length > 1 && good.filter(r => typeof r === 'object' && r.kind !== 'script' && isEvent(r.cross)).length > 1 && <p className="note flush bad">两个条件都是“穿过”这一类，要在同一刻发生才会响，几乎等不到。把其中一个改成“大于”或“小于”。</p>}
      {mixed && <p className="note flush">{use === 'close' || slow ? `每根 ${intervalLabel(plan!.interval)} K 线收盘时判断，别的周期看最近收完的那根。` : '按现在的价格判断，没收完的 K 线也算。'}满足后只通知一次，不再满足、又重新满足时才会再通知。</p>}
      {atOnce && <p className="note flush">现在就满足的话，建好马上会提醒。</p>}
      <hr />
      <div className="field"><span>触发</span><Menu label={`触发：${whenName(use)}`} width={300} className="totell" trigger={<><span>{whenName(use)}</span><Icon name="down" /></>}>{close => (Object.keys(WHEN_LABEL) as AlertWhen[]).filter(w => !slow || w === 'once' || w === 'close').map(w => <div key={w} className={`item tool ${use === w ? 'on' : ''}`}><button type="button" aria-pressed={use === w} onClick={() => { setWhen(w); close(); }}><span>{whenName(w)}<small>{WHEN_ABOUT[w]}</small></span></button></div>)}</Menu></div>
      <div className="field"><span>到期</span><Expiry value={until} us={!!instrument && isUsStock(instrument)} onChange={setUntil} /></div>
      <div className="field"><span>消息</span><button type="button" className="totell" onClick={() => setPage('note')}><span>{name || note || title}</span><Icon name="right" /></button></div>
      <div className="field"><span>通知</span><button type="button" className="totell" onClick={() => setPage('told')}><span>{toldText(told)}</span><Icon name="right" /></button></div>
      {error && <p className="note flush bad" role="alert">{error}</p>}
    </form>
    <div className="df"><button className="b" onClick={() => dialog.current!.close()}>取消</button><span className="grow" /><button className="primary" type="submit" form="alert" disabled={busy || (!alert && !instrument)}>{alert && !copied ? '保存' : '新建提醒'}</button></div>
    </>}
  </dialog>;
}
