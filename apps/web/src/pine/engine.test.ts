import { afterEach, beforeEach, expect, it, vi } from 'vitest';
vi.mock('klinecharts', () => ({ registerIndicator() {}, registerYAxis() {} }));
import type { Chart } from 'klinecharts';
import type { Candle, Instrument, Script } from '@om/shared';
import { LIFE, NAP, restless, ScriptEngine, TIMEOUT, type Port } from './engine.ts';
import { still } from './still.ts';
import { ScriptShelf, type ScriptApi } from './shelf.ts';
import { rangeOf } from './layer.ts';
import { bindInputs } from './convert.ts';
import { adapt, indexAt, paint, runsOf, type Frame, type Hit } from './paint.ts';
import type { FromWorker, Plot, Result, ToWorker } from './result.ts';

class Fake implements Port {
  sent: ToWorker[] = []; dead = false; onmessage: ((e: MessageEvent<FromWorker>) => void) | null = null; onerror = null;
  postMessage(m: ToWorker) { this.sent.push(m); } terminate() { this.dead = true; }
  get last() { return this.sent.at(-1) as Extract<ToWorker, { type: 'run' }>; }
  say(m: FromWorker) { this.onmessage?.({ data: m } as MessageEvent<FromWorker>); }
  done(result = RESULT, ms = 100) { this.say({ type: 'done', id: this.last.id, ms, result }); }
}
const empty = () => ({ lines: [], bands: [], boxes: [], labels: [], polys: [], tables: [] });
const line = (values: number[], main = false): Plot => ({ kind: 'plot', key: 'p', title: '', main, offset: 0, style: 'line', broken: false, width: 1, base: 0, dash: '', hidden: false, values, colors: values.map(() => '') });
const RESULT: Result = { strategy: false, title: 't', short: 't', main: false, layers: [line([1, 2, 3])], drawings: { main: empty(), sub: empty() }, inputs: [], warnings: [] };
const A: Instrument = { id: 'hl:BTC', code: 'BTC', name: 'BTC', kind: 'crypto-perp', underlying: 'BTC', priceTick: 1, pricePrecision: 0, volumePrecision: 2, session: '24x7' };
const script = (id: string, v: Partial<Script> = {}): Script => ({ id, source: 's', on: true, hidden: false, inputs: {}, ...v });

let price = 1, passed: object[] = [], ports: Fake[], shown: Map<string, string>, times: number[], api: { [K in keyof ScriptApi]: ReturnType<typeof vi.fn> }, engine: ScriptEngine, shelf: ScriptShelf;
const chart = { getDataList: () => times.map((timestamp, i) => ({ timestamp, open: 1, high: 1, low: 1, close: i === times.length - 1 ? price : 1 })), getSize: () => ({ height: 500 }), setPaneOptions() {}, getPaneOptions: () => null, overrideIndicator(i: object) { passed.push(i); },
  getIndicators: (f?: { id: string }) => [...shown].filter(([id]) => !f || id === f.id).map(([id, paneId]) => ({ id, paneId })), createIndicator: (i: { id: string; paneId: string }) => shown.set(i.id, i.paneId), removeIndicator: (i: { id: string }) => shown.delete(i.id) } as unknown as Chart;
beforeEach(async () => {
  vi.useFakeTimers(); vi.setSystemTime(1.8e12); price = 1; ports = []; shown = new Map(); times = [0, 60_000, 120_000];
  api = { load: vi.fn(async () => [script('a')]), save: vi.fn(async () => ({})), remove: vi.fn(async () => ({})), page: vi.fn(async () => ({ candles: [], hasMore: false })) };
  shelf = new ScriptShelf(api as unknown as ScriptApi); engine = new ScriptEngine(shelf, () => '#000', () => { const p = new Fake(); ports.push(p); return p; });
  engine.attach(chart); engine.market([A]); await engine.load();
});
afterEach(() => { vi.useRealTimers(); });
const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
const run = () => engine.state().runs.a!, /** 每次都动一下价，不动价的话不用重算 */ feed = () => { price++; engine.feed(A, '1m'); };

