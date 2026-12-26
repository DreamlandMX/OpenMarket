import { expect, it, vi } from 'vitest';
import { DRAWING_POINTS, LEVEL_TOOLS, type DrawingTool } from '@om/shared';
import { usualLevels } from './levels.ts';
import { amount, sizeOf } from './sizing.ts';
import { reach, regression } from './lines.ts';
import { harmonic, isCypher, retrace, steps } from './patterns.ts';
import { bend, bendTwice } from './shapes.ts';
import { profile } from '@om/shared';
import { breakEven, span, vwap } from './analysis.ts';
import { equal } from './gann.ts';
import { cells, wrap } from './notes.ts';
import { barAt, inkOn } from './overlays.ts';
import './marks.ts';
import './pictures.ts';
import { GROUPS, TOOLS } from '../panels/tools.ts';

const made = vi.hoisted(() => new Map<string, any>());
vi.mock('klinecharts', () => ({ registerFigure() {}, registerOverlay: (o: any) => { made.set(o.name, o); }, registerYAxis() {} }));

const data = Array.from({ length: 50 }, (_, i) => ({ timestamp: i * 10, open: 100, high: 110, low: 90, close: 100 + i + (i % 2) * 4, volume: 1 }));
const chart = { getDataList: () => data, getBarSpace: () => ({ bar: 8 }), getVisibleRange: () => ({ from: 0, to: 50 }), convertToPixel: (ps: any[]) => ps.map(p => ({ x: (p.dataIndex ?? (p.timestamp ?? 0) / 10) * 8, y: 400 - p.value })) };
const extendData = { color: '#e6b04c', custom: false, width: 2, dash: false, precision: 2, up: '#35b58a', down: '#e5605c', ink: '#ffffff', raise: '#222222', text: '字' };
const draw = (tool: string, n: number, spread = 1) => {
  const points = Array.from({ length: n }, (_, i) => ({ timestamp: 50 + i * 60 * spread, value: 100 + (i % 2 ? 40 : i * 3) * spread }));
  return made.get(`om_${tool}`).createPointFigures({ chart, overlay: { points, extendData }, coordinates: points.map(p => ({ x: p.timestamp / 10 * 8, y: 400 - p.value })), bounding: { width: 900, height: 500 } }).flat() as any[];
};
const tools = Object.keys(DRAWING_POINTS) as DrawingTool[];

it('每种工具都有画法、名字，在画图栏里出现一次', () => {
  const listed = GROUPS.flatMap(g => g.sections.flatMap(([, t]) => t));
  expect([...listed].sort()).toEqual([...tools].sort());
  for (const t of tools) { expect(made.has(`om_${t}`), t).toBe(true); expect(TOOLS[t].hint, t).toBeTruthy(); }
});
it.each(tools)('%s：放每个点时都不出错，画完能点中', tool => {
  const free = tool === 'brush' || tool === 'marker';
  for (const spread of [1, 0]) for (let n = 0; n <= DRAWING_POINTS[tool]; n++) {
    const text = JSON.stringify(draw(tool, n, spread), (_, v) => typeof v === 'number' && !Number.isFinite(v) ? 'BAD' : v);
    expect(text, `${n} 个点`).not.toMatch(/BAD|NaN|undefined|Infinity/);
  }
  expect(draw(tool, free ? 5 : DRAWING_POINTS[tool]).some(f => !f.ignoreEvent)).toBe(true);
});
it('回归：直线的误差是 0，少于 3 根算不了', () => {
  const flat = Array.from({ length: 10 }, (_, i) => ({ timestamp: i, close: 5 + i * 2 }));
  const r = regression(flat, 8, 2)!;
  expect([r.from, r.to]).toEqual([2, 8]); expect(r.start).toBeCloseTo(9); expect(r.end).toBeCloseTo(21); expect(r.width).toBeCloseTo(0);
  expect(regression(flat, 2, 3)).toBeNull(); expect(regression([], 1, 2)).toBeNull();
  expect([-5, 0, 3.5, 99].map(t => barAt(flat, t))).toEqual([0, 0, 3, 9]);
});
it('形态：按比例识别，方向反了不算', () => {
  expect(harmonic(100, 200, 138.2, 121.4)).toBe('加特利形态'); expect(harmonic(200, 100, 161.8, 178.6)).toBe('加特利形态');
  expect(harmonic(100, 200, 121.4, 60)).toBe('蝴蝶形态'); expect(harmonic(100, 200, 155, 111.4)).toBe('蝙蝠形态'); expect(harmonic(100, 200, 150, 38.2)).toBe('螃蟹形态');
  expect(harmonic(100, 200, 261.8, 278.6)).toBe('不符合标准形态'); expect(harmonic(100, 100, 100, 100)).toBe('不符合标准形态');
  expect(isCypher(100, 200, 150, 230, 128)).toBe(true); expect(isCypher(100, 200, 150, 190, 128)).toBe(false);
  expect(retrace(100, 200, 150)).toBe(0.5);
});
it('曲线经过点过的位置，周期只算看得见的', () => {
  const at = (x: number, y: number) => ({ x, y }), [a, p, q, b] = [at(0, 0), at(30, 60), at(60, -40), at(90, 0)] as const;
  expect(bend(a, p, b)[15]).toEqual(p);
  const cs = bendTwice(a, q, p, b); expect(cs[12]!.x).toBeCloseTo(30); expect(cs[12]!.y).toBeCloseTo(60); expect(cs[24]!.y).toBeCloseTo(-40);
  expect(steps(10, 40, 100)).toEqual([10, 50, 90]); expect(steps(-1e6, 40, 100).length).toBeLessThan(5); expect(steps(10, 0, 100)).toEqual([10]);
  expect([inkOn('#e6b04c'), inkOn('#6b4a10')]).toEqual(['#16181a', '#ffffff']);
});

