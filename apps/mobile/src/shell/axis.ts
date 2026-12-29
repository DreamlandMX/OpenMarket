import type { Chart } from 'klinecharts';
import { keepRight as desktop } from '../../../web/src/chart/axis.ts';
export * from '../../../web/src/chart/axis.ts';
const seen = new WeakSet<Chart>();
/** 手机屏幕窄，第一次打开时 K 线画细一点，一屏能看到六十根左右 */
export function keepRight(k: Chart) { if (!seen.has(k)) { seen.add(k); k.setBarSpace(5.5); } desktop(k); }
