import { LAYOUTS, type Grid, type Layout, type Plan, type Sync } from '../lib/panes.ts';
import { Icon } from '../ui/Icon.tsx';
import { Menu } from '../ui/Menu.tsx';

/** 按排法画出来的小图 */
export function LayoutIcon({ layout }: { layout: Layout }) {
  const { cols, rows, areas } = LAYOUTS[layout] as Plan, x = (v: number) => 2.5 + 13 * v / cols, y = (v: number) => 3.5 + 11 * v / rows;
  return <svg viewBox="0 0 18 18" aria-hidden="true"><path d={areas.map(([c, r, w, h]) => `M${x(c).toFixed(2)} ${y(r).toFixed(2)}H${x(c + w).toFixed(2)}V${y(r + h).toFixed(2)}H${x(c).toFixed(2)}z`).join('')} /></svg>;
}
const COUNTS = [...new Set(Object.values(LAYOUTS).map(l => l.count))].sort((a, b) => a - b), ALL = Object.keys(LAYOUTS) as Layout[];
export const SYNCS = [['cross', '十字线'], ['symbol', '品种'], ['interval', '周期'], ['items', '指标和脚本'], ['date', '跳到的日期'], ['time', '左右移动和缩放'], ['replay', '回放']] as const satisfies [keyof Sync, string][];
export function LayoutMenu({ grid, onLayout, onSync, onFill }: { /** 用自选表里的前几个填满 */ onFill?: (() => void) | undefined; grid: Grid; onLayout: (l: Layout) => void; onSync: (v: Partial<Sync>) => void }) {
  return <Menu label="一屏几张图" width={272} className="ic" trigger={<LayoutIcon layout={grid.layout} />}>{close => <>
    <h4>一屏几张图</h4>
    {COUNTS.map(n => <div key={n} className="plans" role="group" aria-label={`${n} 张图`}><span className="mute">{n}</span>{ALL.filter(l => LAYOUTS[l].count === n).map(l => <button key={l} className={`b ic ${l === grid.layout ? 'on' : ''}`} aria-pressed={l === grid.layout} aria-label={LAYOUTS[l].name} title={LAYOUTS[l].name} onClick={() => { onLayout(l); close(); }}><LayoutIcon layout={l} /></button>)}</div>)}
    {onFill && LAYOUTS[grid.layout].count > 1 && <div className="item"><button title="从选中的那个开始，照自选表的先后每张放一个" onClick={() => { onFill(); close(); }}><Icon name="list" /><span>用自选表的品种填满</span></button></div>}
    <h4>几张图一起变</h4>
    {SYNCS.map(([k, name]) => <label key={k} className="synced"><input type="checkbox" checked={grid.sync[k]} onChange={e => onSync({ [k]: e.target.checked })} />{name}</label>)}
  </>}</Menu>;
}
