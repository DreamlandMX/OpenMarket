import { expect, test, vi } from 'vitest';
import type { Script } from '@om/shared';
vi.mock('klinecharts', () => ({ registerOverlay() {}, registerFigure() {}, registerYAxis() {}, registerIndicator() {} }));
const { arrange, parseGrid } = await import('./panes.ts'), { aboutLayout, freshLayout, layoutBody, recentLayouts, sameLayout, takeLayout } = await import('./layouts.ts');
const DEFAULT = { symbol: 'bitget:NVDAUSDT', interval: '15m', type: 'candle_solid', scale: 'normal', flip: false, only: false, lock: null } as const;

const script = (id: string, name: string): Script => ({ id, source: `//@version=6\nindicator("${name}")\nplot(close)`, on: false, hidden: false, inputs: {} });
const grid = arrange(parseGrid(null, DEFAULT, { items: [], favorites: [], folded: false }), 'cols');
test('存下来再打开，品种、排法和脚本都一样', () => {
  const g = { ...grid, x: 0.3, sync: { ...grid.sync, time: true }, panes: grid.panes.map((p, i) => ({ ...p, symbol: i ? 'hl:BTC' : 'hl:ETH', lock: 2 })) }, scripts = [script('a', '甲')], body = layoutBody(g, (n): Record<string, boolean> => n ? { a: true } : {}, scripts), got = takeLayout(body, scripts, DEFAULT)!;
  expect(got.gone).toEqual([]); expect(got.grid.layout).toBe('cols'); expect(got.grid.x).toBe(0.3); expect(got.grid.sync.time).toBe(true);
  expect(got.grid.panes.map(p => [p.symbol, p.scripts, p.lock])).toEqual([['hl:ETH', {}, null], ['hl:BTC', { a: true }, null]]);
  expect(sameLayout(body, { ...body, active: 1 }, DEFAULT)).toBe(true); expect(sameLayout(body, { ...body, x: 0.4 }, DEFAULT)).toBe(false);
  expect(sameLayout(body, layoutBody(g, () => ({}), scripts), DEFAULT)).toBe(false);
  expect(aboutLayout(body, id => id.slice(3))).toBe('ETH，15m，2 张图');
});
test('收起来的格子不存', () => { const g = arrange(grid, 'one'); expect(g.panes).toHaveLength(2); expect(layoutBody(g, () => ({}), []).panes).toHaveLength(1); });
test('删掉的脚本和套在它上面的指标跳过，说得出名字', () => {
  const items = [{ id: 'x', code: 'MA', params: [5], hidden: false, from: { pine: 'a', line: 'p', name: '线', main: true } }, { id: 'y', code: 'EMA', params: [9], hidden: false }] as never, g = { ...grid, panes: grid.panes.map(p => ({ ...p, items })) }, body = layoutBody(g, () => ({ a: false }), [script('a', '甲')]);
  const kept = takeLayout(body, [script('a', '甲')], DEFAULT)!, got = takeLayout(body, [], DEFAULT)!;
  expect(kept.grid.panes[0]!.items.map(a => a.code)).toEqual(['MA', 'EMA']); expect(got.gone).toEqual(['甲']); expect(got.grid.panes[0]!.items.map(a => a.code)).toEqual(['EMA']); expect(got.grid.panes[0]!.scripts).toEqual({});
});
test('坏了的内容打不开', () => { for (const b of [{}, { panes: [] }, { panes: 'x' }, { panes: [{}] }, { panes: [null] }]) expect(takeLayout(b as never, [], DEFAULT)).toBeNull(); });
test('最近打开过的在前，新建的布局只有一张图', () => {
  const t = (id: string) => ({ id, kind: 'layout' as const, name: id, body: {} }), all = ['a', 'b', 'c', 'd', 'e', 'f'].map(t); expect(recentLayouts(all, ['c', '没了', 'a']).map(x => x.id)).toEqual(['c', 'a', 'f', 'e', 'd']); expect(recentLayouts(all, [], Infinity)).toHaveLength(6);
  const b = freshLayout({ ...DEFAULT, symbol: 'hl:ETH', interval: '4h' }); expect(b.layout).toBe('one'); expect(aboutLayout(b, () => 'ETH')).toMatch(/^ETH，4h/);
});
