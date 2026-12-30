import { useState } from 'react';
import { isSpread, providersOf, type Instrument, type Interval, type SymbolId } from '@om/shared';
import { isWhole, stamp } from '../lib/dates.ts';
import { useFeedState } from '../lib/feed.ts';
import { fixed, sourceOf, tone } from '../lib/labels.ts';
import { ContextMenu } from '../ui/ContextMenu.tsx';
import { Icon } from '../ui/Icon.tsx';
import { inkOf } from '../lib/compared.ts';
import { percent, type Compare } from './compare.ts';

export interface CompareActions { edit: (id: SymbolId) => void; hide: (id: SymbolId) => void; remove: (id: SymbolId) => void; /** 全部去掉 */ clear: () => void; /** 换成主图的品种 */ open: (id: SymbolId) => void }
interface Props extends CompareActions { compare: Compare; name: (id: SymbolId) => string; main: Instrument; instruments: Map<SymbolId, Instrument>; interval: Interval; at: number; average: boolean }

/** 左上角的对比列表：主品种在前，后面每个对比品种一条，颜色和图上的线一样 */
export function CompareLegend({ compare, name, main, instruments, interval, at, average, edit, hide, remove, clear, open }: Props) {
  const [menu, setMenu] = useState<{ id: SymbolId; x: number; y: number } | null>(null), hit = menu && compare.readings(at).rows.find(r => r.item.id === menu.id)?.item;
  const { connected, providers } = useFeedState(), r = compare.readings(at), when = (t: number) => stamp(t, isWhole(interval));
  const change = (v: number) => <b className={tone(v)}>{percent(v)}</b>;
  return <div className="cmps" role="group" aria-label="品种对比">
    <div className="ind" title={average ? '主图是平均 K 线，涨跌幅按图上的平均价算' : '从画面最左边那根 K 线算起'}><span>{name(main.id)}{average && '（平均价）'}</span>{r.main !== undefined && change(r.main)}{r.from !== undefined && <span className="mute">从 {when(r.from)} 算起</span>}{(compare.common || r.rows.some(x => !x.item.hidden && x.since !== undefined)) && <button className="b text shared" aria-pressed={compare.common} title="有的品种上市晚，前面没有数据。从大家都有数据的那天算，涨跌幅才能放在一起比" onClick={() => compare.share(!compare.common)}>{compare.common ? '改回从画面左边算' : '从共同起点算'}</button>}</div>
    {r.rows.map(({ item, value, text, lines, since, note, error }) => {
      const i = instruments.get(item.id), code = name(item.id), down = connected && providersOf(item.id).some(p => providers[p] === 'offline');
      return <div key={item.id} className={`ind ${item.hidden ? 'off' : ''}`} role="group" aria-label={`对比 ${code}`} onContextMenu={e => { e.preventDefault(); setMenu({ id: item.id, x: e.clientX, y: e.clientY }); }}>
        <i className="key" style={{ background: inkOf(item) }} /><span title={i && `${i.name} · ${sourceOf(item.id)}`}>{code}</span>
        {!item.hidden && (error ? <span className="bad" role="status" title={error}>取不到数据，正在重试</span> : note === 'loading' ? <span className="mute">加载中</span> : note === 'none' ? <span className="mute">这一段没有数据</span>
          : <>{value === undefined ? <span className="mute" title="这根 K 线的时间，它没有数据">—</span> : <b className={tone(value)} title={isSpread(item.id) ? '价差没有涨跌幅，这是和起点差多少。它按自己的高低画，不按百分比轴' : undefined}>{text}</b>}{lines.map(l => <span key={l.id} className="mute">{l.name}{l.values.map((v, n) => <b key={n}> {fixed(v, i?.pricePrecision ?? 2)}</b>)}</span>)}{since !== undefined && <span className="mute" title="它在这之前没有数据，所以不是和主品种从同一天比的">从 {when(since)} 算起</span>}</>)}
        {!item.hidden && down && <span className="bad">已断开</span>}
        <span className="iacts">
          <button aria-label={`${item.hidden ? '显示' : '隐藏'}对比 ${code}`} title={item.hidden ? '显示' : '隐藏'} aria-pressed={item.hidden} onClick={() => hide(item.id)}><Icon name={item.hidden ? 'eyeoff' : 'eye'} /></button>
          <button aria-label={`设置对比 ${code}`} title="设置：颜色、画成 K 线、加指标" onClick={() => edit(item.id)}><Icon name="gear" /></button>
          <button aria-label={`删除对比 ${code}`} title="删除" onClick={() => remove(item.id)}><Icon name="trash" /></button>
        </span>
      </div>;
    })}
    {menu && hit && <ContextMenu key={`${menu.id} ${menu.x} ${menu.y}`} x={menu.x} y={menu.y} label={`对比 ${name(menu.id)}`} onClose={() => setMenu(null)} items={[
      { icon: hit.hidden ? 'eye' : 'eyeoff', label: hit.hidden ? '显示' : '隐藏', run: () => hide(menu.id) }, { icon: 'settings', label: '设置', run: () => edit(menu.id) }, { icon: 'swap', label: '换成主图的品种', off: !instruments.has(menu.id), run: () => open(menu.id) },
      { icon: 'trash', label: '去掉这个对比', line: true, run: () => remove(menu.id) }, ...(r.rows.length > 1 ? [{ icon: 'trash', label: '去掉全部对比', run: clear }] as const : [])]}><h3>{name(menu.id)}</h3></ContextMenu>}
  </div>;
}
