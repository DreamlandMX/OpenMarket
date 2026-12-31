import { expect, it, vi } from 'vitest';
import type { Script } from '@om/shared';
import type { Grid, Pane } from './panes.ts';
vi.mock('klinecharts', () => ({ registerIndicator() {}, registerYAxis() {}, registerOverlay() {}, registerFigure() {} }));
const { Timeline } = await import('./timeline.ts'), { describe, putSight, scriptMoves, sight } = await import('./sight.ts'), { create } = await import('../chart/indicators.ts');

it('按先后撤销和重做；一个动作里的几样算一步，慢慢做的各算一步', () => {
  let now = 1000; const t = new Timeline(() => now), log: string[] = [], step = (text: string, key?: string) => ({ text, key, back: () => log.push(`-${text}`), again: () => log.push(`+${text}`) });
  expect(t.undo()).toBe(''); t.push(step('甲')); now += 50; t.push(step('乙')); now += 500; t.push(step('丙')); expect(t.pushes).toBe(2); expect(t.state()).toEqual({ undo: '丙', redo: '' });
  expect(t.undo()).toBe('丙'); expect(t.undo()).toBe('甲，乙'); expect(log).toEqual(['-丙', '-乙', '-甲']); log.length = 0;
  expect(t.redo()).toBe('甲，乙'); expect(log).toEqual(['+甲', '+乙']); t.push(step('丁')); expect(t.state()).toEqual({ undo: '丁', redo: '' }); expect(t.redo()).toBe('');
});
it('连着改同一样东西算一步，撤销以后再改就另算', () => {
  let now = 1000; const t = new Timeline(() => now), v: number[] = [], set = (a: number, b: number) => ({ text: '改', key: 'k', back: () => v.push(a), again: () => v.push(b) });
  t.push(set(1, 2)); now += 600; t.push(set(2, 3)); expect(t.pushes).toBe(1); now += 3000; t.push(set(3, 4)); expect(t.pushes).toBe(2); t.undo(); t.push(set(3, 5)); t.undo(); t.undo(); expect(v.at(-1)).toBe(1); expect(t.state().undo).toBe('');
});

const pane = (v: Partial<Pane> = {}): Pane => ({ symbol: 'bitget:BTCUSDT', interval: '1h', type: 'candle_solid', scale: 'normal', flip: false, only: false, lock: 2, items: [], folded: false, compare: [], scripts: {}, ...v }) as Pane;
const grid = (...panes: Pane[]): Grid => ({ layout: 'one', active: 0, panes, sync: { cross: true, symbol: false, interval: false, date: false, time: false, replay: true, items: false }, x: 0.5, y: 0.5 });
const S = (v: Partial<Script> = {}): Script => ({ id: 's', source: '//@version=6\nindicator("我的")', on: true, hidden: false, inputs: {}, ...v });
it('看得出做了什么，也放得回去；没动的不碰', () => {
  const macd = create('MACD', []), a = grid(pane({ items: [macd] })), b = grid(pane({ items: [{ ...macd, hidden: true }], interval: '1d' })), A = sight(a, () => []), B = sight(b, () => []);
  expect(describe(A, A)).toBeNull(); expect(describe(A, sight(grid(pane({ items: [macd], frames: {}, lock: 5, folded: true })), () => []))).toBeNull();
  expect(describe(A, B)!.text).toMatch(/^换周期，隐藏 /); const back = putSight(b, B, A, () => true).panes[0]!; expect(back).toMatchObject({ interval: '1h', lock: null }); expect(back.items[0]!.hidden).toBe(false);
  const tuned = sight(grid(pane({ items: [{ ...macd, params: [1, 2, 3] }] })), () => []); expect(describe(A, tuned)).toMatchObject({ key: `set:${macd.id}` });
});
it('脚本的开关和参数也能退；整个删掉的脚本，套在上面的指标跟着跳过', () => {
  const g = grid(pane()), off = sight(g, () => []), on = sight(g, () => [S()]), hid = sight(g, () => [S({ hidden: true, inputs: { n: 5 } })]);
  expect(describe(off, on)!.text).toBe('添加 我的'); expect(describe(on, hid)!.text).toBe('隐藏 我的，改 我的 的设置'); expect(describe(on, off)!.text).toBe('移除 我的');
  expect(scriptMoves(hid, on)).toEqual({ uses: [{ pane: 0, id: 's', on: true, hidden: false }], tuned: [{ id: 's', inputs: {}, looks: undefined }] }); expect(scriptMoves(on, off).uses).toEqual([{ pane: 0, id: 's', on: false, hidden: false }]);
  const onIt = { ...create('MA', []), from: { pine: 's', line: 'x', main: true, name: 'x' } }, had = sight(grid(pane({ items: [onIt] })), () => [S()]);
  expect(putSight(g, off, had, () => false).panes[0]!.items).toEqual([]); expect(putSight(g, off, had, () => true).panes[0]!.items).toHaveLength(1);
});
