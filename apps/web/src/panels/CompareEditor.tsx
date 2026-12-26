import { useRef } from 'react';
import { indicatorOf, INDICATORS, isPair, isSpread } from '@om/shared';
import { familyOf, fromName, type Added } from '../chart/indicators.ts';
import { addLine, inkOf, lineFits, MAX_LINES, setLines, type Compared } from '../lib/compared.ts';
import { useAside } from '../ui/aside.ts';
import { ColorPick } from '../ui/ColorPick.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Menu } from '../ui/Menu.tsx';

/** 一个对比品种的设置，改了马上在图上看到 */
export function CompareEditor({ item, name, onChange, onLine, onDrop, refuse, onClose }: { item: Compared; name: string; onChange: (c: Compared) => void; /** 改这个指标的参数 */ onLine: (a: Added) => void; /** 删掉一个指标，能撤销 */ onDrop: (a: Added) => void; /** 为什么不能加这个，能加时是空的 */ refuse: (code: string) => string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), lines = item.lines ?? [], full = lines.length >= MAX_LINES, title = (a: Added) => { const from = fromName(a, lines); return `${indicatorOf(a.code)!.name} ${a.params.join(' ')}`.trim() + (from && ` · ${from}`); };
  useAside(dialog);
  const style = (candle: boolean) => { const { candle: _, ...rest } = item; onChange(candle ? { ...rest, candle: true } : rest); };
  return <dialog ref={dialog} className="small" aria-label={`对比 ${name} 的设置`} onClose={onClose} onClick={e => { if (e.target === dialog.current) dialog.current!.close(); }}>
    <div className="dh"><h2>对比 {name}</h2><button className="b ic" aria-label="关闭" onClick={() => dialog.current!.close()}><Icon name="close" /></button></div>
    <div className="form">
      <div className="field"><span>画成</span><div className="choice">{([[false, '线'], [true, 'K 线']] as const).map(([v, t]) => <button key={t} className={v === !!item.candle ? 'on' : ''} aria-pressed={v === !!item.candle} onClick={() => style(v)}>{t}</button>)}</div></div>
      {item.candle && <p className="note flush">空心是涨，实心是跌。只用一种颜色，不和主图的红绿混在一起。</p>}
      <div className="field"><span>颜色</span><ColorPick label={`对比 ${name} 的颜色`} value={item.paint} own={inkOf({ color: item.color })} onPick={c => { const { paint: _, ...rest } = item; onChange(c ? { ...rest, paint: c } : rest); }} /></div>
      {isSpread(item.id) && <p className="note flush">价差可能是零或负数，没有涨跌幅。它按自己的高低画，撑满主图这一段，只看走势，不看百分比轴。</p>}
      <div className="field"><span>指标</span><Menu label="给对比加指标" width={264} trigger={<><Icon name="plus" />加指标</>}>{close => <>{INDICATORS.filter(d => lineFits(d.code, isPair(item.id))).map(d => { const no = full ? `每个对比品种最多 ${MAX_LINES} 个指标` : refuse(d.code); return <div key={d.code} className="item"><button disabled={!!no} title={no || d.about} onClick={() => { onChange(addLine(item, d.code)); close(); }}><span>{d.name}</span><small className="mute">{d.code}</small></button></div>; })}</>}</Menu></div>
      {lines.map(a => <div key={a.id} className="field cmpline"><span>{title(a)}</span><span>
        <button className="b ic" aria-label={`${a.hidden ? '显示' : '隐藏'} ${title(a)}`} title={a.hidden ? '显示' : '隐藏'} onClick={() => onChange(setLines(item, lines.map(x => x.id === a.id ? { ...x, hidden: !x.hidden } : x)))}><Icon name={a.hidden ? 'eyeoff' : 'eye'} /></button>
        <button className="b ic" aria-label={`设置 ${title(a)}`} title="改参数、来源和颜色" onClick={() => onLine(a)}><Icon name="settings" /></button>
        <button className="b ic" aria-label={`删除 ${title(a)}`} title={familyOf(a.id, lines).length ? '删除，套在它上面的一起删' : '删除'} onClick={() => onDrop(a)}><Icon name="trash" /></button></span></div>)}
      <p className="note flush">这些指标按它自己的价格算。均线这类在 K 线上画成虚线；RSI、MACD 这类在下方单独一格，能移动、合并和建提醒。点齿轮可以换来源，比如最高价，或者它的另一个指标。</p>
    </div>
    <div className="df"><span className="grow" /><button className="primary" onClick={() => dialog.current!.close()}>完成</button></div>
  </dialog>;
}
