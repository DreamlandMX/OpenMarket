import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { isOptionCoin, OPTION_COINS, type OptionBoard, type OptionCoin, type OptionQuote } from '@om/shared';
import { getOptions } from '../../../web/src/lib/api.ts';
import { showClock, showDay } from '../../../web/src/lib/dates.ts';
import { nearest, strikesOf } from '../../../web/src/panels/Options.tsx';
import { Sheet } from './ui.tsx';
export { nearest, strikesOf } from '../../../web/src/panels/Options.tsx';

const NONE = '—', price = (n: number | undefined) => n === undefined ? NONE : n >= 1000 ? Math.round(n).toLocaleString('en-US') : n.toFixed(n < 10 ? 2 : 1), size = (n: number | undefined) => n ? n >= 1000 ? Math.round(n).toLocaleString('en-US') : String(+n.toFixed(1)) : NONE;
type View = 'price' | 'iv' | 'oi' | 'volume';
/** 一次看一样，手机上才排得下看涨、行权价、看跌三列 */
const VIEWS: Record<View, { name: string; main: (o: OptionQuote) => string; bar?: (o: OptionQuote) => number }> = {
  price: { name: '价格', main: o => price(o.mark) }, iv: { name: '波动率', main: o => o.iv ? `${o.iv.toFixed(1)}%` : NONE }, oi: { name: '持仓', main: o => size(o.oi), bar: o => o.oi }, volume: { name: '成交量', main: o => size(o.volume), bar: o => o.volume },
};
const DETAILS: [string, (o: OptionQuote) => string][] = [['标记价', o => price(o.mark)], ['买价', o => price(o.bid)], ['卖价', o => price(o.ask)], ['隐含波动率', o => o.iv ? `${o.iv.toFixed(1)}%` : NONE], ['持仓', o => size(o.oi)], ['成交量', o => size(o.volume)]];
const daysTo = (day: string) => Math.max(0, Math.ceil((Date.parse(`${day}T08:00Z`) - Date.now()) / 864e5));

/** 期权链的手机排法：中间是行权价，左边看涨，右边看跌，点一行看全部数字 */
export function Options({ first, onClose }: { first: string | undefined; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null), [coin, setCoin] = useState<OptionCoin>(isOptionCoin(first) ? first : 'BTC'), [got, setGot] = useState<{ coin: OptionCoin; b: OptionBoard }>(), [error, setError] = useState(''), [chosen, setChosen] = useState(''), [view, setView] = useState<View>('price'), [open, setOpen] = useState<number>();
  useEffect(() => { const gone = new AbortController(); let timer = 0, busy = false;
    // 切到后台就不取了，回来马上取
    const go = (): void => { clearTimeout(timer); if (busy || document.hidden) return; busy = true; void getOptions(coin, gone.signal).then(b => { setGot({ coin, b }); setError(''); return 20_000; }, e => { if (!gone.signal.aborted) setError((e as Error).message); return 10_000; }).then(ms => { busy = false; if (!gone.signal.aborted) timer = window.setTimeout(go, ms); }); };
    go(); document.addEventListener('visibilitychange', go); return () => { gone.abort(); clearTimeout(timer); document.removeEventListener('visibilitychange', go); }; }, [coin]);
  const b = got?.coin === coin ? got.b : undefined, dates = useMemo(() => [...new Set(b?.list.map(o => o.expiry))].sort(), [b]), expiry = dates.includes(chosen) ? chosen : dates[0] ?? '', rows = useMemo(() => strikesOf(b?.list ?? [], expiry), [b, expiry]), near = b && nearest(rows, b.spot);
  useLayoutEffect(() => { const el = box.current, row = el?.querySelector<HTMLElement>('.ph-near'); if (el && row) el.scrollTop = row.offsetTop - el.clientHeight / 2; }, [coin, expiry, !b]);
  const sum = (t: 'C' | 'P') => rows.reduce((n, r) => n + (r[t]?.oi ?? 0), 0), calls = sum('C'), puts = sum('P'), v = VIEWS[view], most = v.bar ? Math.max(1e-9, ...rows.flatMap(r => [r.C, r.P]).map(o => o ? v.bar!(o) : 0)) : 1;
  const side = (o: OptionQuote | undefined, call: boolean, strike: number) => <span className={`${call ? 'ph-call' : 'ph-put'} ${b && (call ? strike < b.spot : strike > b.spot) ? 'in' : ''}`}>{o && v.bar && <i style={{ width: `${v.bar(o) / most * 100}%` }} />}<b>{o ? v.main(o) : NONE}</b>{view === 'price' && o && <small>{price(o.bid)} / {price(o.ask)}</small>}</span>;
  return <Sheet title="期权链" onClose={onClose} tall left={<div className="ph-seg" role="group" aria-label="看哪个币">{OPTION_COINS.map(c => <button key={c} type="button" aria-pressed={c === coin} onClick={() => { setCoin(c); setOpen(undefined); }}>{c}</button>)}</div>}>
    {dates.length > 0 && <div className="ph-tabs" role="tablist" aria-label="到期日">{dates.map(d => <button key={d} type="button" role="tab" aria-selected={d === expiry} onClick={e => { setChosen(d); setOpen(undefined); e.currentTarget.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); }}>{showDay(Date.parse(d), true, false).replace(/^\d{4}-/, '')}<small>{daysTo(d)} 天</small></button>)}</div>}
    {b && calls + puts > 0 && <div className="ph-oi"><span>看涨持仓 <b>{size(calls)}</b></span><span>看跌持仓 <b>{size(puts)}</b></span><i style={{ '--calls': calls / (calls + puts) } as React.CSSProperties} /></div>}
    <div className="ph-optview"><div className="ph-seg ph-even" role="group" aria-label="看哪一样">{(Object.keys(VIEWS) as View[]).map(k => <button key={k} type="button" aria-pressed={k === view} onClick={() => setView(k)}>{VIEWS[k].name}</button>)}</div><div className="ph-opthead"><span>看涨期权{view === 'price' && <small>买 / 卖</small>}</span><span>行权价</span><span>看跌期权{view === 'price' && <small>买 / 卖</small>}</span></div></div>
    {error && <p className="ph-note bad" role="alert">没有取到，会自动重试：{error}</p>}
    <div className="ph-scroll ph-opts" ref={box}>{!b ? !error && <p className="ph-note" role="status">正在取数据</p> : rows.map((r, n) => <Fragment key={r.strike}>
      {r.strike > b.spot && !((rows[n - 1]?.strike ?? Infinity) > b.spot) && <p className="ph-spot"><span>现价 {price(b.spot)}</span></p>}
      <button type="button" className={`ph-opt ${r.strike === near ? 'ph-near' : ''}`} aria-expanded={open === r.strike} onClick={() => setOpen(open === r.strike ? undefined : r.strike)}>{side(r.C, true, r.strike)}<strong>{r.strike.toLocaleString('en-US')}</strong>{side(r.P, false, r.strike)}</button>
      {open === r.strike && <dl className="ph-optmore">{DETAILS.map(([name, f]) => <div key={name}><dd>{r.C ? f(r.C) : NONE}</dd><dt>{name}</dt><dd>{r.P ? f(r.P) : NONE}</dd></div>)}</dl>}</Fragment>)}
      {b && <p className="ph-note">数据来自 Deribit，{showClock(b.at)} 更新。价格换算成美元，持仓和成交量的单位是{coin}，成交量是最近 24 小时的。底色深的一边现在行权有价值。</p>}</div>
  </Sheet>;
}
