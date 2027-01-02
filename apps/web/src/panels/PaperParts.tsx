import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { paperCopy, paperLocked, paperMoney, paperMost, paperQty, paperSize, scriptName, type Instrument, type Interval, type PaperAccount, type PaperLimits, type PaperPosition, type PaperSide, type Script, type SymbolId } from '@om/shared';
import { clock, showDay, useZone } from '../lib/dates.ts';
import { fixed, signed, tone } from '../lib/labels.ts';
import { paper, told, useBest, usePaper, usePaperQuote, type PaperCard } from '../lib/paper.ts';
import { actName, amount, LIMIT_NAME, LOCK_SHORT, plain, rate, readNumber as read, sideName, TYPE_NAME, usd } from '../lib/paperText.ts';
import { zoomOf } from '../lib/uiSize.ts';
import { isStrategy } from '../pine/backtest.ts';
import { Badge, Icon, type IconName } from '../ui/Icon.tsx';
import '../paper.css';

/* 模拟交易的零件。电脑、网页和手机用同一份，各自摆成自己的样子 */

/** 只有图标的按钮 */
export const Ib = ({ icon, label, boxed, on, ...rest }: { icon: IconName; label: string; boxed?: boolean; on?: boolean } & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'className'>) => <button type="button" className={`t-ib ${boxed ? 't-bx' : ''} ${on ? 'on' : ''}`} aria-label={label} title={label} {...rest}><Icon name={icon} /></button>;

/** 贴着按钮弹出来的小窗。点外面、按 Esc 就关 */
export function Pop({ at, onClose, children, label, kind = '' }: { at: HTMLElement; onClose: () => void; children: ReactNode; label: string; kind?: string }) {
  const box = useRef<HTMLDivElement>(null), [spot, setSpot] = useState<CSSProperties>({ visibility: 'hidden' }), close = useRef(onClose); close.current = onClose;
  useLayoutEffect(() => {
    const el = box.current!, z = zoomOf(el), a = at.getBoundingClientRect(), { width: w, height: h } = el.getBoundingClientRect(), below = a.bottom + 4 + h <= innerHeight - 8 || a.top < h + 12; setSpot({ left: Math.max(8, Math.min(a.left + w > innerWidth - 8 ? a.right - w : a.left, innerWidth - w - 8)) / z, top: (below ? Math.min(a.bottom + 4, Math.max(8, innerHeight - h - 8)) : a.top - 4 - h) / z });
    (el.querySelector<HTMLElement>('input,select,[data-first]') ?? el.querySelector<HTMLElement>('button'))?.focus(); const out = (e: PointerEvent) => { if (!el.contains(e.target as Node) && !at.contains(e.target as Node)) close.current(); }, key = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close.current(); at.focus(); } };
    addEventListener('pointerdown', out, true); addEventListener('keydown', key, true); return () => { removeEventListener('pointerdown', out, true); removeEventListener('keydown', key, true); };
  }, [at]);
  return createPortal(<div className={`tv t-pop ${kind}`} ref={box} role="dialog" aria-label={label} style={spot}>{children}</div>, at.closest('dialog') ?? document.body);
}
/** 点一下弹出小窗的按钮。children 拿到关掉它的办法 */
export function usePop(): { at: HTMLElement | null; open: (e: { currentTarget: HTMLElement }) => void; close: () => void } { const [at, setAt] = useState<HTMLElement | null>(null); return { at, open: e => { const el = e.currentTarget; setAt(now => now === el ? null : el); }, close: () => setAt(null) }; }

/** 要点两下才做的按钮 */
export function Sure({ label, sure, danger, onGo }: { label: string; sure: string; danger?: boolean; onGo: () => void }) {
  const [asking, setAsking] = useState(false); useEffect(() => { if (!asking) return; const t = setTimeout(() => setAsking(false), 6000); return () => clearTimeout(t); }, [asking]);
  return asking ? <span className="psure"><button type="button" className={`b ${danger ? 'bad' : 'on'}`} autoFocus onClick={() => { setAsking(false); onGo(); }}>{sure}</button><button type="button" className="b" onClick={() => setAsking(false)}>取消</button></span> : <button type="button" className="b" onClick={() => setAsking(true)}>{label}</button>;
}
export function Frozen({ why }: { why: string }) { return <div className="note caution pfroze" role="alert"><p><b>账本现在只能看。</b>{told(why)}</p><p>确认以后会换成新编号的账户接着用：余额和持仓照现在看到的，挂单撤掉，策略要重新开始。</p><Sure label="我看过了，接着用" sure="确认换成新账户" onGo={() => void paper.thaw()} /></div>; }

