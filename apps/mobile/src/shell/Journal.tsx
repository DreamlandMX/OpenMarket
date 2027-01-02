import { useEffect, useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { dayKey, filterCount, tradeKey, tradeRate, type JournalFilter, type PaperTrade, type SymbolId, type TradeEnd } from '@om/shared';
import { clock } from '../../../web/src/lib/dates.ts';
import { journal, useEntry, useJournal } from '../../../web/src/lib/journal.ts';
import { dayTitle, monthTitle, shiftDay, shiftMonth, usedTags, type notesOf } from '../../../web/src/lib/journalStats.ts';
import { RANGES, useJournalView, useSieve, useZonePick } from '../../../web/src/lib/journalView.ts';
import { fixed, signed, tone } from '../../../web/src/lib/labels.ts';
import { canDo, told } from '../../../web/src/lib/paper.ts';
import { heldFor, rate, sideName, usd, type Names } from '../../../web/src/lib/paperText.ts';
import { StatsPage, type JournalPanel as Desktop } from '../../../web/src/panels/Journal.tsx';
import { Cards, CheckIn, DayLimits, DayStatePick, DayText, Doc, End, END_NAME, facts, MonthGrid, monthSum, Timeline, TradeNote } from '../../../web/src/panels/JournalParts.tsx';
import { Coin, fullTime, Way } from '../../../web/src/panels/Paper.tsx';
import { Ib, Pop, Sure, usePop } from '../../../web/src/panels/PaperParts.tsx';
import { Badge, Icon } from '../../../web/src/ui/Icon.tsx';
import { useKeyboard } from './keyboard.ts';
import { shortTime } from './Paper.tsx';
import { Photos } from './Photos.tsx';
import { go as goTo } from './state.ts';
import { Sheet } from './ui.tsx';
export * from '../../../web/src/panels/Journal.tsx';

type Tab = 'day' | 'month' | 'trades' | 'stats'; type Notes = ReturnType<typeof notesOf>;
const TABS: [Tab, string][] = [['day', '日记'], ['month', '日历'], ['trades', '交易'], ['stats', '分析']];

/** 交易日记。每次打开先看今天；从一笔交易点过来的，先看那一笔 */
export function JournalPanel({ ask, instruments, onSee, onClose }: ComponentProps<typeof Desktop>) {
  const [tab, setTab] = useState<Tab>('day'), [picking, setPicking] = useState(false), menu = usePop(), { entries, zones, ready, error, book, deals, dayOf, names, hide, today, date, setDate, month, setMonth, filter, setFilter, open, setOpen, notes, all, trades, used: few, hands } = useJournalView(ask, instruments, () => setTab('trades')), one = open ? all.find(t => t.group === open) : undefined; useKeyboard();
  return createPortal(<Sheet title="交易日记" tall kind="ph-jour ph-up" onClose={onClose} left={<button type="button" className="ph-round" aria-label="更多" aria-haspopup="dialog" onClick={menu.open}><Icon name="dots" /></button>}>
    {!ready ? <p className={`ph-how ${error ? 'bad' : ''}`} role="status">{error || '正在打开日记'}</p> : <Photos>
      <div className="tv ph-top"><div className="ph-pills" role="group" aria-label="日记的几页">{TABS.map(([t, name]) => <button type="button" key={t} className={`t-pill ${tab === t ? 'on' : ''}`} aria-pressed={tab === t} onClick={() => setTab(t)}>{name}</button>)}<button type="button" className={`t-pill sub ph-sieve ${few ? 'has' : ''}`} aria-haspopup="dialog" aria-label={few ? `筛选，用了 ${few} 个` : '筛选'} onClick={() => setPicking(true)}><Icon name="filter" />{few ? few : ''}</button></div>
        {few > 0 && <p className="ph-note ph-few">筛选出 {trades.length} 笔<button type="button" className="t-line" onClick={() => setFilter({})}>清除筛选</button></p>}</div>
      <div className="tv ph-scroll ph-diary" key={`${tab} ${tab === 'day' ? date : ''}`}>{error && <p className="ph-note bad" role="status">{error}</p>}
        {tab === 'day' ? <Day date={date} today={today} onDate={setDate} timeline={<Timeline date={date} zones={zones} dayOf={dayOf} trades={trades} accounts={few ? [] : book?.accounts ?? []} instruments={instruments} names={names} />} side={date === today && hands.length > 0 && canDo(book) && <DayLimits hands={hands} />} deals={trades.filter(t => dayOf(t.to) === date)} names={names.name} hide={hide} onTrade={setOpen} />
          : tab === 'month' ? <Month month={month} onMonth={setMonth} trades={trades} dayOf={dayOf} note={d => !!notes.day(d)} today={today} hide={hide} onDay={d => { setDate(d === today ? '' : d); setTab('day'); }} />
          : tab === 'trades' ? <Trades trades={trades} all={all} ready={!!deals} few={few > 0} notes={notes} names={names} hide={hide} onOpen={setOpen} />
          : <StatsPage trades={trades} notes={notes} names={names} hide={hide} ready={!!deals} few={few > 0} />}</div>
      {picking && <Sieve filter={filter} onFilter={setFilter} trades={all} left={trades.length} names={deals?.names ?? {}} tags={usedTags(entries)} symbol={names.name} today={today} onClose={() => setPicking(false)} />}
      {one && <Sheet title={names.name(one.symbol)} tall kind="ph-deal1 ph-up" onClose={() => setOpen(undefined)} head={<><span className="ph-what2"><Badge code={names.name(one.symbol)} id={one.symbol} /><h2>{names.name(one.symbol)}</h2></span><b className={`ph-made ${tone(one.made)}`}>{hide(signed(one.made))}</b></>}><div className="tv ph-scroll"><TradeNote key={one.group} t={one} name={names.name(one.symbol)}><div className="ph-dealtop"><Way side={one.side} /><End t={one} /></div><dl className="ph-facts">{facts(one, names, fullTime, hide).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl><button type="button" className="t-line" onClick={() => { onSee(one); onClose(); goTo('chart'); }}><Icon name="chart" />在图上看</button></TradeNote></div><HideKeys /></Sheet>}
      {open && deals && !one && <Gone onClose={() => setOpen(undefined)} />}</Photos>}
    {menu.at && <Pop at={menu.at} onClose={menu.close} label="日记的设置" kind="pad"><ZonePick /></Pop>}</Sheet>, document.body);
}
/** 收起键盘。工具条跟在键盘上面，按钮在它右边 */
const HideKeys = () => <button type="button" className="ph-hidekeys" aria-label="收起键盘" onClick={() => (document.activeElement as HTMLElement | null)?.blur()}><Icon name="down" /></button>;
/** 要看的那一笔还没有送到手机上 */
function Gone({ onClose }: { onClose: () => void }) { return <Sheet title="这笔交易" onClose={onClose}><div className="ph-scroll"><p className="ph-how">手机上还没有收到这笔交易。电脑开着、同步以后会自己过来。</p></div></Sheet>; }
/** 一天按哪里的时间算 */
function ZonePick() {
  const { bad, last, now, ids, name, pick } = useZonePick();
  return <div className="t-guard"><label className="t-field"><span>一天按哪里的时间算</span><select className="t-text" value={last.zone} onChange={e => pick(e.target.value)}>{ids.map(z => <option key={z} value={z}>{name(z)}</option>)}</select></label><p className="t-est">{last !== now ? `${fullTime(last.from)} 起换成 ${name(last.zone)}，现在还按 ${name(now.zone)}。` : '改了从第二天生效。'}以前的日子还按当时的算，写好的日记不会换日期。每日限额也按这个换天。</p>{bad && <p className="t-est bad">{bad}</p>}</div>;
}

const Head = ({ title, onPrev, onNext, prev, next, children }: { title: string; onPrev: () => void; onNext: () => void; prev: string; next: string; children?: ReactNode }) => <div className="ph-dayhead"><Ib icon="left" label={prev} onClick={onPrev} /><h3>{title}</h3><Ib icon="right" label={next} onClick={onNext} />{children}</div>;
function Day({ date, today, onDate, timeline, side, deals, names, hide, onTrade }: { date: string; today: string; /** 空的是今天 */ onDate: (d: string) => void; timeline: ReactNode; side: ReactNode; deals: readonly PaperTrade[]; names: (s: SymbolId) => string; hide: (v: string) => string; onTrade: (group: string) => void }) {
  const { entry, edit, drop } = useEntry(dayKey(date)), [writing, setWriting] = useState<'write' | 'read'>(), to = (d: string) => onDate(d === today ? '' : d), text = entry?.text;
  return <><Head title={dayTitle(date)} prev="前一天" next="后一天" onPrev={() => to(shiftDay(date, -1))} onNext={() => to(shiftDay(date, 1))} /><div className="ph-dayacts"><DayStatePick date={date} today={today} />{date !== today && <button type="button" className="t-line" onClick={() => to(today)}>回到今天</button>}{entry?.state !== 'done' && !!text && date <= today && <button type="button" className="t-line" onClick={() => edit({ state: 'done' })}><Icon name="check" />标成已复盘</button>}</div>
    <div className="j-card ph-words">{text ? <div onClick={() => setWriting('read')}><Doc text={text} onText={t => edit({ text: t })} /></div> : <p className="t-est">这天还没有写。写下计划和复盘，以后好回头看。</p>}<button type="button" className="ph-main" onClick={() => setWriting('write')}><Icon name="pen" />{date > today ? '写计划' : '写复盘'}</button></div>
    {timeline}{deals.length > 0 && <div className="j-card"><h3>这天平掉的 {deals.length} 笔</h3>{deals.map(t => <button type="button" key={t.group} className="t-row" onClick={() => onTrade(t.group)}><span>{names(t.symbol)} {sideName(t.side)}<small>{clock(t.to)}，{rate(tradeRate(t))}</small></span><b className={tone(t.made)}>{hide(signed(t.made))}</b></button>)}</div>}
    <CheckIn date={date} />{side}{entry && <div className="ph-erase"><Sure label="删掉这一篇" sure="确定删掉" danger onGo={() => void drop()} /><p className="t-est">删掉这天写的字、打卡和想做的品种。交易不受影响。删错了能从备份里找回来。</p></div>}
    {writing && <Writer date={date} write={writing === 'write'} onClose={() => setWriting(undefined)} />}</>;
}
/** 写字单独占一屏。日期在打开时就定下，过了零点也不换 */
function Writer({ date, write, onClose }: { date: string; write: boolean; onClose: () => void }) {
  const [own] = useState(date), [ask, setAsk] = useState(0); useEffect(() => { if (write) setAsk(1); }, []);
  // 关掉时马上存，不等半秒
  useEffect(() => () => void journal.flush(true), []);
  return <Sheet title={dayTitle(own)} tall kind="ph-writer ph-up" onClose={onClose}><div className="tv ph-pen"><DayText date={own} ask={ask} /></div><HideKeys /></Sheet>;
}
/** 格子只有五十来点宽，写大概的数。点进去看准的 */
export const short = (v: string) => { const n = Number(v.replaceAll(',', '').replace('−', '-')), a = Math.abs(n), sign = n < 0 ? '−' : n > 0 ? '+' : ''; return !v || !Number.isFinite(n) ? v : sign + (a < 100 ? a.toFixed(1) : a < 1e4 ? a.toFixed(0) : `${(a / 1e3).toFixed(a < 1e5 ? 1 : 0)}K`); };
function Month({ month, onMonth, trades, dayOf, note, today, hide, onDay }: { month: string; onMonth: (m: string) => void; trades: readonly PaperTrade[]; dayOf: (at: number) => string; note: (d: string) => boolean; today: string; hide: (v: string) => string; onDay: (d: string) => void }) {
  const { list, days, stats: s } = useMemo(() => monthSum(trades, month, dayOf), [trades, month, dayOf]), long = list.filter(t => t.side > 0).length;
  return <><Head title={monthTitle(month)} prev="上个月" next="下个月" onPrev={() => onMonth(shiftMonth(month, -1))} onNext={() => onMonth(shiftMonth(month, 1))} />{month !== today.slice(0, 7) && <div className="ph-dayacts"><button type="button" className="t-line" onClick={() => onMonth('')}>回到这个月</button></div>}
    <Cards rows={[['盈亏', hide(signed(s.net)), '美元', tone(s.net)], ['手续费', hide(usd(s.fee)), s.count ? `平均每笔 ${hide(usd(s.fee / s.count))}` : ''], ['交易', String(s.count), `做多 ${long}，做空 ${s.count - long}`], ['胜率', s.count ? `${fixed(s.rate * 100, 0)}%` : '还没有', `${s.wins}/${s.count}`]]} /><MonthGrid month={month} days={days} note={note} today={today} onDay={onDay} hide={v => hide(short(v))} /><p className="ph-note">一笔交易算在全部平完的那一天，所以和余额记录、每日限额当天的数字可能不一样。</p></>;
}
function Trades({ trades, all, ready, few, notes, names, hide, onOpen }: { trades: readonly PaperTrade[]; all: readonly PaperTrade[]; ready: boolean; few: boolean; notes: Notes; names: Names; hide: (v: string) => string; onOpen: (g: string) => void }) {
  const { entries } = useJournal(), rows = useMemo(() => [...trades].reverse(), [trades]), [most, setMost] = useState(100), known = useMemo(() => new Set(all.map(t => tradeKey(t.group))), [all]), lost = ready && !few ? Object.entries(entries).filter(([k, e]) => k.startsWith('jtr:') && e.gone === undefined && !known.has(k) && e.trade && (e.text || e.tags?.length || e.shots?.length)) : [];
  return <>{rows.slice(0, most).map(t => { const n = notes.trade(t.group), said = [n?.score ? `${n.score} 分` : '', ...n?.tags ?? [], n?.text ? '写了笔记' : '', n?.shots?.length ? '有图片' : ''].filter(Boolean).join('、'); return <article className="ph-deal" key={t.group}><button type="button" className="ph-dealrow" aria-haspopup="dialog" onClick={() => onOpen(t.group)}><span><span className="ph-dealtop"><Coin s={t.symbol} name={names.name(t.symbol)} /><Way side={t.side} /><End t={t} /></span><b className={tone(t.made)}>{hide(signed(t.made))}</b></span><span><span>{said || '还没有写笔记'}</span><i className={tone(t.made)}>{rate(tradeRate(t))}</i></span><small><span>{shortTime(t.to)} 平仓，拿了 {heldFor(t.to - t.from)}</span><Icon name="right" /></small></button></article>; })}
    {!rows.length && <p className="ph-how">{!ready ? '正在算每笔交易' : few ? '没有符合筛选的交易。' : '还没有平完的交易。在模拟交易里平掉一笔，就会自动出现在这里。'}</p>}{rows.length > most && <button type="button" className="t-line ph-older" onClick={() => setMost(most + 200)}>显示更早的</button>}
    {lost.length > 0 && <div className="j-card"><h3>找不到成交记录的笔记</h3><p className="t-est">这些交易不在手机收到的账本里，笔记还留着。</p>{lost.map(([k, e]) => <div key={k}><p style={{ marginTop: 12 }}><b>{names.name(e.trade!.symbol)}</b> {sideName(e.trade!.side)}，{fullTime(e.trade!.to)} 平仓，{hide(signed(e.trade!.made))}{e.tags?.length ? `，${e.tags.join('、')}` : ''}</p>{e.text && <Doc text={e.text} />}</div>)}</div>}</>;
}

/** 几种筛选放在一页里，四页共用。点了马上算 */
function Sieve({ filter: f, onFilter, trades, left, names, tags, symbol, today, onClose }: { filter: JournalFilter; onFilter: (f: JournalFilter) => void; trades: readonly PaperTrade[]; /** 现在剩几笔 */ left: number; names: Record<string, string>; tags: string[]; symbol: (s: SymbolId) => string; today: string; onClose: () => void }) {
  const { put, flip, roots, symbols } = useSieve(f, onFilter, trades, names, symbol);
  const chip = (key: string, on: boolean, name: ReactNode, go: () => void) => <button type="button" key={key} className={on ? 'on' : ''} aria-pressed={on} onClick={go}>{name}</button>, box = (name: string, body: ReactNode) => <><h3>{name}</h3><div className="ph-chips">{body}</div></>;
  return <Sheet title="筛选" tall kind="ph-sift ph-up" onClose={onClose}><div className="ph-scroll">
    {box('时间', RANGES.map(([name, r]) => { const x = r(today); return chip(name, x.from === f.from && x.to === f.to, name, () => put({ from: x.from, to: x.to })); }))}<div className="ph-dates"><label><span>从哪天</span><input type="date" value={f.from ?? ''} max={f.to} onChange={e => put({ from: e.target.value })} /></label><label><span>到哪天</span><input type="date" value={f.to ?? ''} min={f.from} onChange={e => put({ to: e.target.value })} /></label></div>
    {roots.length > 1 && box('账户', roots.map(([id, name]) => chip(id, !!f.accounts?.includes(id), told(name), () => put({ accounts: flip(f.accounts, id) }))))}
    {box('多空', ([1, -1] as const).map(s => chip(String(s), f.side === s, sideName(s), () => put({ side: f.side === s ? undefined : s }))))}{box('结果', (Object.keys(END_NAME) as TradeEnd[]).map(k => chip(k, f.end === k, END_NAME[k], () => put({ end: f.end === k ? undefined : k }))))}
    {symbols.length > 0 && box('品种', symbols.map(s => chip(s, !!f.symbols?.includes(s), <><Badge code={symbol(s)} id={s} />{symbol(s)}</>, () => put({ symbols: flip(f.symbols, s) }))))}{tags.length > 0 && box('标签', tags.map(t => chip(t, !!f.tags?.includes(t), t, () => put({ tags: flip(f.tags, t) }))))}{box('评分', [5, 4, 3, 2, 1].map(n => chip(String(n), !!f.scores?.includes(n), `${n} 分`, () => put({ scores: flip(f.scores, n) }))))}</div>
    <div className="ph-foot"><div className="ph-pair"><button type="button" className="ph-second" disabled={!filterCount(f)} onClick={() => onFilter({})}>清除筛选</button><button type="button" className="ph-main" onClick={onClose}>看 {left} 笔</button></div></div></Sheet>;
}
