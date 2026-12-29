import { expect, it, vi } from 'vitest';
vi.mock('klinecharts', () => ({ registerIndicator() {}, registerYAxis() {} }));
import { kitKey, LIBRARY, starKey } from '../pine/library.ts';
import { indicatorOf, INDICATORS } from '@om/shared';
import { canHost, crowded, fullName, isOverlay, putBack, colorOf, create, familyOf, feedOf, nameOf, paneOf, quietOf, sourcesFor, unitOf, format, MAX_ADDED, MAX_PANES, parse, refuse, score, type Added } from './indicators.ts';

const find = (q: string) => INDICATORS.map(d => ({ c: d.code, s: score(d, q) })).filter(x => x.s >= 0).sort((a, b) => a.s - b.s).map(x => x.c);

it('搜索：代码、中文名、别名都能找到，最像的在前', () => {
  expect(find('macd')[0]).toBe('MACD'); expect(find('ma')[0]).toBe('MA'); expect(find('布林')[0]).toBe('BOLL');
  expect(find('均线').slice(0, 3)).toEqual(['MA', 'EMA', 'SMMA']); expect(find('adx')[0]).toBe('DMI'); expect(find('没有的')).toEqual([]);
  expect(find('')).toHaveLength(INDICATORS.length);
});
it('读取：没有记录或损坏时只有成交量，删光以后保持空的', () => {
  for (const raw of [null, '{', '5', '{}']) expect(parse(raw).items.map(a => a.code)).toEqual(['VOL']);
  expect(parse('{"items":[]}').items).toEqual([]);
});
it('读取：坏的条目去掉，坏的参数用默认值', () => {
  expect(parse('{"items":[],"folded":true}').folded).toBe(true);
  const s = parse(JSON.stringify({ favorites: ['RSI', 'XX'], items: [null, { id: 'a', code: 'RSI', params: [7], colors: ['#112233'], width: 3, hidden: true }, { id: 'a', code: 'MA' }, { id: 'b', code: 'XX' }, { id: 'c', code: 'BOLL', params: [0, 2], colors: ['url(x)'], width: 99 }] }));
  expect(s.favorites).toEqual(['RSI']);
  expect(s.items).toEqual([{ id: 'a', code: 'RSI', params: [7], colors: ['#112233'], width: 3, hidden: true }, { id: 'c', code: 'BOLL', params: [20, 2], colors: [null, null, null], width: 1, hidden: false }]);
});
it('数量上限：下方格子和总数', () => {
  let all: Added[] = [];
  while (!refuse('RSI', all)) all = [...all, create('RSI', all)];
  expect(all).toHaveLength(MAX_PANES); expect(refuse('MA', all)).toBe('');
  while (!refuse('MA', all)) all = [...all, create('MA', all)];
  expect(all).toHaveLength(MAX_ADDED);
  expect(parse(JSON.stringify({ items: [...all, create('MA', all)] })).items).toHaveLength(MAX_ADDED);
});
it('连着加几条均线，颜色各不相同', () => {
  let all: Added[] = [];
  for (let i = 0; i < 5; i++) all = [...all, create('MA', all)];
  expect(new Set(all.map(a => colorOf(indicatorOf('MA')!, a, 0))).size).toBe(5);
  expect(parse(JSON.stringify({ items: all })).items).toEqual(all);
  const two = ['MA', 'EMA', 'BOLL'].reduce<Added[]>((l, c) => [...l, create(c, l)], []);
  expect(new Set(two.flatMap(a => indicatorOf(a.code)!.lines.map((_, i) => colorOf(indicatorOf(a.code)!, a, i)))).size).toBe(5);
});
const { shade, stepOf, TURN, weaker } = await import('./shades.ts');
it('MACD 的柱子变弱时用浅色，变强时用原色', () => {
  const strong = (v: number, was: number) => shade(v > 0 ? '#35b58a80' : '#e5605c80', weaker(v, v - was)); expect([strong(2, 1), strong(1, 2), strong(-2, -1), strong(-1, -2), strong(1, -1), strong(-1, 1), strong(1, 1)]).toEqual(['#35b58a', '#b8e5d6', '#e5605c', '#f6c7c6', '#35b58a', '#e5605c', '#b8e5d6']);
  expect(shade('rgba(1,2,3,.5)', true)).toBe('rgba(1,2,3,.5)'); expect(stepOf('v', { v: 1 }, { v: 3 })).toBe(2); expect(stepOf('v', undefined, { v: 3 })).toBe(3); expect(stepOf('v', { v: 3 }, { v: 3, [TURN + 'v']: -1 })).toBe(-1);
  const dmi = create('DMI', []); expect(indicatorOf('DMI')!.lines.map((_, i) => colorOf(indicatorOf('DMI')!, dmi, i)).slice(0, 2)).toEqual(['--up', '--down']); expect(colorOf(indicatorOf('DMI')!, { ...dmi, colors: ['#111111', null, null] }, 0)).toBe('#111111');
  expect(['MACD', 'PPO', 'SQZ', 'FUNDING'].map(c => indicatorOf(c)!.lines.some(l => l.fade))).toEqual([true, true, true, false]);
});
it('数值显示', () => {
  const macd = indicatorOf('MACD')!;
  expect(format(macd, 0.00001234, 2)).toBe('0.00001234'); expect(format(macd, 123.456, 2)).toBe('123.46'); expect(format(macd, undefined, 2)).toBe('无');
  expect(format(indicatorOf('VOL')!, 25000, 2)).toBe('2.50万'); expect(format(indicatorOf('MA')!, 1.5, 4)).toBe('1.5000');
});

