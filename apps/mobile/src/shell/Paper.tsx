import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactElement, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { paperMoney, tradeRate, type PaperAccount, type PaperPast, type PaperPosition, type PaperSide, type PaperState, type SymbolId } from '@om/shared';
import { clock, showDay, useZone } from '../../../web/src/lib/dates.ts';
import { codeOf, fixed, signed, tone } from '../../../web/src/lib/labels.ts';
import { accountOf, canDo, handsOf, paper, told, useAccountTrades, usePaper, usePaperFills, usePaperLogs, usePaperPast } from '../../../web/src/lib/paper.ts';
import { actName, amount, balanceNote, balanceRows, LOCK_SHORT, logLine, namesOf, rate, STATE_NAME, TYPE_NAME, untilText, usd, type Names } from '../../../web/src/lib/paperText.ts';
import { savedLang } from '../../../web/src/lib/words.ts';
import { facts } from '../../../web/src/panels/JournalParts.tsx';
import { AccountMenu, Coin, fullTime, stateTone, Stats, Way, type PaperPanel as Desktop } from '../../../web/src/panels/Paper.tsx';
import { AccountSettings, CardView, CloseForm, Frozen, Guard, Ib, Pop, Runs, usePop } from '../../../web/src/panels/PaperParts.tsx';
import { Icon } from '../../../web/src/ui/Icon.tsx';
import { Box, useBox } from '../box.ts';
import { SITE } from '../apk.ts';
import { holding } from './holding.ts';
import { useKeyboard } from './keyboard.ts';
import { say } from './say.ts';
import { desk, go as goTo } from './state.ts';
import { Sheet } from './ui.tsx';
export * from '../../../web/src/panels/Paper.tsx';

type Tab = 'hold' | 'wait' | 'past' | 'stats' | 'more'; type Past = 'trades' | 'orders' | 'balance' | 'logs'; type More = 'runs' | 'set';
const TABS: [Tab, string][] = [['hold', '仓位'], ['wait', '挂单'], ['past', '历史'], ['stats', '分析'], ['more', '更多']], PASTS: [Past, string][] = [['trades', '每笔交易'], ['orders', '委托'], ['balance', '余额'], ['logs', '日志']], MORES: [More, string][] = [['runs', '策略'], ['set', '账户设置']];
const TAB = 'om.paper.tab'; export const /** 那一页正开着 */ paperOpen = new Box(false), /** 下单正开着 */ ticketOpen = new Box(false);
/** 打开模拟交易，tab 是先看哪一块 */
export function openPaper(tab?: Tab) { if (paperOpen.get()) return; if (tab) localStorage.setItem(TAB, tab); desk.foot!.onPaper(); }
/** 日期和到分的时间。精确到秒的点开看 */
export const shortTime = (t: number) => `${showDay(t, false, false)} ${clock(t)}`;
/** 键盘上的“前往”只收起键盘。这时写着买多少的按钮被键盘挡着，不能没看到就下单 */
export const useGoKey = () => useEffect(() => { const key = (e: KeyboardEvent) => { const at = e.target as HTMLElement; if (e.key !== 'Enter' || at.tagName !== 'INPUT' || !at.closest('.ph-paper,.ph-ticket')) return; e.preventDefault(); at.blur(); }; document.addEventListener('keydown', key, true); return () => document.removeEventListener('keydown', key, true); }, []);

