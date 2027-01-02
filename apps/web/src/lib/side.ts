/** 右边栏的面板，一次只开一个，和 TradingView 一样 */
export const SIDES = ['list', 'alerts', 'objects', 'book', 'dues', 'trade'] as const;
export type Side = typeof SIDES[number];
/** 以前几个面板能同时开着，留下最上面的那个。null 是收起 */
export function sideOf(old: Record<string, unknown>): Side | null {
  if (old.side === null || SIDES.includes(old.side as Side)) return old.side as Side | null;
  if (!('showList' in old)) return 'list';
  return old.showList || old.showDetails ? 'list' : old.showBook ? 'book' : old.showDrawings ? 'objects' : old.showAlerts ? 'alerts' : null;
}
