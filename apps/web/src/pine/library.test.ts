import { expect, it } from 'vitest';
import { isScript, type Candle, type Instrument } from '@om/shared';
import { LIBRARY, libraryScore } from './library.ts';
import { infoOf, pack } from './market.ts';
import { runScript } from './run.ts';

const NVDA: Instrument = { id: 'bitget:NVDAUSDT', code: 'NVDA', name: 'NVDA', kind: 'stock-perp', underlying: 'NVDA', priceTick: 0.01, pricePrecision: 2, volumePrecision: 2, session: '24x7' };
const HOUR = 3_600_000, T0 = 1_700_006_400_000;
/** 有涨有跌、长短波动叠在一起的走势，固定不变 */
const BARS: Candle[] = (() => { let p = 100, s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647 - 0.5; return Array.from({ length: 900 }, (_, i) => { const open = p; p += Math.sin(i / 23) * 0.9 + Math.sin(i / 7) * 0.7 + r() * 2.4; return { time: T0 + i * HOUR, open, close: p, high: Math.max(open, p) + Math.abs(r()) * 1.5, low: Math.min(open, p) - Math.abs(r()) * 1.5, volume: 100 + i % 17 }; }); })();
const run = (name: string, bars = BARS, inputs: Record<string, unknown> = {}) => runScript({ source: LIBRARY.find(i => i.name === name)!.source, inputs, bars: pack(bars, '1h'), info: infoOf(NVDA), timeframe: '60' }, async () => { throw new Error('没有行情'); });
/** 按转折点连成的走势，每段 step 根，收盘就在直线上 */
const path = (turns: number[], step = 12): Candle[] => { const out: Candle[] = []; turns.slice(1).forEach((to, k) => { const from = turns[k]!; for (let j = 0; j < step; j++) { const a = from + (to - from) * j / step, b = from + (to - from) * (j + 1) / step; out.push({ time: T0 + out.length * HOUR, open: a, close: b, high: Math.max(a, b) + 0.05, low: Math.min(a, b) - 0.05, volume: 100 }); } }); return out; };
const bar = (open: number, high: number, low: number, close: number) => ({ open, high, low, close });
const words = async (name: string, bars: Candle[], inputs = {}) => (await run(name, bars, inputs)).drawings.main.labels.map(l => l.text);

it('名字不重复，都能存', () => { expect(new Set(LIBRARY.map(i => i.name)).size).toBe(LIBRARY.length); for (const i of LIBRARY) expect(isScript({ id: 'a', source: i.source, on: true, hidden: false, inputs: {} }), i.name).toBe(true); });
it.each(LIBRARY.map(i => [i.name, i.group] as const))('%s 能运行，也画了东西', async (name, group) => {
  const r = await run(name), d = r.drawings.main, n = d.lines.length + d.labels.length + r.layers.filter(l => l.kind === 'marks' ? l.marks.length : l.kind === 'plot' && l.values.some(Number.isFinite)).length;
  expect(r.warnings.filter(w => !w.includes('提醒')), name).toEqual([]); expect(r.main).toBe(true);
  if (group === '策略') expect(r.backtest!.deals.length, name).toBeGreaterThan(1); else expect(n, name).toBeGreaterThan(0);
}, 30_000);
it('认得几种 K 线形态', async () => {
  const lead = path([140, 100], 80), at = (list: ReturnType<typeof bar>[]) => [...lead, ...list.map((b, i) => ({ ...b, time: T0 + (80 + i) * HOUR, volume: 100 }))];
  expect(await words('K 线形态', at([bar(100, 100.1, 99.7, 99.8), bar(99.7, 102, 99.6, 101.9)]))).toContain('看涨吞没');
  expect(await words('K 线形态', at([bar(100, 100.12, 98.5, 100.1)]))).toContain('锤子线');
  expect((await words('K 线形态', at([bar(100, 100.1, 96.9, 97), bar(96.5, 96.7, 96.2, 96.6), bar(97, 100, 96.9, 99.8)]))).join()).toContain('启明星');
});
it('认得几种图表形态', async () => {
  const see = async (turns: number[]) => (await words('图表形态', path([turns[0]! + (turns[1]! > turns[0]! ? 15 : -15), ...turns]))).join();
  expect(await see([80, 100, 90, 100.3, 78, 84])).toContain('双顶'); expect(await see([120, 100, 110, 99.8, 122, 116])).toContain('双底');
  expect(await see([80, 100, 92, 108, 92.3, 100.2, 80, 86])).toContain('头肩顶'); expect(await see([80, 100, 90, 100.2, 90.2, 100.1, 78, 84])).toContain('三重顶');
  expect(await see([90, 110, 92, 106, 96, 112, 108])).toContain('对称三角形');
});
it('趋势线、回撤和回归通道的位置是对的', async () => {
  const turns = path([100, 120, 108, 128, 116, 134], 16), lines = (await run('自动趋势线', turns)).drawings.main.lines; expect(lines.some(l => l.y2 > l.y1 && Math.abs(l.y1 - 107.95) < 0.2 && Math.abs(l.y2 - 115.95) < 0.2)).toBe(true);
  const fib = (await words('自动斐波那契回撤', path([100, 150, 90, 140], 20))).join(); expect(fib).toContain('0.5（120'); 
  const channel = (await run('线性回归通道', path([100, 200], 150))).drawings.main.lines; expect(channel).toHaveLength(3); expect(channel[0]!.y2).toBeCloseTo(200, 3); expect(channel[1]!.y2).toBeCloseTo(200, 3);
});
it('按名字和别名都能搜到', () => { const find = (q: string) => LIBRARY.filter(i => libraryScore(i, q) > 0).map(i => i.name); expect(find('头肩')).toEqual(['图表形态']); expect(find('zigzag')).toEqual(['之字转向']); expect(find('supertrend')).toEqual(['超级趋势策略']); expect(find('没有这个')).toEqual([]); });