/** 做一件事以后的卡片。有结果以前不会再出现下单按钮 */
export function CardView({ card: c }: { card: PaperCard }) {
  const [now, setNow] = useState(Date.now); useEffect(() => { if (c.state === 'done') return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [c.state]);
  const slow = now - c.at > 10_000, asked = paper.state().book?.asked?.find(x => x.id === c.id);
  if (c.state === 'done') return <div className={`pcard ${c.reply?.ok ? 'ok' : 'no'}`} role="status"><b>{c.reply?.ok ? told(c.reply.text) : `没有执行：${told(c.reply?.text ?? '')}`}</b><small>{c.what}</small><button type="button" className="t-go" onClick={() => paper.clear()}>{c.act.do === 'order' ? '另下一单' : '知道了'}</button></div>;
  return <div className="pcard" role="status"><b>{c.state === 'sending' ? '正在送出' : c.error ? '没有收到回应' : asked && !asked.sent ? now - c.at < 3000 ? '正在送出' : '还没有送出，连上网后自动送' : slow ? '电脑没有回应，上线后处理' : '已送出，等电脑'}</b><small>{c.what}</small>{c.error && <small className="bad">{c.error}</small>}
    <button type="button" className="t-go" onClick={() => void paper.refresh()}>查询结果</button>{slow && c.state !== 'sending' && <button type="button" className="b text" onClick={() => paper.retry()}>重试（不会重复买）</button>}{slow && <Sure label="不等了，回去下单" sure="上一单可能已经成交，确定" onGo={() => paper.clear()} />}</div>;
}

/** 填数字的一格：左边填，右边写着换算，点一下换成按另一种填 */
function NumBox({ label, value, onValue, side, onSwap, swap, off, hint = '' }: { label: string; value: string; onValue: (v: string) => void; side?: string | undefined; onSwap?: () => void; swap?: string; off?: boolean; hint?: string }) {
  return <div className={`t-in ${off ? 'off' : ''}`}><input inputMode="decimal" aria-label={label} value={value} disabled={off} placeholder={hint} onChange={e => onValue(e.target.value)} />{side && (onSwap ? <button type="button" disabled={off} title={swap} aria-label={swap} onClick={onSwap}><Icon name="swap" />{side}</button> : <span className="mute">{side}</span>)}</div>;
}
type Mode = 'money' | 'qty' | 'risk'; type Kind = 'market' | 'limit' | 'stop';
const SIZE = 'om.paper.size', KINDS: Kind[] = ['market', 'limit', 'stop'];
/** 下单。电脑在右边栏，手机占一屏。一个账户、一个品种一份，换了就清空重填 */
const withFace = (n: number | undefined, had = 0) => n === undefined ? undefined : n + had;
export function Ticket({ account: a, instrument: i, live, newer = true, start, veil, accounts }: { account: PaperAccount | undefined; instrument: Instrument | undefined; live: boolean; /** 电脑会做触发单 */ newer?: boolean; /** 从图上点过来的 */ start?: PaperSide | undefined; veil?: boolean; /** 有几个手动账户能换 */ accounts?: PaperAccount[] }) {
  const { card, book } = usePaper(live), q = usePaperQuote(i?.id, live), [side, setSide] = useState<PaperSide>(start ?? 1), [type, setType] = useState<Kind>('market'), [mode, setMode] = useState<Mode>(() => { const m = localStorage.getItem(SIZE); return m === 'money' || m === 'risk' ? m : 'qty'; }), [size, setSize] = useState(''), [at, setAt] = useState(''), [own, setOwn] = useState(false), [exits, setExits] = useState(true), [on, setOn] = useState({ take: false, stop: false }), [pct, setPct] = useState({ take: false, stop: false }), [val, setVal] = useState({ take: '', stop: '' }), [until, setUntil] = useState('0'), [again, setAgain] = useState(false);
  const waiting = book?.asked?.filter(x => x.act.do === 'order').length ?? 0, sent = card?.act.do === 'order' && card.reply?.ok; useEffect(() => { if (start) setSide(start); }, [start]);
  // 做成了就清空，不把这一单的价带到下一单；没做成的留着，好改了再试
  useEffect(() => { if (sent) { setSize(''); setAt(''); setOwn(false); setVal({ take: '', stop: '' }); setOn({ take: false, stop: false }); } }, [sent]); useEffect(() => setAgain(false), [waiting, card?.id]);
  const now = q && 'price' in q ? q.price : undefined, best = useBest(i, now, live); if (!i) return <p className="note">先在图上打开一个品种。</p>; if (!a) return <p className="note">先选一个手动账户，再下单。</p>;
  const d = i.pricePrecision, set = read(at), price = type === 'market' ? now : set, face = a.positions.find(p => p.symbol === i.id && p.side !== side), same = a.positions.find(p => p.symbol === i.id && p.side === side), spot = { symbol: i.id, side };
  const exit = (k: 'take' | 'stop') => { if (!on[k]) return undefined; const n = read(val[k]); if (n === undefined || !price) return undefined; return pct[k] ? Number((price * (1 + (k === 'take' ? side : -side) * n / 100)).toFixed(d)) : n; }, tp = exit('take'), sl = exit('stop');
  const most = price ? paperMost(a, price, i.volumePrecision, type !== 'limit', spot) : 0, n = read(size), raw = !price || !n ? undefined : mode === 'money' ? n / price : mode === 'qty' ? n : sl ? /* 算的是新开的部分，手里反方向的另外先平掉 */ withFace(paperSize(a, side, price, sl, n), face?.qty) : undefined, qty = raw === undefined ? undefined : Math.min(paperQty(raw * (1 + 1e-9), i.volumePrecision), most), cost = qty && price ? qty * price : 0, share = most && qty ? Math.min(1, qty / most) : 0;
  const shut = face && qty ? Math.min(qty, face.qty) : 0, rest = qty ? Number((qty - shut).toPrecision(12)) : 0, into = price ? price * (1 + (type === 'limit' ? 0 : side * a.slip)) : 0, made = face && shut ? face.side * shut * (into - face.price) - into * shut * a.fee - face.fee * shut / face.qty : 0, lock = paperLocked(a);
  /** 碰到这个价大约赚亏多少，算上来回手续费 */ const guess = (to: number, slip: boolean) => { const out = slip ? to * (1 - side * a.slip) : to; return rest * (side * (out - into) - (out + into) * a.fee); };
  const wrong = (v: number | undefined, sign: number) => v !== undefined && price !== undefined && sign * (v - price) <= 0, than = type === 'limit' ? '限价' : type === 'stop' ? '触发价' : '现价';
  const bad = q && 'bad' in q ? told(q.bad) : a.halted ? told(a.halted) : lock && !face ? told(lock) : type === 'stop' && set && now && side * (set - now) <= 0 ? side > 0 ? '买入的触发价要高于现价' : '卖出的触发价要低于现价' : rest > 0 && wrong(sl, -side) ? side > 0 ? `止损价要低于${than}` : `止损价要高于${than}` : rest > 0 && wrong(tp, side) ? side > 0 ? `止盈价要高于${than}` : `止盈价要低于${than}` : mode === 'risk' && n && !sl ? '按亏损算数量，要先打开止损价并填好' : n && qty !== undefined && !shut && cost < 1 ? '可用的钱不够，或者数量太少' : '';
  const verb = side > 0 ? '模拟买入' : '模拟卖出', busy = !!card && card.state !== 'done', ready = !!qty && !bad && !!price && !busy && !book?.frozen && (!on.take || rest <= 0 || tp !== undefined) && (!on.stop || rest <= 0 || sl !== undefined);
  const slide = (f: number) => { if (!price) return; const m = mode === 'risk' ? 'qty' : mode; if (m !== mode) setMode(m); const v = paperQty(most * f, i.volumePrecision); setSize(v ? m === 'money' ? (v * price).toFixed(2) : plain(v) : ''); }, unit = (m: Mode) => { localStorage.setItem(SIZE, m); setMode(m); setSize(m === 'risk' || mode === 'risk' || !qty ? '' : m === 'money' ? price ? (qty * price).toFixed(2) : '' : plain(qty)); };
  const what = `${verb} ${plain(qty ?? 0)} ${i.code}${type === 'market' ? '' : `，${TYPE_NAME[type]} ${at}`}，${told(a.name)}`, hide = (v: string) => veil ? '••••' : v;
  /** 换买卖或者换种类。价格还没有自己填过的，照新的方向先填一个 */
  const turn = (s: PaperSide, k: Kind) => { setSide(s); setType(k); if (k !== 'market' && now && !own) setAt(plain(Number((now * (1 + (k === 'stop' ? s : -s) * 0.005)).toFixed(d)))); };
  const row = (k: 'take' | 'stop', label: string) => { const v = k === 'take' ? tp : sl; return <div key={k}><div className="t-lb"><span>{label}</span><button type="button" className="t-sw" role="switch" aria-checked={on[k]} aria-label={label} onClick={() => setOn(o => ({ ...o, [k]: !o[k] }))} /></div>
    <NumBox label={label} value={val[k]} off={!on[k]} onValue={x => setVal(o => ({ ...o, [k]: x }))} hint={pct[k] ? '百分比' : '价格'} side={on[k] && v !== undefined && price ? pct[k] ? fixed(v, d) : `${signed((v / price - 1) * 100)}%` : pct[k] ? '%' : '价格'} swap={pct[k] ? '换成按价格填' : '换成按百分比填'} onSwap={() => { const x = pct[k] ? v === undefined ? '' : plain(v) : v !== undefined && price ? plain(Number((Math.abs(v / price - 1) * 100).toFixed(2))) : ''; setPct(o => ({ ...o, [k]: !o[k] })); setVal(o => ({ ...o, [k]: x })); }} />
    {on[k] && v !== undefined && rest > 0 && <p className="t-est">{k === 'take' ? '碰到止盈大约' : '碰到止损大约'} <b className={tone(guess(v, k === 'stop'))}>{signed(guess(v, k === 'stop'), 2)}</b>，含手续费</p>}</div>; };
  return <form className="t-form" data-side={side > 0 ? 'buy' : 'sell'} onSubmit={e => { e.preventDefault(); if (!ready) return; if (waiting && !again) { setAgain(true); return; } setAgain(false); void paper.send({ do: 'order', account: a.id, symbol: i.id, side, type, qty: qty!, ...(newer && { v: 2 as const }), ...(type !== 'market' && { price: set! }), ...(rest > 0 && sl && { stop: sl }), ...(rest > 0 && tp && { take: tp }), ...(type !== 'market' && until !== '0' && { until: Date.now() + Number(until) * 36e5 }), ...(type === 'market' && { seen: now! }) }, what); }}>
    <div className="t-quote" role="group" aria-label="卖出还是买入">{([-1, 1] as const).map(s => <button type="button" key={s} className={`${s > 0 ? 't-buy' : 't-sell'} ${side === s ? 'on' : ''}`} aria-pressed={side === s} onClick={() => turn(s, type)}>{actName(s)}<b>{best ? fixed(s > 0 ? best.ask : best.bid, d) : '…'}</b></button>)}{best?.real && <i title="买一和卖一差多少">{fixed(best.ask - best.bid, d)}</i>}</div>
    {q && 'wait' in q && q.wait && <p className="t-est">休市，开盘后成交</p>}
    <div className="t-types" role="group" aria-label="怎么成交" style={{ '--n': KINDS.indexOf(type), '--of': newer ? 3 : 2 } as CSSProperties}>{KINDS.filter(k => newer || k !== 'stop').map(k => <button type="button" key={k} className={type === k ? 'on' : ''} aria-pressed={type === k} title={k === 'market' ? '马上按现在的价成交' : k === 'limit' ? '到了这个价或者更好才成交' : '价格到了才按市价买或卖'} onClick={() => turn(side, k)}>{TYPE_NAME[k]}</button>)}<i /></div>
    {type !== 'market' && <><div className="t-lb"><span>{type === 'limit' ? '限价' : '触发价'}</span></div><NumBox label={type === 'limit' ? '限价' : '触发价'} value={at} onValue={v => { setAt(v); setOwn(!!v); }} hint="价格" side={set && now ? `${signed((set / now - 1) * 100)}%` : undefined} /></>}
    <div className="t-lb"><label><select aria-label="数量怎么填" value={mode} onChange={e => unit(e.target.value as Mode)}><option value="qty">数量</option><option value="money">金额（美元）</option><option value="risk">到止损预计亏（美元）</option></select></label></div>
    <NumBox label="多少" value={size} onValue={setSize} side={mode === 'money' ? `${qty ? amount(qty) : 0} ${i.code.split('/')[0]}` : `${usd(cost)} 美元`} {...(mode !== 'risk' && { swap: mode === 'money' ? '换成按数量填' : '换成按美元填', onSwap: () => unit(mode === 'money' ? 'qty' : 'money') })} />
    <div className="t-slide"><input type="range" min="0" max="100" step="1" aria-label="用多少可用资金" value={Math.round(share * 100)} disabled={!price || !most} style={{ '--at': `${share * 100}%` } as CSSProperties} onChange={e => slide(Number(e.target.value) / 100)} /><span>{Math.round(share * 100)}%</span></div>
    {type !== 'market' && <div className="t-lb t-life"><span>有效期</span><select aria-label="有效期" value={until} onChange={e => setUntil(e.target.value)}><option value="0">撤单前有效</option><option value="24">1 天</option><option value="168">7 天</option></select></div>}
    <dl className="t-sum"><dt>账户</dt><dd>{accounts && accounts.length > 1 ? <select aria-label="用哪个账户" value={a.id} onChange={e => paper.pick(e.target.value)}>{accounts.map(x => <option key={x.id} value={x.id}>{told(x.name)}</option>)}</select> : told(a.name)}</dd><dt>交易金额</dt><dd>{usd(cost)} <small>美元</small></dd><dt>可用资金</dt><dd>{hide(usd(paperMoney(a).free))} <small>美元</small></dd></dl>
    {face && qty ? <div className="t-note"><b>先平掉手里的{face.side > 0 ? '多' : '空'}单</b>{rest > 0 ? `现在有 ${plain(face.qty)}，全部平掉，再${sideName(side)} ${plain(rest)}。` : face.qty - shut > 1e-12 ? `现在有 ${plain(face.qty)}，${actName(side)} ${plain(shut)}，还剩 ${plain(face.qty - shut)}。` : `现在有 ${plain(face.qty)}，正好全部平掉。`}平掉的部分大约 <span className={tone(made)}>{signed(made)}</span>，含手续费。{rest > 0 && lock && <span className="bad">{told(lock)}，所以只平仓，不反手。</span>}</div> : same && <p className="t-est">手里已经有 {plain(same.qty)}，会加在一起算平均价。</p>}
    {(!face || !qty || rest > 0) && <><button type="button" className="t-ex" aria-expanded={exits} onClick={() => setExits(!exits)}>止盈止损<Icon name={exits ? 'up' : 'down'} /></button>{exits && <>{row('take', '止盈价')}{row('stop', '止损价')}</>}</>}
    {bad ? <p className="t-est bad" role="alert">{bad}</p> : raw !== undefined && raw > most * (1 + 1e-9) && <p className="t-est" role="status">最多能{actName(side)} {plain(most)}，数量已减少。</p>}
    {!bad && type === 'limit' && set && now && side * (set - now) >= 0 && <p className="t-est caution" role="status">{side > 0 ? '这个价不比现价低，会马上成交。' : '这个价不比现价高，会马上成交。'}</p>}
    {waiting > 0 && <p className="t-est caution" role="status">还有 {waiting} 单在等电脑处理，可能会成交。先别重复下。</p>}
    {card?.act.do === 'order' && <CardView card={card} />}
    {!busy && <button className="t-send" disabled={!ready}><b>{again && waiting > 0 ? '前面的单还在等，确定再下一单' : verb}</b>{lock && !face ? `今天不能再开新仓。${LOCK_SHORT[a.day!.locked!](a.limits ?? {})}` : `${qty ? `${plain(qty)} ` : ''}${i.code}，${TYPE_NAME[type]}，${told(a.name)}`}</button>}
  </form>;
}

/** 改止损和止盈 */
export function Guard({ a, p, d, name, onDone }: { a: PaperAccount; p: PaperPosition; d: number; name: string; onDone: () => void }) {
  const [stop, setStop] = useState(p.stop === undefined ? '' : plain(p.stop)), [take, setTake] = useState(p.take === undefined ? '' : plain(p.take)), step = 10 ** -d, nudge = (v: string, set: (v: string) => void, by: number) => { const n = (read(v) ?? p.last) + by * Math.max(step, Number((p.last * 0.001).toPrecision(1))); set(n.toFixed(d)); };
  const row = (label: string, v: string, set: (v: string) => void) => { const n = read(v), g = n && p.side * p.qty * (n - p.price) - n * p.qty * a.fee - p.fee; return <label className="t-field"><span>{label}{g ? <small className={tone(g)}>大约 {signed(g)}</small> : null}</span><span className="pstep"><button type="button" className="b" aria-label={`${label}减一点`} onClick={() => nudge(v, set, -1)}><Icon name="minus" /></button><input inputMode="decimal" value={v} placeholder="没有" onChange={e => set(e.target.value)} /><button type="button" className="b" aria-label={`${label}加一点`} onClick={() => nudge(v, set, 1)}><Icon name="plus" /></button></span></label>; };
  const wrong = [stop, take].some(v => v.trim() && read(v) === undefined); return <form className="t-guard" onSubmit={e => { e.preventDefault(); if (wrong) return; void paper.send({ do: 'guard', account: a.id, pos: p.id, stop: read(stop) ?? null, take: read(take) ?? null }, `修改 ${name} 的止损止盈`); onDone(); }}>{row('止盈价', take, setTake)}{row('止损价', stop, setStop)}<p className="t-est">空着就是不设。一个成交，另一个自动撤掉。</p><button className="t-go" disabled={wrong}>保存</button></form>;
}
/** 平仓：先选平多少，再确认 */
export function CloseForm({ a, p, digits, name, onDone }: { a: PaperAccount; p: PaperPosition; /** 数量的小数位 */ digits: number; name: string; onDone: () => void }) {
  const [f, setF] = useState(1), qty = f === 1 ? p.qty : paperQty(p.qty * f, digits), guess = p.side * qty * (p.last * (1 - p.side * a.slip) - p.price) - p.last * qty * a.fee - p.fee * qty / p.qty;
  return <div className="t-guard"><b>平掉 {name} {p.side > 0 ? '多单' : '空单'}</b><div className="t-seg">{[0.25, 0.5, 0.75, 1].map(x => <button type="button" key={x} className={f === x ? 'on' : ''} aria-pressed={f === x} onClick={() => setF(x)}>{x === 1 ? '全部' : `${x * 100}%`}</button>)}</div><p className="t-est">按市价平 {plain(qty)}，大约 <b className={tone(guess)}>{signed(guess)}</b>，含手续费</p><button type="button" className="t-go" data-first disabled={!(qty > 0)} onClick={() => { void paper.send({ do: 'close', account: a.id, pos: p.id, ...(f < 1 && { qty }) }, f < 1 ? `模拟平仓 ${name} 的 ${f * 100}%` : `模拟平仓 ${name}`); onDone(); }}>{f === 1 ? `全部平掉 ${name}` : `平掉 ${name} 的 ${f * 100}%`}</button></div>;
}

const pctOf = (v: string) => { const n = Number(v); return v.trim() && Number.isFinite(n) && n >= 0 && n <= 5 ? n / 100 : undefined; };
/** 本金、手续费、滑点 */
function useTerms(a?: PaperAccount) {
  const [start, setStart] = useState(String(a?.start ?? 10_000)), [fee, setFee] = useState(plain((a?.fee ?? 0.0005) * 100)), [slip, setSlip] = useState(plain((a?.slip ?? 0.0002) * 100)), terms = { start: read(start), fee: pctOf(fee), slip: pctOf(slip) }, ok = terms.start !== undefined && terms.start >= 10 && terms.start <= 1e7 && terms.fee !== undefined && terms.slip !== undefined, field = (label: string, v: string, set: (v: string) => void) => <label className="t-field"><span>{label}</span><input inputMode="decimal" value={v} onChange={e => set(e.target.value)} /></label>;
  return { terms: ok ? terms as { start: number; fee: number; slip: number } : undefined, view: <>{field('本金（美元）', start, setStart)}{field('手续费（%）', fee, setFee)}{field('滑点（%）', slip, setSlip)}{!ok && <p className="t-est bad">本金 10 到 1,000 万，手续费和滑点 0 到 5</p>}</> };
}
const goodName = (v: string) => v.trim().length > 0 && v.trim().length <= 20;
/** 新建一个手动账户。names 是已经有的 */
export function NewAccount({ names, onDone }: { names: string[]; onDone: () => void }) {
  const fresh = ['练习二', '练习三', '练习四', '练习五', '练习六'].find(n => !names.includes(n)) ?? '', [name, setName] = useState(fresh), { terms, view } = useTerms(), taken = names.includes(name.trim());
  return <form className="t-guard" onSubmit={e => { e.preventDefault(); if (!terms || !goodName(name) || taken) return; void paper.send({ do: 'open', name: name.trim(), ...terms }, `新建账户 ${name.trim()}`).then(r => { if (r?.ok) paper.pick(r.id); }); onDone(); }}><b>新建账户</b><label className="t-field"><span>名字</span><input value={name} maxLength={20} onChange={e => setName(e.target.value)} /></label>{view}{taken && <p className="t-est bad">已经有这个名字的账户了</p>}<button className="t-go" disabled={!terms || !goodName(name) || taken}>新建账户</button></form>;
}
export const LIMIT_KEYS: (keyof PaperLimits)[] = ['goal', 'loss', 'drop', 'deals', 'streak'];
/** 今天用掉了多少，写在限额旁边 */
export function limitUsed(a: PaperAccount, k: keyof PaperLimits): string { const d = a.day; if (!d) return ''; const e = paperMoney(a).equity; return k === 'goal' ? `今天 ${signed(e - d.equity)}` : k === 'loss' ? `今天最多亏过 ${usd(Math.max(0, d.lost))}` : k === 'drop' ? `今天 ${usd(Math.max(0, d.fell))}` : k === 'deals' ? `已用 ${d.deals}` : `现在 ${d.streak}`; }
/** 每日限额。改了要点保存 */
export function Limits({ a }: { a: PaperAccount }) {
  const was = a.limits ?? {}, text = (l: PaperLimits) => Object.fromEntries(LIMIT_KEYS.map(k => [k, l[k] === undefined ? '' : plain(l[k]!)])) as Record<keyof PaperLimits, string>, [v, setV] = useState(() => text(was)), sign = JSON.stringify(was); useEffect(() => setV(text(a.limits ?? {})), [a.id, sign]);
  const whole = (k: keyof PaperLimits) => k === 'deals' || k === 'streak', bad = LIMIT_KEYS.find(k => v[k].trim() && (read(v[k]) === undefined || whole(k) && !Number.isInteger(read(v[k])))), next: PaperLimits = Object.fromEntries(LIMIT_KEYS.flatMap(k => { const n = read(v[k]); return n === undefined ? [] : [[k, n]]; })), changed = JSON.stringify(text(was)) !== JSON.stringify(v), bump = (k: keyof PaperLimits, by: number) => setV(o => ({ ...o, [k]: plain(Math.max(whole(k) ? 1 : 10, (read(o[k]) ?? 0) + by * (whole(k) ? 1 : 10))) }));
  return <form className="t-limits" onSubmit={e => { e.preventDefault(); if (!bad && changed) void paper.send({ do: 'limits', account: a.id, limits: next }, `修改 ${told(a.name)} 的每日限额`); }}>
    {a.day?.locked && <p className="t-stop" role="status"><Icon name="lock" /><span><b>今天不能再开新仓</b>{LOCK_SHORT[a.day.locked](was)}。平仓、撤单和止损照常。想继续，把这一项放宽再保存。</span></p>}
    {LIMIT_KEYS.map(k => <label key={k}><span>{LIMIT_NAME[k]}<small>{limitUsed(a, k)}</small></span><span className="t-in"><input inputMode="decimal" value={v[k]} placeholder="不限" aria-label={LIMIT_NAME[k]} onChange={e => setV(o => ({ ...o, [k]: e.target.value }))} /><small>{k === 'deals' ? '笔' : k === 'streak' ? '次' : '美元'}</small><span className="t-step"><button type="button" tabIndex={-1} aria-label={`${LIMIT_NAME[k]}加一点`} onClick={() => bump(k, 1)}><Icon name="up" /></button><button type="button" tabIndex={-1} aria-label={`${LIMIT_NAME[k]}减一点`} onClick={() => bump(k, -1)}><Icon name="down" /></button></span></span></label>)}
    {bad ? <p className="t-est bad">{LIMIT_NAME[bad]}填得不对{whole(bad) && '，要填整数'}</p> : changed && <button className="t-go">保存限额</button>}
    <p className="t-est">空着就是不限。目标利润到了只提醒。另外四样碰到了，这个账户当天不能再开新仓或加仓，没成交的开仓挂单会撤掉，第二天也不会自己恢复；平仓、撤单、止损、止盈照常。涨回来不会自动解开。电脑关着时拦不住，打开后才补算。自动跟单的策略不受它管。</p>
  </form>;
}
/** 账户设置：名字、限额、重置、收起来 */
export function AccountSettings({ a, hands, newer, far, onDone }: { a: PaperAccount; hands: PaperAccount[]; newer: boolean; far: boolean; onDone: () => void }) {
  const [name, setName] = useState(a.name), { terms, view } = useTerms(a), taken = hands.some(x => x.id !== a.id && x.name === name.trim()); if (a.run) return <p className="note">这是策略的账户，请在“策略”那一页操作。</p>;
  return <div className="t-set">
    {newer && <section><h3>名字</h3><form className="t-two" onSubmit={e => { e.preventDefault(); if (goodName(name) && !taken && name.trim() !== a.name) void paper.send({ do: 'rename', account: a.id, name: name.trim() }, `账户改名为 ${name.trim()}`); }}><input className="t-text" aria-label="账户的名字" value={name} maxLength={20} onChange={e => setName(e.target.value)} /><button className="t-go" disabled={!goodName(name) || taken || name.trim() === a.name}>改名</button></form>{taken && <p className="t-est bad">已经有这个名字的账户了</p>}</section>}
    {newer && <section><h3>每日限额</h3><Limits a={a} /></section>}
    <section><h3>重置账户</h3>{view}<p className="t-est">重置会从新的本金重新开始，持仓和挂单都不要了。以前的记录还能翻看，限额和今天已经用掉的会带过去。</p>{terms && <Sure label="重置" sure="确定重置" danger onGo={() => { void paper.send({ do: 'reset', account: a.id, ...terms }, `重置 ${told(a.name)}`); onDone(); }} />}</section>
    {newer && hands.length > 1 && <section><h3>收起来</h3>{a.positions.length || a.orders.length ? <p className="t-est">还有持仓或挂单，先平掉、撤掉，才能收起来。</p> : <><p className="t-est">不再显示，也不能下单。{far ? '以前的记录在电脑上还能翻看。' : '以前的记录还能在账户菜单最下面翻看。'}</p><Sure label="收起这个账户" sure="确定收起来" onGo={() => { void paper.send({ do: 'away', account: a.id }, `收起 ${told(a.name)}`); onDone(); }} /></>}</section>}
    <p className="t-est">用的是真实行情，钱是虚拟的，不会下真单。没有算合约的资金费、做空的借券费、盘口排队和自己的单子对价格的影响，所以真实结果通常更差。</p>
  </div>;
}

/** 累计盈亏的面积图。鼠标或手指放上去看那一天 */
export function SumCurve({ line, height = 200, label, color = 'up', fmt = (t: number) => `${showDay(t, false, false)} ${clock(t)}` }: { line: readonly (readonly [number, number])[]; height?: number; label: string; color?: 'up' | 'down' | 'buyt'; fmt?: (t: number) => string }) {
  const box = useRef<HTMLDivElement>(null), [w, setW] = useState(600), [at, setAt] = useState<number | null>(null); useZone(); useLayoutEffect(() => { const el = box.current!, ro = new ResizeObserver(() => setW(Math.max(200, el.clientWidth))); setW(Math.max(200, el.clientWidth)); ro.observe(el); return () => ro.disconnect(); }, []);
  const pts = line.length > 400 ? line.filter((_, i) => i % Math.ceil(line.length / 400) === 0 || i === line.length - 1) : line, vals = [0, ...pts.map(p => p[1])], lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo || 1) * 0.08, top = hi + pad, low = lo < 0 ? lo - pad : 0, R = 76, W = w - R, H = height - 24, n = pts.length, x = (i: number) => n < 2 ? W / 2 : 8 + i * (W - 16) / (n - 1), y = (v: number) => 8 + (top - v) / (top - low || 1) * (H - 8);
  const step = (() => { const raw = (top - low) / 4 || 1, p = 10 ** Math.floor(Math.log10(raw)); return [1, 2, 5, 10].map(k => k * p).find(k => k >= raw) ?? raw; })(), ticks: number[] = []; for (let v = Math.ceil(low / step) * step; v <= top; v += step) ticks.push(Number(v.toPrecision(10))); const last = pts.at(-1), path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p[1]).toFixed(1)}`).join(''), id = `t-fill-${color}`, over = at === null ? undefined : pts[at], few = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(W / 130))));
  const move = (cx: number) => { const r = box.current!.getBoundingClientRect(); setAt(Math.max(0, Math.min(n - 1, Math.round(((cx - r.left) / zoomOf(box.current!) - 8) / (W - 16) * (n - 1))))); }, key = (e: KeyboardEvent) => { const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (by) { e.preventDefault(); setAt(v => Math.max(0, Math.min(n - 1, (v ?? n - 1) + by))); } };
  if (!n || !last) return <div ref={box} />; return <div className="t-curve" ref={box} style={{ height }} tabIndex={0} role="img" aria-label={`${label}，到最后是 ${signed(last[1])}`} onPointerMove={e => move(e.clientX)} onPointerDown={e => move(e.clientX)} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)} onKeyDown={key}>
    <svg width={w} height={height} aria-hidden="true"><defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={`var(--${color})`} stopOpacity=".38" /><stop offset="1" stopColor={`var(--${color})`} stopOpacity=".03" /></linearGradient></defs>
      {ticks.map(v => <g key={v}><path d={`M0 ${y(v)}H${W}`} className={v === 0 ? 'zero' : 'grid'} />{Math.abs(y(v) - y(last[1])) > 16 && <text x={W + 8} y={y(v) + 4}>{amount(v)}</text>}</g>)}
      {n > 1 && <path d={`${path}L${x(n - 1)} ${y(0)}L${x(0)} ${y(0)}Z`} fill={`url(#${id})`} />}<path d={path} fill="none" stroke={`var(--${color})`} strokeWidth="2" strokeLinejoin="round" />{n <= 40 && pts.map((p, i) => <circle key={i} cx={x(i)} cy={y(p[1])} r="3.5" fill={`var(--${color})`} />)}
      {pts.map((p, i) => i % few === 0 && x(i) < W - 60 && <text key={i} x={x(i)} y={height - 4} textAnchor={i ? 'middle' : 'start'}>{showDay(p[0], false, false)}</text>)}
      <rect x={W + 2} y={y(last[1]) - 11} width={R - 2} height="22" rx="4" fill={`var(--${color === 'buyt' ? 'buy' : color})`} /><text className="end" x={W + 8} y={y(last[1]) + 4}>{signed(last[1])}</text>{over && <path d={`M${x(at!)} 0V${H}`} className="cross" />}</svg>
    {over && <div className="t-tip" style={{ left: Math.min(Math.max(x(at!), 70), W - 70) }}><b className={tone(over[1])}>{signed(over[1])}</b><small>{fmt(over[0])}</small></div>}</div>;
}
export { Badge, paperCopy };

