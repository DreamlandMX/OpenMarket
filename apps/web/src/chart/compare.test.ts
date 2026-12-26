import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Candle, HistoryPage } from '@om/shared';
vi.mock('klinecharts', () => ({ registerIndicator() {}, registerOverlay() {}, registerFigure() {}, registerYAxis() {} }));
const { Compare, changeAt, changeBy, startOf } = await import('./compare.ts'), { alongside, percentRange, rebase } = await import('./axis.ts');

const candle = (time: number, close: number): Candle => ({ time, open: close, high: close, low: close, close, volume: 1 }), bars = (...c: number[]) => c.map((close, i) => ({ timestamp: i, close }));
const settle = () => vi.advanceTimersByTimeAsync(50), item = (id: string, color = 0) => ({ id, hidden: false, color });
beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('requestAnimationFrame', (f: () => void) => setTimeout(f, 1)); vi.stubGlobal('cancelAnimationFrame', clearTimeout); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

function setup(list: { timestamp: number; close: number }[], page: (id: string, interval: string, to?: number) => Promise<HistoryPage>) {
  const chart: any = { list, from: 0, to: list.length, overlays: [] as any[], getDataList() { return this.list; }, getVisibleRange() { return { from: this.from, to: this.to }; }, getOverlays() { return this.overlays; }, createOverlay(o: any) { this.overlays = [o]; }, overrideOverlay() {}, removeOverlay() { this.overlays = []; }, layout() {}, getSize: () => ({ height: 100 }) };
  const live = new Map<string, (c: Candle) => void>(), signals: AbortSignal[] = [], stopped: string[] = [];
  const compare = new Compare({ page: (id, i, to, signal) => { signals.push(signal); return page(id, i, to); }, follow: (id, i, _last, push) => { live.set(id, push); return () => stopped.push(`${id} ${i}`); } }, n => n, () => {}, () => []);
  return { chart, compare, live, signals, stopped, detach: compare.attach(chart), row: (at = -1) => compare.readings(at).rows[0]!, range: () => alongside.get(chart)!.range() };
}

