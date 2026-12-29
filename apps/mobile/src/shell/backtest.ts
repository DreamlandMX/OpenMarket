import { fillsOf as desktop, type Fill } from '../../../web/src/pine/backtest.ts';
import type { Backtest } from '../../../web/src/pine/result.ts';
export * from '../../../web/src/pine/backtest.ts';
const made = new WeakMap<Fill[], Fill[]>();
/** 没起名字的平仓，引擎会写一长串英文，手机上挡图，换成两个字 */
export function fillsOf(b: Backtest): Fill[] { const all = desktop(b); let out = made.get(all); if (!out) made.set(all, out = all.map(f => f.name.startsWith('Close entry(s) order') ? { ...f, name: '平仓' } : f)); return out; }