it('没加载到或还没走到的 K 线不拿来算', () => {
  expect(span(data, -1, 100)).toMatch('没加载'); expect(span(data, 500, 600)).toMatch('还没有'); expect(span([], 1, 2)).toMatch('还没有');
  expect(span(data, 100, 20)).toEqual({ from: 2, to: 10 }); expect(span(data, 495, 495)).toEqual({ from: 49, to: 49 }); expect(span(data, 480, 9999)).toEqual({ from: 48, to: 49 });
  expect(regression(data, -1, 100)).toBeNull();
  for (const [tool, n] of [['avwap', 1], ['frvp', 2], ['avp', 1], ['barspat', 3]] as const) for (const t of [-500, 9000]) {
    const points = Array.from({ length: n }, (_, i) => ({ timestamp: t + i, value: 100 }));
    const text = JSON.stringify(made.get(`om_${tool}`).createPointFigures({ chart, overlay: { points, extendData }, coordinates: points.map((_, i) => ({ x: 50 + i, y: 90 })), bounding: { width: 900, height: 500 } }).flat());
    expect(text, tool).toMatch(/没加载|还没有/);
  }
});
it('成交量：加权均价和分布', () => {
  const bar = (low: number, high: number, close: number, volume: number, open = low) => ({ timestamp: 0, open, high, low, close, volume });
  expect(vwap([bar(9, 9, 9, 5), bar(10, 10, 10, 1), bar(20, 20, 20, 3)], 1)).toEqual([10, 17.5]);
  expect(vwap([bar(10, 10, 10, 0)], 0)).toEqual([10]);
  const p = profile([bar(0, 10, 10, 100), bar(8, 10, 8, 50, 10)], 0, 1, 10);
  expect(p.up.reduce((a, b) => a + b)).toBeCloseTo(100); expect(p.down.reduce((a, b) => a + b)).toBeCloseTo(50); expect(p.peak).toBe(8); expect(p.price).toBe(8.5);
  expect(profile([bar(5, 5, 5, 7)], 0, 0)).toMatchObject({ up: [7], peak: 0, price: 5 });
});
it('期权平衡价、等边方框、折行和表格', () => {
  expect([breakEven(100, 5, true), breakEven(100, 5, false)]).toEqual([105, 95]);
  expect(equal({ x: 0, y: 0 }, { x: -30, y: 10 })).toEqual({ x: -30, y: 30 });
  expect(wrap('一二三四五', 30)).toEqual(['一二', '三四', '五']); expect(wrap('ab cd ef', 40)).toEqual(['ab cd', 'ef']); expect(wrap('a\n\nb')).toEqual(['a', '', 'b']);
  expect(wrap('x'.repeat(50), 70).join('')).toBe('x'.repeat(50));
  expect(cells('a,b，c\nd')).toEqual([['a', 'b', 'c'], ['d']]);
});
const drawWith = (tool: string, look: object, points: { timestamp: number; value: number }[]) => made.get(`om_${tool}`).createPointFigures({ chart, overlay: { points, extendData: { ...extendData, text: undefined, ...look } }, coordinates: points.map(p => ({ x: p.timestamp / 10 * 8, y: 400 - p.value })), bounding: { width: 900, height: 500 } }).flat() as any[];
const words = (all: any[]) => all.filter(f => f.type === 'text').map(f => f.attrs.text), two = [{ timestamp: 100, value: 100 }, { timestamp: 200, value: 150 }];
it.each(LEVEL_TOOLS)('%s：改了档位只画选中的，用自己的颜色', tool => {
  const n = DRAWING_POINTS[tool], points = [...two, { timestamp: 260, value: 120 }].slice(0, n), usual = usualLevels(tool).filter(l => l.on).length, count = (look: object) => words(drawWith(tool, look, points)).filter(t => /^[\d.]+(（|$)/.test(t)).length;
  expect(count({})).toBeGreaterThan(0); expect(usual).toBeGreaterThanOrEqual(count({}));
  const all = drawWith(tool, { levels: [{ at: 0.7, on: true, color: '#123456' }, { at: 0.9, on: false, color: '#654321' }] }, points), text = JSON.stringify(all); expect(words(all).some(t => t.startsWith('0.7'))).toBe(true); expect(words(all).some(t => t.startsWith('0.9'))).toBe(false); expect(text).toContain('#123456'); expect(text).not.toContain('#654321');
  expect(JSON.stringify(drawWith(tool, { custom: true, levels: [{ at: 0.7, on: true, color: '#123456' }] }, points))).not.toContain('#123456');
});
it('线往哪边延长，按图上的左右；两点反着画也一样', () => {
  const a = { x: 100, y: 200 }, b = { x: 200, y: 200 }, xs = (tool: 'trend' | 'ray' | 'extended', p: typeof a, q: typeof a, way?: 'none' | 'left' | 'right' | 'both') => reach(tool, p, q, way, 900, 500).map(c => c.x).sort((m, n) => m - n);
  expect(xs('trend', a, b)).toEqual([100, 200]); for (const [p, q] of [[a, b], [b, a]] as const) { const l = xs('trend', p, q, 'left'), r = xs('trend', p, q, 'right'), w = xs('trend', p, q, 'both'); expect(l[0]).toBeLessThanOrEqual(0); expect(l[1]).toBe(200); expect(r[0]).toBe(100); expect(r[1]).toBeGreaterThanOrEqual(900); expect([w[0], w[1]]).toEqual([l[0], r[1]]); }
  expect(xs('ray', a, b)[0]).toBe(100); expect(xs('ray', b, a)[1]).toBe(200); expect(xs('extended', a, b, 'none')).toEqual([100, 200]);
});
it('线旁边写字和数值，仓位写上买多少、赚亏多少', () => {
  expect(words(drawWith('trend', {}, two))).toEqual([]); const all = words(drawWith('trend', { text: '支撑', stats: 'pba' }, two)).join(' '); expect(all).toContain('支撑'); expect(all).toMatch(/\+50\.00.*50\.00%.*10 根.*\+32\.0°/); expect(words(drawWith('info', { stats: '' }, two))).toEqual([]); expect(words(drawWith('info', {}, two)).join()).toContain('10 根');
  const p = [{ timestamp: 100, value: 100 }, { timestamp: 200, value: 120 }, { timestamp: 200, value: 90 }], size = { cash: 10000, risk: 1, unit: 'pct' }; expect(words(drawWith('long', { size }, p)).join(' ')).toMatch(/赚 200.*买 10.*亏 100/); expect(words(drawWith('long', {}, p)).join(' ')).not.toMatch(/买 |赚 /);
  expect(sizeOf(100, 80, 110, { cash: 5000, risk: 50, unit: 'sum' })).toEqual({ count: 5, cost: 500, loss: 50, gain: 100, times: 0.1 }); expect(sizeOf(100, 120, 100, { cash: 1, risk: 1, unit: 'pct' })).toBeNull(); expect([amount(12345.678), amount(0.0123456), amount(3.5)]).toEqual(['12,345.68', '0.01235', '3.5']);
});
