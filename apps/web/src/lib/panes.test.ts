import { expect, it, vi } from 'vitest';
vi.mock('klinecharts', () => ({ registerOverlay() {}, registerFigure() {}, registerYAxis() {}, registerIndicator() {} }));
const { align, arrange, change, LAYOUTS, MAX_CHARTS, parseGrid, putSet, resize, split, splits, tracks } = await import('./panes.ts'), { barAt } = await import('../chart/crossSync.ts'), { parse } = await import('../chart/indicators.ts');

const VIEW = { symbol: 'bitget:NVDAUSDT', interval: '15m', type: 'candle_solid', scale: 'log', flip: true, only: false, lock: null } as const, OLD = { ...parse(null), folded: true };
const first = () => parseGrid(null, VIEW, OLD);

it('旧的单图设置变成第一格，不会丢', () => {
  expect(first()).toMatchObject({ layout: 'one', active: 0, panes: [{ ...VIEW, items: OLD.items, folded: true, scripts: null }], sync: { cross: true, symbol: false, interval: false, date: false } });
});
it('存了再读，内容一样；坏的内容用默认的', () => {
  const g = { ...change(arrange(first(), 'four'), 2, { symbol: 'hl:BTC', interval: '13m', scripts: { a: true } }), active: 2, x: 0.3 }; expect(parseGrid(JSON.stringify(g), VIEW, OLD)).toEqual(g);
  for (const raw of ['{', '[]', '{"panes":[]}', '{"panes":5}']) expect(parseGrid(raw, VIEW, OLD).panes).toHaveLength(1);
  expect(parseGrid(JSON.stringify({ layout: 'four', active: 9, x: 7, panes: [{ symbol: 3, interval: '60m', type: 'toString', scripts: [1] }] }), VIEW, OLD)).toMatchObject({ layout: 'one', active: 0, x: 0.8, panes: [{ symbol: VIEW.symbol, interval: '15m', type: 'candle_solid', scripts: {} }] });
});
it('加格子时照着选中的来，减少后再加回来还在；选中的那格不会被收起来', () => {
  const four = change(arrange(first(), 'four'), 3, { symbol: 'hl:ETH' }); expect(four.panes.map(p => p.scripts)).toEqual([null, {}, {}, {}]); expect(new Set(four.panes.map(p => p.items[0]!.id)).size).toBe(4);
  const back = arrange(arrange(four, 'one'), 'four'); expect(back.panes[3]!.symbol).toBe('hl:ETH');
  const kept = arrange({ ...four, active: 3 }, 'cols'); expect(kept.active).toBe(1); expect(kept.panes[1]!.symbol).toBe('hl:ETH'); expect(kept.panes).toHaveLength(4);
});
it('同步品种和周期，打开时马上对齐，其他设置各管各的', () => {
  let g = change(arrange(first(), 'cols'), 1, { interval: '1d' }); expect(g.panes.map(p => p.interval)).toEqual(['15m', '1d']);
  g = align({ ...g, sync: { ...g.sync, interval: true } }); expect(g.panes.map(p => p.interval)).toEqual(['15m', '15m']);
  g = change(g, 0, { interval: '1h', symbol: 'hl:BTC', scale: 'normal' }); expect(g.panes.map(p => [p.interval, p.symbol, p.scale])).toEqual([['1h', 'hl:BTC', 'normal'], ['1h', VIEW.symbol, 'log']]);
  expect(split({ interval: '1h', theme: 'dark' })).toEqual([{ interval: '1h' }, { theme: 'dark' }]);
});
it('按时间找 K 线，空档和图外不算', () => {
  const bars = [0, 10, 20, 50].map(timestamp => ({ timestamp })), end = (t: number) => t + 10; expect([0, 9, 10, 29, 35, 59, 60, -1].map(t => barAt(bars, t, end))).toEqual([0, 0, 1, 2, -1, 3, -1, -1]); expect(barAt([], 5, end)).toBe(-1);
});
it('锁定的比例：换品种、周期、坐标或图形就解锁，存坏了也当没锁', () => {
  const g = parseGrid(null, { ...VIEW, lock: 2 }, OLD); expect(change(g, 0, { flip: false }).panes[0]!.lock).toBe(2);
  for (const v of [{ symbol: 'bitget:AAPLUSDT' }, { interval: '1h' }, { scale: 'normal' }, { type: 'renko' }] as const) expect(change(g, 0, v).panes[0]!.lock).toBeNull();
  for (const lock of [0, -1, 'x', null]) expect(parseGrid(JSON.stringify({ ...g, panes: [{ ...g.panes[0], lock }] }), VIEW, OLD).panes[0]!.lock).toBeNull();
});

