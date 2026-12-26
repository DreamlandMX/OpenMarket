import { seconds, useZone } from '../lib/dates.ts';
import { DepthChart } from './DepthChart.tsx';
import { memo, useEffect, useMemo, useState } from 'react';
import { bookSteps, defaultStep, mergeTrades, type Book, type FeedStatus, type Instrument, type Level, type Trade } from '@om/shared';
import { feed, useQuote } from '../lib/feed.ts';
import { compact, fixed, sourceOf } from '../lib/labels.ts';

const TAB = 'om.booktab', STEP = 'om.booksteps', MIN = 'om.tapemin';
const MINS = [0, 1000, 10_000, 100_000, 1_000_000];
const stepDigits = (step: number, max: number) => Math.min(max, Math.max(0, Math.ceil(-Math.log10(step) - 1e-9)));
export const quantity = (v: number, digits: number) => v >= 1e5 ? compact(v) : fixed(v, Math.min(digits, v >= 1000 ? 1 : v >= 1 ? 3 : 5));
const saved = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(STEP) ?? '{}') ?? {}; } catch { return {}; } };

type Tab = 'book' | 'depth' | 'tape';
export function BookPanel({ instrument: i, price, status }: { instrument: Instrument; price: number | undefined; status: FeedStatus }) {
  const [tab, setTab] = useState<Tab>(() => { const t = localStorage.getItem(TAB); return t === 'tape' || t === 'depth' ? t : 'book'; });
  const quote = useQuote(i.id), last = price ?? quote?.last;
  const pick = (t: Tab) => { localStorage.setItem(TAB, t); setTab(t); };
  const note = status === 'offline' ? '已断开，正在重连，下面是断开前的数据' : status === 'stale' ? '一段时间没有新数据，可能过期' : '';
  return <section className="panel book" aria-label="盘口、深度和成交">
    <div className="ph" role="group" aria-label="切换">
      <button className={`b ${tab === 'book' ? 'on' : ''}`} aria-pressed={tab === 'book'} onClick={() => pick('book')}>盘口</button>
      <button className={`b ${tab === 'depth' ? 'on' : ''}`} aria-pressed={tab === 'depth'} onClick={() => pick('depth')}>深度</button>
      <button className={`b ${tab === 'tape' ? 'on' : ''}`} aria-pressed={tab === 'tape'} onClick={() => pick('tape')}>成交</button>
      <span className="grow" /><small className="mute">{i.code}，{sourceOf(i.id)} {i.kind.endsWith('-perp') ? '合约' : '现货'}</small>
    </div>
    {note && <p className="note bad" role="status">{note}</p>}
    {tab === 'tape' ? <Tape instrument={i} /> : tab === 'depth' ? <DepthChart instrument={i} /> : last ? <Ladder instrument={i} last={last} /> : <p className="note">正在加载</p>}
  </section>;
}

function Ladder({ instrument: i, last }: { instrument: Instrument; last: number }) {
  // 可选的合并价格按打开时的价格定，不随行情跳动
  const [base] = useState(last), steps = useMemo(() => bookSteps(i.id, i.priceTick, base), [i.id, i.priceTick, base]);
  const [step, setStep] = useState(() => { const old = saved()[i.id]; return old !== undefined && steps.includes(old) ? old : defaultStep(steps, base); });
  const [state, setState] = useState<{ step: number; book: Book | null }>({ step, book: null });
  useEffect(() => feed.onBook(i.id, step, book => setState({ step, book })), [i.id, step]);
  const book = state.step === step ? state.book : null, digits = stepDigits(step, i.pricePrecision);
  const change = (s: number) => { localStorage.setItem(STEP, JSON.stringify({ ...saved(), [i.id]: s })); setStep(s); };
  const sums = (l: Level[]) => { let n = 0; return l.map(x => n += x[1]); }, bids = sums(book?.bids ?? []), asks = sums(book?.asks ?? []), most = Math.max(bids.at(-1) ?? 0, asks.at(-1) ?? 0);
  const row = (side: 'bids' | 'asks') => ([p, size]: Level, n: number) => { const sum = (side === 'bids' ? bids : asks)[n]!; return <div key={p} className={`lv ${side === 'bids' ? 'buy' : 'sell'} ${book!.near !== undefined && n >= book!.near ? 'slow' : ''}`} style={{ backgroundSize: `${most ? sum / most * 100 : 0}% 100%` }}>
    <span>{fixed(p, digits)}</span><span>{quantity(size, i.volumePrecision)}</span><span>{quantity(sum, i.volumePrecision)}</span></div>; };
  const spread = book?.spread, age = book?.deep === undefined ? 0 : Math.max(0, Math.round((Date.now() - book.deep) / 1000));
  return <>
    <div className="bar"><label>合并 <select value={step} onChange={e => change(Number(e.target.value))}>{steps.map(s => <option key={s} value={s}>{s}</option>)}</select></label></div>
    <div className="lv head" aria-hidden="true"><span>价格</span><span>数量</span><span>累计</span></div>
    {!book ? <p className="note" role="status">正在同步盘口</p> : <>
      <div className="side-asks">{book.asks.map(row('asks'))}</div>
      <div className="mid"><b>{fixed(last, i.pricePrecision)}</b>{spread !== undefined && <span className="mute">价差 {fixed(spread, i.pricePrecision)}</span>}</div>
      <div className="side-bids">{book.bids.map(row('bids'))}</div>
      {book.deep !== undefined && !!book.near && <p className="mute deep">第 {book.near + 1} 档起较慢，{age} 秒前更新</p>}
    </>}
  </>;
}

const TapeRow = memo(({ t, price, size }: { t: Trade; price: number; size: number }) => (useZone(), <div className="lv"><span className="mute">{seconds(t.time)}</span><span className={t.buy ? 'up' : 'down'}>{fixed(t.price, price)}</span><span>{quantity(t.size, size)}</span></div>));
function Tape({ instrument: i }: { instrument: Instrument }) {
  const [list, setList] = useState<Trade[] | null>(null), [min, setMin] = useState(() => { const v = Number(localStorage.getItem(MIN)); return MINS.includes(v) ? v : 0; });
  useEffect(() => feed.onTrades(i.id, m => setList(old => mergeTrades(m.reset ? [] : old ?? [], m.trades))), [i.id]);
  const shown = list?.filter(t => t.price * t.size >= min);
  return <>
    <div className="bar"><label>金额 <select value={min} onChange={e => { localStorage.setItem(MIN, e.target.value); setMin(Number(e.target.value)); }}>{MINS.map(m => <option key={m} value={m}>{m ? `不小于 ${m >= 10_000 ? `${m / 10_000} 万` : m}` : '全部'}</option>)}</select></label></div>
    <div className="lv head" aria-hidden="true"><span>时间</span><span>价格</span><span>数量</span></div>
    <div className="scroll">{!shown ? <p className="note" role="status">正在加载成交</p> : !shown.length ? <p className="note">{min ? `最近 ${list!.length} 笔里没有这么大的成交` : '还没有成交'}</p> : shown.map(t => <TapeRow key={t.id} t={t} price={i.pricePrecision} size={i.volumePrecision} />)}</div>
  </>;
}
