import { expect, it, vi } from 'vitest';
vi.mock('klinecharts', () => ({ registerIndicator() {}, registerYAxis() {}, registerFigure() {}, registerOverlay() {} }));
const { parseGrid, arrange } = await import('./panes.ts'), { drop, FIRST, insert, MAX_TABS, move, parseTabs, tabsText, warmOf } = await import('./tabs.ts');
import type { Tabs } from './tabs.ts';
const view = { symbol: 'hl:BTC', interval: '15m', type: 'candle_solid', scale: 'normal', flip: false, only: false, lock: null } as const, one = (symbol = 'hl:BTC') => parseGrid(null, { ...view, symbol }, { items: [], favorites: [], folded: false });
const made = (...ids: string[]): Tabs => ({ at: ids[0]!, all: ids.map(id => ({ id, layout: null, grid: one(`hl:${id}`) })) }), ids = (t: Tabs) => t.all.map(x => x.id).join('');

it('没存过或存坏了，就只有现在这一套图', () => { for (const raw of [null, '{', '[]', '{"all":[{"id":"a"}]}', '{"at":"x","all":"y"}']) { const t = parseTabs(raw, view, one, 'L'); expect(t.at).toBe(FIRST); expect(t.all).toHaveLength(1); expect(t.all[0]!.layout).toBe('L'); expect(t.all[0]!.grid.panes[0]!.symbol).toBe('hl:BTC'); } });
it('存了再读一样，谁写的都一个字不差', () => {
  const t = { ...made('a', 'b', 'c'), at: 'b' }, text = tabsText(t), got = parseTabs(text, view, () => { throw new Error('用不到'); }); expect(ids(got)).toBe('abc'); expect(got.at).toBe('b'); expect(got.all.map(x => x.grid.panes[0]!.symbol)).toEqual(['hl:a', 'hl:b', 'hl:c']); expect(tabsText(got)).toBe(text);
  const four = { ...t, all: t.all.map(x => ({ ...x, layout: 'L', grid: arrange(x.grid, 'four') })) }; expect(tabsText(parseTabs(tabsText(four), view, one))).toBe(tabsText(four));
});
it('重复的、坏的不要，最多 20 个', () => {
  const g = one(), t = parseTabs(JSON.stringify({ at: 'a', all: [{ id: 'a', grid: g }, { id: 'a', grid: g }, { id: 'b', grid: {} }, { id: '<', grid: g }, ...Array.from({ length: 30 }, (_, i) => ({ id: `t${i}`, grid: g, layout: i ? 5 : 'L' }))] }), view, one);
  expect(t.all).toHaveLength(MAX_TABS); expect(t.all[1]).toMatchObject({ id: 't0', layout: 'L' }); expect(t.all[2]!.layout).toBeNull(); expect(insert(t, { id: 'new', layout: null, grid: g }, 0)).toBe(t);
});
it('关掉选中的换到右边，没有就左边，最后一个关不掉', () => {
  const t = made('a', 'b', 'c'); expect(drop(t, 'a').at).toBe('b'); expect(drop({ ...t, at: 'c' }, 'c').at).toBe('b'); expect(drop(t, 'c')).toMatchObject({ at: 'a' }); const last = made('a'); expect(drop(last, 'a')).toBe(last);
});
it('换位置', () => { const t = made('a', 'b', 'c'); expect(ids(move(t, 'a', 2))).toBe('bca'); expect(ids(move(t, 'c', 0))).toBe('cab'); expect(move(t, 'b', 1)).toBe(t); expect(ids(move(t, 'a', 99))).toBe('bca'); });
it('最近看过的一直开着，图太多时放不下的先收起来', () => {
  const t = made('a', 'b', 'c', 'd'); expect(warmOf(t, [])).toEqual(['b', 'c', 'd']); expect(warmOf(t, ['d', 'c'])).toEqual(['d', 'c', 'b']); expect(warmOf(t, ['d'], 2)).toEqual(['d', 'b']);
  const big = { ...t, all: t.all.map(x => x.id === 'b' ? { ...x, grid: arrange(x.grid, 'four') } : x) }; expect(warmOf(big, ['b'], 5)).toEqual(['b', 'c']); expect(warmOf(big, ['d'], 4)).toEqual(['d', 'c']);
});
