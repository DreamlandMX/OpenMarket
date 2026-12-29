import type { ComponentProps } from 'react';
import { Box } from '../box.ts';
import type { TopBar } from '../../../web/src/panels/TopBar.tsx';
import type { DrawBar } from '../../../web/src/panels/DrawBar.tsx';
import type { BottomBar } from '../../../web/src/panels/BottomBar.tsx';

type Top = ComponentProps<typeof TopBar>;
/** 从底下升起来的几层，一次只开一层 */
export type Layer = 'hub' | 'draw' | 'intervals' | 'types' | 'layout' | 'saved' | 'axis' | 'shot' | 'groups';
export const layer = new Box<Layer | null>(null), more = new Box(false), /** 等着做的一件事，见 Commands */ pending = new Box<string | null>(null);
/** 电脑版主程序交给各个外壳的东西。每次渲染都换成新的 */
export const desk: { top?: Top; draw?: ComponentProps<typeof DrawBar>; foot?: ComponentProps<typeof BottomBar> } = {};

export type Page = 'chart' | 'list' | 'details' | 'alerts' | 'objects' | 'book' | 'dues' | 'more';
export const pageOf = (v: Top['view'], isMore: boolean): Page => isMore ? 'more' : !v.side ? 'chart' : v.side === 'list' && v.showDetails ? 'details' : v.side;
/** 有底部标签的几页，和从图表点关闭时回到哪一页 */
const TABS: Page[] = ['list', 'alerts', 'more']; let home: Page = 'list';
export function go(p: Page) {
  const { view, set } = desk.top!, was = pageOf(view, more.get()); if (p === 'chart' && TABS.includes(was)) home = was; layer.set(null); more.set(p === 'more');
  set({ side: p === 'chart' || p === 'more' ? null : p === 'details' ? 'list' : p, ...((p === 'list' || p === 'details') && { showDetails: p === 'details' }) });
}
export const leave = () => go(home);
/** 按编号做电脑版“搜功能”里的一件事 */
export function run(id: string) { layer.set(null); pending.set(id === 'find' ? null : id); (desk.top!.menu as { props: { onFind: () => void } }).props.onFind(); }
/** 关掉面板，再做一件事 */
export const then = (f: () => void) => () => { layer.set(null); f(); };
