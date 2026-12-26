import { expect, it, vi } from 'vitest';
import type { Chart } from 'klinecharts';
vi.mock('klinecharts', () => ({ registerIndicator() {}, registerYAxis() {}, registerOverlay() {}, registerFigure() {} }));
const { dockTables, pinAxis, applyStack, framesOf, inFrame, shiftPane, sorted, toggleFrame } = await import('./stack.ts');

it('只在选中的周期显示；全选等于没设，最后一个去不掉', () => {
  expect(framesOf('wd')).toBe('dw'); expect(framesOf('mhdwM')).toBeUndefined(); expect(framesOf('x')).toBeUndefined(); expect(framesOf(3)).toBeUndefined();
  expect(toggleFrame(undefined, 'm')).toBe('hdwM'); expect(toggleFrame('hdwM', 'm')).toBeUndefined(); expect(toggleFrame('d', 'd')).toBe('d');
  expect(inFrame(undefined, '1m')).toBe(true); expect(inFrame('dw', '15m')).toBe(false); expect(inFrame('dw', '1d')).toBe(true); expect(inFrame('M', '1m')).toBe(false); expect(inFrame('m', '1M')).toBe(false);
});
it('格子上移下移，到头不变；新加的排在最后', () => {
  expect(shiftPane(['a', 'b', 'c'], 'c', -1)).toEqual(['a', 'c', 'b']); expect(shiftPane(['a', 'b'], 'a', -1)).toEqual(['a', 'b']); expect(shiftPane(['a', 'b'], 'x', 1)).toEqual(['a', 'b']);
  expect(sorted(['new', 'a', 'b'], ['b', 'a'])).toEqual(['b', 'a', 'new']);
});
it('按设置排好，已经对的不再动', () => {
  const panes: Record<string, any> = { a: { order: 0, state: 'normal' }, b: { order: 0, state: 'normal' } }; let calls = 0;
  const k = { getIndicators: () => [{ paneId: 'candle_pane' }, { paneId: 'a' }, { paneId: 'b' }], getSize: (id?: string) => id ? { top: id === 'a' ? 10 : 20 } : { height: 600 }, getPaneOptions: (id: string) => panes[id], setPaneOptions: ({ id, ...v }: any) => { calls++; Object.assign(panes[id], v); } } as unknown as Chart;
  expect(applyStack(k, { order: ['b', 'a'], shut: ['a'] }, null)).toBe(true); expect([panes.b.order, panes.a.order, panes.a.state]).toEqual([1, 2, 'minimize']);
  calls = 0; expect(applyStack(k, { order: ['b', 'a'], shut: ['a'] }, null)).toBe(false); expect(calls).toBe(0);
  // 新加的格子次序是 0，排到最后
  panes.a = { order: 0, state: 'normal' }; panes.b = { order: 1, state: 'normal' }; applyStack(k, { order: [], shut: [] }, null); expect([panes.b.order, panes.a.order]).toEqual([1, 2]);
  applyStack(k, { order: ['b', 'a'], shut: ['a'] }, 'a'); expect(panes.a.state).toBe('maximize');
});
it('格子能排到 K 线上面：上面的次序是负数，旧数据里 K 线在最上面', async () => {
  const { arranged, lineup, stacked } = await import('./stack.ts'), M = 'candle_pane';
  expect(arranged([M, 'a', 'b'], ['b', 'a'])).toEqual([M, 'b', 'a']); expect(arranged([M, 'a', 'b', 'new'], ['b', M, 'a'])).toEqual(['b', M, 'a', 'new']);
  const panes: Record<string, any> = { a: { order: 0, state: 'normal' }, b: { order: 0, state: 'normal' } }, tops: Record<string, number> = { [M]: 0, a: 10, b: 20 }; let calls = 0;
  const k = { getIndicators: () => [{ paneId: M }, { paneId: 'a' }, { paneId: 'b' }], getSize: (id?: string) => id ? { top: tops[id], height: 100 } : { height: 600 }, getPaneOptions: (id: string) => panes[id] ?? null, setPaneOptions: ({ id, ...v }: any) => { calls++; Object.assign(panes[id], v); } } as unknown as Chart;
  applyStack(k, { order: ['b', M, 'a'], shut: [] }, null); expect([panes.b.order, panes.a.order]).toEqual([-1, 1]); expect(lineup(k)).toEqual(['b', M, 'a']); expect(stacked(k)).toEqual(['b', 'a']);
  calls = 0; expect(applyStack(k, { order: ['b', M, 'a'], shut: [] }, null)).toBe(false); expect(calls).toBe(0);
});
it('并进别的指标那一格：已经并进来的一起走，那一格没了就回自己的', async () => {
  const { homesOf } = await import('./stack.ts'), { joining, parting, intoItems, paneItems } = await import('./IndicatorMenu.tsx'), M = 'candle_pane', all = ['a', M, 'b', 'c'], none = { order: [], shut: ['b'] };
  const at = (pane: string, stack: object, onStack = (_: any) => {}) => ({ pane, all, name: (x: string) => x.toUpperCase(), stack: { ...none, ...stack }, onStack });
  const one = joining(at('a', {}), 'b'); expect(one).toMatchObject({ into: { a: 'b' }, shut: [] }); const two = joining({ ...at('b', {}), stack: one }, 'c'); expect(two.into).toEqual({ a: 'c', b: 'c' });
  const main = joining({ ...at('c', {}), stack: two }); expect(main.into).toBeUndefined(); expect([...main.merged!].sort()).toEqual(['a', 'b', 'c']); expect(joining({ ...at('b', {}), stack: main }, 'x')).toMatchObject({ merged: expect.not.arrayContaining(['b']), into: { b: 'x' } });
  expect(parting({ ...at('a', {}), stack: two }).into).toEqual({ b: 'c' }); expect(parting({ ...at('a', {}), stack: two }).order).toEqual([M, 'b', 'c', 'a']); expect(parting({ ...at('a', {}), stack: two }, true).order).toEqual([M, 'b', 'a', 'c']);
  expect([...homesOf(two, () => true)].sort()).toEqual([['a', 'c'], ['b', 'c']]); expect([...homesOf(two, id => id !== 'c')]).toEqual([]); expect([...homesOf({ merged: ['c'], into: { a: 'c', b: 'a' } }, () => true)]).toEqual([['c', M]]);
  expect(paneItems(at('a', {})).at(-1)!.label).toBe('并进 K 线图'); expect(intoItems(at('a', {})).map(i => i.label)).toEqual(['并进 B 那一格', '并进 C 那一格']);
  const inB = at('a', { into: { a: 'b' } }); expect(paneItems(inB).map(i => i.label)).toEqual(['移到上面新的一格', '移到下面新的一格']); expect(intoItems(inB).map(i => i.label)).toEqual(['并进 K 线图', '并进 C 那一格']);
});
it('同一格里换上下层次：别的格子不动，没排过的在最上面', async () => {
  const { applyLayers, layersWith, relayer } = await import('./stack.ts'), at: Record<string, number> = {}, rows = [{ id: 'a', paneId: 'm' }, { id: 'pine_s_main', paneId: 'm' }, { id: 'pine_s', paneId: 'p' }, { id: 'b', paneId: 'm' }]; let calls = 0;
  const k = { getIndicators: () => rows.map(r => ({ ...r, zLevel: at[r.id] ?? 0 })), overrideIndicator: ({ id, zLevel }: any) => { calls++; at[id] = zLevel; } } as unknown as Chart, none = { order: [], shut: [] };
  const near = layersWith(k, 'pine_s'); expect(near).toEqual(['ind_a', 'pine_s', 'ind_b']); const how = (to: 'top' | 'up' | 'down' | 'bottom', key = 'ind_a') => relayer({ ...none, layers: ['x', 'ind_b'] }, near, key, to).layers;
  expect(how('top')).toEqual(['x', 'pine_s', 'ind_b', 'ind_a']); expect(how('up')).toEqual(['x', 'pine_s', 'ind_a', 'ind_b']); expect(how('down', 'ind_b')).toEqual(['x', 'ind_a', 'ind_b', 'pine_s']); expect(how('bottom', 'ind_b')).toEqual(['x', 'ind_b', 'ind_a', 'pine_s']); expect(how('down')).toEqual(['x', 'ind_a', 'pine_s', 'ind_b']);
  applyLayers(k); expect(calls).toBe(0); applyLayers(k, ['pine_s', 'ind_a']); expect(at).toEqual({ a: 1, b: 2 }); calls = 0; applyLayers(k, ['pine_s', 'ind_a']); expect(calls).toBe(0);
});
it('固定坐标轴和把表格移到下面，取消后不留痕迹', () => {
  const s = { order: [], shut: [] }, a = pinAxis(s, 'ind_a', 'left'); expect(a.axes).toEqual({ ind_a: 'left' }); expect(pinAxis(a, 'ind_a', 'right').axes).toEqual({ ind_a: 'right' }); expect(pinAxis(a, 'ind_a', undefined)).toEqual(s);
  const t = dockTables(dockTables(s, 'pine_x', true), 'pine_x', true); expect(t.tables).toEqual(['pine_x']); expect(dockTables(t, 'pine_x', false)).toEqual(s);
});
it('成交量默认在 K 线图里；自己移出来、并进别处的不动；同样的设置给同一个', async () => {
  const { tucked, homesOf } = await import('./stack.ts'), { parting, joining } = await import('./IndicatorMenu.tsx'), { create } = await import('./indicators.ts');
  const vol = create('VOL', []), items = [vol, create('RSI', [vol])], id = `ind_${vol.id}`, at = (stack: any) => ({ pane: id, all: [id], name: (x: string) => x, stack, onStack() {} });
  const now = tucked(undefined, items); expect([...homesOf(now, () => true)]).toEqual([[id, 'candle_pane']]); expect(tucked(undefined, items)).toBe(now);
  const out = parting(at(now)); expect(out.apart).toEqual([id]); expect(out.order).toEqual(['candle_pane', id]); expect(parting(at(now), true).order).toEqual([id, 'candle_pane']); expect(homesOf(tucked(out, items), () => true).size).toBe(0); expect(joining(at(out))).toMatchObject({ merged: [id] }); expect(joining(at(out)).apart).toBeUndefined();
  expect(tucked({ order: [], shut: [], into: { [id]: 'x' } }, items).merged).toBeUndefined();
});