it('有 K 线后才运行，结果画到自己的格子里', () => {
  expect(ports).toHaveLength(0); feed(); expect(ports[0]!.last).toMatchObject({ type: 'run', source: 's', timeframe: '1' });
  ports[0]!.done(); expect(run()).toMatchObject({ busy: false, ms: 100, bars: 3, pane: true }); expect([...shown]).toEqual([['pine_a', 'pine_a']]); expect(engine.panes()).toBe(1);
});
it('卡住 8 秒就结束线程，改代码后能重新运行', () => {
  feed(); vi.advanceTimersByTime(TIMEOUT - 1); expect(ports[0]!.dead).toBe(false);
  vi.advanceTimersByTime(1); expect(ports[0]!.dead).toBe(true); expect(run().error!.text).toContain('8 秒');
  feed(); vi.advanceTimersByTime(60_000); expect(ports).toHaveLength(1);
  engine.put(script('a', { source: 'fixed' })); expect(ports[1]!.last.source).toBe('fixed'); ports[1]!.done(); expect(run().error).toBeUndefined();
});
it('因为太慢停下的，歇一会儿自己再试，最多两次；代码错的不试', () => {
  feed(); const fail = (error: string) => { const p = ports.at(-1)!; p.say({ type: 'fail', id: p.last.id, error }); }, runs = () => ports.reduce((n, p) => n + p.sent.length, 0);
  fail('STRATEGY_SLOW'); expect(run().error!.text).toContain('算不完'); vi.advanceTimersByTime(19_000); expect(runs()).toBe(1); vi.advanceTimersByTime(1000); expect(runs()).toBe(2); expect(run()).toMatchObject({ busy: true, error: undefined });
  fail('STRATEGY_SLOW'); vi.advanceTimersByTime(120_000); expect(runs()).toBe(3); fail('STRATEGY_SLOW'); vi.advanceTimersByTime(600_000); expect(runs()).toBe(3);
  engine.rerun('a'); expect(runs()).toBe(4); fail('STRATEGY_SLOW'); vi.advanceTimersByTime(20_000); expect(runs()).toBe(5); ports.at(-1)!.done(); expect(run().error).toBeUndefined();
  engine.rerun('a'); fail('x is not a function'); vi.advanceTimersByTime(600_000); expect(runs()).toBe(6);
});
it('等行情的时间不算超时，但最多 1 分钟', async () => {
  api.page.mockReturnValue(new Promise(() => {})); feed(); ports[0]!.say({ type: 'need', id: ports[0]!.last.id, key: 1, ticker: 'BTC', timeframe: 'D' });
  vi.advanceTimersByTime(30_000); expect(ports[0]!.dead).toBe(false); vi.advanceTimersByTime(30_000); expect(run().error!.text).toContain('等了很久');
});
it('一直有进展就不算卡住，但总共最多 1 分钟', () => {
  feed(); const p = ports[0]!; for (let i = 1; i <= 8; i++) { vi.advanceTimersByTime(7000); p.say({ type: 'step', id: p.last.id, done: i / 10 }); }
  expect(p.dead).toBe(false); expect(run()).toMatchObject({ busy: true, done: 0.8 }); vi.advanceTimersByTime(4000); expect(run().error!.text).toContain('算了很久');
});
it('改参数重算时显示进度，旧图先留着；跟着行情重算时不显示', async () => {
  feed(); await flush(); const p = ports[0]!; p.done(); engine.put(script('a', { inputs: { n: 1 } })); p.say({ type: 'step', id: p.last.id, done: 0.5 }); expect(run()).toMatchObject({ done: 0.5, result: RESULT });
  p.done(); expect(run().done).toBeUndefined(); feed(); vi.advanceTimersByTime(1000); p.say({ type: 'step', id: p.last.id, done: 0.5 }); expect(run().done).toBeUndefined();
});
it('只算了最近一段：从那根开始画，往前加载历史不用重算', async () => {
  feed(); await flush(); ports[0]!.done({ ...RESULT, first: 60_000, count: 2 }); expect(run()).toMatchObject({ first: 60_000, bars: 2 });
  times = [-60_000, ...times]; feed(); expect(ports[0]!.sent).toHaveLength(1); await flush(); feed(); vi.advanceTimersByTime(1000); expect(ports[0]!.sent).toHaveLength(2);
});
it('要的品种没有时告诉脚本', async () => {
  feed(); ports[0]!.say({ type: 'need', id: ports[0]!.last.id, key: 7, ticker: 'FOO', timeframe: 'D' }); await vi.advanceTimersByTimeAsync(0);
  expect(ports[0]!.sent.at(-1)).toMatchObject({ type: 'bars', key: 7, error: expect.stringContaining('FOO') });
});
it('实时更新要歇一会儿再算，算得慢就歇得久', async () => {
  feed(); await flush(); ports[0]!.done(RESULT, 1000); for (let i = 0; i < 20; i++) feed();
  vi.advanceTimersByTime(3999); expect(ports[0]!.sent).toHaveLength(1); vi.advanceTimersByTime(1); expect(ports[0]!.sent).toHaveLength(2);
});
it('换品种或周期：清掉旧结果，旧线程迟来的结果不算', () => {
  feed(); const old = ports[0]!, id = old.last.id; engine.clear(); expect(old.dead).toBe(true); engine.feed(A, '1h');
  old.say({ type: 'done', id, ms: 1, result: RESULT }); expect(run().result).toBeUndefined(); expect(ports[1]!.last.timeframe).toBe('60');
});
it('结果对象不交给图表库，免得被合并、残留旧内容', () => {
  feed(); ports[0]!.done(); passed = []; for (const v of [1, 2]) { engine.put(script('a', { inputs: { v } })); ports[0]!.done(); } engine.clear();
  const all = passed.map(p => (p as { extendData: unknown }).extendData); expect(all).toHaveLength(3); expect(all.every(v => typeof v === 'number')).toBe(true); expect(new Set(all).size).toBe(3);
});
it('往前加载历史后，等更早的预热历史到了就重算，旧图先留着', async () => {
  feed(); await flush(); ports[0]!.done(); times = [-60_000, ...times]; feed(); expect(ports[0]!.sent).toHaveLength(1); expect(run().result).toBe(RESULT);
  await flush(); expect(ports[0]!.sent).toHaveLength(2);
});
it('图最左边之前多算 1000 根，只算不画', async () => {
  const early = [-120_000, -60_000].map(time => ({ time, open: 1, high: 1, low: 1, close: 1, volume: 1 }));
  api.page.mockResolvedValue({ candles: early, hasMore: true }); feed(); const p = ports[0]!;
  expect(api.page).toHaveBeenCalledWith('hl:BTC', '1m', 0, expect.any(AbortSignal), 1000); expect(p.last.warm).toBeUndefined(); expect(p.last.bars).toHaveLength(21);
  await flush(); expect(p.sent).toHaveLength(1); p.done(); expect(p.sent).toHaveLength(2); expect(p.last.warm).toBe(2); expect(p.last.bars).toHaveLength(35); expect(p.last.bars[0]).toBe(-120_000);
  p.done({ ...RESULT, first: 0, count: 3, skip: 2 }); expect(run()).toMatchObject({ first: 0, bars: 3 });
  feed(); vi.advanceTimersByTime(1000); expect(p.last.warm).toBe(2);
});
it('脚本用到很长的均线时多取历史，后来加的、改了参数的也一样', async () => {
  const sizes = () => api.page.mock.calls.map(c => c[4]), long = 'indicator("x")\nn = input.int(2584, "EMA")\nplot(ta.ema(close, n))';
  feed(); await flush(); ports[0]!.done(); expect(sizes()).toEqual([1000]);
  engine.put(script('b', { source: long })); await flush(); expect(sizes()).toEqual([1000, 2000]);
  feed(); engine.put(script('b', { source: long, inputs: { n: 9 } })); await flush(); expect(sizes()).toEqual([1000, 2000]);
  engine.feed(A, '5m'); await flush(); expect(sizes()).toEqual([1000, 2000, 2000]);
  engine.put(script('b', { on: false })); engine.put(script('a', { source: 'plot(ta.sma(close, 200))\nx = input.int(100000)' })); engine.feed(A, '1h'); await flush(); expect(sizes().at(-1)).toBe(1000);
  engine.put(script('a', { source: 'plot(ta.sma(close, 200))', inputs: { n: 1500 } })); await flush(); expect(sizes().at(-1)).toBe(2000);
});
it('预热历史没到之前，不用缺历史的结果换掉图', async () => {
  feed(); await flush(); ports[0]!.done(); api.page.mockReturnValue(new Promise(() => {})); times = [-60_000, ...times]; feed(); feed(); vi.advanceTimersByTime(5000); expect(ports[0]!.sent).toHaveLength(1);
});
it('改参数不重开线程；正在算时等算完再算一次', () => {
  feed(); engine.put(script('a', { inputs: { n: 1 } })); expect(ports[0]!.sent).toHaveLength(1); ports[0]!.done();
  expect(ports).toHaveLength(1); expect(ports[0]!.last.inputs).toEqual({ n: 1 });
});
it('移除后清干净；下方格子满了会提示', () => {
  feed(); ports[0]!.done(); engine.put(script('a', { on: false })); expect(shown.size).toBe(0); expect(ports[0]!.dead).toBe(true);
  for (let i = 0; i < 6; i++) shown.set(`x${i}`, `x${i}`);
  engine.put(script('a')); ports[1]!.done(); expect(run().error!.text).toContain('满了'); expect(shown.size).toBe(6);
});
it('保存：连续修改合成一次，失败会重试', async () => {
  api.save.mockRejectedValueOnce(new Error('断开')); for (const n of [1, 2, 3]) engine.put(script('a', { inputs: { n } }));
  await vi.advanceTimersByTimeAsync(400); expect(api.save).toHaveBeenCalledTimes(1); expect(engine.state().error).toContain('断开');
  await vi.advanceTimersByTimeAsync(3000); expect(api.save).toHaveBeenLastCalledWith(script('a', { inputs: { n: 3 } })); expect(engine.state().error).toBe('');
});
it('图上最多 10 个', () => { for (let i = 0; i < 9; i++) expect(engine.put(script(`b${i}`))).toBe(''); expect(engine.put(script('c'))).toContain('10'); });

