import { useEffect, useRef, useState, type ReactNode } from 'react';
import { paperMoney, PAPER_HANDS, toCsv, tradeRate, type Instrument, type Interval, type PaperAccount, type PaperPast, type PaperPosition, type PaperState, type PaperTrade, type Script, type SymbolId } from '@om/shared';
import { clock, seconds, showDay, useZone } from '../lib/dates.ts';
import { fixed, signed, tone } from '../lib/labels.ts';
import { accountOf, canDo, handsOf, paper, told, useAccountTrades, useAway, usePaper, usePaperFills, usePaperLogs, usePaperPast } from '../lib/paper.ts';
import { actName, amount, balanceNote, balanceRows, heldFor, LOCK_SHORT, logLine, namesOf, plain, rate, saveFile, sideName, STATE_NAME, TYPE_NAME, untilText, usd, type Names } from '../lib/paperText.ts';
import { Dock } from '../ui/Dock.tsx';
import { Badge, Icon } from '../ui/Icon.tsx';
import { AccountSettings, CardView, CloseForm, Frozen, Guard, Ib, NewAccount, Pop, Runs, SumCurve, usePop } from './PaperParts.tsx';

const HEIGHT = 'om.paper.height', TAB = 'om.paper.tab';
export type PaperTab = 'hold' | 'wait' | 'past' | 'balance' | 'logs' | 'trades' | 'stats' | 'runs';
export const PAPER_TABS: [PaperTab, string][] = [['hold', '仓位'], ['wait', '挂单'], ['past', '委托记录'], ['balance', '余额记录'], ['logs', '操作日志'], ['trades', '每笔交易'], ['stats', '分析'], ['runs', '策略']];
/** 日期和精确到秒的时间 */
export const fullTime = (t: number) => `${showDay(t, false, false)} ${seconds(t)}`;
export { namesOf };
export interface PaperPanelProps { instrument: Instrument | undefined; instruments: ReadonlyMap<SymbolId, Instrument>; interval: Interval; scripts: readonly Script[]; /** 正在看着 */ live: boolean; /** 图在回放 */ replaying?: boolean; onPick?: (s: SymbolId) => void; /** 从回测过来的，要跑哪个策略 */ ask?: string | undefined; onAsked?: () => void; /** 打开下单 */ onTicket?: () => void; /** 给一笔交易写笔记 */ onNote?: (group: string) => void; onClose: () => void }

/** 品种：图标和代码。点了在图上打开 */
export function Coin({ s, name, now, onPick }: { s: SymbolId; name: string; now?: boolean; onPick?: ((s: SymbolId) => void) | undefined }) { const body = <><Badge code={name} id={s} /><span className={`t-chip ${now ? 'cur' : ''}`}>{name}</span></>; return onPick ? <button type="button" className="t-coin" title={`在图上打开 ${name}`} onClick={() => onPick(s)}>{body}</button> : <span className="t-coin">{body}</span>; }
export const Way = ({ side }: { side: number }) => <span className={`t-tag ${side > 0 ? 'long' : 'short'}`}>{side > 0 ? '↗' : '↘'} {sideName(side > 0 ? 1 : -1)}</span>;
const Act = ({ side }: { side: number }) => <span className={side > 0 ? 't-buy' : 't-sell'}>{actName(side > 0 ? 1 : -1)}</span>;
type Head = [label: string, kind?: 'n' | 't-acts' | 'wide'];
function Table({ heads, children }: { heads: Head[]; children: ReactNode }) { return <table className="t-table"><thead><tr>{heads.map(([h, k], i) => <th key={i} className={k}>{h || <span className="sr">操作</span>}</th>)}</tr></thead>{children}</table>; }
const More = ({ more }: { more: (() => void) | undefined }) => more ? <button type="button" className="t-line t-more" onClick={more}>显示更早的</button> : null;
const Empty = ({ children }: { children: ReactNode }) => <div className="t-empty">{children}</div>;
/** 新功能是从哪天开始记的 */
const Since = ({ a }: { a: PaperAccount }) => a.since ? <p className="t-empty t-est">撤单、被拒和操作从 {fullTime(a.since)} 开始记，更早的没有。</p> : null;

