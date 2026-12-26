import { expect, it, vi } from 'vitest';
vi.mock('klinecharts', () => ({ registerIndicator() {}, registerOverlay() {}, registerFigure() {}, registerYAxis() {} }));
import type { Chart } from 'klinecharts';
import { pairInstrument, type Instrument, type Script } from '@om/shared';
import type { Result } from '../pine/result.ts';
import { scriptReadings } from '../pine/layer.ts';
import { create, readings } from './indicators.ts';
import { added, columnId, csvOf, groupsOf, orderOf, showColumns, lengthOf, windowOf, type Source } from './table.ts';

const D = 86_400_000, bars = Array.from({ length: 30 }, (_, i) => ({ timestamp: i * D, open: 100 + i, high: 103 + i, low: 99 + i, close: 101 + i, volume: 20_000 }));
const I: Instrument = { id: 'hl:BTC', code: 'BTC', name: 'BTC', kind: 'crypto-perp', underlying: 'BTC', priceTick: 0.1, pricePrecision: 1, volumePrecision: 2, session: '24x7' };
const ma = create('MA', []), vol = create('VOL', []), rows = bars.map((_, i) => i < 9 ? {} : { [`x`]: i });
const chart = (list = bars, results: Record<string, object[]> = {}) => ({ getDataList: () => list, getStyles: () => ({ candle: { bar: {} } }), getIndicators: ({ id }: { id: string }) => results[id] ? [{ result: results[id] }] : [] }) as unknown as Chart;
const make = (v: Partial<Source> = {}): Source => ({ chart: chart(), instrument: I, interval: '1d', name: 'BTC', items: [], compared: [], changes: () => new Map(), nameOf: id => id, scripts: [], result: () => undefined, script: () => [], ...v });
const heads = (s: Source) => groupsOf(s).map(g => [g.name, ...g.columns.map(c => c.name)]), texts = (s: Source, at: number, g = 0) => [...groupsOf(s)[g]!.row(at).values()].map(c => c.text);