it('折线分段：颜色变了就分开，空值按类型断开或连上', () => {
  const p = { values: [1, 2, NaN, 4, 5], colors: ['r', 'r', 'r', 'r', 'g'], broken: false };
  expect(runsOf(p, 0, 5)).toEqual([{ color: 'r', at: [0, 1, 3] }, { color: 'g', at: [3, 4] }]);
  expect(runsOf({ ...p, broken: true }, 0, 5)).toEqual([{ color: 'r', at: [0, 1] }, { color: 'g', at: [3, 4] }]);
  expect(runsOf(p, 3, 5)[0]).toEqual({ color: 'r', at: [1, 3] });
});
it('时间换成第几根，超出两头时推算', () => {
  const bars = [0, 10, 20].map(timestamp => ({ timestamp, open: 0, high: 0, low: 0, close: 0 }));
  expect([-20, 0, 10, 15, 20, 40].map(t => indexAt(bars, t))).toEqual([-2, 0, 1, 1, 2, 4]);
});
it('纵轴范围：柱子包含 0，K 线图上的水平线不算', () => {
  const r = { ...RESULT, layers: [{ ...line([5, NaN, 7]), style: 'columns' as const }, { ...line([9999, 9999, 9999], true), style: 'hline' as const }] };
  expect([...rangeOf(r, false, 3).low]).toEqual([0, NaN, 0]); expect([...rangeOf(r, false, 3).high]).toEqual([5, NaN, 7]); expect([...rangeOf(r, true, 3).high]).toEqual([NaN, NaN, NaN]);
});
it('脚本里的柱子也连排，中间一条细线，columns 和 histogram 都是', () => {
  for (const style of ['columns', 'histogram']) {
    const rects: number[][] = [], g = new Proxy({}, { get: (_, k) => k === 'fillRect' ? (...a: number[]) => rects.push(a) : k === 'getTransform' ? () => ({ a: 1.5 }) : () => {}, set: () => true }) as CanvasRenderingContext2D;
    const none = { lines: [], bands: [], boxes: [], labels: [], polys: [], tables: [] }, n = 8, r = { layers: [{ kind: 'plot', key: 'h', title: 'h', main: false, offset: 0, style, broken: false, width: 1, base: 0, dash: '', hidden: false, values: Array.from({ length: n }, (_, i) => i % 3 + 1), colors: Array(n).fill('#26a69a') }], drawings: { main: none, sub: none } } as unknown as Result;
    const bars = Array.from({ length: n }, (_, i) => ({ timestamp: i, open: 1, high: 1, low: 1, close: 1 }));
    paint({ g, width: 100, height: 100, bars, from: 0, to: n, space: 11, shift: 0, x: (i: number) => i * 11, y: (v: number) => 50 - v * 5, theme: {} } as unknown as Frame, r, false);
    expect(rects).toHaveLength(n); for (let i = 1; i < n; i++) expect(rects[i - 1]![0]! + rects[i - 1]![2]! + 1 / 1.5).toBeCloseTo(rects[i]![0]!, 6);
  }
});
it('往后移的线和填充会画到最后一根右边', () => {
  const xs: number[] = [], g = new Proxy({}, { get: (_, k) => k === 'moveTo' || k === 'lineTo' ? (x: number) => xs.push(x) : () => {}, set: () => true }) as CanvasRenderingContext2D;
  const line = (key: string) => ({ kind: 'plot', key, title: key, main: true, offset: 5, style: 'line', broken: false, width: 1, base: 0, dash: '', hidden: false, values: [1, 2, 3, 4], colors: ['#fff', '#fff', '#fff', '#fff'] });
  const none = { lines: [], bands: [], boxes: [], labels: [], polys: [], tables: [] }, r = { layers: [line('a'), line('b'), { kind: 'fill', key: 'f', title: '', main: true, offset: 0, a: 'a', b: 'b', colors: ['#fff', '#fff', '#fff', '#fff'] }], drawings: { main: none, sub: none } } as unknown as Result;
  const bars = [1, 2, 3, 4].map(t => ({ timestamp: t, open: 1, high: 1, low: 1, close: 1 })), frame = { g, width: 100, height: 100, bars, from: 0, to: 20, space: 1, shift: 0, x: (i: number) => i, y: (v: number) => v, theme: {} } as unknown as Frame;
  paint(frame, r, true); expect(Math.max(...xs)).toBe(8); xs.length = 0; r.layers.pop(); paint(frame, r, true); expect(Math.max(...xs)).toBe(8);
});
it('图表文字颜色跟着主题走', () => {
  expect(adapt('#d1d4dc', { ink: '#1b1f20' })).toBe('#1b1f20'); expect(adapt('#d1d4dc80', { ink: '#1b1f20' })).toBe('#1b1f2080'); expect(adapt('#ff0000', { ink: '#1b1f20' })).toBe('#ff0000'); expect(adapt(null, { ink: '#1b1f20' })).toBeNull();
});
it('同一行里没写名字的颜色，用前一个参数的名字', () => {
  const c = (varId: string, title: string, type = 'color', inline: string | undefined = 'w') => ({ id: varId, varId, title, type, inline, defval: '' });
  expect(bindInputs([c('a', 'Waves: ', 'bool'), c('b', 'I', 'bool'), c('bc', '\u2005'), c('d', '', 'color', 'other'), c('e', '颜色')], {}).inputs.map(i => i.title)).toEqual(['Waves:', 'I', 'I 颜色', 'd', '颜色']);
});

