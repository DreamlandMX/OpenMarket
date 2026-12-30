import { useEffect, useRef, useState } from 'react';
import { hasCaption, hasLevels, hasText, isFree, isLine, isSized, MAX_CAPTION, MAX_DRAWING_NAME, MAX_TEXT, type Drawing } from '@om/shared';
import { draftOf, readOptions } from '../lib/drawOptions.ts';
import { DrawOptions } from './DrawOptions.tsx';
import { FramePick } from '../chart/IndicatorMenu.tsx';
import { defaultColor, type DrawingChange, type DrawingLayer } from '../chart/drawings.ts';
import { day, inputStamp } from '../lib/dates.ts';
import { Swatches } from '../ui/ColorMenu.tsx';
import { Check } from '../ui/Check.tsx';
import { DatePick } from '../ui/DatePick.tsx';
import { Icon } from '../ui/Icon.tsx';
import { useAside } from '../ui/aside.ts';
import { askPrice, askTime, pointName, readPoints } from './DrawPoints.ts';
import { controls, TOOLS, widthName, widthText } from './tools.ts';

/** 一条画线的全部设置。改的时候图上先看到样子，点确定才存，取消就换回原来的 */
export function DrawSettings({ layer, d, digits, whole, onClose }: { layer: DrawingLayer; d: Drawing; digits: number; /** 日线以上，时间只填日期 */ whole: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), saved = useRef(false), [first] = useState(() => d.points.map(p => ({ price: String(+p.value.toFixed(digits)), time: whole ? day(p.time, true) : inputStamp(p.time) }))), [texts, setTexts] = useState(first), [error, setError] = useState('');
  const [v, setV] = useState<Omit<DrawingChange, 'points' | 'options' | 'always'>>({ color: d.color, width: d.width, dash: d.dash, text: d.text ?? '', name: d.name ?? '', frames: d.frames, locked: d.locked === true }), put = (n: Partial<typeof v>) => { setError(''); setV(o => ({ ...o, ...n })); };
  const field = useRef<HTMLTextAreaElement>(null); useAside(dialog); useEffect(() => field.current?.focus(), []); const all = layer.state().locked, held = d.locked === true && v.locked, off = all || held, can = controls(d.tool), tool = TOOLS[d.tool].name, words = hasText(d.tool), fill = (i: number, n: Partial<(typeof first)[number]>) => { setError(''); setTexts(a => a.map((t, x) => x === i ? { ...t, ...n } : t)); };
  const special = hasLevels(d.tool) || isSized(d.tool) || isLine(d.tool), [own, setOwn] = useState(() => draftOf(d, layer.usual(d.tool))), /** 档位和本金多半是想一直用，线条多半只改这一条 */ [always, setAlways] = useState(special && !isLine(d.tool)), options = readOptions(d, own), good = useRef(typeof options === 'string' ? {} : options); if (typeof options !== 'string') good.current = options;
  const drawn = useRef(true); useEffect(() => { if (drawn.current) { drawn.current = false; return; } layer.preview(d.id, { ...v, options: good.current }); }, [v.color, v.width, v.dash, v.text, own]);
  const save = () => { if (!off && typeof options === 'string') return setError(options); const no = layer.change(d.id, { ...v, options: good.current, always: special && always, points: isFree(d.tool) ? d.points : readPoints(d, texts, first, whole) }); if (no) return setError(no); saved.current = true; dialog.current!.close(); };
  return <dialog ref={dialog} className="small points drawset" aria-label={`${tool}的设置`} onClose={() => { if (!saved.current) layer.preview(d.id, null); onClose(); }} onClick={e => { if (e.target === dialog.current) dialog.current!.close(); }}>
    <div className="dh"><h2>{d.name ?? tool}的设置</h2><button className="b ic" type="button" aria-label="关闭" onClick={() => dialog.current!.close()}><Icon name="close" /></button></div>
    <form noValidate onSubmit={e => { e.preventDefault(); save(); }}>
      <div className="dsets">
        {all ? <p className="note">左边栏的“锁定全部画线”开着，现在只能改名字和显示的周期。</p> : held && <p className="note">锁着的时候，只能改名字和显示的周期。</p>}
        <fieldset disabled={off}>
          {words && <section><h3>文字</h3><textarea ref={field} aria-label="文字" rows={3} maxLength={MAX_TEXT} value={v.text} onFocus={e => e.currentTarget.select()} onChange={e => put({ text: e.target.value })} />{d.tool === 'table' && <p className="note">一行一排，用逗号分列。</p>}</section>}
          {hasCaption(d.tool) && <section><h3>线上的字</h3><input className="dname1" aria-label="线上的字" placeholder="可以不写" maxLength={MAX_CAPTION} value={v.text} onChange={e => put({ text: e.target.value })} /></section>}
          {(can.color || can.width) && <section><h3>样式</h3>
            {can.color && <Swatches value={v.color} own={`var(${defaultColor(d.tool)})`} onPick={color => put({ color })} />}
            {can.width && <div className="widths" role="group" aria-label={widthName(d.tool)}>{[1, 2, 3, 4].map(w => <button key={w} type="button" className={w === v.width ? 'on' : ''} aria-pressed={w === v.width} title={`${widthName(d.tool)} ${widthText(d.tool, w)}`} aria-label={`${widthName(d.tool)} ${widthText(d.tool, w)}`} onClick={() => put({ width: w })}>{can.dash || isFree(d.tool) ? <i className="stroke" style={{ height: w }} /> : widthText(d.tool, w)}</button>)}{can.dash && <button type="button" className={v.dash ? 'on' : ''} aria-pressed={v.dash} onClick={() => put({ dash: !v.dash })}>虚线</button>}</div>}
          </section>}
          <DrawOptions d={d} v={own} plain={v.color !== null} prices={isSized(d.tool) ? readPoints(d, texts, first, whole).map(p => p.value) : []} onPut={(n, tinted) => { setError(''); setOwn(o => ({ ...o, ...n })); if (tinted) put({ color: null }); }} />
          {!isFree(d.tool) && <section><h3>位置</h3><div className="prows">{d.points.map((_, i) => { const name = pointName(d, i); return <div key={i} className="prow"><span>{name}</span>
            {askPrice(d.tool) ? <input type="number" step="any" aria-label={`${name}的价格`} value={texts[i]!.price} onChange={e => fill(i, { price: e.target.value })} /> : <span />}
            {askTime(d.tool, i) ? <DatePick whole={whole} label={`${name}的时间`} value={texts[i]!.time} onChange={time => fill(i, { time })} /> : <span />}</div>; })}</div>
            {d.tool === 'regress' && <p className="note">回归线的价格是按这段时间的 K 线算出来的，只要填时间。</p>}</section>}
          {special && <div className="always"><Check on={always} name={`以后新画的${isSized(d.tool) ? '做多、做空' : tool}也这样`} onClick={() => setAlways(!always)} /></div>}
        </fieldset>
        <section><h3>名字</h3><input className="dname1" aria-label="名字" placeholder={tool} maxLength={MAX_DRAWING_NAME} value={v.name} onChange={e => put({ name: e.target.value })} /></section>
        <section><h3>在这些周期显示</h3><FramePick value={v.frames} onPick={frames => put({ frames })} /></section>
        {!all && <Check on={v.locked} name="锁定：不能移动、修改和删除" onClick={() => put({ locked: !v.locked })} />}
      </div>
      {error && <p className="note bad" role="alert">{error}</p>}
      <div className="df"><span className="grow" /><button type="button" className="b text" onClick={() => dialog.current!.close()}>取消</button><button className="primary">确定</button></div>
    </form>
  </dialog>;
}
