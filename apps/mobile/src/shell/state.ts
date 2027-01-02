import type { ComponentProps } from 'react';
import { Box } from '../box.ts';
import type { TopBar } from '../../../web/src/panels/TopBar.tsx';
import type { DrawBar } from '../../../web/src/panels/DrawBar.tsx';
import type { BottomBar } from '../../../web/src/panels/BottomBar.tsx';

type Top = ComponentProps<typeof TopBar>;
/** 从底下升起来的几层，一次只开一层 */
export type Layer = 'hub' | 'draw' | 'intervals' | 'types' | 'layout' | 'saved' | 'axis' | 'shot' | 'groups';
export const layer = new Box<Layer | null>(null), more = new Box(false), /** 等着做的一件事，见 Commands */ pending = new Box<string | null>(null);
/** 平板竖着、横着，和电脑上的浏览器：左边图、右边一栏，两样同时在。横着的手机太矮，还是一次一页 */
const room = matchMedia('(min-width:700px) and (min-height:501px)');
export const wide = new Box(room.matches); const mark = () => { wide.set(room.matches); document.documentElement.toggleAttribute('data-wide', room.matches); }; mark(); room.addEventListener('change', mark);
/** 电脑版主程序交给各个外壳的东西。每次渲染都换成新的 */
export const desk: { top?: Top; draw?: ComponentProps<typeof DrawBar>; foot?: ComponentProps<typeof BottomBar> } = {};

export type Page = 'chart' | 'list' | 'details' | 'alerts' | 'objects' | 'book' | 'dues' | 'more';
export const pageOf = (v: Top['view'], isMore: boolean): Page => isMore ? 'more' : /* 下单是盖在上面的一层，底下还是图 */ !v.side || v.side === 'trade' ? 'chart' : v.side === 'list' && v.showDetails ? 'details' : v.side;
/** 有底部标签的几页，和从图表点关闭时回到哪一页 */
const TABS: Page[] = ['list', 'alerts', 'more']; let home: Page = 'list', /** 日历、盘口这类带叉的页是从哪里打开的 */ came: Page = 'chart';
export function go(p: Page) {
  // 图一直看得见，不用换过去；右边那栏空着时放自选
  if (p === 'chart' && wide.get()) { layer.set(null); if (!more.get() && !desk.top!.view.side) desk.top!.set({ side: home === 'alerts' ? 'alerts' : 'list', showDetails: false }); return; }
  const { view, set } = desk.top!, was = pageOf(view, more.get()); if (p === 'chart' && TABS.includes(was)) home = was; if (p !== 'chart' && !TABS.includes(p) && (was === 'chart' || TABS.includes(was))) came = was; layer.set(null); more.set(p === 'more');
  set({ side: p === 'chart' || p === 'more' ? null : p === 'details' ? 'list' : p, ...((p === 'list' || p === 'details') && { showDetails: p === 'details' }) });
}
export const leave = () => go(home);
/** 点叉：从哪一页打开的就回哪一页 */
export const shut = () => go(wide.get() && came === 'chart' ? home : came);
/** 按编号做电脑版“搜功能”里的一件事 */
export function run(id: string) { layer.set(null); pending.set(id === 'find' ? null : id); (desk.top!.menu as { props: { onFind: () => void } }).props.onFind(); }
/** 关掉面板，再做一件事 */
export const then = (f: () => void) => () => { layer.set(null); f(); };