/** 下面的面板 */
export function PaperPanel({ instrument, instruments, interval, scripts, live, replaying, onPick, ask, onAsked, onTicket, onNote, onClose }: PaperPanelProps) {
  const [tall, setTall] = useState(false), { book, error, card, veiled, at } = usePaper(live); useZone();
  const [tab, setTab] = useState<PaperTab>(() => { const t = localStorage.getItem(TAB) as PaperTab; return PAPER_TABS.some(x => x[0] === t) ? t : 'hold'; }), go = (t: PaperTab) => { localStorage.setItem(TAB, t); setTab(t); }; useEffect(() => { if (ask) go('runs'); }, [ask]);
  const [old, setOld] = useState<PaperAccount>(), [want, setWant] = useState<PaperState | ''>(''), a = old ?? accountOf({ book, at }), names = namesOf(instruments), hide = (v: string) => veiled ? '••••' : v, out = useRef<() => void>(undefined); useEffect(() => setOld(undefined), [at]);
  const count: Partial<Record<PaperTab, number>> = a ? { hold: a.positions.length, wait: a.orders.length, runs: book?.accounts.filter(x => x.run && !x.run.ended).length ?? 0 } : {}, m = a && paperMoney(a), past = { a: a!, names, here: instrument?.id, onPick, readonly: !!old || !!book?.frozen };
  const frame = (body: ReactNode) => <Dock name="模拟交易" save={HEIGHT} usual={380} tall={tall} className="t-desk tv">
    <div className="t-head"><h2><Icon name="trade" />模拟交易</h2>{onTicket && <button type="button" className="b text" onClick={onTicket}>下单</button>}<Ib icon="minus" label="收起模拟交易" onClick={onClose} /><Ib icon={tall ? 'shrink' : 'full'} label={tall ? '缩回下面' : '放大'} onClick={() => setTall(!tall)} /></div>{body}</Dock>;
  if (!book) return frame(<p className={`note ${error ? 'bad' : ''}`} role="status">{error || '正在打开账本'}</p>);
  if (!a || !m) return frame(book.frozen ? <Frozen why={book.frozen} /> : book.accounts.length ? <Empty><p>原来选的账户不在了，选一个接着看。</p><div className="t-tabs" style={{ padding: '12px 0' }}>{book.accounts.map(x => <button key={x.id} className="t-pill" onClick={() => paper.pick(x.id)}>{told(x.name)}</button>)}</div></Empty> : <Empty>还没有账户。</Empty>);
  return frame(<>
    <div className="t-acct"><AccountMenu a={a} far={!!book.remote} hide={hide} onOld={setOld} />
      <span>未实现盈亏<b className={tone(m.floating)}>{hide(signed(m.floating))}</b></span><span title="已经平仓的，扣掉全部手续费">已实现盈亏<b className={tone(a.balance - a.start)}>{hide(signed(a.balance - a.start))}</b></span><span>权益<b>{hide(usd(m.equity))}</b></span><span>持仓占用<b>{hide(usd(m.used))}</b></span><span>可用资金<b>{hide(usd(m.free))}</b></span>
      <Ib icon={veiled ? 'eyeoff' : 'eye'} label={veiled ? '显示金额' : '隐藏金额'} on={veiled} onClick={() => paper.veil(!veiled)} /></div>
    <div className="t-tabs" role="group" aria-label="看哪一页">{PAPER_TABS.map(([t, label]) => <button type="button" key={t} className={`t-pill ${tab === t ? 'on' : ''}`} aria-pressed={tab === t} onClick={() => go(t)}>{label}{count[t] ? ` ${count[t]}` : ''}</button>)}{tab === 'past' && <StateFilter want={want} onWant={setWant} />}{tab !== 'stats' && tab !== 'runs' && <Ib icon="save" boxed label="存成表格文件" onClick={() => out.current?.()} />}</div>
    {old && <p className="t-stop"><Icon name="lock" /><span><b>{told(old.name)}</b>这是以前的账户，只能看。<button type="button" className="t-line" style={{ marginLeft: 8 }} onClick={() => setOld(undefined)}>回到现在的账户</button></span></p>}
    {!old && a.day?.locked && <p className="t-stop" role="status"><Icon name="lock" /><span><b>今天不能再开新仓</b>{LOCK_SHORT[a.day.locked](a.limits ?? {})}。平仓、撤单和止损照常。</span></p>}
    {book.frozen && <Frozen why={book.frozen} />}{a.halted && <p className="note bad" role="alert">{told(a.halted)}</p>}{error && <p className="note bad" role="status">{error}</p>}
    <div className="t-scroll">{card && card.act.do !== 'order' && <div style={{ padding: '0 16px 12px' }}><CardView card={card} /></div>}
      {tab === 'hold' ? <Holds {...past} out={out} hide={hide} /> : tab === 'wait' ? <Waits {...past} out={out} /> : tab === 'past' ? <Pasts {...past} want={want} out={out} /> : tab === 'balance' ? <Balances {...past} out={out} hide={hide} /> : tab === 'logs' ? <Logs {...past} out={out} /> : tab === 'trades' ? <Trades {...past} out={out} hide={hide} onNote={onNote} /> : tab === 'stats' ? <Stats {...past} hide={hide} />
        : <Runs all={book.accounts} scripts={scripts} instrument={replaying ? undefined : instrument} interval={interval} ask={ask} onAsked={onAsked} name={names.name} onShow={id => { paper.pick(id); go('hold'); }} />}</div>
  </>);
}

