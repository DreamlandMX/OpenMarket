import { expect, it, vi } from 'vitest';
vi.mock('klinecharts', () => ({ registerIndicator() {}, registerOverlay() {}, registerFigure() {}, registerYAxis() {} }));
import { MAIN, paneOf } from '../chart/indicators.ts';
import { addLine, guestsOf, inkOf, lineFits, lineInk, MAX_LINES, nameOf, ownerOf, returnCompared, roomOf, tintOf, parseCompared, setLines, toggleCompared, without, type Compared } from './compared.ts';

const add = (...ids: string[]) => ids.reduce<Compared[]>((l, id) => toggleCompared(l, id, 'MAIN'), []);
it('最多 5 个，不能加主品种，再点一次去掉', () => {
  expect(add('A', 'B', 'C', 'D', 'E', 'F').map(c => c.id)).toEqual(['A', 'B', 'C', 'D', 'E']); expect(add('MAIN')).toEqual([]); expect(add('A', 'B', 'A').map(c => c.id)).toEqual(['B']);
});
it('去掉一个后，别的颜色不变，新加的用空出来的颜色', () => { expect(add('A', 'B', 'C', 'A', 'D').map(c => [c.id, c.color])).toEqual([['B', 1], ['C', 2], ['D', 0]]); });
it('同一个代码来自两家时写明来源', () => { const name = (id: string, ...all: string[]) => nameOf(id, all, x => x.split(':')[1]!, x => x.split(':')[0]!); expect(name('a:X', 'a:X', 'b:X')).toBe('X a'); expect(name('a:X', 'a:X', 'b:Y')).toBe('X'); });
it('存了再读一样；坏的、重复的和主品种丢掉，颜色不重复', () => {
  const l = add('A', 'B'); l[1]!.hidden = true; expect(parseCompared(JSON.parse(JSON.stringify(l)), 'MAIN')).toEqual(l);
  expect(parseCompared([{ id: 'A', color: 1 }, { id: 'A' }, { id: 3 }, null, { id: 'MAIN' }, { id: 'B', color: 1 }, { id: 'C', color: 99 }], 'MAIN')).toEqual([{ id: 'A', hidden: false, color: 1 }, { id: 'B', hidden: false, color: 0 }, { id: 'C', hidden: false, color: 2 }]);
  for (const bad of [undefined, null, 'x', {}]) expect(parseCompared(bad, 'MAIN')).toEqual([]);
});
it('换成的主品种在对比里时去掉它，不在时原样返回', () => { const l = add('A', 'B'); expect(without(l, 'A').map(c => c.id)).toEqual(['B']); expect(without(l, 'X')).toBe(l); });
it('颜色、K 线和指标：存了再读一样，坏的丢掉，不能用的指标不要', () => {
  const one: Compared = { ...addLine(add('A')[0]!, 'MA'), paint: '#112233', candle: true }; expect(parseCompared(JSON.parse(JSON.stringify([one])), 'MAIN')).toEqual([one]); expect(inkOf(one)).toBe('#112233'); expect(inkOf(add('A')[0]!)).toBe('var(--cmp1)');
  const bad = parseCompared([{ id: 'ratio:x:A|x:B', color: 0, paint: 'url(x)', candle: 'yes', lines: [{ id: '1', code: 'RSI' }, { id: '2', code: 'VWAP' }, { id: '3', code: 'EMA' }] }], 'MAIN')[0]!; expect(bad.paint).toBeUndefined(); expect(bad.candle).toBeUndefined(); expect(bad.lines!.map(a => a.code)).toEqual(['RSI', 'EMA']);
  let c = add('A')[0]!; for (let i = 0; i < 9; i++) c = addLine(c, 'MA'); expect(c.lines).toHaveLength(MAX_LINES); expect(setLines(c, [])).toEqual(add('A')[0]);
});
it('对比品种上的指标能换来源；来源删了一起去掉，套在脚本上的不要', () => {
  const line = (id: string, from?: unknown) => ({ id, code: 'MA', params: [2], colors: [null], width: 1, hidden: false, ...(from !== undefined && { from }) }), read = (lines: unknown[]) => parseCompared([{ id: 'A', color: 0, lines }], 'MAIN')[0]!, chain = [line('a', 'high'), line('b', { id: 'a', line: 'v' }), line('c', { id: 'b', line: 'v' })];
  const c = read(chain); expect(c.lines!.map(a => a.from)).toEqual(chain.map(a => a.from)); expect(setLines(c, c.lines!.slice(1)).lines).toBeUndefined(); expect(setLines(c, c.lines!.slice(0, 2)).lines).toHaveLength(2);
  expect(read([line('p', { pine: 's', line: 'x', main: true, name: 'n' }), line('q')]).lines!.map(a => a.id)).toEqual(['q']);
});
it('RSI、MACD 单独一格，均线跟着来源走；合成的品种不能用成交量', () => {
  const line = (id: string, code: string, params: number[], colors: null[], from?: unknown) => ({ id, code, params, colors, width: 1, hidden: false, ...(from !== undefined && { from }) }), c = parseCompared([{ id: 'A', color: 2, lines: [line('r', 'RSI', [14], [null]), line('x', 'MA', [9], [null], { id: 'r', line: 'v' }), line('m', 'MACD', [12, 26, 9], [null, null, null]), line('e', 'MA', [5], [null]), line('y', 'EMA', [3], [null], { id: 'r', line: 'v' })] }], 'MAIN')[0]!;
  const all = guestsOf([c, { ...add('B')[0]!, hidden: true, lines: [{ ...c.lines![0]!, id: 'b' }] }], id => ({ code: `币${id}`, digits: 3 })), of = (id: string) => all.find(a => a.id === id)!;
  expect(all.map(a => paneOf(a, all))).toEqual(['ind_r', 'ind_r', 'ind_m', MAIN, 'ind_r', 'ind_b']); expect(of('r')).toMatchObject({ of: { id: 'A', code: '币A', digits: 3 }, colors: ['--cmp3'], hidden: false }); expect(of('b').hidden).toBe(true);
  // 套在同一格的两条均线颜色不一样，多条线的按指标自己的
  expect(of('x').colors[0]).not.toBe(of('y').colors[0]); expect(tintOf(c, c.lines![2]!)).toBeNull(); expect(lineInk(c, c.lines![0]!)).toBe('var(--cmp3)'); expect(lineInk(c, c.lines![2]!)).toBeUndefined(); expect(lineInk(c, c.lines![3]!)).toBe('var(--cmp3)');
  expect(roomOf([c])).toBe(2); expect(ownerOf([c], 'm')).toBe(c); expect(ownerOf([c], 'zz')).toBeUndefined(); expect([lineFits('RSI', true), lineFits('VOL', true), lineFits('VWAP', true), lineFits('VOL', false)]).toEqual([true, false, false, true]);
});
it('撤销去掉对比品种：回到原来的位置，颜色被占了就换，放不下就算了', () => {
  const l = add('A', 'B', 'C'), b = l[1]!; expect(returnCompared([l[0]!, l[2]!], b, 1, 'MAIN')).toEqual(l); const later = toggleCompared([l[0]!, l[2]!], 'D', 'MAIN'); expect(returnCompared(later, b, 1, 'MAIN').map(c => [c.id, c.color])).toEqual([['A', 0], ['B', 3], ['C', 2], ['D', 1]]);
  expect(returnCompared([], b, 1, 'B')).toEqual([]); expect(returnCompared(l, b, 1, 'MAIN')).toBe(l); expect(returnCompared(add('1', '2', '3', '4', '5'), b, 1, 'MAIN')).toHaveLength(5);
});
