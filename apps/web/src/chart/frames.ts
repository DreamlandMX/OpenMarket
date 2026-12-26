import type { Interval } from '@om/shared';

/** 只在哪些周期显示。每个字母是一类周期，没存就是都显示 */
export const FRAMES = { m: '分钟', h: '小时', d: '日', w: '周', M: '月' } as const;
export type Frame = keyof typeof FRAMES;
const ALL = Object.keys(FRAMES) as Frame[];
/** 按固定次序写成一串。全选等于没存，一个都不选也不行 */
export const framesOf = (v: unknown): string | undefined => { const s = typeof v === 'string' ? ALL.filter(f => v.includes(f)).join('') : ''; return s && s.length < ALL.length ? s : undefined; };
/** 点一下其中一个以后。最后一个不能去掉 */
export function toggleFrame(now: string | undefined, f: Frame): string | undefined { const on = now ?? ALL.join(''), next = on.includes(f) ? on.replace(f, '') : on + f; return next ? framesOf(next) : now; }
export const inFrame = (frames: string | undefined, i: Interval) => !frames || frames.includes(i.at(-1)!);