const strategy = () => script('a', { source: 'strategy("t")' }), test = () => ({ ...RESULT, main: true, backtest: {} as never });
it('策略：取满历史才算，不含没收盘的，拖动和报价都不重算', async () => {
  const MIN = 60_000, N = 12_000, all = Array.from({ length: N }, (_, i) => ({ time: i * MIN, open: 1, high: 1, low: 1, close: 1, volume: 1 }));
  vi.setSystemTime(N * MIN - 30_000); times = all.slice(-1000).map(c => c.time);
  api.page.mockImplementation(async (_s: string, _i: string, to = Infinity, _a: unknown, limit = 1000) => { const c = all.filter(x => x.time < to).slice(-limit); return { candles: c, hasMore: c[0]!.time > 0 }; });
  engine.put(strategy()); feed(); expect(ports).toHaveLength(0); expect(run().busy).toBe(true);
  for (let i = 0; i < 10; i++) await flush();
  const p = ports[0]!, times7 = (b: Float64Array) => [b.length / 7, b[0]! / MIN, b[b.length - 7]! / MIN]; expect(p.sent).toHaveLength(1);
  expect(times7(p.last.bars)).toEqual([10_000, N - 1 - 10_000, N - 2]); expect(p.last.warm).toBe(9001); p.done(test()); expect(run()).toMatchObject({ busy: false, first: times[0], bars: 999 });
  // 往前加载历史、同一根里的报价
  times = all.slice(-2000).map(c => c.time); feed(); await flush(); feed(); vi.advanceTimersByTime(5000); expect(p.sent).toHaveLength(1);
  // 这根收盘后多等一会儿再算
  vi.setSystemTime(N * MIN + 5000); feed(); vi.advanceTimersByTime(2000); expect(p.sent).toHaveLength(1);
  vi.setSystemTime(N * MIN + 11_000); feed(); vi.advanceTimersByTime(2000); expect(p.sent).toHaveLength(2); expect(times7(p.last.bars)).toEqual([10_000, N - 10_000, N - 1]);
});
it('策略：历史没取到就说明，重新运行会再取', async () => {
  api.page.mockRejectedValue(new Error('断网')); engine.put(strategy()); feed(); await flush(); expect(run().error!.text).toContain('没有取到'); expect(ports).toHaveLength(0);
  api.page.mockResolvedValue({ candles: [], hasMore: false }); engine.rerun('a'); await flush(); expect(ports[0]!.last.bars.length).toBeGreaterThan(0); ports[0]!.done(test()); expect(run().error).toBeUndefined();
});
it('平均 K 线图上，指标用平均后的 K 线，策略用真实价格', async () => {
  vi.setSystemTime(600_000); const real = times.map(time => ({ time, open: 5, high: 9, low: 4, close: 7, volume: 1 })), show = () => engine.feed(A, '1m', () => real), closes = (p: Fake) => [...p.last.bars].filter((_, i) => i % 7 === 5);
  show(); await flush(); expect(closes(ports[0]!)).toEqual([1, 1, 1]);
  engine.put(strategy()); show(); await flush(); expect(closes(ports.at(-1)!)).toEqual([7, 7, 7]);
});
it('换了周期，上一张图没取完的历史就不要了', () => {
  api.page.mockReturnValue(new Promise(() => {})); feed(); const old = api.page.mock.calls[0]![3] as AbortSignal; expect(old.aborted).toBe(false);
  engine.feed(A, '5m'); expect(old.aborted).toBe(true); expect((api.page.mock.calls.at(-1)![3] as AbortSignal).aborted).toBe(false);
});
const second = async (uses: Record<string, boolean>) => { const two = new ScriptEngine(shelf, () => '#000', () => { const p = new Fake(); ports.push(p); return p; }); two.restore(uses); two.attach(chart); two.market([A]); await two.load(); return two; };
it('两格共用代码，各开各的', async () => {
  const two = await second({}); expect(engine.state().scripts[0]!.on).toBe(true); expect(two.state().scripts[0]!.on).toBe(false);
  feed(); two.feed(A, '5m'); expect(ports).toHaveLength(1); expect(two.put({ ...two.state().scripts[0]!, on: true })).toBe(''); expect(ports).toHaveLength(2); expect(two.uses()).toEqual({ a: false });
  // 在一格改代码或参数，另一格也重算；关掉、隐藏只管自己
  engine.put({ ...engine.state().scripts[0]!, source: 'new' }); expect(ports.slice(-2).map(p => [p.last.source, p.last.timeframe])).toEqual([['new', '5'], ['new', '1']]);
  two.put({ ...two.state().scripts[0]!, hidden: true }); expect(engine.state().scripts[0]).toMatchObject({ on: true, hidden: false }); two.put({ ...two.state().scripts[0]!, on: false }); expect(engine.state().scripts[0]!.on).toBe(true);
  two.remove('a'); expect(engine.state().scripts).toEqual([]); expect(engine.uses()).toEqual({});
});
it('几格加起来最多 10 个脚本，存着的太多时后开的先关掉', async () => {
  for (let i = 0; i < 6; i++) expect(engine.put(script(`s${i}`))).toBe('');
  const two = await second(Object.fromEntries(['a', 's0', 's1', 's2', 's3'].map(id => [id, false]))); expect(Object.keys(two.uses()!)).toEqual(['a', 's0', 's1']); expect(two.state().error).toContain('先关掉');
  expect(two.put({ ...two.state().scripts.find(s => s.id === 's5')!, on: true })).toContain('最多'); engine.put({ ...engine.state().scripts[0]!, on: false }); expect(two.put({ ...two.state().scripts.find(s => s.id === 's5')!, on: true })).toBe('');
});
it('别的标签页的脚本不算在这 10 个里，关掉以后不再通知', async () => {
  for (let i = 0; i < 9; i++) expect(engine.put(script(`s${i}`))).toBe('');
  const other = new ScriptEngine(shelf, () => '', () => { const p = new Fake(); ports.push(p); return p; }, {}); other.restore({ a: false, s0: false }); other.attach(chart); await other.load(); expect(Object.keys(other.uses()!)).toEqual(['a', 's0']); expect(other.state().error).toBe('');
  other.quit(); const had = other.state().scripts.length; engine.remove('s0'); expect(other.state().scripts).toHaveLength(had); expect(engine.uses()).not.toHaveProperty('s0');
});
it('回放时脚本、回测历史和大周期都看不到未来', async () => {
  const M = 60_000, H = 60 * M, bar = (time: number): Candle => ({ time, open: 1, high: 1, low: 1, close: 1, volume: 1 }), all = Array.from({ length: 400 }, (_, i) => bar(i * M)); vi.setSystemTime(1000 * H);
  api.page!.mockImplementation(async (_s: string, i: string, to?: number) => ({ candles: (i === '1h' ? Array.from({ length: 900 }, (_, n) => ({ ...bar(n * H), open: 99, high: 99, low: 99, close: 99 })) : all).filter(c => to === undefined || c.time < to), hasMore: false }));
  times = all.slice(100, 150).map(c => c.time); engine.put(script('b', { source: 'strategy("x")' })); engine.feed(A, '1m', undefined, true); await flush(); ports[0]!.done();
  const end = 149 * M, jobs = () => ports.map(p => p.last).filter(j => j.type === 'run'); expect(jobs()).toHaveLength(2);
  for (const j of jobs()) { const opens = Array.from(j.bars).filter((_, i) => i % 7 === 0); expect(Math.max(...opens)).toBe(end); expect(opens).toHaveLength(150); }
  // 2 点 30 分：0 点和 1 点两根走完了，2 点那根只能用图上已有的拼
  const p = ports[0]!, { id } = p.last; p.sent.length = 0; p.say({ type: 'need', id, key: 9, ticker: 'BTC', timeframe: '60', from: 0 } as never);
  await flush();
  const got = p.sent.find(m => m.type === 'bars') as { bars: Float64Array } | undefined; expect(got && Array.from(got.bars)).toEqual([0, H - 1, 99, 99, 99, 99, 1, H, 2 * H - 1, 99, 99, 99, 99, 1, 2 * H, 3 * H - 1, 1, 1, 1, 1, 0]);
});
it('改样子不重算；脚本的线能给别的指标用，重新算过才换版本，移除后取不到', async () => {
  const { outside } = await import('@om/shared'), was = engine.state().scripts[0]!; feed(); expect(engine.line({ pine: 'a', line: 'p' })).toBeUndefined(); ports[0]!.done(); const sent = ports[0]!.sent.length, o = engine.line({ pine: 'a', line: 'p' })!, bars = times.map(timestamp => ({ timestamp, open: 1, high: 1, low: 1, close: 1, volume: 1 }));
  expect(outside.get(o.outer)!(bars)).toEqual([1, 2, 3]);
  engine.put(({ ...was, looks: { p: { color: '#abcdef' } } })); expect(ports[0]!.sent).toHaveLength(sent); expect(run().result!.layers[0]).toMatchObject({ colors: ['#abcdef', '#abcdef', '#abcdef'] }); expect(run().raw).toEqual(RESULT); expect(engine.line({ pine: 'a', line: 'p' })).toEqual(o);
  engine.put(was); expect(run().result).toEqual(RESULT); engine.rerun('a'); ports.at(-1)!.done(); expect(engine.line({ pine: 'a', line: 'p' })!.rev).toBeGreaterThan(o.rev);
  engine.put({ ...was, on: false }); expect(outside.has(o.outer)).toBe(false); expect(engine.line({ pine: 'a', line: 'p' })).toBeUndefined();
});
it('记下每个图形画在哪里，右键能认出是哪一个', () => {
  const g = new Proxy({}, { get: (_, k) => k === 'measureText' ? (t: string) => ({ width: t.length * 10 }) : () => {}, set: () => true }) as CanvasRenderingContext2D, hits: Hit[] = [], none = { lines: [], bands: [], boxes: [], labels: [], polys: [], tables: [] };
  const line = (x1: number, y1: number, x2: number, y2: number) => ({ time: false, x1, y1, x2, y2, extend: 'n', color: '#111111', style: 'solid', width: 1 }), box = { time: false, left: 10, right: 90, top: 80, bottom: 20, extend: 'n', border: '#111111', dash: '', width: 1, fill: null, text: '', ink: null, size: 'small', h: '', v: '', mark: 'box' }, label = { time: false, x: 50, y: 50, place: '', text: '甲乙', color: '#111111', ink: '', style: 'label_center', size: 'normal', mark: 'label' };
  const drawings = { ...none, boxes: [box, { ...box, left: 200, right: 300, mark: 'far' }], lines: [{ ...line(0, 0, 100, 100), mark: 'line' }], labels: [label], bands: [{ a: line(0, 95, 100, 95), b: line(0, 100, 100, 100), color: '#111111', mark: 'band' }] };
  paint({ g, width: 100, height: 100, bars: Array.from({ length: 100 }, (_, i) => ({ timestamp: i, open: 1, high: 1, low: 1, close: 1 })), from: 0, to: 99, space: 1, shift: 0, x: (i: number) => i, y: (v: number) => v, theme: {}, hits } as unknown as Frame, { layers: [], drawings: { main: drawings, sub: none } } as unknown as Result, true);
  const at = (x: number, y: number) => hits.filter(h => h.on(x, y)).sort((a, b) => a.size - b.size).map(h => h.mark); expect(at(50, 52)).toEqual(['line', 'label', 'box']); expect(at(80, 30)).toEqual(['box']); expect(at(40, 97)).toEqual(['band']); expect(at(5, 60)).toEqual([]); expect(at(250, 50)).toEqual([]);
});
it('隐藏的脚本不算，也不多取历史；点开才算，之后跟着行情更新', async () => {
  engine.put(script('a', { hidden: true })); feed(); await flush(); vi.advanceTimersByTime(60_000); expect(ports).toHaveLength(0); expect(api.page).not.toHaveBeenCalled();
  engine.put(script('a')); expect(ports).toHaveLength(1); await flush(); ports[0]!.done(); await flush(); expect(run().result).toBeTruthy(); expect(api.page).toHaveBeenCalledTimes(1);
  const n = ports[0]!.sent.length; feed(); vi.advanceTimersByTime(5000); expect(ports[0]!.sent.length).toBeGreaterThan(n);
});
it('算好以后再隐藏：不再跟着行情重算，再点开时图还在，并补上错过的', async () => {
  feed(); await flush(); ports[0]!.done(); await flush(); vi.advanceTimersByTime(5000); while (run().busy) ports[0]!.done(); engine.put(script('a', { hidden: true }));
  const n = ports[0]!.sent.length; for (let i = 0; i < 20; i++) { feed(); vi.advanceTimersByTime(2000); } expect(ports[0]!.sent).toHaveLength(n);
  engine.put(script('a')); expect(run().result).toBeTruthy(); expect(ports[0]!.sent).toHaveLength(n + 1);
});
it('隐藏着但开着回测或参数窗口时照样算，关掉就停', async () => {
  engine.put(script('a', { hidden: true })); feed(); await flush(); expect(ports).toHaveLength(0);
  const one = engine.hold('a'), two = engine.hold('a'); expect(ports).toHaveLength(1); await flush(); ports[0]!.done(); one(); one(); const n = ports[0]!.sent.length; feed(); vi.advanceTimersByTime(5000); expect(ports[0]!.sent.length).toBeGreaterThan(n); ports[0]!.done();
  two(); const m = ports[0]!.sent.length; for (let i = 0; i < 5; i++) { feed(); vi.advanceTimersByTime(5000); } expect(ports[0]!.sent).toHaveLength(m);
});
it('窗口收起来时不跟着行情重算，回来马上补一次', async () => {
  const page = Object.assign(new EventTarget(), { hidden: false }); vi.stubGlobal('document', page);
  try {
    const e = new ScriptEngine(shelf, () => '#000', () => { const p = new Fake(); ports.push(p); return p; }); e.attach(chart); e.market([A]); await e.load(); e.feed(A, '1m'); await flush(); const p = ports.at(-1)!; p.done(); vi.advanceTimersByTime(60_000); if (e.state().runs.a!.busy) p.done(); const n = p.sent.length;
    page.hidden = true; for (let i = 0; i < 5; i++) { e.feed(A, '1m'); vi.advanceTimersByTime(5000); } expect(p.sent.length).toBe(n);
    page.hidden = false; page.dispatchEvent(new Event('visibilitychange')); expect(p.sent.length).toBe(n + 1); e.quit();
  } finally { vi.unstubAllGlobals(); }
});
it('窗口藏着时算完，期间来了行情也不接着算；策略露出来后，没有新收盘就不重算', async () => {
  const MIN = 60_000, N = 3000, all = Array.from({ length: N }, (_, i) => ({ time: i * MIN, open: 1, high: 1, low: 1, close: 1, volume: 1 })), page = Object.assign(new EventTarget(), { hidden: false }); vi.stubGlobal('document', page);
  const turn = (hidden: boolean) => { page.hidden = hidden; page.dispatchEvent(new Event('visibilitychange')); };
  vi.setSystemTime(N * MIN - 30_000); times = all.slice(-1000).map(c => c.time);
  api.page.mockImplementation(async (_s: string, _i: string, to = Infinity, _a: unknown, limit = 1000) => { const c = all.filter(x => x.time < to).slice(-limit); return { candles: c, hasMore: c[0]!.time > 0 }; });
  try {
    for (const source of ['indicator("i")', 'strategy("t")']) {
      const e = new ScriptEngine(shelf, () => '#000', () => { const p = new Fake(); ports.push(p); return p; }); e.attach(chart); e.market([A]); await e.load(); e.put(script('a', { source })); e.feed(A, '1m'); for (let i = 0; i < 10; i++) await flush();
      const p = ports.at(-1)!, own = source.startsWith('s') ? test() : RESULT, now = Date.now(); for (let last = 0; last !== p.sent.length;) { last = p.sent.length; p.done(own); await flush(); } e.put(script('a', { source, inputs: { n: 1 } })); expect(e.state().runs.a!.result).toBeDefined(); const n = p.sent.length;
      // 正在算的时候窗口藏起来，又来了行情
      turn(true); e.feed(A, '1m'); p.done(own); await flush(); for (let i = 0; i < 5; i++) { e.feed(A, '1m'); vi.advanceTimersByTime(1000); } expect(p.sent.length, source).toBe(n);
      vi.setSystemTime(now); turn(false); vi.advanceTimersByTime(1000); expect(p.sent.length, source).toBe(own.strategy || source.startsWith('s') ? n : n + 1);
      if (source.startsWith('s')) { // 藏着时收了一根：露出来补一次，只补一次
        turn(true); e.feed(A, '1m'); vi.setSystemTime(N * MIN + 11_000); turn(false); vi.advanceTimersByTime(3000); expect(p.sent).toHaveLength(n + 1); p.done(own); vi.advanceTimersByTime(3000); expect(p.sent).toHaveLength(n + 1);
        // 藏起来时改了参数，再显示要重算
        const s = e.state().scripts[0]!; e.put({ ...s, hidden: true }); e.put({ ...s, hidden: true, inputs: { n: 2 } }); e.put({ ...s, hidden: false, inputs: { n: 2 } }); expect(p.sent).toHaveLength(n + 2);
      }
      e.quit(); vi.setSystemTime(now);
    }
  } finally { vi.unstubAllGlobals(); }
});
it('隐藏时改了代码，旧图不留着', async () => { feed(); await flush(); ports[0]!.done(); engine.put(script('a', { hidden: true })); engine.put(script('a', { hidden: true, source: 'new' })); expect(run().result).toBeUndefined(); engine.put(script('a', { source: 'new' })); expect(ports.at(-1)!.last.source).toBe('new'); });
const fresh = async (uses: Record<string, boolean> = { a: false }, away = false) => { const e = new ScriptEngine(shelf, () => '#000', () => { const p = new Fake(); ports.push(p); return p; }); e.restore(uses); e.attach(chart); e.market([A]); e.away(away); await e.load(); return e; };
const settle = async (p: Fake) => { for (let i = 0; i < 4; i++) { await flush(); if (p.last && !p.dead) p.done(); } };
it('没在看的标签页：预先打开时不算脚本，看过的两分钟后关线程，图留着，回来接着算', async () => {
  const e = await fresh({ a: false }, true); e.feed(A, '1m'); await flush(); vi.advanceTimersByTime(NAP * 2); expect(ports).toHaveLength(0); expect(e.state().runs.a?.busy).toBeFalsy();
  e.away(false); expect(ports).toHaveLength(1); const p = ports[0]!; await settle(p); expect(e.state().runs.a!.result).toBeTruthy();
  e.away(true); const n = p.sent.length; for (let i = 0; i < 5; i++) { e.feed(A, '1m'); vi.advanceTimersByTime(10_000); } expect(p.sent).toHaveLength(n); expect(p.dead).toBe(false);
  vi.advanceTimersByTime(NAP); expect(p.dead).toBe(true); expect(e.state().runs.a!.result).toBeTruthy();
  e.away(false); expect(ports).toHaveLength(2); expect(ports[1]!.last.source).toBe('s'); expect(e.state().runs.a!.result).toBeTruthy(); ports[1]!.done(); expect(e.state().runs.a!.busy).toBe(false); e.quit();
});
it('总开关关着时一个脚本也不算，点了再算，先藏起来的不算', async () => {
  const two = { a: false, b: false }; shelf.scripts = [script('a'), script('b')]; still.set(true);
  try {
    const e = await fresh(two), off = e.hold('a'); expect(still.wanted()).toBe(false); e.feed(A, '1m'); await flush(); vi.advanceTimersByTime(60_000); for (let i = 0; i < 3; i++) e.feed(A, '1m'); await flush();
    expect(ports).toHaveLength(0); expect(still.wanted()).toBe(true); expect(e.state().runs.a?.busy).toBeFalsy(); off();
    e.put({ ...e.state().scripts.find(s => s.id === 'b')!, hidden: true }); still.set(false); expect(still.wanted()).toBe(false); await flush(); expect(ports).toHaveLength(1); await settle(ports[0]!); expect(e.state().runs.a!.result).toBeTruthy(); expect(e.state().runs.b?.result).toBeUndefined(); e.quit();
  } finally { still.set(false); }
});
it('没在看的标签页和藏着的脚本，不算被总开关拦下', async () => { still.set(true); try { const e = await fresh({ a: true }); e.feed(A, '1m'); await flush(); const f = await fresh({ a: false }, true); f.feed(A, '1m'); await flush(); expect(still.wanted()).toBe(false); e.quit(); f.quit(); } finally { still.set(false); } });
it('两分钟内切回来，线程还在，不用重开', async () => {
  const e = await fresh(); e.feed(A, '1m'); const p = ports[0]!; await settle(p); e.away(true); e.feed(A, '1m'); vi.advanceTimersByTime(NAP - 30_000); e.away(false); expect(p.dead).toBe(false); expect(ports).toHaveLength(1); expect(e.state().runs.a!.busy).toBe(false); expect(p.sent.at(-1)!.type).toBe('run'); e.quit();
});
it('回放着的、别处在用的，没在看也不关', async () => {
  const e = await fresh(); e.feed(A, '1m', undefined, true); const p = ports[0]!; await settle(p); e.away(true); vi.advanceTimersByTime(NAP * 3); expect(p.dead).toBe(false); e.quit();
  const f = await fresh(), off = f.hold('a'); f.feed(A, '1m'); const q = ports.at(-1)!; await settle(q); f.away(true); vi.advanceTimersByTime(NAP * 3); expect(q.dead).toBe(false); off(); vi.advanceTimersByTime(NAP + 40_000); expect(q.dead).toBe(true); f.quit();
});
it('窗口收起来两分钟后关线程，露出来再接着算', async () => {
  const page = Object.assign(new EventTarget(), { hidden: false }); vi.stubGlobal('document', page);
  try {
    const e = await fresh(); e.feed(A, '1m'); const p = ports[0]!; await settle(p); page.hidden = true; e.feed(A, '1m'); vi.advanceTimersByTime(NAP + 40_000); expect(p.dead).toBe(true);
    page.hidden = false; page.dispatchEvent(new Event('visibilitychange')); expect(ports).toHaveLength(2); e.quit();
  } finally { vi.unstubAllGlobals(); }
});
it('同时最多算三个，算完一个再上一个；等行情的让出位子，人在等的排前面', async () => {
  const ids = ['a', 'b', 'c', 'd', 'e'], uses = Object.fromEntries(ids.map(id => [id, false])); api.load.mockResolvedValue(ids.map(id => script(id, { source: id }))); shelf = new ScriptShelf(api as unknown as ScriptApi); const e = await fresh(uses), src = () => ports.map(p => p.last.source);
  e.feed(A, '1m'); expect(src()).toEqual(['a', 'b', 'c']); expect(e.state().runs.e!.busy).toBe(true); vi.advanceTimersByTime(TIMEOUT - 100); expect(e.state().runs.e!.error).toBeUndefined();
  api.page.mockReturnValue(new Promise(() => {})); ports[0]!.say({ type: 'need', id: ports[0]!.last.id, key: 1, ticker: 'BTC', timeframe: '60' }); await flush(); expect(src()).toEqual(['a', 'b', 'c', 'd']);
  e.put({ ...e.state().scripts[4]!, on: false }); ports[1]!.done(); expect(src()).toHaveLength(4); expect(e.state().runs.e).toBeUndefined(); e.quit(); expect(ports.every(p => p.dead)).toBe(true);
  const f = await fresh(uses); f.feed(A, '1m'); expect(ports).toHaveLength(7); f.quit();
});
it('开久了换新线程；什么都没留着又要等很久的，算完就关；截到哪根要告诉新线程', async () => {
  const e = await fresh(); (price++, e.feed(A, '1m')); const p = ports[0]!; await settle(p); p.say({ type: 'done', id: -1, ms: 1, result: RESULT }); vi.advanceTimersByTime(LIFE + 30_000); expect(p.dead).toBe(true); expect(e.state().runs.a!.result).toBeTruthy();
  (price++, e.feed(A, '1m')); vi.advanceTimersByTime(3000); const q = ports[1]!; expect(q.dead).toBe(false); q.say({ type: 'done', id: q.last.id, ms: 4000, result: RESULT, kept: false, cut: { from: 60_000, brief: false } }); expect(q.dead).toBe(true);
  (price++, e.feed(A, '1m')); vi.advanceTimersByTime(16_100); const r = ports[2]!; expect(r.last.cut).toEqual({ from: 60_000, brief: false }); r.done(); e.put({ ...e.state().scripts[0]!, inputs: { n: 9 } }); expect(ports.at(-1)!.last.cut).toBeUndefined(); e.quit();
});

