import { useEffect, useLayoutEffect, useRef } from 'react';
import { OPTION_COINS, type OptionQuote } from '@om/shared';
import { optionPrice, optionSize, useOptionBoard } from '../lib/options.ts';
export { nearest, strikesOf, type Strike } from '../lib/options.ts';
import { spell } from '../lib/closes.ts';
import { termOf } from '../lib/terms.ts';
import { showClock, showDay } from '../lib/dates.ts';
import { Icon } from '../ui/Icon.tsx';

const price = optionPrice, size = optionSize;
const CELLS: [string, (o: OptionQuote) => string][] = [['持仓', o => size(o.oi)], ['成交量', o => size(o.volume)], ['隐含波动率', o => o.iv ? `${o.iv.toFixed(1)}%` : ''], ['买价', o => price(o.bid)], ['卖价', o => price(o.ask)], ['标记价', o => price(o.mark)]];
/** BTC 和 ETH 的期权链，左边看涨，右边看跌 */
export function Options({ first, onClose }: { first: string | undefined; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), box = useRef<HTMLDivElement>(null), { coin, setCoin, board: b, error, dates, expiry, setExpiry, rows, near, calls, puts } = useOptionBoard(first);
  useEffect(() => dialog.current!.showModal(), []);
  // 打开和换到期日时，把现价附近的放到中间
  useLayoutEffect(() => { const el = box.current, row = el?.querySelector<HTMLElement>('tr.near'); if (el && row) el.scrollTop = row.offsetTop - el.clientHeight / 2; }, [coin, expiry, !b]);
  const left = expiry ? Math.max(0, Date.parse(`${expiry}T08:00Z`) - Date.now()) : 0;
  return <dialog ref={dialog} className="options" aria-label="期权链" onClose={onClose} onClick={e => { if (e.target === dialog.current) dialog.current.close(); }}>
    <div className="dh"><h2>期权链</h2><div className="choice" role="group" aria-label="看哪个币">{OPTION_COINS.map(c => <button key={c} className={c === coin ? 'on' : ''} aria-pressed={c === coin} onClick={() => setCoin(c)}>{c}</button>)}</div>
      <select aria-label="到期日" value={expiry} disabled={!dates.length} onChange={e => setExpiry(e.target.value)}>{dates.map(d => <option key={d} value={d}>{showDay(Date.parse(d), true, false)} 到期</option>)}</select><span className="grow" /><button className="b ic" aria-label="关闭" title="关闭" onClick={() => dialog.current!.close()}><Icon name="close" /></button></div>
    {b && <div className="osum"><span>现价<b>{price(b.spot)}</b></span><span>离到期<b>{left ? spell(left) : '已经到期'}</b></span><span>看涨持仓<b>{size(calls) || 0}</b></span><span>看跌持仓<b>{size(puts) || 0}</b></span>{calls > 0 && <span title="看跌持仓除以看涨持仓">看跌看涨比<b>{(puts / calls).toFixed(2)}</b></span>}<span className="mute">{showClock(b.at)} 更新</span></div>}
    {error && <p className="note bad" role="alert">没有取到，会自动重试：{error}</p>}
    <div className="scroll" ref={box} tabIndex={0} aria-label="期权报价">{!b ? !error && <p className="note" role="status">正在取数据</p> : <table><thead><tr><th colSpan={6} scope="colgroup">看涨期权</th><th rowSpan={2} scope="col">行权价</th><th colSpan={6} scope="colgroup">看跌期权</th></tr><tr>{CELLS.map(([n]) => <th key={n} scope="col" title={termOf(n)}>{n}</th>)}{[...CELLS].reverse().map(([n]) => <th key={n} scope="col" title={termOf(n)}>{n}</th>)}</tr></thead>
      <tbody>{rows.map(r => <tr key={r.strike} className={r.strike === near ? 'near' : ''}>{CELLS.map(([n, f]) => <td key={n} className={r.strike < b.spot ? 'in' : ''}>{r.C && f(r.C)}</td>)}<th scope="row">{r.strike.toLocaleString('en-US')}</th>{[...CELLS].reverse().map(([n, f]) => <td key={n} className={r.strike > b.spot ? 'in' : ''}>{r.P && f(r.P)}</td>)}</tr>)}</tbody></table>}</div>
    <p className="note">数据来自 Deribit，价格换算成美元，持仓和成交的单位是{coin}，成交是最近 24 小时的。底色深的一半现在行权有价值，粗的那行离现价最近。只有比特币和以太坊：美股期权没有免费的实时数据。</p>
  </dialog>;
}