/** 账户名和余额，点开能换、新建、设置、看以前的 */
export function AccountMenu({ a, far, hide, onOld, plain: bare }: { a: PaperAccount; far: boolean; hide: (v: string) => string; onOld?: (a: PaperAccount) => void; /** 只显示名字 */ plain?: boolean }) {
  const { book } = usePaper(false), menu = usePop(), [mode, setMode] = useState<'list' | 'new' | 'old'>('list'), [setting, setSetting] = useState<string>(), hands = handsOf(book), runs = book?.accounts.filter(x => x.run) ?? [], newer = canDo(book), away = useAway(mode === 'old'), target = book?.accounts.find(x => x.id === setting), close = () => { menu.close(); setMode('list'); };
  const row = (x: PaperAccount) => <div className="t-who" key={x.id}><button type="button" className={`t-row ${x.id === a.id ? 'on' : ''}`} aria-pressed={x.id === a.id} onClick={() => { paper.pick(x.id); close(); }}><span>{told(x.name)}<small>{x.run ? '策略，' : ''}{hide(usd(x.balance))} 美元</small></span></button>{!x.run && !book?.frozen && <Ib icon="gear" label={`设置 ${told(x.name)}`} onClick={() => { setSetting(x.id); close(); }} />}</div>;
  return <><button type="button" aria-haspopup="dialog" aria-expanded={!!menu.at} onClick={e => { setMode('list'); menu.open(e); }}>{bare ? told(a.name) : <>{told(a.name)} <b>{hide(usd(a.balance))}</b> <small className="mute">美元</small></>}<Icon name="down" /></button>
    {menu.at && <Pop key={mode} at={menu.at} onClose={close} label="账户" kind={mode === 'new' ? 'pad' : ''}>{mode === 'new' ? <NewAccount names={hands.map(x => x.name)} onDone={close} /> : mode === 'old' ? <>{away.map(x => <button type="button" key={x.id} className="t-row" onClick={() => { onOld?.(x); close(); }}><span>{told(x.name)}<small>{fullTime(x.made)} 开，最后余额 {hide(usd(x.balance))} 美元</small></span></button>)}{!away.length && <p className="t-est" style={{ padding: 8 }}>没有以前的账户。重置过或者收起来的会放在这里。</p>}</>
      : <>{hands.map(row)}{runs.length > 0 && <hr />}{runs.map(row)}{!book?.frozen && newer && <><hr />{hands.length < PAPER_HANDS ? <button type="button" className="t-row" onClick={() => setMode('new')}><Icon name="plus" /><span>新建账户</span></button> : <p className="t-est" style={{ padding: 8 }}>手动账户最多 {PAPER_HANDS} 个，已经满了。</p>}</>}{far ? <p className="t-est" style={{ padding: 8 }}>重置以前的和收起来的账户，在电脑上看。</p> : onOld && <button type="button" className="t-row" onClick={() => setMode('old')}><Icon name="folder" /><span>以前的账户</span></button>}</>}</Pop>}
    {target && <SettingsDialog a={target} hands={hands} newer={newer} far={far} onClose={() => setSetting(undefined)} />}</>;
}
export function SettingsDialog({ onClose, ...rest }: { a: PaperAccount; hands: PaperAccount[]; newer: boolean; far: boolean; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null); useEffect(() => { box.current!.showModal(); }, []);
  return <dialog className="tv t-dlg" ref={box} aria-label="账户设置" onClose={onClose} onPointerDown={e => { if (e.target === box.current) box.current.close(); }}><div className="ph"><h2>{told(rest.a.name)} 的设置</h2><span className="grow" /><button className="b ic" aria-label="关闭" onClick={() => box.current!.close()}><Icon name="close" /></button></div><AccountSettings {...rest} onDone={() => box.current?.close()} /></dialog>;
}
function StateFilter({ want, onWant }: { want: PaperState | ''; onWant: (v: PaperState | '') => void }) {
  const menu = usePop(), all = ['', ...Object.keys(STATE_NAME)] as (PaperState | '')[], name = (v: PaperState | '') => v ? STATE_NAME[v] : '全部状态';
  return <><button type="button" className="t-pill sub" aria-haspopup="dialog" onClick={menu.open}>{name(want)}<Icon name="down" /></button>{menu.at && <Pop at={menu.at} onClose={menu.close} label="按状态筛选">{all.map(v => <button type="button" key={v} className={`t-row ${want === v ? 'on' : ''}`} aria-pressed={want === v} onClick={() => { onWant(v); menu.close(); }}>{name(v)}</button>)}</Pop>}</>;
}

