import { compute, indicatorOf } from './indicators.ts';
import type { Candle } from './types.ts';

/** 评级。-2 强烈偏空，2 强烈偏多 */
export type Grade = -2 | -1 | 0 | 1 | 2;
export const GRADE_LABEL: Record<Grade, string> = { [-2]: '强烈偏空', [-1]: '偏空', 0: '中性', 1: '偏多', 2: '强烈偏多' };
export interface Rating { grade: Grade; /** 平均分，-1 到 1 */ score: number; up: number; flat: number; down: number }
export const gradeOf = (v: number): Grade => v > 0.5 ? 2 : v > 0.1 ? 1 : v < -0.5 ? -2 : v < -0.1 ? -1 : 0;
const rate = (votes: number[], score = votes.reduce((a, b) => a + b, 0) / votes.length): Rating => ({ grade: gradeOf(score), score, up: votes.filter(v => v > 0).length, flat: votes.filter(v => !v).length, down: votes.filter(v => v < 0).length });

/** 十几条均线和十一个震荡指标各投一票，再取两组的平均。历史不够长的均线不投票 */
export function rateBars(bars: readonly Candle[]): { all: Rating; averages: Rating; swings: Rating } | null {
  if (bars.length < 60) return null;
  const list = bars.map(({ time, ...b }) => ({ ...b, timestamp: time })), c = list.at(-1)!.close;
  const get = (code: string, params: number[], key: string) => { const v = compute(indicatorOf(code)!, list, params); return (n = 0) => v.at(-1 - n)?.[key] ?? NaN; };
  const side = (up: boolean, down: boolean) => up ? 1 : down ? -1 : 0;
  const lines = [...[10, 20, 30, 50, 100, 200].flatMap(n => [get('MA', [n], 'v')(), list.length >= n ? get('EMA', [n], 'v')() : NaN]), get('VWMA', [20], 'v')(), get('HMA', [9], 'v')()].filter(Number.isFinite).map(v => side(c > v, c < v));
  const cloud = ['conv', 'base', 'a', 'b'].map(k => get('ICHIMOKU', [9, 26, 52, 26], k)()) as [number, number, number, number], [conv, base, a, b] = cloud;
  if (cloud.every(Number.isFinite)) lines.push(side(c > Math.max(a, b) && conv > base, c < Math.min(a, b) && conv < base));
  const rsi = get('RSI', [14], 'v'), k = get('STOCH', [14, 3, 3], 'k')(), d = get('STOCH', [14, 3, 3], 'd')(), cci = get('CCI', [20], 'v'), plus = get('DMI', [14, 14], 'plus')(), minus = get('DMI', [14, 14], 'minus')(), adx = get('DMI', [14, 14], 'adx');
  const ao = get('AO', [5, 34], 'v'), mom = get('MTM', [10, 6], 'v'), dif = get('MACD', [12, 26, 9], 'dif')(), dea = get('MACD', [12, 26, 9], 'dea')(), sk = get('STOCHRSI', [14, 14, 3, 3], 'k')(), sd = get('STOCHRSI', [14, 14, 3, 3], 'd')();
  const wr = get('WR', [14], 'v'), bull = get('ERAY', [13], 'bull'), bear = get('ERAY', [13], 'bear'), uo = get('UO', [7, 14, 28], 'v')(), trend = get('EMA', [50], 'v')();
  const swings = [
    side(rsi() < 30 && rsi() > rsi(1), rsi() > 70 && rsi() < rsi(1)), side(k < 20 && d < 20 && k > d, k > 80 && d > 80 && k < d), side(cci() < -100 && cci() > cci(1), cci() > 100 && cci() < cci(1)),
    side(plus > minus && adx() > 20 && adx() > adx(1), plus < minus && adx() > 20 && adx() > adx(1)),
    side(ao() > 0 && (ao(1) <= 0 || (ao() > ao(1) && ao(2) > ao(1))), ao() < 0 && (ao(1) >= 0 || (ao() < ao(1) && ao(2) < ao(1)))),
    side(mom() > mom(1), mom() < mom(1)), side(dif > dea, dif < dea), side(c < trend && sk < 20 && sd < 20 && sk > sd, c > trend && sk > 80 && sd > 80 && sk < sd),
    side(wr() < -80 && wr() > wr(1), wr() > -20 && wr() < wr(1)), side(c > trend && bear() < 0 && bear() > bear(1), c < trend && bull() > 0 && bull() < bull(1)), side(uo > 70, uo < 30)];
  const one = rate(lines), two = rate(swings);
  return { averages: one, swings: two, all: rate([...lines, ...swings], (one.score + two.score) / 2) };
}
