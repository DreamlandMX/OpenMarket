import { useState } from 'react';
import { gain, tally } from '../chart/paper.ts';
import { fixed, signed, tone } from '../lib/labels.ts';
import type { Interval } from '@om/shared';
import { SPEEDS, type Replay, type ReplayState } from '../chart/replay.ts';
import { clock, day, isWhole, parseStamp, stamp } from '../lib/dates.ts';
import { DatePick } from '../ui/DatePick.tsx';
import { Icon } from '../ui/Icon.tsx';

/** 回放的控制条。点按钮不留下焦点，空格才一直是播放和暂停 */
export function ReplayBar({ replay, state: s, interval, digits = 2 }: { replay: Replay; state: ReplayState; interval: Interval; /** 价格的小数位 */ digits?: number }) {
  const whole = isWhole(interval), [text, setText] = useState(''), time = text ? parseStamp(text, whole) : NaN, now = Date.now(), { open } = s.paper, sums = tally(s.paper), run = open && s.price !== undefined ? gain(open.side, open.entry, s.price) : undefined;
  return <div className="replay" role="toolbar" aria-label="K 线回放" onMouseDown={e => { if ((e.target as HTMLElement).closest('button')) e.preventDefault(); }}>
    {s.loading ? <span role="status">正在取这段时间的 K 线</span> : s.picking ? <>
      <span>{whole ? '在图上点一根 K 线开始，或选日期' : '在图上点一根 K 线开始，或选时间'}</span>
      <form onSubmit={e => { e.preventDefault(); if (Number.isFinite(time)) void replay.start(time); }}>
        <DatePick whole={whole} label="从什么时候开始" max={whole ? day(now, true) : `${day(now, false)}T${clock(now)}`} value={text} onChange={setText} />
        <button className="primary" disabled={!Number.isFinite(time)}>开始</button>
      </form>
    </> : <>
      <button className="b ic" disabled={!s.less} aria-label="上一根" title="上一根（左方向键）" onClick={() => replay.back()}><Icon name="stepback" /></button>
      <button className="b ic" disabled={!s.more} aria-label={s.playing ? '暂停' : '播放'} title={`${s.playing ? '暂停' : '播放'}（空格）`} onClick={() => replay.toggle()}><Icon name={s.playing ? 'pause' : 'play'} /></button>
      <button className="b ic" disabled={!s.more} aria-label="下一根" title="下一根（右方向键）" onClick={() => replay.step()}><Icon name="step" /></button>
      <select aria-label="播放速度" title="播放速度" value={s.speed} onChange={e => { replay.speed(Number(e.target.value)); e.target.blur(); }}>{SPEEDS.map(n => <option key={n} value={n}>每秒 {n} 根</option>)}</select>
      <time>{s.time !== undefined && stamp(s.time, whole)}</time>
      <button className="b text" onClick={() => replay.pick()}>重选起点</button>
      <span className="paper" role="group" aria-label="模拟买卖"><small title="只是练手，不会真的下单。按图上最后一根的收盘价算，不算手续费">模拟</small>
        <button className="b text" disabled={open?.side === 'long'} title="按这根的收盘价模拟买入，涨了赚" onClick={() => replay.trade('long')}>买入</button>
        <button className="b text" disabled={open?.side === 'short'} title="按这根的收盘价模拟卖出，跌了赚" onClick={() => replay.trade('short')}>卖出</button>
        {open && <button className="b text" onClick={() => replay.trade('flat')}>平仓</button>}
        {open && run !== undefined && <span>{open.side === 'long' ? '买在' : '卖在'} {fixed(open.entry, digits)}，<b className={tone(run)}>{signed(run)}%</b></span>}
        {sums.count > 0 && <span className="mute">做了 {sums.count} 笔，赢 {sums.won} 笔，合计 <b className={tone(sums.sum)}>{signed(sums.sum)}%</b></span>}
      </span>
    </>}
    {s.error ? <span className="bad" role="alert">{s.error}</span> : s.on && !s.more && !s.loading && !s.picking && <span className="mute">后面没有走完的 K 线了</span>}
    <span className="grow" />
    {s.on && !s.picking && !s.loading ? <button className="b text" onClick={() => replay.exit()} title="退出回放，回到实时行情"><Icon name="close" />退出回放</button>
      : <button className="b ic" aria-label={s.on && s.picking ? '取消重选' : '退出回放'} title={s.on && s.picking ? '取消重选' : '退出回放'} onClick={() => s.on && s.picking ? replay.cancel() : replay.exit()}><Icon name="close" /></button>}
  </div>;
}