interface Page { a: PaperAccount; names: Names; /** 图上正开着哪个 */ here: SymbolId | undefined; onPick: ((s: SymbolId) => void) | undefined; /** 只能看 */ readonly: boolean; out?: { current: (() => void) | undefined } }
/** 右上角的导出，存这一页现在显示的 */
const useOut = (out: Page['out'], what: string, a: PaperAccount, rows: () => (string | number | undefined)[][]) => { useEffect(() => { if (out) out.current = () => saveFile(`${told(a.name)} ${what}.csv`, toCsv(rows())); }); };
const at = (n: Names, s: SymbolId, v: number | undefined) => v === undefined ? '' : fixed(v, n.digits(s));

function Holds({ a, names: n, here, onPick, readonly, out, hide }: Page & { hide: (v: string) => string }) {
  const edit = usePop(), shut = usePop(), [on, setOn] = useState<PaperPosition>(), made = (p: PaperPosition) => p.side * p.qty * (p.last - p.price), now = on && a.positions.find(p => p.id === on.id);
  useOut(out, '仓位', a, () => [['品种', '多空', '数量', '开仓价', '现价', '市值', '盈亏', '收益率', '止损', '止盈', '开仓时间'], ...a.positions.map(p => [n.name(p.symbol), sideName(p.side), p.qty, p.price, p.last, p.qty * p.last, made(p), `${fixed(made(p) / (p.qty * p.price) * 100, 2)}%`, p.stop, p.take, fullTime(p.at)])]);
  if (!a.positions.length) return <Empty>没有持仓。在右边的下单里买一笔，这里就会显示盈亏。</Empty>;
  return <><Table heads={[['品种'], ['方向'], ['开仓时间'], ['数量', 'n'], ['开仓价', 'n'], ['现价', 'n'], ['盈亏', 'n'], ['收益率', 'n'], ['止盈', 'n'], ['止损', 'n'], ['市值', 'n'], ['', 't-acts']]}><tbody>{a.positions.map(p => <tr key={p.id}><td><Coin s={p.symbol} name={n.name(p.symbol)} now={p.symbol === here} onPick={onPick} /></td><td><Way side={p.side} /></td><td>{fullTime(p.at)}</td><td className="n">{amount(p.qty)}</td><td className="n">{at(n, p.symbol, p.price)}</td><td className="n">{at(n, p.symbol, p.last)}</td><td className={`n ${tone(made(p))}`}>{hide(signed(made(p)))}</td><td className={`n ${tone(made(p))}`}>{rate(made(p) / (p.qty * p.price))}</td><td className="n">{at(n, p.symbol, p.take) || <span className="mute">没有</span>}</td><td className="n">{at(n, p.symbol, p.stop) || <span className="mute">没有</span>}</td><td className="n">{hide(usd(p.qty * p.last))}</td>
    <td className="t-acts">{!readonly && !a.run && <><Ib icon="edit" label="改止损和止盈" onClick={e => { setOn(p); edit.open(e); }} /><Ib icon="close" label="平仓" onClick={e => { setOn(p); shut.open(e); }} /></>}</td></tr>)}</tbody></Table>
    {edit.at && now && <Pop at={edit.at} onClose={edit.close} label="改止损和止盈" kind="pad"><Guard a={a} p={now} d={n.digits(now.symbol)} name={n.name(now.symbol)} onDone={edit.close} /></Pop>}{shut.at && now && <Pop at={shut.at} onClose={shut.close} label="平仓" kind="pad"><CloseForm a={a} p={now} digits={n.volume(now.symbol)} name={n.name(now.symbol)} onDone={shut.close} /></Pop>}</>;
}
function Waits({ a, names: n, here, onPick, readonly, out }: Page) {
  useOut(out, '挂单', a, () => [['品种', '买卖', '类型', '数量', '价格', '止损', '止盈', '有效期', '下单时间', '编号'], ...a.orders.map(o => [n.name(o.symbol), actName(o.side), TYPE_NAME[o.type], o.qty, o.type === 'market' ? '' : o.price, o.stop, o.take, untilText(o, fullTime), fullTime(o.at), o.no])]);
  if (!a.orders.length) return <Empty>没有挂单。限价单和触发单下了以后、没成交以前会在这里。</Empty>;
  return <Table heads={[['品种'], ['买卖'], ['类型'], ['数量', 'n'], ['价格', 'n'], ['止盈', 'n'], ['止损', 'n'], ['有效期'], ['下单时间'], ['编号', 'n'], ['', 't-acts']]}><tbody>{a.orders.map(o => <tr key={o.id}><td><Coin s={o.symbol} name={n.name(o.symbol)} now={o.symbol === here} onPick={onPick} /></td><td><Act side={o.side} /></td><td>{o.type === 'market' ? '等开盘' : TYPE_NAME[o.type]}{o.pos && '（平仓）'}</td><td className="n">{amount(o.qty)}</td><td className="n">{o.type === 'market' ? '' : at(n, o.symbol, o.price)}</td><td className="n">{at(n, o.symbol, o.take)}</td><td className="n">{at(n, o.symbol, o.stop)}</td><td>{untilText(o, fullTime)}</td><td>{fullTime(o.at)}</td><td className="n">{o.no}</td><td className="t-acts">{!readonly && !a.run && <Ib icon="close" label="撤单" onClick={() => void paper.send({ do: 'cancel', account: a.id, order: o.id }, `撤掉 ${n.name(o.symbol)} 的挂单`)} />}</td></tr>)}</tbody></Table>;
}
/** 委托的状态是好是坏 */
export const stateTone = (s: PaperState) => s === 'done' ? 'up' : s === 'part' ? 'caution' : s === 'no' ? 'bad' : 'mute';
function Pasts({ a, names: n, here, onPick, out, want }: Page & { want: PaperState | '' }) {
  const { list, ready, more } = usePaperPast(a), rows = want ? list.filter(o => o.state === want) : list, set = (o: PaperPast) => o.type === 'market' || o.type === 'broke' ? undefined : o.price;
  useOut(out, '委托记录', a, () => [['品种', '买卖', '类型', '数量', '价格', '止损', '止盈', '成交价', '成交数量', '状态', '原因', '手续费', '下单时间', '结束时间', '编号'], ...rows.map(o => [n.name(o.symbol), actName(o.side), TYPE_NAME[o.type], o.qty, set(o), o.stop, o.take, o.paid, o.done, STATE_NAME[o.state], o.why && told(o.why), o.fee, fullTime(o.at), fullTime(o.end), o.no])]);
  if (!rows.length) return <><Empty>{!ready ? '正在取委托记录' : want ? '取到的里面没有这种状态的。' : '还没有委托。'}</Empty><Since a={a} /><More more={more} /></>;
  return <><Table heads={[['品种'], ['买卖'], ['类型'], ['数量', 'n'], ['价格', 'n'], ['成交价', 'n'], ['状态'], ['手续费', 'n'], ['下单时间'], ['结束时间'], ['编号', 'n']]}><tbody>{rows.map(o => <tr key={o.n}><td><Coin s={o.symbol} name={n.name(o.symbol)} now={o.symbol === here} onPick={onPick} /></td><td><Act side={o.side} /></td><td>{TYPE_NAME[o.type]}{o.close && o.type !== 'loss' && o.type !== 'take' && o.type !== 'broke' && '（平仓）'}</td><td className="n">{amount(o.qty)}{o.state === 'part' && o.done !== undefined && <small><br />成交 {amount(o.done)}</small>}</td><td className="n">{at(n, o.symbol, set(o))}</td><td className="n">{at(n, o.symbol, o.paid)}</td><td><span className={stateTone(o.state)}>{STATE_NAME[o.state]}</span>{o.why && <small><br />{told(o.why)}</small>}</td><td className="n">{o.fee ? fixed(o.fee, 2) : ''}</td><td>{fullTime(o.at)}</td><td>{fullTime(o.end)}</td><td className="n">{o.no}</td></tr>)}</tbody></Table><More more={more} />{!more && <Since a={a} />}</>;
}
function Balances({ a, names: n, out, hide }: Page & { hide: (v: string) => string }) {
  const { list, ready, more } = usePaperFills(a), rows = balanceRows(list);
  useOut(out, '余额记录', a, () => [['时间', '之前余额', '之后余额', '变化', '说明'], ...rows.map(r => [fullTime(r.at), r.before, r.after, r.change, balanceNote(r.fill, n)])]);
  if (!rows.length) return <Empty>{ready ? `还没有成交，余额还是本金 ${hide(usd(a.start))} 美元。` : '正在取余额记录'}</Empty>;
  return <><Table heads={[['时间'], ['之前余额', 'n'], ['之后余额', 'n'], ['变化', 'n'], ['说明', 'wide']]}><tbody>{rows.map(r => <tr key={r.n}><td>{fullTime(r.at)}</td><td className="n">{hide(usd(r.before))}</td><td className="n">{hide(usd(r.after))}</td><td className={`n ${tone(r.change)}`}>{hide(signed(r.change))}</td><td className="wide">{balanceNote(r.fill, n)}</td></tr>)}</tbody></Table><More more={more} /></>;
}
function Logs({ a, names: n, out }: Page) {
  const { list, ready, more } = usePaperLogs(a); useOut(out, '操作日志', a, () => [['时间', '内容'], ...list.map(l => [fullTime(l.at), logLine(l, n)])]);
  if (!list.length) return <><Empty>{ready ? '还没有操作。' : '正在取操作日志'}</Empty><Since a={a} /></>;
  return <><Table heads={[['时间'], ['内容', 'wide']]}><tbody>{list.map(l => <tr key={l.n}><td>{fullTime(l.at)}</td><td className="wide">{logLine(l, n)}</td></tr>)}</tbody></Table><More more={more} />{!more && <Since a={a} />}</>;
}
function Trades({ a, names: n, here, onPick, out, hide, onNote }: Page & { hide: (v: string) => string; onNote?: ((group: string) => void) | undefined }) {
  const { trades, ready } = useAccountTrades(a), [most, setMost] = useState(100), rows = [...trades].reverse();
  useOut(out, '每笔交易', a, () => [['品种', '多空', '数量', '开仓时间', '开仓编号', '开仓价', '平仓时间', '平仓编号', '平仓价', '手续费', '净盈亏', '收益率', '拿了多久'], ...rows.map(t => [n.name(t.symbol), sideName(t.side), t.qty, fullTime(t.from), t.into, t.entry, fullTime(t.to), t.out, t.exit, t.fee, t.made, `${fixed(tradeRate(t) * 100, 2)}%`, heldFor(t.to - t.from)])]);
  if (!rows.length) return <Empty>{ready ? '还没有平完的交易。从开仓到全部平掉算一笔。' : '正在算每笔交易'}</Empty>;
  return <><Table heads={[['品种'], ['方向'], ['类型'], ['日期和时间'], ['编号', 'n'], ['价格', 'n'], ['数量', 'n'], ['净盈亏', 'n'], ['收益率', 'n'], ['拿了多久', 'n'], ['', 't-acts']]}>{rows.slice(0, most).map(t => <tbody className="t-duo" key={t.group}><tr className="first"><td rowSpan={2}><Coin s={t.symbol} name={n.name(t.symbol)} now={t.symbol === here} onPick={onPick} /></td><td rowSpan={2}><Way side={t.side} /></td><td>平仓</td><td>{fullTime(t.to)}</td><td className="n">{t.out}</td><td className="n">{at(n, t.symbol, t.exit)}</td><td rowSpan={2} className="n">{amount(t.qty)}<br /><small>{hide(usd(t.cost))} 美元</small></td><td rowSpan={2} className={`n ${tone(t.made)}`}>{hide(signed(t.made))}</td><td rowSpan={2} className={`n ${tone(t.made)}`}>{rate(tradeRate(t))}</td><td rowSpan={2} className="n">{heldFor(t.to - t.from)}</td><td rowSpan={2} className="t-acts">{onNote && <Ib icon="memo" label="写笔记" onClick={() => onNote(t.group)} />}</td></tr><tr className="second"><td>开仓</td><td>{fullTime(t.from)}</td><td className="n">{t.into}</td><td className="n">{at(n, t.symbol, t.entry)}</td></tr></tbody>)}</Table><More more={rows.length > most ? () => setMost(most + 200) : undefined} /></>;
}
/** 分析里的几个数 */
export function figures(t: readonly PaperTrade[], s: ReturnType<typeof useAccountTrades>['stats'], hide: (v: string) => string): [string, string][] { return [['胜率', `${fixed(s.rate * 100, 2)}%　${s.wins}/${t.length}`], ['获利因子', s.factor === undefined ? '还没有亏过' : fixed(s.factor, 2)], ['平均每笔', hide(signed(s.avg))], ['平均赚和平均亏之比', s.ratio === undefined ? '还算不出' : fixed(s.ratio, 2)], ['最大回撤', hide(usd(s.drop))], ['手续费', hide(usd(s.fee))]]; }
export function Stats({ a, hide }: Page & { hide: (v: string) => string }) {
  const { trades, stats: s, ready } = useAccountTrades(a); if (!trades.length) return <Empty>{ready ? '还没有平完的交易，平掉一笔以后就能看到胜率和累计盈亏。' : '正在算'}</Empty>;
  return <><div className="t-figs">{figures(trades, s, hide).map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}</div><div className="t-ph">累计盈亏</div><span className="t-leg" style={{ '--c': 'var(--buyt)' } as React.CSSProperties}>净盈亏 <span className={tone(s.net)}>{hide(signed(s.net))}</span></span>{!hide('').length && <SumCurve line={s.line} height={190} color="buyt" label="累计盈亏" fmt={t => `${showDay(t, false, false)} ${clock(t)}`} />}<p className="t-empty t-est">只算这个账户现在这一段，重置以前的不算在内。{trades.length < 30 && '还不到 30 笔，太少了，看不出好坏。'}</p></>;
}
export { plain };
