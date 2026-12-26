import { useEffect, useMemo, useState } from 'react';
import { DEPTH_RANGES, depthAt, type DepthView, type Instrument, type Level } from '@om/shared';
import { feed } from '../lib/feed.ts';
import { compact, fixed, signed } from '../lib/labels.ts';
import { quantity } from './Book.tsx';

const RANGE = 'om.depthrange', W = 1000, H = 1000;
const percent = (r: number) => `${Number((r * 100).toPrecision(6))}%`;
/** 纵轴上限取整，最高的线离顶上留一点 */
const ceiling = (v: number) => { const u = 10 ** Math.floor(Math.log10(v || 1)); return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map(n => n * u).find(n => n >= v * 1.03) ?? 20 * u; };
/** 阶梯线：每到一档挂单，累计才增加。数据到哪里就画到哪里 */
export function outline(levels: Level[], end: number, x: (price: number) => number, y: (sum: number) => number) {
  if (!levels.length) return { line: '', area: '' };
  const n = (v: number) => v.toFixed(1); let d = `M${n(x(levels[0]![0]))},${n(y(0))}`;
  for (const [p, s] of levels) d += `H${n(x(p))}V${n(y(s))}`;
  d += `H${n(x(end))}`;
  return { line: d, area: `${d}V${n(y(0))}Z` };
}

export function DepthChart({ instrument: i }: { instrument: Instrument }) {
  const [range, setRange] = useState<number>(() => { const v = Number(localStorage.getItem(RANGE)); return DEPTH_RANGES.find(r => r === v) ?? 0; });
  const [state, setState] = useState<{ range: number; view: DepthView | null }>({ range, view: null }), [at, setAt] = useState<number>();
  useEffect(() => feed.onDepth(i.id, range, view => setState({ range, view })), [i.id, range]);
  const v = state.range === range ? state.view : null;
  const drawn = useMemo(() => {
    if (!v) return null;
    const low = v.mid * (1 - v.range), high = v.mid * (1 + v.range), top = ceiling(Math.max(v.bids.at(-1)?.[1] ?? 0, v.asks.at(-1)?.[1] ?? 0));
    const x = (p: number) => (p - low) / (high - low) * W, y = (s: number) => H - s / top * H;
    return { low, high, top, x, y, bids: outline(v.bids, v.bidEnd ?? low, x, y), asks: outline(v.asks, v.askEnd ?? high, x, y) };
  }, [v]);
  const price = (p: number) => fixed(p, i.pricePrecision), amount = (n: number | undefined) => n === undefined ? '没有数据' : quantity(n, i.volumePrecision);
  const hover = v && drawn && at !== undefined ? drawn.low + at * (drawn.high - drawn.low) : undefined, sum = hover === undefined ? undefined : depthAt(v!, hover), far = hover === undefined ? 0 : (hover / v!.mid - 1) * 100;
  const reach = (end: number | undefined) => v && (end === undefined ? `超过 ${percent(v.range)}` : `到 ${price(end)}（${signed((end / v.mid - 1) * 100)}%）`);
  return <>
    <div className="bar"><label>范围 <select value={range} onChange={e => { const r = Number(e.target.value); localStorage.setItem(RANGE, String(r)); setAt(undefined); setRange(r); }}>{DEPTH_RANGES.map(r => <option key={r} value={r}>{r ? `上下 ${percent(r)}` : '自动'}</option>)}</select></label>{!range && v && <span className="mute"> 现在是上下 {percent(v.range)}</span>}</div>
    {!v || !drawn ? <p className="note" role="status">正在同步盘口</p> : <div className="scroll">
      <p className="dread" aria-live="off">{hover === undefined ? <><span className="mute">中间价</span> <b>{price(v.mid)}</b></> : <><b>{price(hover)}</b> <span className="mute">{signed(far)}%</span> <span>{hover < v.mid ? '买盘' : '卖盘'}累计 <b>{amount(sum)}</b></span>{sum !== undefined && <span className="mute">约 {compact(sum * hover)}</span>}</>}</p>
      <div className="dplot" onPointerMove={e => { const r = e.currentTarget.getBoundingClientRect(); setAt(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))); }} onPointerLeave={() => setAt(undefined)}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`深度图，中间价 ${price(v.mid)}，上下 ${percent(v.range)}。买盘累计 ${amount(v.bids.at(-1)?.[1])}，卖盘累计 ${amount(v.asks.at(-1)?.[1])}`}>
          <line className="grid" x1={0} x2={W} y1={H / 2} y2={H / 2} /><line className="base" x1={W / 2} x2={W / 2} y1={0} y2={H} />
          <path className="bid fill" d={drawn.bids.area} /><path className="ask fill" d={drawn.asks.area} /><path className="bid" d={drawn.bids.line} /><path className="ask" d={drawn.asks.line} />
          {at !== undefined && <line className="cursor" x1={at * W} x2={at * W} y1={0} y2={H} />}
        </svg>
        <span className="lab dl">买盘</span><span className="lab dr">卖盘</span><small className="tk t">{quantity(drawn.top, 0)}</small><small className="tk h">{quantity(drawn.top / 2, drawn.top < 10 ? 2 : 0)}</small>
        {hover !== undefined && sum !== undefined && <i style={{ left: `${at! * 100}%`, top: `${drawn.y(sum) / H * 100}%`, background: `var(${hover < v.mid ? '--up' : '--down'})` }} />}
      </div>
      <div className="dx mute" aria-hidden="true"><span>{price(drawn.low)}</span><span>{price(v.mid)}</span><span>{price(drawn.high)}</span></div>
      <table className="dtab"><thead><tr><th>离中间价</th><th>买盘累计</th><th>卖盘累计</th></tr></thead><tbody>{[0.25, 0.5, 0.75, 1].map(k => v.range * k).map(r => <tr key={r}><td>{percent(r)} 以内</td><td>{amount(depthAt(v, v.mid * (1 - r)))}</td><td>{amount(depthAt(v, v.mid * (1 + r)))}</td></tr>)}</tbody></table>
      <p className="note dnote">交易所给的数据：买盘{reach(v.bidEnd)}，卖盘{reach(v.askEnd)}。{v.bidEnd !== undefined || v.askEnd !== undefined ? '更远的没有数据，图上留空。' : ''}{i.id.startsWith('hl:') && '这家每边只给 20 档，范围越大越粗。'}</p>
    </div>}
  </>;
}
