import { expect, it, vi } from 'vitest';
vi.mock('klinecharts', () => ({ registerIndicator() {}, registerYAxis() {} }));
import type { Script } from '@om/shared';
import { artsOf, dropLook, marked, onesOf, partOfOne, linesOf, partsOf, pineWait, styled, withLook } from './looks.ts';
import type { Plot, Result } from './result.ts';
const plot = (key: string, v: Partial<Plot> = {}): Plot => ({ kind: 'plot', key, title: '', main: false, offset: 0, style: 'line', broken: false, width: 1, base: 0, dash: '', hidden: false, values: [1, 2, 3], colors: ['#111111', null, '#222222'], ...v });
const empty = () => ({ lines: [], bands: [], boxes: [], labels: [], polys: [], tables: [] });
const raw: Result = { strategy: false, title: '甲', short: '甲', main: false, layers: [plot('a', { title: '快' }), plot('b'), plot('h', { style: 'hline' }), plot('x', { hidden: true }), { kind: 'fill', key: 'f', title: '', main: false, offset: 0, a: 'a', b: 'b', colors: [] }], drawings: { main: empty(), sub: empty() }, inputs: [], warnings: [] };
const s: Script = { id: 's', source: 'indicator("甲")', on: true, hidden: false, inputs: {} };
it('改样子不动数值，也不动原来的结果；空着的那几根还是空着；填充能关', () => {
  const before = structuredClone(raw), got = styled(raw, { a: { color: '#abcdef', width: 3, dash: 'dashed' }, b: { off: true }, f: { off: true }, gone: { off: true } });
  expect(got.layers[0]).toMatchObject({ colors: ['#abcdef', null, '#abcdef'], width: 3, dash: 'dashed', values: [1, 2, 3] }); expect(got.layers[1]).toMatchObject({ hidden: true, values: [1, 2, 3] }); expect(got.layers.some(l => l.key === 'f')).toBe(false); expect(raw).toEqual(before); expect(styled(raw, undefined)).toBe(raw);
});
it('全都是默认时整个不存', () => {
  const one = withLook(undefined, 'a', { color: '#abcdef' }); expect(one).toEqual({ a: { color: '#abcdef' } }); expect(withLook(one, 'a', { off: true })).toEqual({ a: { color: '#abcdef', off: true } }); expect(withLook(one, 'a', { color: null })).toBeUndefined();
});
it('没名字的线编号；水平线和藏起来的不能当来源；说得出为什么没有数值', () => {
  expect(partsOf(raw).map(p => p.name)).toEqual(['快', '线 2', '线 3', '填充']); expect(linesOf([s], { s: { raw } })[0]!.lines.map(l => [l.line, l.name])).toEqual([['a', '甲 快'], ['b', '甲 线 2']]);
  expect(linesOf([{ ...s, on: false }], { s: { raw } })).toEqual([]); const f = { pine: 's', line: 'a', main: false, name: '' };
  expect(pineWait(f, { scripts: [s], runs: { s: { raw } }, paused: false })).toBeUndefined(); expect(pineWait(f, { scripts: [s], runs: {}, paused: false })).toContain('算完'); expect(pineWait(f, { scripts: [], runs: {}, paused: false })).toContain('不在图上'); expect(pineWait({ ...f, line: 'z' }, { scripts: [s], runs: { s: { raw } }, paused: false })).toContain('没有这条线');
});
it('方框、文字、表格按种类一起改：颜色保留透明度，不画的还是不画，能整个关掉', () => {
  const box = { time: false, left: 0, top: 1, right: 2, bottom: 0, extend: 'n', border: '#11111180', dash: 'solid', width: 1, fill: null, text: '甲', ink: '#222222', size: 'small', h: '', v: '' }, label = { time: false, x: 0, y: 0, place: '', text: '乙', color: '', ink: null, style: 'none', size: 'normal' }, arrow = { time: false, x1: 0, y1: 0, x2: 1, y2: 1, extend: 'n', color: '#333333', style: 'arrow_right', width: 1 };
  const table = { place: 'top_right', fill: null, border: '', width: 1, frame: '', frameWidth: 0, rows: [[{ text: '丙', ink: '', fill: '#44444410', size: 'tiny', align: 'left' }, null]] }, art = { ...raw, drawings: { main: { ...empty(), boxes: [box], labels: [label], lines: [arrow, { ...arrow, style: 'solid' }] }, sub: { ...empty(), tables: [table] } } } as Result, before = structuredClone(art);
  const got = styled(art, { '~boxes': { color: '#abcdef', ink: '#fedcba', size: 'huge', width: 3, dash: 'dotted' }, '~labels': { ink: '#fedcba' }, '~lines': { dash: 'dashed', width: 2 }, '~tables': { color: '#010203', size: 'large' } }).drawings;
  expect(got.main.boxes[0]).toMatchObject({ border: '#abcdef80', fill: null, ink: '#fedcba', size: 'huge', width: 3, dash: 'dotted' }); expect(got.main.labels[0]!.ink).toBeNull(); expect(got.main.lines.map(l => [l.style, l.width])).toEqual([['arrow_right', 2], ['dashed', 2]]);
  expect(got.sub.tables[0]).toMatchObject({ fill: '#010203', rows: [[{ fill: '#01020310', size: 'large', ink: '' }, null]] }); expect(styled(art, { '~boxes': { off: true } }).drawings.main).toMatchObject({ boxes: [], labels: [label] }); expect(art).toEqual(before);
  expect(artsOf(art).map(a => [a.name, a.count, a.color, a.text, a.ink, a.line?.width ?? null])).toEqual([['方框', 1, '#111111', true, '#222222', 1], ['文字标签', 1, null, false, null, null], ['线段', 2, '#333333', false, null, 1], ['表格', 1, '#444444', true, '--ink', null]]);
});
const boxOf = (left: number, right: number, text = '', time = false) => ({ time, left, top: 1, right, bottom: 0, extend: 'n', border: '#111111', dash: 'solid', width: 1, fill: null, text, ink: '#222222', size: 'small', h: '', v: '' });
const labelOf = (x: number) => ({ time: false, x, y: 0, place: '', text: '乙', color: '#333333', ink: '', style: 'label_down', size: 'normal' });
/** 每根 10 毫秒，start 是脚本第 0 根的时间 */
const where = (last: number, start = 1000, place = 'x:A 1h') => ({ place, last, time: (i: number) => i >= 0 && i <= last ? start + i * 10 : undefined, index: (t: number) => (t - start) / 10 }), withArt = (v: object): Result => ({ ...raw, drawings: { main: { ...empty(), ...v }, sub: empty() } }) as Result, marksOf = (r: Result, k: 'boxes' | 'labels') => r.drawings.main[k].map(o => o.mark);
it('单独改一个方框：往前补历史、来了新 K 线、脚本重算后还是那一个，别的不动', () => {
  const art = withArt({ boxes: [boxOf(2, 4, 'a'), boxOf(2, 5, 'b'), boxOf(6, 7, 'c')] }), key = marksOf(marked(art, where(20), []), 'boxes')[1]!; expect(key).toBe('~boxes@x:A 1h m:1020#1');
  const looks = { [key]: { color: '#abcdef' }, '~boxes': { width: 3 } }, inks = (r: Result) => r.drawings.main.boxes.map(b => [b.text, b.border, b.width]); expect(inks(styled(art, looks, where(20)))).toEqual([['a', '#111111', 3], ['b', '#abcdef', 3], ['c', '#111111', 3]]);
  // 前面多了 5 根，编号都变了；用时间写的也认得
  const moved = withArt({ boxes: [boxOf(7, 9, 'a'), boxOf(1020, 1050, 'b', true), boxOf(11, 12, 'c')] }); expect(inks(styled(moved, looks, where(26, 950))).map(b => b[1])).toEqual(['#111111', '#abcdef', '#111111']);
  // 换了品种不跟过去
  expect(inks(styled(art, looks, where(20, 1000, 'x:B 1h'))).map(b => b[1])).toEqual(['#111111', '#111111', '#111111']); expect(styled(art, { [key]: { off: true } }, where(20)).drawings.main.boxes.map(b => b.text)).toEqual(['a', 'c']);
  expect(partOfOne(marked(art, where(20), [key]), key)).toMatchObject({ art: 'boxes', count: 1, text: true, ink: '#222222' }); expect(partOfOne(art, key)).toBeUndefined(); expect(onesOf(looks)).toEqual([{ key, art: 'boxes', place: 'x:A 1h', start: '1020', back: undefined }]); expect(dropLook({ [key]: { off: true } }, key)).toBeUndefined();
});
it('跟着最新一根走的标签和方框，来了新 K 线还是它；停在原地的不会认错', () => {
  const look = (r: Result, n: number) => ({ [marksOf(r, 'labels')[n]!]: { color: '#abcdef' } as const }), on = (r: Result) => r.drawings.main.labels.map(l => l.color === '#abcdef');
  const now = marked(withArt({ labels: [labelOf(3), labelOf(20)] }), where(20), []), last = look(now, 1); expect(Object.keys(last)[0]).toMatch(/#0<0$/);
  expect(on(styled(withArt({ labels: [labelOf(3), labelOf(21)] }), last, where(21)))).toEqual([false, true]); // 信号标签留在原来那根，新的一根又出了一个
  expect(on(styled(withArt({ labels: [labelOf(3), labelOf(20), labelOf(21)] }), last, where(21)))).toEqual([false, true, false]);
  const ahead = look(marked(withArt({ labels: [labelOf(25)] }), where(20), []), 0); expect(on(styled(withArt({ labels: [labelOf(26)] }), ahead, where(21)))).toEqual([true]);
  // 总是最近 10 根的方框
  const box = marksOf(marked(withArt({ boxes: [boxOf(10, 20)] }), where(20), []), 'boxes')[0]!; expect(styled(withArt({ boxes: [boxOf(1, 5), boxOf(11, 21)] }), { [box]: { color: '#abcdef' } }, where(21)).drawings.main.boxes.map(b => b.border)).toEqual(['#111111', '#abcdef']);
  // 正在改的时候来了新 K 线，记号里的距离旧了也认得
  expect(partOfOne(marked(withArt({ boxes: [boxOf(10, 21)] }), where(21), [box]), box)).toBeDefined();
});
it('表格按放在哪个角认，换品种也算；坏的键不理', () => {
  const table = (place: string) => ({ place, fill: null, border: '', width: 1, frame: '', frameWidth: 0, rows: [[{ text: '丙', ink: '', fill: '#444444', size: 'tiny', align: 'left' }]] }), art = withArt({ tables: [table('top_right'), table('bottom_left')] }), key = marked(art, where(9), []).drawings.main.tables[1]!.mark!; expect(key).toBe('~tables@m:bottom_left#0');
  expect(styled(art, { [key]: { off: true } }, where(5, 0, 'x:B 1d')).drawings.main.tables.map(t => t.place)).toEqual(['top_right']); expect(onesOf({ '~boxes': { width: 2 }, '~nope@m:1#0': { width: 2 }, plot: { width: 2 }, '~boxes@bad': { width: 2 } })).toEqual([]);
});
