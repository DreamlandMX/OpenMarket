import { expect, it } from 'vitest';
import { DRAWING_POINTS, hasText, isDrawing, type Drawing, type DrawingTool } from '@om/shared';
import { describe, offScreen, spanOf } from './drawingText.ts';

const T = Date.UTC(2026, 11, 18), DAY = 864e5, NOW = Date.UTC(2026, 11, 23);
const make = (tool: DrawingTool, values: number[], step = DAY, more: Partial<Drawing> = {}): Drawing => ({ id: 'a', tool, points: values.map((value, i) => ({ time: T + i * step, value })), color: null, width: 1, dash: false, ...(hasText(tool) && { text: '支撑' }), ...(tool === 'image' && { image: 'a'.repeat(32) }), ...more });
const say = (d: Drawing) => describe(d, 2, true, NOW);

it('价格和日期', () => {
  expect(say(make('trend', [135.2, 141.8]))).toBe('135.20 → 141.80，12-18');
  expect(say(make('hline', [1234.5]))).toBe('1,234.50'); expect(say(make('hray', [9]))).toBe('9.00，12-18');
  expect(say(make('vline', [9]))).toBe('12-18'); expect(say(make('drange', [9, 10]))).toBe('12-18 → 12-19');
  expect(say(make('long', [100, 112, 94]))).toBe('100.00 → 112.00，止损 94.00');
  expect(say(make('channel', [1, 2, 3]))).toBe('1.00 → 2.00，12-18');
  expect(say(make('note', [1], DAY, { text: ' 第一行\n第二行 ' }))).toBe('第一行 第二行');
  expect(describe(make('hray', [9]), 2, true, Date.UTC(2027, 0, 5))).toBe('9.00，2026-12-18');
});
it('89 种工具都写得出来，隐藏标记能保存，旧数据照样能读', () => {
  const all = Object.keys(DRAWING_POINTS) as DrawingTool[]; expect(all).toHaveLength(89);
  for (const tool of all) {
    const d = make(tool, Array.from({ length: DRAWING_POINTS[tool] }, (_, i) => 100 + i)); expect(say(d), tool).not.toMatch(/NaN|undefined|^$/);
    expect(isDrawing(d), tool).toBe(true); expect(isDrawing({ ...d, hidden: true, locked: true }), tool).toBe(true); expect(isDrawing({ ...d, hidden: false }), tool).toBe(false);
    // 只有图片带编号，编号不对的不收
    expect(isDrawing({ ...d, image: tool === 'image' ? '../x' : 'a'.repeat(32) }), tool).toBe(false);
  }
});
it('要不要跳、跳到哪里', () => {
  expect(spanOf(make('hline', [1]))).toBeNull(); expect(spanOf(make('trend', [1, 2]))).toEqual({ from: T, to: T + DAY, at: T + DAY / 2 });
  expect(spanOf(make('hray', [1]))).toEqual({ from: T, to: Infinity, at: T }); expect(spanOf(make('ray', [1, 2], -DAY))).toEqual({ from: -Infinity, to: T, at: T });
});
it('价格离得太远时说在上面还是下面', () => {
  const d = make('trend', [1, 2]); expect(offScreen(d, [-5, -9], 100)).toBe('上面'); expect(offScreen(d, [120, 130], 100)).toBe('下面'); expect(offScreen(d, [-5, 130], 100)).toBe(''); expect(offScreen(d, [undefined, -1], 100)).toBe('');
  expect(offScreen(make('vline', [1]), [-5], 100)).toBe('');
});
