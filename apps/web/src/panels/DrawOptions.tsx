import { hasLevels, isSized, isLine, MAX_LEVELS, type Drawing, type Extend } from '@om/shared';
import { tintOf, usualLevels } from '../chart/levels.ts';
import { amount, sizeOf } from '../chart/sizing.ts';
import { nextLevel, readOptions, rowsOf, type OptionDraft } from '../lib/drawOptions.ts';
import { ColorMenu } from '../ui/ColorMenu.tsx';
import { Check } from '../ui/Check.tsx';
import { Icon } from '../ui/Icon.tsx';

const EXTEND: [Extend, string][] = [['none', '不延长'], ['left', '往左'], ['right', '往右'], ['both', '两边']];
const STATS: [string, string][] = [['p', '涨跌和涨跌幅'], ['b', '几根 K 线、多长时间'], ['a', '角度']];
/** 开关一项，保持固定的顺序 */
const flip = (now: string, one: string) => [...'pba'].filter(c => now.includes(c) !== (c === one)).join('');

/** 某些工具才有的设置：斐波那契的档位、仓位怎么算、线往哪边延长 */
export function DrawOptions({ d, v, prices, plain, onPut }: { d: Drawing; v: OptionDraft; /** 正在填的开仓、目标、止损 */ prices: readonly number[]; /** 选了统一的颜色，每档自己的颜色不用 */ plain: boolean; onPut: (n: Partial<OptionDraft>, /** 改的是某一档的颜色 */ tinted?: boolean) => void }) {
  if (hasLevels(d.tool)) {
    const set = (key: number, n: Partial<OptionDraft['levels'][number]>, tinted = false) => onPut({ levels: v.levels.map(l => l.key === key ? { ...l, ...n } : l) }, tinted);
    return <section><h3>画哪几档</h3><div className="lvls">{v.levels.map(l => <div key={l.key} className={`lvl ${l.on ? '' : 'off'}`}>
      <button type="button" className="tick" role="checkbox" aria-checked={l.on} aria-label={`画 ${l.at || '这一档'}`} onClick={() => set(l.key, { on: !l.on })}><i className="ckb">{l.on && <Icon name="check" />}</i></button>
      <input type="number" step="any" aria-label="档位" value={l.at} onChange={e => set(l.key, { at: e.target.value })} />
      <ColorMenu label={`${l.at} 的颜色`} value={plain ? null : l.color} own={plain ? d.color ?? '--accent' : tintOf(0)} onPick={c => set(l.key, { color: c ?? tintOf(0) }, true)} />
      <button type="button" className="b ic" aria-label={`删除 ${l.at}`} title="删除这一档" disabled={v.levels.length < 2} onClick={() => onPut({ levels: v.levels.filter(x => x !== l) })}><Icon name="close" /></button></div>)}</div>
      <div className="lvend"><button type="button" className="b text" disabled={v.levels.length >= MAX_LEVELS} onClick={() => onPut({ levels: [...v.levels, ...rowsOf([{ at: Number(nextLevel(v.levels)), on: true, color: tintOf(v.levels.length) }])] })}><Icon name="plus" />加一档</button><button type="button" className="b text" onClick={() => onPut({ levels: rowsOf(usualLevels(d.tool)) })}>恢复默认的档位</button></div></section>;
  }
  if (isSized(d.tool)) {
    const got = readOptions(d, v), size = typeof got === 'string' ? undefined : got.size, [entry = NaN, target = NaN, stop = NaN] = prices, r = size && sizeOf(entry, target, stop, size);
    return <section><h3>仓位计算</h3><Check on={v.sized} name={`按本金算该${d.tool === 'long' ? '买' : '卖'}多少`} onClick={() => onPut({ sized: !v.sized })} />
      {v.sized && <><div className="prows sizing"><div className="prow"><span>本金</span><input type="number" step="any" min="0" aria-label="本金" value={v.cash} onChange={e => onPut({ cash: e.target.value })} /><span className="mute">品种的计价货币</span></div>
        <div className="prow"><span>最多亏</span><input type="number" step="any" min="0" aria-label="最多亏多少" value={v.risk} onChange={e => onPut({ risk: e.target.value })} /><div className="choice" role="group" aria-label="亏损按什么填">{([['pct', '本金的 %'], ['sum', '金额']] as const).map(([k, t]) => <button key={k} type="button" className={k === v.unit ? 'on' : ''} aria-pressed={k === v.unit} onClick={() => onPut({ unit: k })}>{t}</button>)}</div></div></div>
        {r && <dl className="sized"><div><dt>数量</dt><dd>{amount(r.count)}</dd></div><div><dt>总价</dt><dd>{amount(r.cost)}<small>本金的 {amount(r.times)} 倍</small></dd></div><div><dt>到目标赚</dt><dd className="up">{amount(r.gain)}</dd></div><div><dt>到止损亏</dt><dd className="down">{amount(r.loss)}</dd></div></dl>}
        {size && !r && <p className="note">开仓和止损是同一个价，算不出数量。</p>}<p className="note">只是计算，不会下单，也没有算手续费和滑点。</p></>}</section>;
  }
  if (isLine(d.tool)) return <section><h3>延长</h3><div className="choice" role="group" aria-label="往哪边延长">{EXTEND.map(([k, t]) => <button key={k} type="button" className={k === v.extend ? 'on' : ''} aria-pressed={k === v.extend} onClick={() => onPut({ extend: k })}>{t}</button>)}</div>
    <h3 className="next">线旁边写上</h3><div className="lchecks">{STATS.filter(([k]) => k !== 'a' || d.tool !== 'angle').map(([k, t]) => <Check key={k} on={v.stats.includes(k)} name={t} onClick={() => onPut({ stats: flip(v.stats, k) })} />)}</div></section>;
  return null;
}
