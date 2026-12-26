import { beforeEach, expect, it, vi } from 'vitest';
vi.mock('klinecharts', () => ({ registerIndicator() {}, registerYAxis() {} }));
import type { Chart } from 'klinecharts';
import type { Instrument, Script } from '@om/shared';
import { ScriptEngine, type Port } from './engine.ts';
import { ScriptShelf, type ScriptApi } from './shelf.ts';
import { aligned, type Kept, type Keeper } from './keep.ts';
import { indexAt } from './paint.ts';
import type { FromWorker, Result, ToWorker } from './result.ts';

const none = () => ({ lines: [], bands: [], boxes: [], labels: [], polys: [], tables: [] }), result = (title: string): Result => ({ strategy: false, title, short: title, main: false, layers: [], drawings: { main: none(), sub: none() }, inputs: [], warnings: [] });
const A = { id: 'hl:BTC', code: 'BTC', name: 'BTC', kind: 'crypto-perp', underlying: 'BTC', priceTick: 1, pricePrecision: 0, volumePrecision: 2, session: '24x7' } as Instrument, S: Script = { id: 'a', source: 's', on: true, hidden: false, inputs: {} };
let early: number[] = [];
let saved: Map<string, Kept>, wait: Promise<void>, keeper: Keeper, last: Extract<ToWorker, { type: 'run' }>, say: (m: FromWorker) => void, times: number[], shown: Set<string>;
const bar = (timestamp: number) => ({ timestamp, open: 1, high: 1, low: 1, close: 1 }), M = 60_000;
beforeEach(() => {
  early = []; saved = new Map(); wait = Promise.resolve(); times = [0, M, 2 * M]; shown = new Set();
  keeper = { get: async k => { await wait; return saved.get(k); }, put: async (k, v) => { saved.set(k, v); }, drop: async id => { for (const k of saved.keys()) if (k.startsWith(`${id} `)) saved.delete(k); } };
});
const open = async (script = S, version = '1') => {
  const chart = { getDataList: () => times.map(bar), getSize: () => ({ height: 500 }), setPaneOptions() {}, getPaneOptions: () => null, overrideIndicator() {}, getIndicators: (f?: { id: string }) => [...shown].filter(id => !f || id === f.id).map(id => ({ id, paneId: id })), createIndicator: (i: { id: string }) => shown.add(i.id), removeIndicator: (i: { id: string }) => shown.delete(i.id) } as unknown as Chart;
  const e = new ScriptEngine(new ScriptShelf({ load: async () => [script], save: async () => ({}), remove: async () => ({}), page: async () => ({ candles: early.map(time => ({ time, open: 1, high: 1, low: 1, close: 1, volume: 1 })), hasMore: false }) } as unknown as ScriptApi, keeper, version), () => '#000', () => { const p: Port = { postMessage: m => { last = m as typeof last; }, terminate() {}, onmessage: null, onerror: null }; say = m => p.onmessage?.({ data: m } as MessageEvent<FromWorker>); return p; });
  e.attach(chart); e.market([A]); await e.load(); e.feed(A, '1m'); return { e, run: () => e.state().runs.a!, done: (title: string, ms = 5000) => say({ type: 'done', id: last.id, ms, result: result(title) }) };
};
const settle = () => new Promise(r => setTimeout(r));

it('重新打开时先显示上次的图，算完换成新的', async () => {
  const one = await open(); await settle(); expect(one.run().result).toBeUndefined(); one.done('旧'); expect(saved.size).toBe(1); shown.clear();
  times.push(3 * M); const two = await open(); await settle(); expect(two.run()).toMatchObject({ busy: true, old: true, first: 0, bars: 3, result: { title: '旧' } }); expect(shown.size).toBe(1);
  say({ type: 'step', id: last.id, done: 0.4 }); expect(two.run()).toMatchObject({ old: true, done: 0.4 });
  two.done('新'); expect(two.run()).toMatchObject({ busy: false, old: undefined, bars: 4, result: { title: '新' } }); expect([...saved.values()][0]!.last).toBe(3 * M);
});
it('代码、参数、程序版本或 K 线对不上时不用', async () => {
  (await open()).done('旧');
  for (const [s, v] of [[{ ...S, source: 'x' }, '1'], [{ ...S, inputs: { n: 1 } }, '1'], [S, '2']] as const) { const t = await open(s, v); await settle(); expect(t.run().result).toBeUndefined(); }
  times = [9 * M, 10 * M]; const t = await open(); await settle(); expect(t.run().result).toBeUndefined();
});
it('读得慢时不盖掉刚算好的；算得快的不存；删除脚本时一起删', async () => {
  (await open()).done('旧'); let go = () => {}; wait = new Promise(r => { go = r; });
  const t = await open(); t.done('新'); go(); await settle(); expect(t.run()).toMatchObject({ old: undefined, result: { title: '新' } });
  t.e.remove('a'); expect(saved.size).toBe(0); (await open()).done('快', 100); expect(saved.size).toBe(0);
});
it('存的图先显示，后台直接算预热过的，不再先算一遍缺历史的', async () => {
  early = [-M]; const one = await open(); await settle(); one.done('缺历史'); expect(saved.size).toBe(0); one.done('准'); expect(saved.size).toBe(1);
  const two = await open(); await settle(); expect(two.run()).toMatchObject({ busy: true, old: true, result: { title: '准' } }); expect(last.warm).toBe(1); two.done('新'); expect(two.run()).toMatchObject({ busy: false, result: { title: '新' } });
});
it('对齐：头尾都要对得上，少一根就不用', () => {
  const at = (ts: number[], v: { first: number; last: number; count: number }) => { const bars = ts.map(bar); return aligned(v, bars, t => indexAt(bars, t)); };
  expect(at([0, 1, 2, 3], { first: 0, last: 2, count: 3 })).toBe(true); expect(at([2, 3, 4], { first: 0, last: 3, count: 4 })).toBe(true);
  expect(at([2, 3, 4], { first: 0, last: 3, count: 3 })).toBe(false); expect(at([0, 1, 3], { first: 0, last: 2, count: 3 })).toBe(false); expect(at([5, 6], { first: 0, last: 4, count: 5 })).toBe(false); expect(at([], { first: 0, last: 1, count: 2 })).toBe(false);
});
it('回放时不拿上次存的图，也不覆盖它', async () => {
  const one = await open(); await settle(); one.done('全部'); expect(saved.size).toBe(1); const was = [...saved.values()][0];
  times.push(3 * M); const two = await open(); two.e.clear(); two.e.feed(A, '1m', undefined, true); await settle(); expect(two.run().result).toBeUndefined(); two.done('回放'); expect(two.run().result?.title).toBe('回放'); expect([...saved.values()]).toEqual([was]);
});
