import { beforeEach, expect, it, vi } from 'vitest';
import { isDrawing, type Drawing } from '@om/shared';
import { cleanKeep } from '../chart/drawingStore.ts';
import { usualLevels } from '../chart/levels.ts';
import { draftOf, readOptions } from './drawOptions.ts';
import { ACTIONS, actionOf, changedKeys, comboFor, comboOf, comboText, keyText, parseKeys, pressedAction, refuseCombo, resetKeys, setKey } from './keys.ts';
import { stepSymbol } from './watchStep.ts';
import { TOOLS } from '../panels/tools.ts';

vi.mock('klinecharts', () => ({ registerFigure() {}, registerOverlay() {}, registerYAxis() {} }));
const press = (code: string, mods = '') => ({ code, ctrlKey: mods.includes('c'), metaKey: false, altKey: mods.includes('a'), shiftKey: mods.includes('s') });
beforeEach(resetKeys);
it('默认的快捷键没有重复的，也都是允许的', () => { const all = ACTIONS.map(a => a.usual).filter(Boolean); expect(new Set(all).size).toBe(all.length); for (const c of all) expect(refuseCombo(c), c).toBe(''); });
it('认得按下的是哪一组，写成人看得懂的', () => {
  expect(pressedAction(press('KeyS', 'a'))).toBe('shot'); expect(pressedAction(press('KeyS', 'c'))).toBe('save'); expect(pressedAction(press('KeyS'))).toBeUndefined(); expect(pressedAction(press('Space', 's'))).toBe('prevSymbol'); expect(pressedAction(press('NumpadDivide'))).toBe('indicators'); expect(comboOf(press('ShiftLeft', 's'))).toBe('');
  expect(comboText('Ctrl+Alt+Shift+KeyH')).toBe('Ctrl + Alt + Shift + H'); expect(comboText('Shift+Slash')).toBe('Shift + /'); expect(comboText('Ctrl+ArrowUp')).toBe('Ctrl + ↑'); expect(comboText('F2')).toBe('F2');
});
it('改快捷键：抢了别人的，别人就空了；改回默认就不再存', () => {
  setKey('shot', 'Alt+KeyR'); expect(actionOf('Alt+KeyR')).toBe('shot'); expect(comboFor('reset')).toBe(''); expect(keyText('reset')).toBeUndefined(); expect(actionOf('Alt+KeyS')).toBeUndefined(); setKey('reset', 'Alt+KeyR'); expect(comboFor('shot')).toBe(''); setKey('shot', 'Alt+KeyS'); expect(changedKeys()).toEqual({});
  setKey('keys', ''); expect(pressedAction(press('Slash', 's'))).toBeUndefined(); resetKeys(); expect(pressedAction(press('Slash', 's'))).toBe('keys');
});
it('不能用的按键说清楚原因，存坏了的不认', () => {
  expect(refuseCombo('KeyB')).toContain('搜品种'); expect(refuseCombo('Shift+KeyB')).toContain('搜品种'); expect(refuseCombo('Digit5')).toContain('周期'); expect(refuseCombo('Ctrl+KeyC')).toContain('复制'); expect(refuseCombo('Ctrl+KeyT')).toContain('浏览器'); expect(refuseCombo('F5')).toContain('浏览器'); expect(refuseCombo('Alt+ArrowUp')).toContain('排序'); expect(refuseCombo('Delete')).toContain('固定'); expect(refuseCombo('Alt+KeyB') + refuseCombo('F2') + refuseCombo('Ctrl+Shift+KeyK')).toBe('');
  expect(parseKeys('坏的')).toEqual({}); expect(parseKeys('[1]')).toEqual({}); expect(parseKeys(JSON.stringify({ shot: 'Alt+KeyB', nope: 'Alt+KeyC', goto: 5, flip: 'KeyQ', log: 'Alt+KeyB', keys: '' }))).toEqual({ shot: 'Alt+KeyB', keys: '' });
});
it('按空格换品种：跳过分组标题，到头了接着从另一头来', () => {
  const l = ['#美股', 'a', 'b', '#币', 'c']; expect(stepSymbol(l, 'b', 1)).toBe('c'); expect(stepSymbol(l, 'c', 1)).toBe('a'); expect(stepSymbol(l, 'a', -1)).toBe('c'); expect(stepSymbol(l, 'x', 1)).toBe('a'); expect(stepSymbol(l, 'x', -1)).toBe('c'); expect(stepSymbol(['#空'], 'x', 1)).toBeUndefined();
});
const P = [{ time: 1, value: 100 }, { time: 2, value: 120 }, { time: 2, value: 90 }], d = (tool: Drawing['tool'], more: Partial<Drawing> = {}, n = 2): Drawing => ({ id: 'a', tool, points: P.slice(0, n), color: null, width: 1, dash: false, ...more });
it('设置窗口里填的档位、仓位和延长：不对的说原因，和平时一样的不存', () => {
  const fib = d('fib'), v = draftOf(fib); expect(readOptions(fib, v)).toEqual({}); const first = v.levels[0]!, edit = (n: object) => readOptions(fib, { ...v, levels: [{ ...first, ...n }, ...v.levels.slice(1)] });
  expect(edit({ at: '' })).toContain('要填'); expect(edit({ at: '0.5' })).toContain('一样'); expect((edit({ on: false }) as Drawing).levels![0]).toMatchObject({ at: 0, on: false }); expect((edit({ at: '9' }) as Drawing).levels!.at(-1)!.at).toBe(9); expect(readOptions(fib, { ...v, levels: v.levels.map(l => ({ ...l, on: false })) })).toContain('至少');
  const fan = d('fibfan'); expect(readOptions(fan, { ...draftOf(fan), levels: [{ key: 1, at: '0', on: true, color: '#ffffff' }] })).toContain('大于 0');
  const long = d('long', {}, 3), w = draftOf(long); expect(readOptions(long, w)).toEqual({}); expect(readOptions(long, { ...w, sized: true })).toEqual({ size: { cash: 10000, risk: 1, unit: 'pct' } }); expect(readOptions(long, { ...w, sized: true, risk: '101' })).toContain('100%'); expect(readOptions(long, { ...w, sized: true, unit: 'sum', cash: '5', risk: '6' })).toContain('本金'); expect(readOptions(long, { ...w, sized: true, cash: '' })).toContain('本金');
  const ray = d('ray'), r = draftOf(ray); expect(r.extend).toBe('right'); expect(readOptions(ray, r)).toEqual({}); expect(readOptions(ray, { ...r, extend: 'both', stats: 'a' })).toEqual({ extend: 'both', stats: 'a' }); const info = d('info', { stats: '' }); expect(readOptions(info, draftOf(info))).toEqual({ stats: '' });
});
it('存的画线：新设置只有对的工具能带，旧画线照样能读', () => {
  const levels = [...usualLevels('fib')], size = { cash: 1, risk: 1, unit: 'pct' as const }; expect(isDrawing(d('fib', { levels }))).toBe(true); expect(isDrawing(d('trend', { levels }))).toBe(false); expect(isDrawing(d('fib', { levels: [] }))).toBe(false); expect(isDrawing(d('fib', { levels: [{ at: NaN, on: true, color: '#ffffff' }] }))).toBe(false); expect(isDrawing(d('fib', { levels: [{ at: 1, on: true, color: 'red' }] }))).toBe(false);
  expect(isDrawing(d('long', { size }, 3))).toBe(true); expect(isDrawing(d('long', { size: { ...size, cash: 0 } }, 3))).toBe(false); expect(isDrawing(d('trend', { extend: 'left', stats: 'pb', text: '压力' }))).toBe(true); expect(isDrawing(d('trend', { text: '' }))).toBe(false); expect(isDrawing(d('trend', { stats: 'xx' }))).toBe(false); expect(isDrawing(d('rect', { text: '不行' }))).toBe(false);
  expect(cleanKeep({ fib: { levels }, long: { size, levels }, no: { size }, trend: { extend: 'up' } })).toEqual({ fib: { levels }, long: { size } }); expect(cleanKeep(null)).toEqual({});
});
it('不画图的快捷键不和画图工具重名，不然按下去会选中工具', () => { for (const a of ACTIONS) if (a.group !== '画线') expect(Object.hasOwn(TOOLS, a.id), a.id).toBe(false); });
