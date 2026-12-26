import { beforeEach, expect, it, vi } from 'vitest';
import type { Chart } from 'klinecharts';
import type { Alert } from '@om/shared';

vi.mock('klinecharts', () => ({ registerOverlay() {}, registerFigure() {}, registerYAxis() {}, registerIndicator() {} }));
vi.hoisted(() => { Object.assign(globalThis, { location: { protocol: 'http:', host: 'x' }, WebSocket: class { static OPEN = 1; } }); });
const { AlertLines, shownAlerts } = await import('./alertLines.ts');
const { chartItems, plusItems, titleParts } = await import('./ChartMenu.tsx');
const { moved } = await import('../lib/alerts.ts');
const { shift } = await import('../ui/Stack.tsx');
const { outline } = await import('../panels/DepthChart.tsx');

const alert = (id: string, value: number, more: Partial<Alert> = {}): Alert => ({ id, symbol: 'hl:BTC', interval: '1h', rule: { kind: 'price', cross: 'any', value }, when: 'once', note: '', sound: true, on: true, created: 1, ...more });
const on = (...a: Parameters<typeof alert>) => ({ alert: alert(...a), on: null });
const scene = (more: object = {}) => ({ interval: '1h' as const, indicators: [], scripts: [], ...more });
class FakeChart { overlays: any[] = []; draws = 0; createOverlay(o: any[]) { this.draws++; this.overlays.push(...o); } removeOverlay(f: any) { this.overlays = this.overlays.filter(o => o.groupId !== f.groupId); } }
let k: FakeChart; beforeEach(() => { k = new FakeChart(); });
const drag = (o: any, value: number) => { o.onPressedMoveStart(); o.onPressedMoveEnd({ overlay: { points: [{ value }] } }); };