/** 关掉这一页，打开设置里的同步 */
const pair = (close: () => void) => { close(); (desk.top!.menu as ReactElement<{ onSync: () => void }>).props.onSync(); };
/** 同步停了，账户是以前的 */
export function Lost({ onClose }: { onClose: () => void }) { const { book } = usePaper(false); return !!book?.accounts.length && !!book.remote && 'paired' in book.remote ? <div className="ph-card ph-cut"><p>同步停了，下面是以前的账户，现在不能下单。</p><button type="button" className="ph-main" onClick={() => pair(onClose)}>重新配对</button></div> : null; }
/** 还没有账户：没配对，或者配对了还没收到 */
export function Nothing({ onClose }: { onClose: () => void }) {
  const { book } = usePaper(false);
  if (!book?.remote || 'paired' in book.remote) return <div className="ph-scroll"><p className="ph-how">模拟交易由电脑版负责成交和记账，手机用来看账户、下单和平仓。先在电脑上装好 OpenMarket，再和这台手机配对。</p>
    <div className="ph-two"><button type="button" className="ph-main" onClick={() => pair(onClose)}>和电脑配对</button><a className="ph-second" href={`${SITE}home/${savedLang() === 'en' ? 'en/' : ''}`} target="_blank" rel="noreferrer">下载电脑版</a></div></div>;
  return <div className="ph-scroll"><p className="ph-how">已经和电脑配对，还没有收到模拟账户。请在电脑上更新并打开 OpenMarket，账户会自己过来。</p></div>;
}
/** 今天锁住了，写清楚为什么 */
const Locked = ({ a }: { a: PaperAccount }) => a.day?.locked ? <p className="t-stop" role="status"><Icon name="lock" /><span><b>今天不能再开新仓</b>{LOCK_SHORT[a.day.locked](a.limits ?? {})}。平仓、撤单和止损照常，到明天恢复。</span></p> : null;