it('价格没动就不重算；看成交量、看时间或取别的行情的脚本照样算', async () => {
  feed(); await flush(); const go = () => { vi.advanceTimersByTime(5000); return ports.at(-1)!.sent.length; }; ports[0]!.done(); await flush(); go(); const n = ports[0]!.sent.length; if (run().busy) ports[0]!.done(); const was = go(); engine.feed(A, '1m'); expect(go()).toBe(was); feed(); expect(go()).toBe(was + 1); expect(n).toBeGreaterThan(0);
  expect(restless('plot(close)')).toBe(false); for (const x of ['plot(volume)', 'ta.vwap(close)', 'ta.obv']) expect(restless(x)).toBe(true); for (const x of ['request.security("A", "D", close)', 'plot(timenow)', 'varip int n = 0']) expect(restless(x, true)).toBe(true); expect(restless('ta.sma(close, 3)', true)).toBe(false);
});

it('回测的历史没取到，过一会儿自己再试', async () => {
  const s = script('a', { source: 'strategy("x")' }); api.load.mockResolvedValue([s]); const e = new ScriptEngine(new ScriptShelf(api as unknown as ScriptApi), () => '#000', () => { const p = new Fake(); ports.push(p); return p; }); e.attach(chart); e.market([A]); await e.load();
  api.page.mockRejectedValue(new Error('断网')); e.feed(A, '1m'); await vi.advanceTimersByTimeAsync(0); await flush(); expect(e.state().runs.a!.error!.text).toContain('没有取到'); const n = api.page.mock.calls.length; await vi.advanceTimersByTimeAsync(20_000); expect(api.page.mock.calls.length).toBeGreaterThan(n);
});
it('先放上次存的图、又没有更早的历史：还是要重新算一遍，不能一直停在旧图', async () => {
  const s = script('a'), v = { version: '', source: 's', inputs: '{}', result: RESULT, first: 0, count: 3, last: 120_000 }; let bars = (_: object) => {}; api.page.mockReturnValue(new Promise(r => { bars = r; }));
  const sh = new ScriptShelf(api as unknown as ScriptApi, { get: async () => v, put: async () => {} } as never); api.load.mockResolvedValue([s]); v.version = sh.version; const e = new ScriptEngine(sh, () => '#000', () => { const p = new Fake(); ports.push(p); return p; }); e.attach(chart); e.market([A]); await e.load();
  e.feed(A, '1m'); await flush(); expect(e.state().runs.a).toMatchObject({ old: true }); const sent = () => ports.reduce((n, p) => n + p.sent.length, 0), n = sent(); bars({ candles: [], hasMore: false }); await flush(); vi.advanceTimersByTime(1000); expect(sent()).toBeGreaterThan(n);
});