it('只画这个品种开着的价格提醒', () => {
  const list = [alert('a', 1), alert('b', 2, { on: false }), alert('c', 3, { symbol: 'hl:ETH' }), alert('d', 4, { rule: { kind: 'script', name: 's', source: 'x', inputs: {}, signal: '' } })];
  expect(shownAlerts(list, 'hl:BTC', scene()).map(a => a.alert.id)).toEqual(['a']);
});
it('拖动后保存新价格；没动不保存；保存失败退回原位；没变化不重画', async () => {
  const move = vi.fn(async (_a: Alert, _v: number) => {}), l = new AlertLines(() => ({ move, edit() {} }), () => '#fff'); l.attach(k as unknown as Chart);
  l.sync([on('a', 100)], 1); l.sync([on('a', 100)], 1); expect(k.draws).toBe(1); expect(k.overlays[0].points).toEqual([{ value: 100 }]);
  drag(k.overlays[0], 100.04); await vi.waitFor(() => expect(k.draws).toBe(2)); expect(move).not.toHaveBeenCalled();
  drag(k.overlays[0], 120.26); expect(move.mock.calls[0]![1]).toBe(120.3); await Promise.resolve(); l.sync([on('a', 120.3)], 1); expect(k.overlays[0].points).toEqual([{ value: 120.3 }]);
  move.mockRejectedValueOnce(new Error('断网')); drag(k.overlays[0], 90); await vi.waitFor(() => expect(k.draws).toBe(4)); expect(k.overlays[0].points).toEqual([{ value: 120.3 }]);
});
it('拖动途中提醒有变化，等放手再画', () => {
  const l = new AlertLines(() => ({ move: async () => {}, edit() {} }), () => '#fff'); l.attach(k as unknown as Chart); l.sync([on('a', 100)], 1);
  k.overlays[0].onPressedMoveStart(); l.sync([on('a', 100), on('b', 50)], 1); expect(k.overlays).toHaveLength(1); k.overlays[0].onPressedMoveEnd({ overlay: { points: [{ value: 100 }] } }); expect(k.overlays).toHaveLength(2);
});
it('右键点中提醒只取一次', () => {
  const l = new AlertLines(() => ({ move: async () => {}, edit() {} }), () => '#fff'); l.attach(k as unknown as Chart); l.sync([on('a', 100)], 1); let stopped = false;
  k.overlays[0].onRightClick({ preventDefault: () => { stopped = true; } }); expect(stopped).toBe(true); expect(l.take()?.id).toBe('a'); expect(l.take()).toBeUndefined();
});
it('改价格时去掉后台自己记的内容', () => expect(moved(alert('a', 1, { hit: 5, bar: 6, error: 'x', until: 9 }), 2)).toEqual({ id: 'a', symbol: 'hl:BTC', interval: '1h', rule: { kind: 'price', cross: 'any', value: 2 }, when: 'once', until: 9, note: '', sound: true, on: true }));
it('空白处的右键菜单', () => {
  const run = { latest: vi.fn(), scale: vi.fn(), axis: vi.fn(), copy: vi.fn(), alert: vi.fn(), setup: vi.fn(), table: vi.fn(), pin: vi.fn(), reset: vi.fn(), paste: null, tree: vi.fn(), clear: null }, items = chartItems({ price: 12.5, scaled: false, away: true }, 2, run);
  expect(items.map(i => [i.label, !!i.off])).toEqual([['重置图表', false], ['回到最新', false], ['恢复自动缩放', true], ['价格坐标', false], ['复制价格 12.50', false], ['在 12.50 建提醒', false], ['粘贴画线', true], ['用表格看数据', false], ['图上内容', false], ['去掉全部指标', true], ['设置', false]]); items[4]!.run(); items[5]!.run(); expect(run.copy).toHaveBeenCalledWith('12.50'); expect(run.alert).toHaveBeenCalledWith(12.5);
  expect(chartItems({ price: undefined, scaled: true, away: false }, 2, run).map(i => !!i.off)).toEqual([false, true, false, false, true, false, false, true, false]);
});
it('面板高度：总和不变，不小于最小高度', () => { expect(shift(300, 200, 50)).toEqual([350, 150]); expect(shift(300, 200, 500)).toEqual([390, 110]); expect(shift(300, 200, -500)).toEqual([110, 390]); });
it('深度曲线是阶梯，画到数据为止', () => {
  const id = (v: number) => v; expect(outline([[9, 2], [7, 5]], 6, id, id)).toEqual({ line: 'M9.0,0.0H9.0V2.0H7.0V5.0H6.0', area: 'M9.0,0.0H9.0V2.0H7.0V5.0H6.0V0.0Z' }); expect(outline([], 6, id, id).line).toBe('');
});
it('加号的菜单：提醒、水平线和复制都用同一个价', () => {
  const run = { alert: vi.fn(), line: vi.fn(), copy: vi.fn() }, items = plusItems(12.5, 2, run); expect(items.map(i => i.label)).toEqual(['在 12.50 建提醒', '在 12.50 画水平线', '复制价格 12.50']);
  items.forEach(i => i.run()); expect(run.alert).toHaveBeenCalledWith(12.5); expect(run.line).toHaveBeenCalledWith(12.5); expect(run.copy).toHaveBeenCalledWith('12.50');
});
it('竖线：点在 K 线上才能锁，锁住后变成解锁', () => {
  const run = { latest: vi.fn(), scale: vi.fn(), axis: vi.fn(), copy: vi.fn(), alert: vi.fn(), setup: vi.fn(), table: vi.fn(), pin: vi.fn(), reset: vi.fn(), paste: null, tree: vi.fn(), clear: null }, spot = { price: 1, scaled: false, away: false, time: 60 }, find = (on: boolean, s: typeof spot | Omit<typeof spot, 'time'> = spot) => chartItems(s, 2, run, on).find(i => i.label.includes('竖线'));
  find(false)!.run(); expect(run.pin).toHaveBeenLastCalledWith(60); expect(find(true)!.label).toBe('解锁竖线'); find(true)!.run(); expect(run.pin).toHaveBeenLastCalledWith(null); expect(find(false, { price: 1, scaled: false, away: false })).toBeUndefined();
});
it('指标提醒：图上有同样的指标、周期也一样才画，画在它的格子里', async () => {
  const { create } = await import('./indicators.ts'), rsi = create('RSI', []), ma = create('MA', [rsi]), over = create('MA', [rsi, ma], rsi), S = { id: 's', source: 'x', inputs: { n: 1 }, on: true, hidden: false }, fed = create('MA', [], { pine: 's', line: 'p', main: false, name: '新名' }), here = scene({ indicators: [rsi, ma, over, fed], scripts: [S] });
  const of = (rule: object, more: Partial<Alert> = {}) => shownAlerts([alert('a', 1, { rule: rule as Alert['rule'], ...more })], 'hl:BTC', here)[0]?.on, r = { kind: 'indicator', code: 'RSI', params: rsi.params, line: 'v', cross: 'up', value: 70 }, feed = { code: 'RSI', params: rsi.params, line: 'v' };
  expect(of(r)).toBe(rsi.id); expect(of(r, { interval: '4h' })).toBeUndefined(); expect(of({ ...r, params: [9] })).toBeUndefined(); expect(of({ ...r, cross: 'rise', bars: 2 })).toBeUndefined();
  const m = { ...r, code: 'MA', params: ma.params }; expect(of(m)).toBeNull(); expect(of({ ...m, line: '$price', value: 'v' })).toBeUndefined(); expect(of({ ...m, feed })).toBe(over.id); expect(of({ ...m, feed, line: '$source' })).toBe(over.id);
  const drawn = { source: 'x', inputs: { n: 1 }, plot: 'p', name: '旧名', main: false }; expect(of({ ...m, feed: drawn })).toBe(fed.id); expect(of({ ...m, feed: { ...drawn, inputs: {} } })).toBeUndefined();
  const plot = { kind: 'plot', name: 'x', source: 'x', inputs: { n: 1 }, line: 'p', cross: 'enter', value: 5, low: 'q', main: false, names: {} }; expect(of(plot)).toBe('pine_s'); expect(of({ ...plot, main: true })).toBeNull(); expect(of({ ...plot, source: 'y' })).toBeUndefined();
});
it('指标提醒拖动时按它自己的刻度换算，可以是零和负数', async () => {
  const move = vi.fn(async () => {}), l = new AlertLines(() => ({ move, edit() {} }), () => '#fff'), a = alert('a', 70, { rule: { kind: 'indicator', code: 'RSI', params: [14], line: 'v', cross: 'up', value: 70 } }), asked: unknown[] = [];
  Object.assign(k, { getIndicators: () => [{ paneId: 'ind_x', yAxisId: 'ind_r', precision: 2 }], convertFromPixel: ([{ y }]: [{ y: number }], spot: unknown) => { asked.push(spot); return [{ value: 50 - y }]; }, overrideOverlay: ({ id, extendData }: any) => { k.overlays.find(o => o.id === id).extendData = extendData; } });
  l.attach(k as unknown as Chart); l.sync([{ alert: a, on: 'r' }], 1); const o = k.overlays[0]; expect([o.name, o.paneId, o.extendData.text]).toEqual(['om_level', 'ind_x', '提醒：RSI 上穿']);
  o.onPressedMoveStart(); o.onPressedMoving({ overlay: o, y: 60.123 }); o.onPressedMoveEnd({ overlay: o }); expect(asked).toEqual([{ paneId: 'ind_x', yAxisId: 'ind_r' }]); expect(move).toHaveBeenCalledWith(a, -10.12, false); expect(moved(a, -10.12).rule).toMatchObject({ value: -10.12 });
});
it('左上角的菜单：勾上的和设置里一样，用不上的点不了', async () => {
  const { USUAL } = await import('./look.ts'), flip = vi.fn(), of = (look: object, has = { us: true, mixed: false }) => titleParts({ ...USUAL, ...look }, has, flip), off = (l: ReturnType<typeof of>) => l.filter(i => i.off).map(i => i.label);
  const all = of({}); expect(all.filter(i => !i.on).map(i => i.label)).toEqual(['24 小时涨跌', '成交量']); expect(all.every(i => i.stay)).toBe(true); expect(off(all)).toEqual([]); all[5]!.run(); expect(flip).toHaveBeenCalledWith('legOhlc');
  expect(off(of({ indName: false }, { us: false, mixed: true }))).toEqual(['开市状态', '成交量', '指标参数']);
});
