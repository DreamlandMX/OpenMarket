import { barAt } from './crossSync.ts';

/** 要跳到的那根。time 正好在空档里就用后面最近的一根；比最早的还早、比最后一根还晚时，停在两头并说明 */
export function landing(bars: readonly { timestamp: number }[], time: number, end: (open: number) => number): { at: number; off: '' | 'early' | 'late' } {
  const at = barAt(bars, time, end); if (at >= 0) return { at, off: '' };
  if (time < bars[0]!.timestamp) return { at: 0, off: 'early' };
  const next = bars.findIndex(b => b.timestamp >= time); return next < 0 ? { at: bars.length - 1, off: 'late' } : { at: next, off: '' };
}
