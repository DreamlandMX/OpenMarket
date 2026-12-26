import { useEffect, useRef, useState } from 'react';
import type { Interval } from '@om/shared';
import { clock, day, isWhole, parseStamp } from '../lib/dates.ts';
import { Icon } from '../ui/Icon.tsx';

/** 选一个日期，让图跳过去 */
export function GoTo({ interval, together, onTogether, onGo, onClose }: { /** 几张图一起跳。只有一张图时是 null */ together: boolean | null; onTogether: (v: boolean) => void; interval: Interval; onGo: (time: number) => void; onClose: () => void }) {
  const whole = isWhole(interval), dialog = useRef<HTMLDialogElement>(null), now = Date.now(), [text, setText] = useState(() => whole ? day(now, true) : `${day(now, false)}T00:00`);
  const max = whole ? day(now, true) : `${day(now, false)}T${clock(now)}`, time = text ? parseStamp(text, whole) : NaN, late = !!text && text > max, ok = Number.isFinite(time) && !late;
  useEffect(() => { dialog.current!.showModal(); /* 不然焦点会落在关闭按钮上 */ dialog.current!.querySelector<HTMLElement>('input')!.focus(); }, []);
  return <dialog ref={dialog} className="small goto" aria-label="跳到日期" onClose={onClose} onClick={e => { if (e.target === dialog.current) dialog.current!.close(); }}>
    <div className="dh"><h2>{whole ? '跳到某一天' : '跳到某个时间'}</h2><button className="b ic" type="button" aria-label="关闭" onClick={() => dialog.current!.close()}><Icon name="close" /></button></div>
    <form onSubmit={e => { e.preventDefault(); if (ok) { onGo(time); dialog.current!.close(); } }}>
      <input autoFocus type={whole ? 'date' : 'datetime-local'} aria-label={whole ? '日期' : '日期和时间'} max={max} value={text} onChange={e => setText(e.target.value)} />
      <button className="primary" disabled={!ok}>跳过去</button>
    </form>
    {together !== null && <label className="synced"><input type="checkbox" checked={together} onChange={e => onTogether(e.target.checked)} />几张图一起跳</label>}
    {late && <p className="note bad" role="alert">不能选以后的时间</p>}
  </dialog>;
}
