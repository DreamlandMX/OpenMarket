import type { IconName } from '../ui/Icon.tsx';

/** 鼠标在图上的样子。不管哪一种，价格轴和时间轴上都标着现在的位置 */
export const CURSORS = { cross: '十字', horizontal: '横线', vertical: '竖线', dot: '点', arrow: '箭头', show: '演示' } as const;
export type Cursor = keyof typeof CURSORS;
export const isCursor = (v: unknown): v is Cursor => typeof v === 'string' && Object.hasOwn(CURSORS, v);
export const CURSOR_ICON: Record<Cursor, IconName> = { cross: 'cursor', horizontal: 'curh', vertical: 'curv', dot: 'curdot', arrow: 'curarrow', show: 'curshow' };
/** 画哪几条线 */
export const crossLines = (c: Cursor = 'cross') => ({ horizontal: c === 'cross' || c === 'horizontal', vertical: c === 'cross' || c === 'vertical' });