/** 手机上从底下升起来的一页。账在电脑上，这里看账户、发指令 */
export function PaperPanel({ instrument, instruments, interval, scripts, live, replaying, onPick, ask, onAsked, onNote, onClose }: ComponentProps<typeof Desktop>) {
  useEffect(() => { paperOpen.set(true); return () => paperOpen.set(false); }, []); useGoKey(); useKeyboard(); useZone();
  const { book, error, card, veiled, at } = usePaper(live), [tab, setTab] = useState<Tab>(() => { const t = localStorage.getItem(TAB) as Tab; return TABS.some(x => x[0] === t) ? t : 'hold'; }), [past, setPast] = useState<Past>('trades'), [more, setMore] = useState<More>('runs'), ordering = useBox(ticketOpen), go = (t: Tab) => { localStorage.setItem(TAB, t); setTab(t); }; useEffect(() => { if (ask) { go('more'); setMore('runs'); } }, [ask]);
  const a = accountOf({ book, at }), names = namesOf(instruments), hide = (v: string) => veiled ? '••••' : v, see = (s: SymbolId) => { onPick?.(s); onClose(); goTo('chart'); }, count: Partial<Record<Tab, number>> = a ? { hold: a.positions.length, wait: a.orders.length } : {};
  // 放到 body 下面：主程序里图下面的面板一律是整页
  const frame = (body: ReactNode, head?: ReactNode) => createPortal(<Sheet title="模拟交易" tall kind="ph-paper ph-up" onClose={onClose} {...(head ? { head } : {})}><Lost onClose={onClose} />{body}</Sheet>, document.body);
  if (!book) return frame(<p className={`ph-how ${error ? 'bad' : ''}`} role="status">{error || '正在打开账本'}</p>);
  if (!a) return frame(book.frozen ? <div className="tv ph-scroll"><Frozen why={book.frozen} /></div> : book.accounts.length ? <div className="tv ph-scroll"><p className="ph-how">原来选的账户不在了，选一个接着看。</p><div className="ph-card">{book.accounts.map(x => <button type="button" key={x.id} className="ph-line" onClick={() => paper.pick(x.id)}><span>{told(x.name)}</span><Icon name="right" /></button>)}</div></div> : <Nothing onClose={onClose} />);
  const m = paperMoney(a), seen = book.remote && 'seen' in book.remote ? book.remote.seen : undefined, page = { a, names, see, readonly: !!book.frozen || !!a.run, hide }, sub = <T extends string>(all: [T, string][], now: T, set: (v: T) => void) => <div className="ph-subs" role="group" aria-label="看哪一块">{all.map(([k, name]) => <button type="button" key={k} className={now === k ? 'on' : ''} aria-pressed={now === k} onClick={() => set(k)}>{name}</button>)}</div>;
  return frame(<><div className="tv ph-top"><div className="ph-sums"><span>权益<b>{hide(usd(m.equity))}</b></span><span>未实现盈亏<b className={tone(m.floating)}>{hide(signed(m.floating))}</b></span><span>可用资金<b>{hide(usd(m.free))}</b></span><span>已实现盈亏<b className={tone(a.balance - a.start)}>{hide(signed(a.balance - a.start))}</b></span><span>持仓占用<b>{hide(usd(m.used))}</b></span></div>
      <div className="ph-pills" role="group" aria-label="看哪一页">{TABS.map(([t, name]) => <button type="button" key={t} className={`t-pill ${tab === t ? 'on' : ''}`} aria-pressed={tab === t} onClick={() => go(t)}>{name}{count[t] ? ` ${count[t]}` : ''}</button>)}</div>{tab === 'past' && sub(PASTS, past, setPast)}{tab === 'more' && sub(MORES, more, setMore)}</div>
    <div className="tv ph-scroll ph-deals" key={`${a.id} ${tab} ${past} ${more}`}>{tab !== 'more' && <Locked a={a} />}{book.frozen && <Frozen why={book.frozen} />}{a.halted && <p className="ph-note bad" role="alert">{told(a.halted)}</p>}{error && <p className="ph-note bad" role="status">{error}</p>}{card && (card.act.do !== 'order' || !ordering) && /* 有结果的只留在它自己的账户里 */ (card.state !== 'done' || !('account' in card.act) || !card.act.account || card.act.account === a.id) && <CardView card={card} />}
      {tab === 'hold' ? <Holds {...page} /> : tab === 'wait' ? <Waits {...page} /> : tab === 'stats' ? <div className="ph-full"><Stats a={a} names={names} here={undefined} onPick={undefined} readonly hide={hide} /></div>
        : tab === 'past' ? past === 'trades' ? <Trades {...page} onNote={onNote} /> : past === 'orders' ? <Orders {...page} /> : past === 'balance' ? <Balances {...page} /> : <Logs {...page} />
        : more === 'runs' ? <Runs all={book.accounts} scripts={scripts} instrument={replaying ? undefined : instrument} interval={interval} ask={ask} onAsked={onAsked} name={names.name} onShow={id => { paper.pick(id); go('hold'); }} /> : book.frozen ? null : <AccountSettings key={a.id} a={a} hands={handsOf(book)} newer={canDo(book)} far={!!book.remote} onDone={() => { /* 结果写在上面的卡片里 */ }} />}
      {seen !== undefined && <p className="ph-note">账在电脑上，电脑更新 <span className="ph-solid">{shortTime(seen)}</span></p>}</div>
    {instrument && !replaying && !book.frozen && !a.run && tab !== 'more' && <div className="tv ph-foot ph-trade" role="group" aria-label="模拟买卖">{([-1, 1] as const).map(s => <button type="button" key={s} className={s > 0 ? 'ph-buy' : 'ph-sell'} onClick={() => paper.want(instrument.id, s)}><b>{s > 0 ? '模拟买入' : '模拟卖出'}</b>{instrument.code}</button>)}</div>}</>,
  <div className="tv ph-acct"><AccountMenu a={a} far={!!book.remote} hide={hide} /><Ib icon={veiled ? 'eyeoff' : 'eye'} label={veiled ? '显示金额' : '隐藏金额'} on={veiled} onClick={() => paper.veil(!veiled)} /></div>);
}