const nest = () => { const rsi = create('RSI', []), ma = create('MA', [rsi], rsi), boll = create('BOLL', [rsi, ma], ma), macd = create('MACD', [rsi, ma, boll], rsi); return { rsi, ma, boll, macd, all: [rsi, ma, boll, macd] }; };
it('套在别的指标上：均线进来源那一格，MACD 自己一格', () => {
  const { rsi, ma, boll, macd, all } = nest(), home = `ind_${rsi.id}`;
  expect(all.map(a => paneOf(a, all))).toEqual([home, home, home, `ind_${macd.id}`]); expect(unitOf(boll, all)).toBe('percent'); expect(nameOf(ma, all)).toBe('MA 20 · RSI 14'); expect(nameOf(boll, all)).toBe('BOLL 20 2 · MA 20');
  expect(feedOf(boll, all)).toEqual({ code: 'MA', params: [20], line: indicatorOf('MA')!.lines[0]!.key, feed: { code: 'RSI', params: [14], line: indicatorOf('RSI')!.lines[0]!.key } });
  expect(colorOf(indicatorOf('MA')!, ma, 0)).not.toBe(colorOf(indicatorOf('RSI')!, rsi, 0));
  expect(familyOf(rsi.id, all)).toEqual([ma, boll, macd]); expect(quietOf(all, id => id === rsi.id)).toEqual([rsi.id, ma.id, boll.id]);
});
it('来源不能绕回自己，也不能超过三层', () => {
  const { rsi, ma, boll, macd, all } = nest(), vol = create('VOL', []), list = [...all, vol];
  expect(canHost(ma, all)).toBe(true); expect(canHost(boll, all)).toBe(false); expect(sourcesFor(rsi, list)).toEqual([]); expect(sourcesFor(ma, list)).toEqual([rsi, vol]); expect(sourcesFor(boll, list)).toEqual([rsi, ma, macd, vol]);
});
it('读取来源：正常的留下，断了的、绕圈的和太深的去掉', () => {
  const { rsi, ma, boll, all } = nest(), back = (items: unknown[]) => parse(JSON.stringify({ items })).items; expect(back(all)).toEqual(all); expect(back([boll, ma, rsi])).toEqual([boll, ma, rsi]);
  expect(back([ma, boll])).toEqual([]); expect(back([rsi, { ...ma, from: { id: rsi.id, line: 'xx' } }])).toEqual([rsi]);
  expect(back([{ ...ma, from: { id: boll.id, line: 'mid' } }, boll])).toEqual([]); const deep = create('MA', all, boll); expect(back([...all, deep])).toEqual(all);
  expect(back([{ ...ma, from: 'high' }])[0]!.from).toBe('high'); expect(back([{ ...ma, from: 'xx' }])[0]!.from).toBeUndefined(); expect(back([{ ...create('ATR', []), from: 'high' }])[0]!.from).toBeUndefined();
});
it('算在脚本的线上：格子、单位、来源名称都跟着脚本，存了再读还在', async () => {
  const { followPine, pineOf } = await import('./indicators.ts'), f = { pine: 's', line: 'p 1', main: false, name: '甲 线' }, ma = create('MA', [], f), up = create('EMA', [ma], ma), rsi = create('RSI', [ma], f), all = [ma, up, rsi];
  expect([paneOf(ma, all), paneOf(up, all), paneOf(rsi, all)]).toEqual(['pine_s', 'pine_s', `ind_${rsi.id}`]); expect(unitOf(ma, all)).toBe('free'); expect(pineOf(up, all)).toEqual(f); expect(nameOf(ma, all)).toContain('甲 线');
  expect(parse(JSON.stringify({ items: all })).items).toEqual(all); expect(parse(JSON.stringify({ items: [{ ...ma, from: { ...f, main: 1 } }] })).items[0]?.from).not.toEqual(expect.objectContaining({ main: 1 }));
  expect(quietOf(all, id => id === 's').sort()).toEqual([ma.id, up.id].sort()); expect(feedOf(up, all, () => ({ outer: 'x', rev: 3 }))).toMatchObject({ code: 'MA', feed: { outer: 'x', rev: 3 } });
  expect(followPine(all, [f])).toBe(all); const now = followPine(all, [{ ...f, main: true, name: '乙' }]); expect(paneOf(now[0]!, now)).toBe('candle_pane'); expect(unitOf(now[0]!, now)).toBe('price');
});
it('撤销删除：放回原来的位置，后来加的和改过的留着', () => {
  const [a, b, c, d, e] = ['a', 'b', 'c', 'd', 'e'].map(id => ({ id, v: 0 })) as [{ id: string; v: number }, ...{ id: string; v: number }[]] as { id: string; v: number }[], old = [a!, b!, c!, d!], changed = { ...a!, v: 1 };
  expect(putBack([changed, d!, e!], old, new Set(['b', 'c']))).toEqual([changed, b, c, d, e]); expect(putBack([b!, c!], [a!, b!, c!], new Set(['a']))).toEqual([a, b, c]); expect(putBack([e!], old, new Set(['c']))).toEqual([c, e]); expect(putBack(old, old, new Set(['b']))).toEqual(old);
});
it('对比品种的指标名字前面带代码；格子数一起算', () => {
  const of = { id: 'x:MARA', code: 'MARA', digits: 2 }, rsi: Added = { ...create('RSI', []), of }, ma: Added = { ...create('MA', [rsi], rsi), of, params: [9] }, over: Added = { ...create('MA', []), of }, all = [rsi, ma, over];
  expect(nameOf(rsi, all)).toMatch(/^MARA RSI /); expect(fullName(ma, all)).toMatch(/^MARA 简单移动平均 9 · RSI /); expect(all.map(a => isOverlay(a, all))).toEqual([false, false, true]);
  expect(crowded('RSI', [], MAX_PANES)).toContain('对比品种'); expect(crowded('MA', [], MAX_PANES)).toBe(''); expect(crowded('RSI', [], MAX_PANES - 1)).toBe('');
});
it('每一个都能收藏，编号不重复、换语言不变，存了读得回来', () => {
  const keys = LIBRARY.map(kitKey); expect(new Set(keys).size).toBe(LIBRARY.length); for (const k of keys) expect(k).toMatch(/^kit:[\w-]{3,}$/);
  const all = ['RSI', ...keys, 'pine:3f2a-9'], back = parse(JSON.stringify({ items: [], favorites: [...all, 'pine:3f2a-9', 'kit:', 'pine:a b', '乱写', 5] })).favorites; expect(back).toEqual(all);
  expect(starKey({ id: 'x', source: LIBRARY[0]!.source })).toBe(keys[0]); expect(starKey({ id: 'x', source: 'plot(close)' })).toBe('pine:x');
});