const STATE = { on: '正在跑', paused: '已暂停', halted: '出了问题' } as const;
export function Runs({ all, scripts, instrument: i, interval, ask, onAsked, name, onShow }: { all: PaperAccount[]; scripts: readonly Script[]; instrument: Instrument | undefined; interval: Interval; ask: string | undefined; onAsked: (() => void) | undefined; name: (s: SymbolId) => string; onShow: (id: string) => void }) {
  const mine = useMemo(() => scripts.filter(s => isStrategy(s.source)), [scripts]), [id, setId] = useState(''), [start, setStart] = useState('10000'), [use, setUse] = useState('1'), chosen = mine.find(s => s.id === (id || ask)) ?? mine[0], card = paper.state().card, money = read(start); useEffect(() => { if (ask) setId(ask); }, [ask]);
  return <div className="pruns">
    {all.filter(a => a.run).map(a => { const r = a.run!, m = paperMoney(a), now = a.positions[0]?.last; return <article key={a.id}><header><b>{r.name}</b><span>{name(r.symbol)} {r.interval}</span><em className={r.state === 'on' ? 'up' : r.state === 'halted' && !r.ended ? 'bad' : ''}>{r.ended ? '已停止' : STATE[r.state]}</em></header>
      <p><span className={tone(m.equity - a.start)}>{signed(m.equity - a.start)} 美元（{rate(m.equity / a.start - 1)}）</span>，{a.trades} 笔{a.trades > 0 && `，胜率 ${fixed(a.wins / a.trades * 100, 0)}%`}{now !== undefined && `，同期一直拿着 ${rate(now / r.hold - 1)}`}</p>{a.trades < 30 && <p className="mute">还不到 30 笔，太少了，看不出好坏。</p>}{r.why && <p className={r.state === 'halted' && !r.ended ? 'bad' : 'mute'}>{told(r.why)}</p>}{r.state === 'on' && !r.why && r.links.length > 0 && !a.positions.length && <p className="mute">和策略不一致，等下一笔</p>}{r.slow.length > 0 && <p className="mute">这几种单子取不准，等收盘后再处理：{r.slow.join('、')}</p>}
      <div className="pbtns"><button className="b" onClick={() => onShow(a.id)}>看持仓和成交</button>{r.state === 'on' ? <button className="b" onClick={() => void paper.send({ do: 'pause', account: a.id }, `暂停 ${r.name}`)}>暂停</button> : !r.ended && <button className="b" onClick={() => void paper.send({ do: 'resume', account: a.id }, `继续 ${r.name}`)}>继续</button>}{!r.ended ? <Sure label="停止并平仓" sure="确定停止" danger onGo={() => void paper.send({ do: 'end', account: a.id }, `停止 ${r.name}`)} /> : !a.positions.length && <Sure label="从列表里拿掉" sure="确定拿掉" onGo={() => void paper.send({ do: 'drop', account: a.id }, `拿掉 ${r.name}`)} />}</div></article>; })}
    <form onSubmit={e => { e.preventDefault(); if (!chosen || !i || !money) return; onAsked?.(); void paper.send({ do: 'run', script: chosen.id, symbol: i.id, interval, start: money, fee: 0.0005, slip: 0.0002, ...(use !== 'own' && { use: Number(use) }) }, `让 ${scriptName(chosen.source)} 在 ${i.code} ${interval} 上跑`); }}>
      <h3>让一个策略自动跟单</h3>
      {!mine.length ? <p className="note">还没有策略。先在 Pine 脚本编辑器里放一个 strategy() 脚本。</p> : <>
        <label className="pfield"><span>策略</span><select value={chosen?.id} onChange={e => setId(e.target.value)}>{mine.map(s => <option key={s.id} value={s.id}>{scriptName(s.source)}</option>)}</select></label>
        <div className="pfield"><span>品种和周期</span><b>{i ? `${i.code} ${interval}` : '先打开一个品种'}</b></div>
        <label className="pfield"><span>本金（美元）</span><input inputMode="decimal" value={start} onChange={e => setStart(e.target.value)} /></label>
        <label className="pfield"><span>每一笔用多少</span><select value={use} onChange={e => setUse(e.target.value)}><option value="1">全部本金</option><option value="0.5">一半</option><option value="0.25">四分之一</option><option value="0.1">十分之一</option><option value="own">照策略自己写的</option></select></label>
        <p className="note mute">用的是图上现在的品种和周期。开始以后再改脚本，不影响正在跑的这份。电脑关机、睡眠或者退出软件时会停，错过的开仓不补。</p><button className="primary" disabled={!i || !money || money < 10 || !!card && card.state !== 'done'}>开始模拟</button></>}
    </form>
  </div>;
}