/** 一条记录，三行。点开看别的 */
export function Deal({ top, end, endTone = '', mid, side, sideTone = '', foot, more, late, children }: { top: ReactNode; end?: ReactNode; endTone?: string; mid: ReactNode; side?: ReactNode; sideTone?: string; foot: ReactNode; /** 点开以后看到的，名字和内容 */ more: readonly (readonly [string, ReactNode])[]; /** 点开以后才有的按钮 */ late?: ReactNode; /** 一直在的按钮 */ children?: ReactNode }) {
  const [on, setOn] = useState(false), rows = more.filter(([, v]) => v !== undefined && v !== '' && v !== null);
  return <article className="ph-deal"><button type="button" className="ph-dealrow" aria-expanded={on} onClick={() => setOn(!on)}><span><span className="ph-dealtop">{top}</span>{end !== undefined && <b className={endTone}>{end}</b>}</span><span><span>{mid}</span>{side !== undefined && <i className={sideTone}>{side}</i>}</span><small><span>{foot}</span><Icon name={on ? 'up' : 'down'} /></small></button>{on && <dl className="ph-facts">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}{on && late && <div className="ph-dealacts">{late}</div>}{children && <div className="ph-dealacts">{children}</div>}</article>;
}
interface Page { a: PaperAccount; names: Names; /** 在图上看 */ see: (s: SymbolId) => void; /** 只能看 */ readonly: boolean; hide: (v: string) => string }
const at = (n: Names, s: SymbolId, v: number | undefined) => v === undefined ? '' : fixed(v, n.digits(s)), None = ({ children }: { children: ReactNode }) => <p className="ph-how">{children}</p>;
const Act = ({ side }: { side: PaperSide }) => <span className={side > 0 ? 't-buy' : 't-sell'}>{actName(side)}</span>;
/** 再往前：手机上有的接着取，没有的说一声在哪里看 */
/** 旧版电脑不送委托和日志 */
const old = () => { const b = paper.state().book; return !!b?.remote && 'seen' in b.remote && !canDo(b); };
const Older = ({ more, rest }: { more: (() => void) | undefined; /** 前面还有，但是手机上没有 */ rest: boolean }) => more ? <button type="button" className="t-line ph-older" onClick={more}>显示更早的</button> : rest ? <p className="ph-note">更早的在电脑上看。</p> : null;
/** 手机上委托和日志一共留最近约 500 条，成交留约 2,000 笔 */
const KEPT = 2000, kept = (a: PaperAccount) => (a.notes ?? 0) > 500;
const Since = ({ a }: { a: PaperAccount }) => a.since ? <p className="ph-note">撤单、被拒和操作从 {fullTime(a.since)} 开始记，更早的没有。</p> : null;