it('每种排法都铺满、不重叠，最多 16 张', () => {
  for (const [k, l] of Object.entries(LAYOUTS)) { const seen = new Set<string>(); for (const [c, r, w, h] of l.areas) for (let x = c; x < c + w; x++) for (let y = r; y < r + h; y++) { expect(seen.has(`${x} ${y}`), k).toBe(false); seen.add(`${x} ${y}`); } expect(seen.size, k).toBe(l.cols * l.rows); expect(l.count, k).toBeLessThanOrEqual(MAX_CHARTS); }
});
it('分界线只在两张图之间，拖动时别的列不动', () => {
  expect(splits('one')).toEqual([]); expect(splits('cols')).toEqual([{ key: 'x', i: 1, from: 0, to: 1 }]);
  expect(splits('three')).toEqual([{ key: 'x', i: 1, from: 0, to: 2 }, { key: 'y', i: 1, from: 1, to: 2 }]);
  const g = arrange(first(), 'cols3'); expect(g.panes).toHaveLength(3); expect(tracks(g, 'x')).toEqual([1 / 3, 1 / 3, 1 / 3]);
  const w = tracks({ ...g, ...resize(g, 'x', 1, 0.5) }, 'x'); expect(w[0]).toBeCloseTo(0.5); expect(w[1]).toBeCloseTo(1 / 6); expect(w[2]).toBeCloseTo(1 / 3);
  expect(tracks({ ...g, ...resize(g, 'x', 1, 5) }, 'x')[1]).toBeCloseTo(0.06); const kept = parseGrid(JSON.stringify({ ...g, ...resize(g, 'x', 2, 0.8) }), VIEW, OLD); expect(tracks(kept, 'x')[2]).toBeCloseTo(0.2);
  expect(parseGrid(JSON.stringify({ ...g, xs: [1, 1, 1] }), VIEW, OLD).xs).toBeUndefined(); expect(arrange(kept, 'cols4').xs).toBeUndefined();
});
it('全部隐藏指标后，加了新的就显示回来', () => { const g = change(first(), 0, { veil: true }), p = g.panes[0]!; expect(parseGrid(JSON.stringify(g), VIEW, OLD).panes[0]!.veil).toBe(true); expect(change(g, 0, { items: [...p.items, { ...p.items[0]!, id: 'n' }] }).panes[0]!.veil).toBeUndefined(); expect(change(g, 0, { items: [] }).panes[0]!.veil).toBe(true); });
it('16 张图存了再读一样', () => {
  const g = arrange(first(), 'sixteen'); expect(g.panes).toHaveLength(16); expect(parseGrid(JSON.stringify(g), VIEW, OLD)).toEqual(g); expect(tracks(g, 'x')).toHaveLength(4); expect(splits('sixteen')).toHaveLength(6);
});
it('固定的坐标轴和移下去的表格跟着格子存', () => {
  const g = first(), axes = { [`ind_${g.panes[0]!.items[0]!.id}`]: 'left' as const }, v = change(g, 0, { stack: { order: [], shut: [], axes, tables: ['pine_x'] } }); expect(parseGrid(JSON.stringify(v), VIEW, OLD).panes[0]!.stack).toEqual(v.panes[0]!.stack);
});
it('指标布局：默认只管选中的那张，几张图一起变时都换；存了再读还在', () => {
  const g = arrange(first(), 'cols'); expect(putSet(g, 'x').panes.map(p => p.set)).toEqual(['x', undefined]); expect(putSet(g, 'x', true).panes.map(p => p.set)).toEqual(['x', 'x']);
  const same = align({ ...putSet(g, 'x'), sync: { ...g.sync, items: true } }); expect(same.panes.map(p => p.set)).toEqual(['x', 'x']); expect(arrange(same, 'four').panes.map(p => p.set)).toEqual(['x', 'x', 'x', 'x']);
  expect(parseGrid(JSON.stringify(same), VIEW, OLD)).toEqual(same); expect('set' in putSet(same, undefined).panes[1]!).toBe(false); expect(parseGrid('{"panes":[{"set":5}]}', VIEW, OLD).panes[0]!.set).toBeUndefined();
});
