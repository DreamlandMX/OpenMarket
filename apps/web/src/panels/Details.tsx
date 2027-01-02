import { useState, type CSSProperties } from 'react';
import { houseOf, isSpread, isUsStock, PHASE_LABEL, type FeedStatus, type Instrument } from '@om/shared';
import { useCalm } from '../lib/calm.ts';
import { useDaily } from '../lib/daily.ts';
import { useQuote } from '../lib/feed.ts';
import { CAP_NOTE, FUTURE_NOTE, INDEX_NOTE, OTC_NOTE, PACE, isShare, STOCK_NOTE, MARK_NOTE, compact, dayMove, fixed, KIND_LABEL, percentOf, signed, sourceOf, STATUS_LABEL, tone, moneyOf } from '../lib/labels.ts';
import { useClose, useMoved, usePhaseEnd, useSession } from '../lib/closes.ts';
import { About, CompanyCards, companyFacts, Facts, Seasonals, Technicals, useCompany } from './DetailCards.tsx';
import { CARDS, type Card } from '../lib/view.ts';
import { Check } from '../ui/Check.tsx';
import { ContextMenu } from '../ui/ContextMenu.tsx';
import { Badge, Icon } from '../ui/Icon.tsx';
import { Menu } from '../ui/Menu.tsx';
import { PhaseChip } from '../ui/PhaseChip.tsx';
import { TickPrice } from '../ui/TickPrice.tsx';

const PERIODS: [string, number][] = [['1 周', 7], ['1 个月', 30], ['3 个月', 91], ['6 个月', 182], ['今年', 0], ['1 年', 365]];