function Holds({ a, names: n, see, readonly, hide }: Page) {
  const edit = usePop(), shut = usePop(), [id, setId] = useState(''), now = a.positions.find(p => p.id === id), made = (p: PaperPosition) => p.side * p.qty * (p.last - p.price);
  if (!a.positions.length) return <None>{a.run ? '没有持仓。' : '没有持仓。点下面的买入或卖出，成交以后这里就会显示盈亏。'}</None>;
  return <>{a.positions.map(p => { const gain = made(p), c = tone(gain); return <Deal key={p.id} top={<><Coin s={p.symbol} name={n.name(p.symbol)} /><Way side={p.side} /></>} end={hide(signed(gain))} endTone={c} mid={`${amount(p.qty)}，开仓价 ${at(n, p.symbol, p.price)}`} side={rate(gain / (p.qty * p.price))} sideTone={c} foot={`${shortTime(p.at)} 开仓`} more={[['现价', at(n, p.symbol, p.last)], ['市值', `${hide(usd(p.qty * p.last))} 美元`], ['止盈', at(n, p.symbol, p.take) || '没有'], ['止损', at(n, p.symbol, p.stop) || '没有'], ['开仓时间', fullTime(p.at)], ['手续费', hide(usd(p.fee))]]}>
      <button type="button" className="t-line" onClick={() => see(p.symbol)}><Icon name="chart" />图表</button>{!readonly && <><button type="button" className="t-line" aria-haspopup="dialog" onClick={e => { setId(p.id); edit.open(e); }}>止盈止损</button><button type="button" className="t-line" aria-haspopup="dialog" onClick={e => { setId(p.id); shut.open(e); }}>平仓</button></>}</Deal>; })}
    {edit.at && now && <Pop at={edit.at} onClose={edit.close} label="改止损和止盈" kind="pad"><Guard a={a} p={now} d={n.digits(now.symbol)} name={n.name(now.symbol)} onDone={edit.close} /></Pop>}{shut.at && now && <Pop at={shut.at} onClose={shut.close} label="平仓" kind="pad"><CloseForm a={a} p={now} digits={n.volume(now.symbol)} name={n.name(now.symbol)} onDone={shut.close} /></Pop>}</>;
}
function Waits({ a, names: n, see, readonly }: Page) {
  if (!a.orders.length) return <None>没有挂单。限价单和触发单下了以后、没成交以前会在这里。</None>;
  return <>{a.orders.map(o => <Deal key={o.id} top={<><Coin s={o.symbol} name={n.name(o.symbol)} /><Act side={o.side} /></>} end={o.type === 'market' ? '等开盘' : TYPE_NAME[o.type]} mid={o.type === 'market' ? `数量 ${amount(o.qty)}` : `价格 ${at(n, o.symbol, o.price)}，数量 ${amount(o.qty)}`} side={o.pos ? '平仓' : undefined} foot={`${shortTime(o.at)} 下单`} more={[['止盈', at(n, o.symbol, o.take)], ['止损', at(n, o.symbol, o.stop)], ['有效期', untilText(o, fullTime)], ['下单时间', fullTime(o.at)], ['编号', o.no]]}>
    <button type="button" className="t-line" onClick={() => see(o.symbol)}><Icon name="chart" />图表</button>{!readonly && <button type="button" className="t-line" onClick={() => void paper.send({ do: 'cancel', account: a.id, order: o.id }, `撤掉 ${n.name(o.symbol)} 的挂单`)}>撤单</button>}</Deal>)}</>;
}
function Trades({ a, names: n, hide, onNote }: Page & { onNote?: ((group: string) => void) | undefined }) {
  const { trades, ready } = useAccountTrades(a), [most, setMost] = useState(100), rows = [...trades].reverse(); if (!rows.length) return <None>{ready ? '还没有平完的交易。从开仓到全部平掉算一笔。' : '正在算每笔交易'}</None>;
  return <>{rows.slice(0, most).map(t => <Deal key={t.group} top={<><Coin s={t.symbol} name={n.name(t.symbol)} /><Way side={t.side} /></>} end={hide(signed(t.made))} endTone={tone(t.made)} mid={`${at(n, t.symbol, t.entry)} 开，${at(n, t.symbol, t.exit)} 平，数量 ${amount(t.qty)}`} side={rate(tradeRate(t))} sideTone={tone(t.made)} foot={`${shortTime(t.from)} 到 ${shortTime(t.to)}`} more={facts(t, n, fullTime, hide)} late={onNote && <button type="button" className="t-line" onClick={() => onNote(t.group)}><Icon name="memo" />写笔记</button>} />)}<Older more={rows.length > most ? () => setMost(most + 200) : undefined} rest={false} /></>;
}
function Orders({ a, names: n }: Page) {
  const { list, ready, more } = usePaperPast(a), [want, setWant] = useState<PaperState | ''>(''), rows = want ? list.filter(o => o.state === want) : list, set = (o: PaperPast) => o.type === 'market' || o.type === 'broke' ? undefined : o.price, rest = !more && kept(a);
  const pick = list.length > 0 && <label className="ph-want"><span>状态</span><select value={want} aria-label="按状态筛选" onChange={e => setWant(e.target.value as PaperState | '')}><option value="">全部状态</option>{(Object.keys(STATE_NAME) as PaperState[]).map(s => <option key={s} value={s}>{STATE_NAME[s]}</option>)}</select></label>;
  return <>{pick}{rows.map(o => <Deal key={o.n} top={<><Coin s={o.symbol} name={n.name(o.symbol)} /><Act side={o.side} /></>} end={STATE_NAME[o.state]} endTone={stateTone(o.state)} mid={set(o) === undefined ? `${TYPE_NAME[o.type]}，数量 ${amount(o.qty)}` : `${TYPE_NAME[o.type]} ${at(n, o.symbol, set(o))}，数量 ${amount(o.qty)}`} side={o.paid === undefined ? undefined : `成交 ${at(n, o.symbol, o.paid)}`} foot={`${shortTime(o.at)} 下单`} more={[['原因', o.why && told(o.why)], ['成交数量', o.state === 'part' && o.done !== undefined ? amount(o.done) : ''], ['止盈', at(n, o.symbol, o.take)], ['止损', at(n, o.symbol, o.stop)], ['手续费', o.fee ? fixed(o.fee, 2) : ''], ['下单时间', fullTime(o.at)], ['结束时间', fullTime(o.end)], ['编号', o.no]]} />)}
    {!rows.length && <None>{!ready ? '正在取委托记录' : want ? '取到的里面没有这种状态的。' : old() ? '电脑上的 OpenMarket 更新以后，这里才有记录。' : '还没有委托。'}</None>}<Older more={more} rest={rest && !!list.length} />{!more && !(rest && list.length) && <Since a={a} />}</>;
}
function Balances({ a, names: n, hide }: Page) {
  const { list, ready, more } = usePaperFills(a), rows = balanceRows(list); if (!rows.length) return <None>{ready ? `还没有成交，余额还是本金 ${hide(usd(a.start))} 美元。` : '正在取余额记录'}</None>;
  return <>{rows.map(r => <article className="ph-deal ph-say1" key={r.n}><p><b className={tone(r.change)}>{hide(signed(r.change))}</b><span>{hide(usd(r.before))} → {hide(usd(r.after))}</span></p><p>{balanceNote(r.fill, n)}</p><small>{fullTime(r.at)}</small></article>)}<Older more={more} rest={a.count > KEPT && (list.at(-1)?.n ?? 1) > 1} /></>;
}
function Logs({ a, names: n }: Page) {
  const { list, ready, more } = usePaperLogs(a), rest = !more && kept(a); if (!list.length) return <><None>{ready ? old() ? '电脑上的 OpenMarket 更新以后，这里才有记录。' : '还没有操作。' : '正在取操作日志'}</None><Since a={a} /></>;
  return <>{list.map(l => <article className="ph-deal ph-say1" key={l.n}><p>{logLine(l, n)}</p><small>{fullTime(l.at)}</small></article>)}<Older more={more} rest={rest && !!list.length} />{!more && !(rest && list.length) && <Since a={a} />}</>;
}

