import { expect, it } from 'vitest';
import { edgesAt, placer } from './drawline.ts';
import { isAlertInput, type AlertInput, type AlertRule } from './alerts.ts';

const M = 60_000, bars = [0, 1, 2, 3, 10, 11].map(i => ({ time: i * M })), place = placer(bars, M), p = (t: number, value: number) => ({ time: t * M, value });
it('按根数算位置，休市的空档不占地方，两头照着延长', () => { expect([-2, 0, 3, 5, 10, 11, 13].map(t => place(t * M))).toEqual([-2, 0, 3, 3, 4, 5, 7]); });
it('趋势线往右延长，起点以前没有；两头延长的都有', () => {
  const points = [p(1, 100), p(3, 120)]; expect(edgesAt({ tool: 'trend', points }, 5, place)).toEqual({ top: 140, low: 140 }); expect(edgesAt({ tool: 'trend', points }, 0, place)).toBeUndefined(); expect(edgesAt({ tool: 'extended', points }, 0, place)!.top).toBe(90);
  expect(edgesAt({ tool: 'trend', points: [p(1, 100), p(3, 400)], log: true }, 5, place)!.top).toBeCloseTo(1600); expect(edgesAt({ tool: 'trend', points: [p(1, 1), p(1, 2)] }, 5, place)).toBeUndefined();
});
it('通道和矩形有上下两边，水平线哪儿都一样高', () => {
  expect(edgesAt({ tool: 'channel', points: [p(1, 100), p(3, 120), p(1, 90)] }, 5, place)).toEqual({ top: 140, low: 130 }); expect(edgesAt({ tool: 'rect', points: [p(1, 90), p(2, 120)] }, 5, place)).toEqual({ top: 120, low: 90 });
  expect(edgesAt({ tool: 'flat', points: [p(1, 100), p(3, 120), p(1, 90)] }, 5, place)).toEqual({ top: 140, low: 90 }); expect(edgesAt({ tool: 'hline', points: [p(3, 5)] }, 0, place)!.top).toBe(5); expect(edgesAt({ tool: 'hray', points: [p(3, 5)] }, 0, place)).toBeUndefined();
});
it('画线和整张表的提醒：不合适的不收', () => {
  const rule: AlertRule = { kind: 'drawing', drawing: 'd', name: '趋势线', tool: 'trend', points: [p(1, 1), p(2, 2)], cross: 'any' }, a = (o: Partial<AlertInput>): AlertInput => ({ id: 'a', symbol: 'hl:BTC', interval: '1h', rule, when: 'once', note: '', sound: true, on: true, ...o });
  expect(isAlertInput(a({}))).toBe(true); expect(isAlertInput(a({ rule: { ...rule, cross: 'enter' } }))).toBe(false); expect(isAlertInput(a({ rule: { ...rule, points: [p(1, 1)] } }))).toBe(false); expect(isAlertInput(a({ rule: { ...rule, tool: 'brush' } }))).toBe(false);
  const rsi: AlertRule = { kind: 'indicator', code: 'RSI', params: [14], line: 'v', cross: 'below', value: 30 }; expect(isAlertInput(a({ list: 'main', rule: rsi }))).toBe(true); expect(isAlertInput(a({ list: 'main' }))).toBe(false); expect(isAlertInput(a({ list: 'main', rule: { kind: 'price', cross: 'up', value: 5 } }))).toBe(false); expect(isAlertInput(a({ list: 'main', rule: { kind: 'price', cross: 'riseP', value: 5, bars: 3 } }))).toBe(true);
});
it('线往左延长时，起点以前也有；提醒里只有能延长的线能带', () => {
  const points = [p(1, 100), p(3, 120)]; expect(edgesAt({ tool: 'trend', points, extend: 'left' }, 0, place)!.top).toBe(90); expect(edgesAt({ tool: 'trend', points, extend: 'right' }, 0, place)).toBeUndefined(); expect(edgesAt({ tool: 'extended', points, extend: 'none' }, 0, place)).toBeUndefined();
  const a = (rule: object) => ({ id: 'a', symbol: 'hl:BTC', interval: '1h', rule: { kind: 'drawing', drawing: 'd', name: '线', tool: 'trend', points, cross: 'any', ...rule }, when: 'once', note: '', sound: true, on: true }) as AlertInput; expect(isAlertInput(a({ extend: 'both' }))).toBe(true); expect(isAlertInput(a({ extend: '左' }))).toBe(false); expect(isAlertInput(a({ tool: 'arrow', extend: 'both' }))).toBe(false);
});