export function Details({ instrument: i, price, status, note, hidden, onHidden, onClose }: { /** 不显示哪几块 */ hidden: readonly Card[]; onHidden: (v: Card[]) => void; /** 整个收起来 */ onClose: () => void; /** 自选里写的备注 */ note: string | undefined; instrument: Instrument; price: number | undefined; status: FeedStatus }) {
  const q = useQuote(i.id), { bars, error } = useDaily(i.id), p = i.pricePrecision, us = isUsStock(i), spot = isShare(i), house = houseOf(spot ? q?.via : undefined), firm = us || spot, { phase } = useSession(), base = useClose(i), past = useDaily(isSpread(i.id) ? null : i.id, 1100).bars, { company, error: noCompany } = useCompany(i.id, firm);
  const last = /* 正股收盘后，最后一分钟的价和官方收盘价会差一点 */ spot ? q?.last ?? price : price ?? q?.last, diff = dayMove(i, q, last), today = bars.at(-1);
  const facts: [string, string, string?][] = company ? companyFacts(company, last) : [], ext = base && last !== undefined ? last - base : undefined, moved = useMoved(i, last, us), /** 美股的主要涨跌：正在走的这一段，和最近一次收盘比 */ main = moved.find(m => m.to === undefined) ?? (phase === 'closed' ? moved.at(-1) : undefined);
  // 今天还没走完，按过去了多久折算再比，不然每天早上都像出错。刚开始的一小时太短，不比
  const usual = bars.slice(-31, -1), mean = usual.length >= 10 ? usual.reduce((s, b) => s + b.volume, 0) / usual.length : 0;
  const gone = today ? Math.min(1, (Date.now() - today.time) / 864e5) : 0;
  if (today && mean > 0 && !i.legs) facts.unshift(['今日成交量', `${compact(today.volume)}${gone > 1 / 24 && !spot ? `（平时的 ${fixed(today.volume / mean / gone, 1)} 倍）` : ''}`, '今日成交量']);
  if (q && !i.legs && i.kind !== 'index') {
    facts.push(spot ? ['今天成交额', compact(q.turnover)] : ['24 小时成交额', compact(q.turnover), '24 小时成交额']);
    if (q.openInterest !== undefined) facts.push(['持仓量', compact(q.openInterest * q.last), '持仓量']);
    if (q.funding !== undefined) facts.push([q.fundingHours ? `资金费率（每 ${q.fundingHours} 小时）` : '资金费率', `${(q.funding * 100).toFixed(4)}%`, '资金费率']);
    if (q.mark) facts.push(['标记价格', fixed(q.mark, p), '标记价格']);
    if (q.oracle) facts.push([i.kind === 'crypto-perp' ? '指数价格' : '参考价格', fixed(q.oracle, p), i.kind === 'crypto-perp' ? '指数价格' : '参考价格']);
  }
  /* 看的是整年的走势，不用跟着每次报价重算 */ const calmBars = useCalm(bars, `${i.id} ${bars.length}`), calmPast = useCalm(past, `${i.id} ${past.length}`);
  const whole = spot ? 250 : 365, year = bars.slice(-whole), full = year.length >= whole;
  const since = (days: number) => {
    if (!today || last === undefined) return undefined;
    const at = days ? today.time - days * 864e5 : Date.UTC(new Date(today.time).getUTCFullYear(), 0, 1) - 864e5, base = (spot ? bars.findLast(b => b.time <= at) : bars.find(b => b.time === at))?.close;
    return base === undefined ? undefined : isSpread(i.id) ? { move: last - base, text: signed(last - base, p) } : base > 0 ? { move: last - base, text: `${signed((last / base - 1) * 100)}%` } : undefined;
  };
  const money = moneyOf(i), show = (k: Card) => !hidden.includes(k), flip = (k: Card) => onHidden(show(k) ? [...hidden, k] : hidden.filter(x => x !== k)), all = Object.keys(CARDS) as Card[], [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  return <section className="panel details" aria-label="品种详情" onContextMenu={e => { if ((e.target as Element).closest('.menu')) return; e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY }); }}>
    {menu && <ContextMenu key={`${menu.x} ${menu.y}`} x={menu.x} y={menu.y} label="详情里显示哪几块" onClose={() => setMenu(null)} items={[...all.map(k => ({ icon: show(k) ? 'check' : 'blank', label: CARDS[k], on: show(k), stay: true, run: () => flip(k) }) as const), { icon: 'eyeoff', label: '收起品种详情', line: true, run: onClose }]}><h3>显示哪几块</h3></ContextMenu>}
    <div className="scroll">
      <div className="dtop d-head"><Badge code={i.code} id={i.id} /><span><h2>{i.code}</h2>{i.name !== i.code && <small>{i.name}</small>}</span>
        <Menu label="详情里显示哪几块" width={208} className="ic" trigger={<Icon name="dots" />}>{close => <><h4>显示哪几块</h4>{all.map(k => <Check key={k} on={show(k)} name={CARDS[k]} onClick={() => flip(k)} />)}<hr /><div className="item"><button onClick={() => { close(); onClose(); }}><Icon name="eyeoff" /><span>收起品种详情</span></button></div></>}</Menu></div>
      <p className="chips"><em>{house?.name ?? sourceOf(i.id)}</em><em>{KIND_LABEL[i.kind]}</em>{firm && <><PhaseChip spot={spot} /><Rest /></>}</p>{i.marked && <p className="note marked">Gate 这里显示的是标记价格，和它网站上的最新成交价会差一点。</p>}
      {show('note') && note && <p className="ownnote"><b>备注</b>{note}</p>}
      <p className="big"><b>{last === undefined ? '—' : <TickPrice key={i.id} value={last} digits={p} />}</b>{last !== undefined && money && <small className="unit">{money.unit}</small>}{main ? <span className={tone(main.diff)}>{signed(main.diff, p)}　{signed(main.pct)}%<small>{PHASE_LABEL[main.phase]}</small></span> : diff !== undefined && <span className={tone(diff)}>{signed(diff, p)}　{percentOf(i, diff, q!.prev)}{i.kind !== 'index' && <small>{spot ? '今天' : '24 小时'}</small>}</span>}</p>
      {main && diff !== undefined && <p className="note flush">和最近一次美股收盘比，跟别的软件的“今日涨跌”是一回事。和 24 小时前比是 <b className={tone(diff)}>{percentOf(i, diff, q!.prev)}</b>。</p>}
      {money?.note && <p className="note flush">{money.note}。</p>}
      {ext !== undefined && !main && <p className="d-ext"><b className={tone(ext)}>{signed(ext, p)}　{signed(ext / base! * 100)}%</b><small>{PHASE_LABEL[phase]}，美股收盘时是 {fixed(base!, p)}</small></p>}
      {moved.length > 1 && <dl className="d-parts" title="合约的价格。盘中和前一天收盘比，其余都和最近一次收盘比">{moved.map(m => <div key={m.phase} className={m.to === undefined ? 'on' : ''}><dt>{PHASE_LABEL[m.phase]}{m.to === undefined && <small>现在</small>}</dt><dd>{fixed(m.price, p)}</dd><dd className={tone(m.diff)}>{signed(m.pct)}%</dd></div>)}</dl>}
      <p className="live"><i className={`dot ${status}`} />{status === 'live' ? i.kind === 'index' ? '每天收盘后更新' : spot ? PACE[house?.pace ?? 'minute'] : i.kind === 'future' ? '晚 8 小时' : i.kind === 'otc' ? '实时，周末不交易' : '实时，24 小时交易' : STATUS_LABEL[status]}</p>
      {show('range') && today && last !== undefined && <Span label="当日区间（UTC）" low={Math.min(today.low, last)} high={Math.max(today.high, last)} at={last} open={today.open} digits={p} />}
      {show('range') && year.length > 1 && last !== undefined && <Span label={full ? '52 周区间' : `近 ${year.length} 天区间`} low={Math.min(last, ...year.map(b => b.low))} high={Math.max(last, ...year.map(b => b.high))} at={last} open={year[0]!.open} digits={p} />}
      {error && <p className="note">日线加载失败，正在重试</p>}
      {show('stats') && <><h3>关键数据</h3>
      {i.legs && <><dl>{i.legs.map(l => <Leg key={l.id} instrument={l} />)}</dl><p className="note flush">{i.code === 'TOTAL' ? <>全部加密货币加起来值多少，单位是十亿美元。{CAP_NOTE}没有成交量和盘口。</> : i.kind === 'share' ? <>占全部加密货币总市值的百分之几。{CAP_NOTE}没有成交量和盘口。</> : i.kind === 'calc' ? <>按“{i.name}”用实时价格算出来的，没有成交量和盘口。{isSpread(i.id) && '结果可能是零或负数，所以涨跌不算百分比。'}算占比时用的是价格，不是市值。想看市值占比，搜 BTC.D。</> : i.kind === 'spread' ? <>价差变大，说明 {i.legs[0].code} 涨得比 {others(i)} 多，或者跌得少。价差可能是负数，所以涨跌不算百分比。价差没有成交量和盘口。</> : <>比值上涨，说明 {i.legs[0].code} 比 {others(i)} 强。比值没有成交量和盘口。</>}</p></>}
      {(i.marked || i.kind === 'index') && <p className="note flush">{i.marked ? MARK_NOTE : INDEX_NOTE}</p>}
      {(spot || i.kind === 'future' || i.kind === 'otc') && <p className="note flush">{spot ? STOCK_NOTE : i.kind === 'future' ? FUTURE_NOTE : OTC_NOTE}</p>}
      {facts.length > 0 && <div className="d-card"><Facts items={facts} /></div>}</>}
      {company && <CompanyCards company={company} price={last} show={show} />}
      {firm && noCompany && <p className="note flush">财报暂时取不到，稍后会再试。</p>}
      {show('moves') && <><h3>涨跌表现</h3>
      <div className="perf">{PERIODS.map(([t, d]) => { const v = since(d); return <div key={t} className={tone(v?.move ?? 0)} style={{ '--deep': `${Math.min(30, 6 + Math.abs(parseFloat(v?.text.replace('−', '-') ?? '0')) * 1.2)}%` } as CSSProperties}><b>{v?.text ?? '—'}</b><small>{t}</small></div>; })}</div></>}
      {show('season') && past.length > 0 && <Seasonals bars={calmPast} instrument={i} />}
      {show('rating') && !isSpread(i.id) && <Technicals bars={calmBars} />}
      {show('about') && company && <About company={company} ticker={i.code} />}
    </div>
  </section>;
}
const Rest = () => <small>{usePhaseEnd()}</small>;
const others = (i: Instrument) => `${i.legs!.slice(1).map(l => l.code).join(' 和 ')}${i.legs!.length > 2 ? ' 合起来' : ''}`;
function Leg({ instrument: i }: { instrument: Instrument }) { const q = useQuote(i.id); return <div><dt>{i.code} · {sourceOf(i.id)}</dt><dd>{q ? fixed(q.last, i.pricePrecision) : '—'}</dd></div>; }
function Span({ label, low, high, at, open, digits }: { label: string; low: number; high: number; at: number; /** 从哪里走到现在 */ open: number; digits: number }) {
  const spot = (v: number) => high > low ? Math.max(0, Math.min(100, (v - low) / (high - low) * 100)) : 50, x = spot(at), from = spot(open);
  return <div className="span"><div><b>{fixed(low, digits)}</b><small>{label}</small><b>{fixed(high, digits)}</b></div><div className="track"><i className={at < open ? 'fell' : ''} style={{ left: `${Math.min(x, from)}%`, width: `${Math.abs(x - from)}%` }} /><u style={{ left: `${x}%` }} /></div></div>;
}
