import { useMemo, useRef, useState, useSyncExternalStore, type PointerEvent } from 'react';
import { scriptName, type Script } from '@om/shared';
import { allWhole, showDay, stamp } from '../lib/dates.ts';
import { termOf } from '../lib/terms.ts';
import { fixed, tone } from '../lib/labels.ts';
import { ownQty, tinyBet, WHOLE } from '../pine/backtest.ts';
import { useHold, type ScriptEngine } from '../pine/engine.ts';
import { amount, money } from '../pine/paint.ts';
import type { Backtest, Deal } from '../pine/result.ts';
import { Trials } from './Trials.tsx';
import { Icon } from '../ui/Icon.tsx';

const HEIGHT = 'om.testheight', TAB = 'om.testtab', PAGE = 200;
const percent = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${fixed(Math.abs(v), 2)}%`;
const plain = (v: number) => money(v).replace(/^[+−]/, '');

type Tab = 'sum' | 'list' | 'try';
interface Props { engine: ScriptEngine; id: string; /** 图上的全部策略 */ all: Script[]; digits: number; /** 图上是比值 */ ratio: boolean; onPick: (id: string) => void; onInputs: (id: string) => void; onSeek: (time: number) => void; onClose: () => void }
export function BacktestPanel({ engine, id, all, digits, ratio, onPick, onInputs, onSeek, onClose }: Props) {
  const { runs, deals, paused } = useSyncExternalStore(engine.subscribe, engine.state), run = runs[id], test = run?.result?.backtest; useHold(engine, [id]);
  const [tab, setTab] = useState<Tab>(() => { const t = localStorage.getItem(TAB); return t === 'list' || t === 'try' ? t : 'sum'; }), [height, setHeight] = useState(() => Number(localStorage.getItem(HEIGHT)) || 340), panel = useRef<HTMLElement>(null);
  const [said, setSaid] = useState(''), bet = test && tinyBet(test), script = all.find(s => s.id === id), pick = (t: Tab) => { localStorage.setItem(TAB, t); setTab(t); };
  // 换了参数重新算的那一会儿，试过的结果还要留着
  const kept = useRef<typeof run>(undefined); if (test) kept.current = run;
  const resize = (v: number) => { const h = Math.round(Math.max(160, Math.min(v, innerHeight * 0.7))); localStorage.setItem(HEIGHT, String(h)); setHeight(h); };
  const drag = (e: PointerEvent) => {
    const from = e.clientY, start = panel.current!.offsetHeight, el = e.currentTarget; el.setPointerCapture(e.pointerId);
    const move = (m: Event) => resize(start + from - (m as globalThis.PointerEvent).clientY), stop = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', stop); el.removeEventListener('pointercancel', stop); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', stop); el.addEventListener('pointercancel', stop);
  };
  return <section className="pine test" ref={panel} style={{ height }} aria-label="策略回测">
    <div className="grip" role="separator" aria-orientation="horizontal" aria-label="调整回测面板高度" aria-valuenow={height} tabIndex={0} onPointerDown={drag} onKeyDown={e => { const d = { ArrowUp: 20, ArrowDown: -20 }[e.key]; if (d) { e.preventDefault(); resize(height + d); } }} />
    <div className="ph">
      {all.length > 1 ? <select className="which" aria-label="选择策略" value={id} onChange={e => onPick(e.target.value)}>{all.map(s => <option key={s.id} value={s.id}>{scriptName(s.source)}</option>)}</select> : <h2>{scriptName(all[0]!.source)}</h2>}
      <button className={`b ${tab === 'sum' ? 'on' : ''}`} aria-pressed={tab === 'sum'} onClick={() => pick('sum')}>概览</button>
      <button className={`b ${tab === 'list' ? 'on' : ''}`} aria-pressed={tab === 'list'} onClick={() => pick('list')}>交易明细</button>
      <button className={`b ${tab === 'try' ? 'on' : ''}`} aria-pressed={tab === 'try'} title="自动试多组参数，列出来比较" onClick={() => pick('try')}>试参数</button>
      <span className="grow" />
      <label className="tick"><input type="checkbox" checked={deals} onChange={e => { localStorage.setItem('om.deals', e.target.checked ? 'on' : 'off'); engine.deals(e.target.checked); }} />图上显示买卖点</label>
      <button className="b text" onClick={() => onInputs(id)}><Icon name="settings" />参数</button>
      <button className="b ic" aria-label="关闭回测面板" title="关闭回测面板" onClick={onClose}><Icon name="close" /></button>
    </div>
    <div className="scroll">
      {ratio && <p className="note caution">图上是两个品种的比值，不能直接买卖，下面的结果只供参考。</p>}
      {bet && !run?.error && !paused && tab !== 'try' && <div className="note caution bet"><p>每次只买 {amount(bet.size)} 份，大约占本金 {fixed(bet.share, 2)}%，所以盈亏看着很小，不能和“一直持有”直接比。</p>{script && !ownQty(script.source) ? <button className="b text" onClick={() => setSaid(engine.put({ ...script, inputs: { ...script.inputs, ...WHOLE } }))}>每次用全部本金</button> : <p>数量是脚本里写的，要改代码。</p>}{said && <p className="bad" role="alert">{said}</p>}</div>}
      {run?.error ? <p className="note bad" role="alert">{run.error.text}</p>
        : paused ? <p className="note" role="status">砖形图上不算回测。换回别的图形就会接着算。</p>
        : !test ? <p className="note" role="status">正在计算{run?.done ? ` ${Math.floor(run.done * 100)}%` : ''}</p>
        : !test.deals.length && tab !== 'try' ? <><p className="note">这段时间没有成交。可能是条件没有满足，也可能是本金不够下单，可以在“参数”里调整。</p><Notes test={test} warnings={run!.result!.warnings} /></>
        : tab === 'try' ? null : tab === 'sum' ? <Summary test={test} warnings={run!.result!.warnings} /> : <List test={test} digits={digits} onSeek={onSeek} />}
      {script && !run?.error && !paused && kept.current && <Trials key={`${id} ${engine.place()} ${script.source}`} engine={engine} script={script} run={kept.current} hidden={tab !== 'try'} />}
    </div>
  </section>;
}

function Summary({ test: b, warnings }: { test: Backtest; warnings: string[] }) {
  const done = b.wins + b.losses + b.evens, rate = done ? b.wins / done * 100 : undefined, factor = b.loss ? b.gross / b.loss : undefined, open = b.deals.filter(d => d.exit === undefined).length;
  const all: [string, string, string?, string?][] = [
    ['净利润', money(b.net), percent(b.net / b.capital * 100), tone(b.net)],
    ['最大回撤', plain(b.drawdown), `${fixed(b.drawdownPercent, 2)}%`],
    ['胜率', rate === undefined ? '没有平仓' : `${fixed(rate, 1)}%`, done ? `${b.wins} 胜 ${b.losses} 负${b.evens ? ` ${b.evens} 平` : ''}` : ''],
    ['盈亏比', factor === undefined ? b.gross ? '没有亏损' : '没有平仓' : fixed(factor, 2), '盈利 ÷ 亏损'],
    ['已平仓', `${done} 笔`, open ? `还有 ${open} 笔没平，${money(b.open)}` : ''],
    ['平均每笔', done ? money(b.net / done) : '没有平仓', '', done ? tone(b.net) : ''],
    ['手续费', plain(b.fees), b.fees && b.gross ? `占总盈利 ${fixed(b.fees / b.gross * 100, 1)}%` : ''],
    ['一直持有', b.hold === undefined ? '算不出' : money(b.hold), b.holdPercent === undefined ? '' : `${percent(b.holdPercent)}，从第一次开仓那天算`, tone(b.hold ?? 0)],
  ];
  return <>
    <dl className="stats">{all.map(([k, v, more, c]) => <div key={k} title={termOf(k)}><dt>{k}</dt><dd className={c}>{v}</dd><dd className="mute">{more}</dd></div>)}</dl>
    <Curve test={b} />
    <Notes test={b} warnings={warnings} />
  </>;
}
function Notes({ test: b, warnings }: { test: Backtest; warnings: string[] }) {
  return <div className="notes">
    <p>{showDay(b.from, allWhole(b.times), false)} 到 {showDay(b.to, allWhole(b.times), false)}，{b.bars.toLocaleString('en-US')} 根已收盘的 K 线。本金 {fixed(b.capital, 0)} {b.currency}。</p>
    {b.free && <p className="caution">没有算手续费和滑点，实际结果会差一些。可以在“参数”里填写。</p>}
    {warnings.map(w => <p key={w} className="caution">{w}</p>)}
    <p>合约的资金费没有算进去。同一根 K 线里先到最高还是最低，是按规则推测的。复杂策略的结果可能和 TradingView 不同，过去的结果也不代表以后。</p>
  </div>;
}

const W = 1000, H = 100;
/** 资金曲线。横轴按 K 线排，虚线是本金 */
function Curve({ test: b }: { test: Backtest }) {
  const [at, setAt] = useState<number>();
  const { path, x, y, low, high } = useMemo(() => {
    const e = b.equity, n = e.length; let low = b.capital, high = b.capital; for (const v of e) { if (v < low) low = v; if (v > high) high = v; }
    const pad = (high - low || 1) * 0.06, x = (i: number) => n > 1 ? i / (n - 1) * W : 0, y = (v: number) => H - (v - low + pad) / (high - low + pad * 2) * H, step = Math.max(1, Math.floor(n / 1000)), pts: string[] = [];
    // 太密时每段只留最低和最高，尖角不会丢
    for (let i = 0; i < n; i += step) { let a = i, c = i; for (let j = i; j < Math.min(n, i + step); j++) { if (e[j]! < e[a]!) a = j; if (e[j]! > e[c]!) c = j; } for (const j of a < c ? [a, c] : a > c ? [c, a] : [a]) pts.push(`${x(j).toFixed(1)},${y(e[j]!).toFixed(2)}`); }
    if (n) pts.push(`${x(n - 1).toFixed(1)},${y(e[n - 1]!).toFixed(2)}`);
    return { path: `M${pts.join('L')}`, x, y, low, high };
  }, [b]);
  const i = at === undefined ? b.equity.length - 1 : Math.min(at, b.equity.length - 1), v = b.equity[i]!;
  return <figure className="curve">
    <figcaption><b>资金</b> <span>{fixed(v, 2)} {b.currency}</span> <span className={tone(v - b.capital)}>{percent((v / b.capital - 1) * 100)}</span> <span className="mute">{stamp(b.times[i]!, allWhole(b.times))}</span></figcaption>
    <div className="plot" onPointerMove={e => { const r = e.currentTarget.getBoundingClientRect(); setAt(Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (b.equity.length - 1))); }} onPointerLeave={() => setAt(undefined)}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`资金曲线，从 ${fixed(b.capital, 0)} 到 ${fixed(b.equity.at(-1)!, 0)}，最低 ${fixed(low, 0)}，最高 ${fixed(high, 0)}`}>
        <line className="base" x1={0} x2={W} y1={y(b.capital)} y2={y(b.capital)} /><path d={path} />
        {at !== undefined && <line className="cursor" x1={x(i)} x2={x(i)} y1={0} y2={H} />}
      </svg>
      {at !== undefined && <i style={{ left: `${x(i) / W * 100}%`, top: `${y(v) / H * 100}%` }} />}
    </div>
  </figure>;
}

function List({ test: b, digits, onSeek }: { test: Backtest; digits: number; onSeek: (time: number) => void }) {
  const [shown, setShown] = useState(PAGE), rows = useMemo(() => b.deals.map((d, i) => ({ d, no: i + 1 })).reverse(), [b]);
  return <>
    <table className="deals"><thead><tr><th>编号</th><th>方向</th><th>开仓</th><th>平仓</th><th>数量</th><th>盈亏</th></tr></thead>
      <tbody>{rows.slice(0, shown).map(({ d, no }) => <Row key={no} d={d} no={no} digits={digits} whole={allWhole(b.times)} onSeek={onSeek} />)}</tbody></table>
    {rows.length > shown && <button className="b more" onClick={() => setShown(n => n + PAGE)}>再显示 {Math.min(PAGE, rows.length - shown)} 笔，还有 {rows.length - shown} 笔</button>}
  </>;
}
/** 引擎给的平仓说明是英文，换成看得懂的 */
export function exitText(s = ''): string {
  const m = /^Close (?:entry\(s\) order|position order|entry order)\s*(.*)$/i.exec(s); if (m) return m[1] ? `平掉 ${m[1]}` : '平仓'; if (/^Close (all|position)/i.test(s)) return '全部平仓'; if (/^Margin call$/i.test(s)) return '本金不够，强制平仓'; return s;
}
const Row = ({ d, no, digits, whole, onSeek }: { d: Deal; no: number; digits: number; whole: boolean; onSeek: (time: number) => void }) => <tr onClick={() => onSeek(d.entryTime)}>
  <td><button aria-label={`在图上看第 ${no} 笔`} title="在图上看这一笔">{no}</button></td>
  <td className={d.buy ? 'up' : 'down'}>{d.buy ? '做多' : '做空'}</td>
  <td>{fixed(d.entry, digits)}<small>{stamp(d.entryTime, whole)} {d.name}</small></td>
  <td>{d.exit === undefined ? <span className="mute">还没平仓</span> : <>{fixed(d.exit, digits)}<small>{stamp(d.exitTime!, whole)} {exitText(d.exitName)}</small></>}</td>
  <td>{amount(d.size)}</td>
  <td className={tone(d.profit)}>{money(d.profit)}<small>{percent(d.percent)}</small></td>
</tr>;