/** 选中的账户正好有正在看的品种时，图下面的一条。点开就是持仓 */
export function Stake({ symbol, code = codeOf(symbol) }: { symbol: SymbolId; code?: string | undefined }) {
  const state = usePaper(false), { card, veiled } = state, a = accountOf(state), h = holding(a ? [a] : [], symbol), on = !!h; usePaper(on);
  useLayoutEffect(() => { document.documentElement.toggleAttribute('data-stake', on); return () => document.documentElement.removeAttribute('data-stake'); }, [on]);
  // 在图上改完止损，或者关掉那一页以后才有结果的，说一声
  const waited = useRef(''); useEffect(() => {
    if (!card) return; const shown = () => paperOpen.get() || ticketOpen.get(); if (card.state !== 'done') {
      waited.current = card.id; const t = setTimeout(() => { if (!shown()) say('模拟交易的指令还在等电脑处理', { name: '看账户', run: () => openPaper() }); }, Math.max(0, card.at + 5000 - Date.now())); return () => clearTimeout(t);
    } if (waited.current !== card.id) return; waited.current = ''; if (shown()) return;
    say(card.reply?.ok ? `${card.what}：${told(card.reply.text)}` : `没有执行：${told(card.reply?.text ?? '')}`, { name: '看账户', run: () => openPaper() }); if (card.act.do !== 'order') paper.clear();
  }, [card]);
  if (!h) return null; const what = h.side > 0 ? '模拟多单' : h.side < 0 ? '模拟空单' : '模拟持仓', hide = (v: string) => veiled ? '••••' : v, many = handsOf(state.book).length > 1, who = h.who || (many ? told(a!.name) : '');
  return <button type="button" className="ph-stake" aria-haspopup="dialog" aria-label={`${code} 的模拟持仓，盈亏 ${hide(signed(h.made))} 美元`} onClick={() => openPaper('hold')}><span><b>{what}</b><i>{h.count > 1 ? `${h.count} 笔` : Number(h.qty.toPrecision(8))}</i><small>{code}{who && ` · ${who}`}</small></span><em className={tone(h.made)}>{hide(signed(h.made))}<small> ({signed(h.rate * 100)}%)</small></em><Icon name="up" /></button>;
}