it('按时间对齐，缺的那根没有数值', () => {
  const b = bars(10, 11, 12, 13), closes = new Map([[1, 200], [3, 250]]); expect(startOf(b, closes, 0, 4)).toBe(1); expect([1, 2, 3].map(i => changeAt(b, closes, 1, i))).toEqual([0, undefined, 0.25]);
  expect(changeBy(b, closes, 1, 2)).toBe(0); expect(startOf(b, closes, 2, 3)).toBe(-1);
});
it('价格轴给对比线留地方；左右拖以后百分比窗口不变', () => {
  const r = percentRange({ from: 90, to: 110 }, 100, [80, 150]); expect(r).toMatchObject({ from: 80, to: 150 }); expect(r.realFrom).toBeCloseTo(-20); expect(r.realTo).toBeCloseTo(50);
  const m = rebase(r, 200); expect(m.from).toBeCloseTo(160); expect(m.to).toBeCloseTo(300); expect(m.realTo).toBe(r.realTo); const same = rebase(r, 100); expect(same.from).toBeCloseTo(80); expect(same.to).toBeCloseTo(150);
});
it('涨跌幅从画面最左边算起，拖动后换起点', async () => {
  const t = setup(bars(100, 110, 120, 130), async () => ({ candles: [candle(0, 50), candle(1, 40), candle(2, 60), candle(3, 80)], hasMore: false })); t.compare.set([item('A')], '1h', x => x); await settle();
  expect(t.row().value).toBeCloseTo(0.6); expect(t.compare.readings(-1).main).toBeCloseTo(0.3); expect(t.row(1).value).toBeCloseTo(-0.2); expect(t.range()!.map(v => Math.round(v))).toEqual([80, 160]);
  t.chart.from = 1; expect(t.row().value).toBeCloseTo(1); expect(t.compare.readings(1).main).toBe(0);
});
it('主图往前补，对比也跟着补；没补到之前不画，免得起点算错', async () => {
  const asked: (number | undefined)[] = [], t = setup(bars(1, 2, 3, 4), async (_id, _i, to) => { asked.push(to); return to === undefined ? { candles: [candle(2, 10), candle(3, 20)], hasMore: true } : { candles: [candle(0, 5), candle(1, 6)], hasMore: true }; });
  t.compare.set([item('A')], '1h', x => x); await settle(); expect(asked).toEqual([undefined]); expect(t.row()).toMatchObject({ note: 'loading', value: undefined }); expect(t.range()).toBeNull();
  t.compare.reach(0); await settle(); expect(asked).toEqual([undefined, 2]); expect(t.row().value).toBeCloseTo(3); expect(t.row().since).toBeUndefined();
});
it('上市晚的从第一根有数据的算起，并给出日期', async () => {
  const t = setup(bars(1, 2, 3, 4), async () => ({ candles: [candle(2, 10), candle(3, 15)], hasMore: false })); t.compare.set([item('A')], '1h', x => x); await settle();
  expect(t.row()).toMatchObject({ since: 2, value: 0.5 }); expect(t.row(0).value).toBeUndefined(); t.chart.to = 2; expect(t.row().note).toBe('none');
});
it('回放时，还没放到的走势不影响数值和价格轴', async () => {
  const t = setup(bars(1, 1), async () => ({ candles: [candle(0, 10), candle(1, 11), candle(2, 999), candle(3, 1)], hasMore: false })); t.compare.set([item('A')], '1h', x => x); await settle();
  expect(t.row().value).toBeCloseTo(0.1); expect(t.range()![1]).toBeCloseTo(1.1); t.live.get('A')!(candle(4, 5000)); await settle(); expect(t.row().value).toBeCloseTo(0.1);
});
it('实时更新；换周期或删掉后，旧的停掉，迟到的旧数据不混进来', async () => {
  const waits: ((p: HistoryPage) => void)[] = [], t = setup(bars(1, 1), () => new Promise(r => waits.push(r))); t.compare.set([item('A')], '1h', x => x); t.compare.set([item('A')], '1d', x => x); expect(t.signals[0]!.aborted).toBe(true);
  waits[1]!({ candles: [candle(0, 10), candle(1, 20)], hasMore: false }); await settle(); waits[0]!({ candles: [candle(0, 1), candle(1, 900)], hasMore: false }); await settle(); expect(t.row().value).toBe(1);
  t.live.get('A')!(candle(1, 30)); await settle(); expect(t.row().value).toBe(2); expect(t.chart.overlays).toHaveLength(1);
  t.compare.set([], '1d', x => x); await settle(); expect(t.stopped).toEqual(['A 1d']); expect(t.chart.overlays).toHaveLength(0); expect(t.range()).toBeNull();
});
it('一个品种取不到时只影响它自己，过会儿自动重试', async () => {
  let bad = true; const t = setup(bars(1, 1), async id => { if (id === 'A' && bad) throw new Error('断网'); return { candles: [candle(0, 10), candle(1, 20)], hasMore: false }; }); t.compare.set([item('A'), item('B', 1)], '1h', x => x); await settle();
  const rows = () => t.compare.readings(-1).rows; expect(rows().map(r => [r.error, r.value])).toEqual([['断网', undefined], ['', 1]]); bad = false; await vi.advanceTimersByTimeAsync(3100); expect(rows().map(r => [r.error, r.value])).toEqual([['', 1], ['', 1]]);
});
it('隐藏的不占地方，关掉图后不再取数', async () => {
  const t = setup(bars(1, 1), async () => ({ candles: [candle(0, 10), candle(1, 90)], hasMore: true })); t.compare.set([{ ...item('A'), hidden: true }], '1h', x => x); await settle(); expect(t.range()).toBeNull(); t.detach(); expect(t.stopped).toEqual(['A 1h']);
});