it('K 线的列：日线只写日期，第一根没有涨跌幅', () => {
  expect(heads(make())).toEqual([['BTC', '时间', '开', '高', '低', '收', '涨跌幅', '成交量']]);
  expect(texts(make(), 1)).toEqual(['1970-01-02', '101.0', '104.0', '100.0', '102.0', '+0.99%', '2.00万']); expect(groupsOf(make())[0]!.row(0).has('change')).toBe(false); expect(groupsOf(make())[0]!.row(99).size).toBe(0);
});
it('指标和左上角的数值一样，还没有值的空着，隐藏的不列', () => {
  const key = groupsOf(make({ items: [ma] }))[1]!.columns[0]!.key, k = chart(bars, { [ma.id]: rows.map(r => 'x' in r ? { [key]: r.x } : {}) }), s = make({ chart: k, items: [ma, { ...vol, hidden: true }] }), g = groupsOf(s)[1]!;
  expect(groupsOf(s)).toHaveLength(2); expect(g.row(3).size).toBe(0); expect(g.row(20).get(key)?.text).toBe(readings(k, ma, 20, 1, [ma]).find(v => v.key === key)!.text);
});
it('成交量不重复列；比值没有成交量，这类指标也不列', () => {
  expect(heads(make({ items: [vol] }))[1]).toEqual(['VOL 5 10 20', 'MA5', 'MA10', 'MA20']);
  expect(heads(make({ instrument: pairInstrument('ratio', I, { ...I, id: 'hl:ETH', code: 'ETH' }), items: [vol, ma] })).map(h => h.at(-1) === '成交量' || h[0]!.startsWith('VOL'))).toEqual([false, false]);
});
it('脚本每条线一列，超过 8 条也全列；水平线、隐藏的和没有数值的不列', () => {
  const plot = (n: number, v = {}) => ({ kind: 'plot', key: `p${n}`, title: `线${n}`, main: false, offset: 0, style: 'line', hidden: false, values: bars.map((_, i) => i < 5 ? NaN : i + n), colors: bars.map(() => '#112233'), ...v });
  const r = { layers: [...Array.from({ length: 10 }, (_, n) => plot(n)), plot(10, { style: 'hline' }), plot(11, { hidden: true }), { kind: 'marks', marks: [] }], main: false, digits: 1 } as unknown as Result, script = { id: 's', source: 'indicator("我的")', on: true, hidden: false } as Script, k = chart();
  const s = make({ chart: k, scripts: [script, { ...script, id: 't' }, { ...script, id: 'u', on: false }], result: id => id === 's' ? r : { ...r, layers: [] }, script: (_, at) => scriptReadings(k, r, 0, at, 1, Infinity) });
  expect(groupsOf(s)).toHaveLength(2); expect(groupsOf(s)[1]!.columns).toHaveLength(10); expect(texts(s, 20, 1)).toHaveLength(10); expect(texts(s, 20, 1)[9]).toBe('29.0'); expect(groupsOf(s)[1]!.row(2).size).toBe(0); expect(scriptReadings(k, r, 0, 20, 1)).toHaveLength(8);
});
it('对比的品种各一列，隐藏的不列', () => {
  const s = make({ compared: [{ id: 'hl:ETH', color: 0, hidden: false }, { id: 'hl:SOL', color: 1, hidden: true }], changes: () => new Map([['hl:ETH', -0.012]]) }); expect(heads(s)[1]).toEqual(['对比', 'hl:ETH']); expect(groupsOf(s)[1]!.row(1).get('hl:ETH')).toEqual({ text: '−1.20%', value: -0.012, tone: 'down' });
});
it('只画看得见的行，两头不越界', () => { expect(windowOf(10_000, 2800, 280, 28)).toEqual({ from: 94, to: 116 }); expect(windowOf(3, 0, 280, 28)).toEqual({ from: 0, to: 3 }); expect(windowOf(3, 9999, 280, 28)).toEqual({ from: 3, to: 3 }); expect(windowOf(0, 0, 280, 28)).toEqual({ from: 0, to: 0 }); });
it('多出几根新的；全是新的就当换了一段', () => { expect(added(bars, 27 * D)).toBe(2); expect(added(bars, 29 * D)).toBe(0); expect(added(bars, -1)).toBe(0); expect(lengthOf('涨a')).toBe(3); });
it('排序：没有数值的在最后，一样大的新的在前', () => { const v = [3, undefined, 5, 3]; expect(orderOf(4, true, i => v[i])).toEqual([2, 3, 0, 1]); expect(orderOf(4, false, i => v[i])).toEqual([3, 0, 2, 1]); });
it('选列：时间总在，整组藏了就不列', () => {
  const g = groupsOf(make({ items: [vol] })), ids = g[1]!.columns.map(c => columnId(g[1]!, c)), left = showColumns(g, new Set(['main time', 'main open', ...ids])); expect(left).toHaveLength(1); expect(left[0]!.columns.map(c => c.name)).toEqual(['时间', '高', '低', '收', '涨跌幅', '成交量']);
});
it('导出：数字不带千分位和单位，涨跌幅写成百分数，名字里的逗号和公式不出错', () => {
  const g = groupsOf(make({ compared: [{ id: 'hl:ETH', color: 0, hidden: false }], changes: at => new Map(at ? [['hl:ETH', -0.012]] : []), nameOf: () => '=ETH,"x"' })), rows = csvOf(g, [1, 0]).split('\r\n');
  expect(rows[0]).toBe('\uFEFF时间,开,高,低,收,涨跌幅（%）,成交量,"对比 =ETH,""x""（%）"'); expect(rows[1]).toBe('1970-01-02,101,104,100,102,0.9901,20000,-1.2'); expect(rows[2]).toBe('1970-01-01,100,103,99,101,,20000,'); expect(rows).toHaveLength(4);
});