it('砖形图：同一根 K 线拆成几块，对比线不断开', () => {
  const t = 60_000 * 1000, bars = [t, t + 1, t + 2, t + 3_600_000].map(timestamp => ({ timestamp, close: 1 })), closes = new Map([[t, 100], [t + 3_600_000, 110]]);
  expect(bars.map((_, i) => changeAt(bars, closes, 0, i))).toEqual([0, 0, 0, expect.closeTo(0.1, 9)]); expect(startOf(bars, closes, 1, 4)).toBe(1);
});
const axis = { convertToPixel: (v: number) => 1000 - v } as any;
it('画成 K 线：按涨跌幅对齐，涨的空心，跌的实心，范围包住最高最低', async () => {
  const t = setup(bars(100, 100), async () => ({ candles: [{ ...candle(0, 10), open: 9, high: 12, low: 8 }, { ...candle(1, 9), open: 10, high: 10, low: 5 }], hasMore: false })); t.chart.getBarSpace = () => ({ gapBar: 7 }); t.compare.set([{ ...item('A'), candle: true, paint: '#112233' }], '1h', x => x); await settle();
  expect(t.range()).toEqual([50, 120]); const rects = t.compare.lines(i => i * 10, axis, 500).filter(f => f.type === 'rect'); expect(rects.map(f => [(f.styles as any).style, (f.styles as any).color, (f.attrs as any).y, (f.attrs as any).height])).toEqual([['stroke', '#112233', 900, 10], ['fill', '#112233', 900, 10]]);
});
it('价差：可以是负数，写差多少，按自己的高低撑满主图', async () => {
  const t = setup(bars(100, 120, 110), async () => ({ candles: [candle(0, -2), candle(1, 2), candle(2, 0)], hasMore: false })); t.compare.set([item('spread:x:A|x:B')], '1h', x => x); await settle();
  expect(t.row()).toMatchObject({ value: 2, text: '+2.00' }); expect(t.range()).toEqual([100, 120]); expect(t.compare.raw(axis)[0]).toMatchObject({ text: '0.00', y: 890 }); expect(t.compare.table()(1).get('spread:x:A|x:B')).toBe(4);
});
it('指标按它自己的价格算，主图缺的那根也算进去', async () => {
  const line = { id: 'm', code: 'MA', params: [2], colors: [null], width: 1, hidden: false }, t = setup([{ timestamp: 0, close: 100 }, { timestamp: 2, close: 100 }], async () => ({ candles: [candle(0, 10), candle(1, 30), candle(2, 20)], hasMore: false })); t.compare.set([{ ...item('A'), lines: [line] }], '1h', x => x); await settle();
  expect(t.row().lines).toEqual([{ id: 'm', name: 'MA 2', values: [25] }]); expect(t.range()).toEqual([100, 250]); t.live.get('A')!(candle(2, 50)); await settle(); expect(t.row().lines[0]!.values).toEqual([40]); expect(t.row(0).lines[0]!.values).toEqual([]);
  // 换来源以后重算：先是最高价，再是均线的均线
  t.compare.set([{ ...item('A'), lines: [{ ...line, from: 'high' }, { ...line, id: 'n', from: { id: 'm', line: 'v' } }] }], '1h', x => x); await settle(); const { high } = candle(2, 50), before = candle(1, 30).high, first = candle(0, 10).high; expect(t.row().lines.map((l: any) => [l.name, l.values[0]])).toEqual([['MA 2 · 最高价', (before + high) / 2], ['MA 2 · MA 2', ((before + high) / 2 + (first + before) / 2) / 2]]);
});
it('单独一格的指标按它自己的价格算，再按时间对到主图；行情变了只叫图表库重算那一个', async () => {
  const { foreign } = await import('./indicators.ts'), t = setup(bars(1, 2, 3, 4).map(b => ({ ...b, timestamp: b.timestamp * 60_000 })), async () => ({ candles: [candle(0, 10), candle(60_000, 20), candle(180_000, 40)], hasMore: false })), told: any[] = []; t.chart.getIndicators = () => [{}]; t.chart.overrideIndicator = (o: any) => told.push(o);
  const line = { id: 'v', code: 'ROC', params: [1, 1], colors: [null, null], width: 1, hidden: false }, one = { ...item('A'), lines: [line, { ...line, id: 'm', code: 'MA', params: [1], colors: [null] }] }; t.compare.set([one], '1h', x => x); await settle();
  const { key, rev } = t.compare.remote(line), rows = foreign.get(key)!(t.chart.list); expect(rows[1]).toMatchObject({ $open: 20, $close: 20 }); expect(Object.values(rows[1]!)).toContain(100); expect(rows[2]).toEqual({}); expect(Object.values(rows[3]!)).toContain(100);
  // 画在 K 线上的才列在对比那一行
  expect(t.row().lines.map(l => l.id)).toEqual(['m']); expect(told.length).toBeGreaterThan(0); told.length = 0; t.live.get('A')!(candle(180_000, 60)); await settle(); expect(told).toHaveLength(1); expect(told[0].extendData.rows.rev).toBeGreaterThan(rev); expect(Object.values(foreign.get(key)!(t.chart.list)[3]!)).toContain(200);
  told.length = 0; t.compare.draw(); await settle(); expect(told).toEqual([]); t.compare.set([item('A')], '1h', x => x); expect(foreign.has(key)).toBe(false); t.compare.set([one], '1h', x => x); t.detach(); expect(foreign.has(key)).toBe(false);
});
