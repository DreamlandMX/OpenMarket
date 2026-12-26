import { beforeEach, expect, it, vi } from 'vitest';
import type { Chart } from 'klinecharts';
import { isDrawing, patchDrawings, type Drawing, type DrawingPatch } from '@om/shared';
import { DrawingLayer } from './drawings.ts';
import { DrawingStore } from './drawingStore.ts';
import { constrainPosition, riskReward, simplify } from './marks.ts';
import { align, channelOffset, duration, fibValue, rayEnd, snapping } from './overlays.ts';

// 图表库一加载就要用 window
vi.mock('klinecharts', () => ({ registerOverlay() {}, registerFigure() {}, registerYAxis() {} }));

/** 只记录画线的假图表 */
class FakeChart {
  overlays: any[] = [];
  createOverlay(o: any) { this.overlays.push(...[o].flat()); }
  removeOverlay(f: any) { this.overlays = this.overlays.filter(o => f.id ? o.id !== f.id : o.groupId !== f.groupId); }
  getOverlays(f: any) { return this.overlays.filter(o => f.id ? o.id === f.id : o.groupId === f.groupId); }
  getBarSpace() { return { bar: 10 }; }
  /** 有高度时，最上面是 200，每个像素差 1 */
  height: number | undefined;
  getSize() { return this.height ? { height: this.height } : null; }
  getDataList() { return [{ high: 12, low: 10, timestamp: 90 }, { high: 12, low: 10, timestamp: 100 }]; }
  convertFromPixel(ps: any) { return ps.map((p: any) => ({ timestamp: p.x / 10, value: (this.height ? 200 : 0) - p.y })); }
  convertToPixel(ps: any): any { return Array.isArray(ps) ? ps.map(p => this.convertToPixel(p)) : { x: ps.timestamp * 10, y: ps.value }; }
  /** 圆点所在的画线 */
  shown: string | undefined;
  getChartStore() { return { setClickOverlayInfo: (i: any) => { this.shown = i.overlay?.id; } }; }
  /** 模拟用户画完 */
  finish(points: [number, number][], paneId = 'candle_pane') {
    const o = this.overlays.find(x => !x.points);
    o.points = points.map(([timestamp, value]) => ({ timestamp, value, dataIndex: timestamp }));
    o.onSelected?.(); o.onDrawEnd({ overlay: { ...o, paneId } });
  }
}
let chart: FakeChart, layer: DrawingLayer, store: DrawingStore, disk: Map<string, Drawing[]>, down: boolean, saves: number;
beforeEach(async () => {
  disk = new Map(); down = false; saves = 0; chart = new FakeChart();
  const api = {
    load: async (s: string) => { if (down) throw new Error('断开'); return disk.get(s) ?? []; },
    save: async (s: string, p: DrawingPatch) => { if (down) throw new Error('断开'); saves++; const all = patchDrawings(disk.get(s) ?? [], p); disk.set(s, all); return all; },
  };
  store = new DrawingStore(api, 5); layer = new DrawingLayer(store, () => '#e6b04c');
  layer.attach(chart as unknown as Chart);
  await layer.open('A', 2);
});
const trend = () => { layer.pick('trend'); chart.finish([[1, 10.123], [2, 20]]); };
const saved = (s = 'A') => vi.waitFor(() => { expect(disk.get(s)).toHaveLength(layer.state().count); });

it('画完后保存、选中并回到选择模式', async () => {
  trend(); await saved();
  expect(disk.get('A')![0]).toMatchObject({ tool: 'trend', points: [{ time: 1, value: 10.12 }, { time: 2, value: 20 }] });
  expect(layer.state()).toMatchObject({ tool: null, count: 1, canUndo: true });
  expect(layer.state().selected?.id).toBe(disk.get('A')![0]!.id);
});
it('修改、删除、撤销和重做', () => {
  trend(); layer.style({ color: '#4f9fc0', width: 3 }); layer.remove();
  expect(layer.state().count).toBe(0);
  layer.undo(); expect(chart.overlays[0].extendData).toMatchObject({ color: '#4f9fc0', width: 3 });
  layer.undo(); expect(chart.overlays[0].extendData).toMatchObject({ color: '#e6b04c', width: 1 });
  layer.undo(); expect(chart.overlays).toHaveLength(0);
  layer.redo(); layer.redo(); layer.redo();
  expect(layer.state()).toMatchObject({ count: 0, canRedo: false });
});
it('拖动、删除和撤销后，圆点和工具条指向同一条线', () => {
  trend(); layer.pick('hline'); chart.finish([[1, 5]]);
  const first = chart.overlays.find(o => o.name === 'om_trend');
  first.onPressedMoveStart({ overlay: first });
  expect(chart.shown).toBe(first.id); expect(layer.state().selected?.id).toBe(first.id);
  layer.remove(); expect(chart.shown).toBeUndefined();
  layer.undo(); expect(chart.shown).toBeUndefined(); expect(layer.state()).toMatchObject({ selected: null, count: 2 });
});
it('起点终点重合或画在成交量区域的不算，工具保持可用', async () => {
  layer.pick('trend'); chart.finish([[1, 5], [1, 5]]); await Promise.resolve();
  expect(layer.state()).toMatchObject({ tool: 'trend', count: 0 });
  chart.finish([[1, 5], [2, 6]], 'pane_2'); await Promise.resolve();
  expect(layer.state()).toMatchObject({ tool: 'trend', count: 0 });
  expect(chart.overlays).toHaveLength(1);
});
it('第一下点在成交量区域时重新开始，只是经过不受影响', async () => {
  layer.pick('trend'); const o = chart.overlays[0], live = { paneId: 'pane_2', currentStep: 1 };
  o.onDrawing({ overlay: live }); await Promise.resolve();
  expect(chart.overlays[0].id).toBe(o.id);
  o.onDrawing({ overlay: live }); live.currentStep = 2; await Promise.resolve();
  expect(chart.overlays).toHaveLength(1); expect(chart.overlays[0].id).not.toBe(o.id);
});
it('切换品种后各画各的，画到一半的取消', async () => {
  trend(); await saved(); layer.pick('fib');
  await layer.open('B', 1);
  expect(layer.state()).toMatchObject({ tool: null, count: 0, canUndo: false }); expect(chart.overlays).toHaveLength(0);
  await layer.open('A', 2);
  expect(layer.state().count).toBe(1);
});
it('断开时画的不会丢，恢复后只保存最新的一份', async () => {
  down = true; trend(); trend();
  await vi.waitFor(() => { expect(layer.state().error).toContain('没有保存'); });
  down = false;
  await vi.waitFor(() => { expect(disk.get('A')).toHaveLength(2); expect(layer.state().error).toBe(''); });
  expect(saves).toBe(1);
}, 3000);
it('没读到原来的画线之前不能画', async () => {
  down = true; const opening = layer.open('C', 2);
  layer.pick('trend'); expect(layer.state()).toMatchObject({ tool: null, ready: false });
  down = false; await opening; expect(layer.state().ready).toBe(true);
});
it('斐波那契：起点是 1，终点是 0', () => { expect(fibValue(100, 200, 1)).toBe(100); expect(fibValue(100, 200, 0)).toBe(200); expect(fibValue(100, 200, 0.618)).toBeCloseTo(138.2); });

it('平行通道只存宽度，拖动第三个点后放回起点', async () => {
  layer.pick('channel'); chart.finish([[1, 10], [3, 20], [2, 18]]); await saved();
  expect(disk.get('A')![0]!.points).toEqual([{ time: 1, value: 10 }, { time: 3, value: 20 }, { time: 1, value: 13 }]);
  const o = chart.overlays[0];
  o.onPressedMoveEnd({ overlay: { ...o, points: [{ timestamp: 1, value: 10 }, { timestamp: 3, value: 20 }, { timestamp: 3, value: 23 }] } });
  expect(chart.overlays[0].points[2]).toEqual({ timestamp: 1, value: 13 }); expect(layer.state().canUndo).toBe(true);
  layer.undo(); expect(layer.state().count).toBe(0);
});
it('文字：输入后才算画好，取消或留空不留东西，清空等于删除', async () => {
  const place = async () => { layer.pick('text'); chart.finish([[1, 5]]); await Promise.resolve(); };
  await place(); expect(layer.state()).toMatchObject({ count: 0, tool: null, editing: { tool: 'text' } }); expect(chart.overlays).toHaveLength(0);
  layer.finishEdit(null); await place(); layer.finishEdit('  ');
  expect(layer.state()).toMatchObject({ count: 0, canUndo: false, editing: null });
  await place(); layer.finishEdit(' 支撑 '); layer.finishEdit('重复触发');
  await saved(); expect(disk.get('A')![0]!.text).toBe('支撑'); expect(layer.state().selected?.text).toBe('支撑');
  layer.style({ width: 4 }); layer.edit(); layer.finishEdit('');
  expect(layer.state().count).toBe(0); layer.undo(); expect(layer.state().count).toBe(1);
  layer.pick('trend'); expect(chart.overlays.at(-1).extendData.width).toBe(1);
});
it('尺子不保存，点别处就消失', async () => {
  layer.pick('ruler'); chart.finish([[1, 5], [2, 6]]);
  expect(layer.state()).toMatchObject({ tool: null, measured: true, count: 0, canUndo: false });
  chart.overlays[0].onDeselected(); await Promise.resolve();
  expect(chart.overlays).toHaveLength(0); expect(layer.state().measured).toBe(false); expect(saves).toBe(0);
});
it('射线、通道和时长的计算', () => {
  expect(rayEnd({ x: 0, y: 0 }, { x: 10, y: 10 }, 100, 50)).toEqual({ x: 50, y: 50 });
  expect(rayEnd({ x: 80, y: 20 }, { x: 60, y: 20 }, 100, 50)).toEqual({ x: 0, y: 20 });
  expect(rayEnd({ x: 5, y: 5 }, { x: 5, y: 5 }, 100, 50)).toEqual({ x: 5, y: 5 });
  expect(channelOffset({ x: 5, y: 1 }, { x: 5, y: 9 }, { x: 5, y: 4 })).toBe(3);
  expect(duration(-(26 * 60 + 5) * 6e4)).toBe('1 天 2 小时'); expect(duration(45 * 6e4)).toBe('45 分');
});

it('拖到了重画之前的旧对象时，图上也要更新', () => {
  trend(); const old = chart.overlays[0]; layer.style({ width: 2 });
  old.onPressedMoveEnd({ overlay: { ...old, points: [{ timestamp: 1, value: 11 }, { timestamp: 2, value: 21 }] } });
  expect(chart.overlays[0].points[0].value).toBe(11);
});

it('做多做空的目标和止损不会画到画面外', () => {
  // 看得到的价格是 90 到 20，止损原本是 6
  chart.height = 220; const at = (tool: 'long' | 'short', price: number) => { layer.pick(tool); chart.finish([[1, price]]); return chart.overlays.at(-1).points.map((p: any) => p.value); };
  expect(at('long', 82)).toEqual([82, 90, 78]); expect(at('short', 28)).toEqual([28, 20, 32]); expect(at('long', 50)).toEqual([50, 62, 44]);
  // 点在最边上时至少留一点
  expect(at('long', 90)).toEqual([90, 93, 88.5]);
});
it('做多做空：点一下自动给出目标和止损，拖动时保持合理', async () => {
  layer.pick('long'); chart.finish([[1, 100]]); await saved();
  expect(disk.get('A')![0]!.points).toEqual([{ time: 1, value: 100 }, { time: 19, value: 112 }, { time: 19, value: 94 }]);
  layer.pick('short'); chart.finish([[1, 100]]);
  expect(chart.overlays.at(-1).points.map((p: any) => p.value)).toEqual([100, 88, 106]);
  const at = () => [{ timestamp: 1, value: 100 }, { timestamp: 9, value: 112 }, { timestamp: 9, value: 94 }];
  const move = (i: number, p: object) => { const ps = at(); Object.assign(ps[i]!, p); constrainPosition(ps, i, 1); return ps.map(x => [x.timestamp, x.value]); };
  expect(move(1, { timestamp: 20, value: 90 })).toEqual([[1, 100], [20, 100], [20, 94]]);
  expect(move(2, { timestamp: 0, value: 105 })).toEqual([[1, 100], [1, 112], [1, 100]]);
  expect(move(0, { timestamp: 30, value: 120 })).toEqual([[9, 112], [9, 112], [9, 94]]);
  expect(riskReward(100, 112, 94)).toBe(2); expect(riskReward(100, 112, 100)).toBeNull();
});
it('画笔：连续画，边画边改样式，点一下不算', async () => {
  layer.pick('brush'); expect(layer.state().pen).toMatchObject({ tool: 'brush', width: 2 });
  chart.finish([[1, 1]]); await Promise.resolve(); expect(layer.state().count).toBe(0);
  chart.finish([[1, 1], [2, 2], [3, 3], [4, 1]]);
  expect(layer.state()).toMatchObject({ tool: 'brush', count: 1, selected: null });
  await saved(); expect(disk.get('A')![0]!.points.map(p => p.time)).toEqual([1, 3, 4]);
  layer.style({ width: 4 }); chart.finish([[1, 1], [2, 5]]);
  await saved(); expect(disk.get('A')!.map(d => d.width)).toEqual([2, 4]);
  layer.pick(null); expect(layer.state().pen).toBeNull(); expect(chart.overlays).toHaveLength(2);
});
it('精简手绘的点：直线只留两端，乱画也不超过上限', () => {
  expect(simplify(Array.from({ length: 1000 }, (_, i) => ({ x: i, y: i })))).toEqual([0, 999]);
  const noise = simplify(Array.from({ length: 5000 }, (_, i) => ({ x: i, y: Math.sin(i * i) * 50 })));
  expect(noise.length).toBeLessThanOrEqual(300); expect(noise[0]).toBe(0); expect(noise.at(-1)).toBe(4999);
});

it('路径和多边形：双击多出来的点去掉，点不够就重来', async () => {
  layer.pick('poly'); chart.finish([[1, 1], [9, 90], [9, 91]]); await Promise.resolve();
  expect(layer.state()).toMatchObject({ tool: 'poly', count: 0 });
  layer.pick('path'); chart.finish([[1, 1], [9, 90], [20, 5], [20, 6], [20, 6]]); await saved();
  expect(disk.get('A')![0]!.points).toHaveLength(3); expect(layer.state()).toMatchObject({ tool: null, count: 1 });
});
it('点数固定的工具不会被双击打断', () => {
  const o: any = { points: [], forceComplete: () => { throw new Error('打断'); } };
  layer.pick('hs'); chart.overlays.at(-1).onDrawStart({ overlay: o }); o.forceComplete();
  const p: any = { points: [], forceComplete: 1 }; layer.pick('path'); chart.overlays.at(-1).onDrawStart({ overlay: p }); expect(p.forceComplete).toBe(1);
});
it('平顶平底的第三个点对齐到第二个点的时间', async () => {
  layer.pick('flat'); chart.finish([[1, 10], [5, 20], [3, 8]]); await saved();
  expect(disk.get('A')![0]!.points[2]).toEqual({ time: 5, value: 8 });
});

it('便签：带着示例文字开始编辑，直接回车就保存，取消不留东西', async () => {
  layer.pick('note'); chart.finish([[1, 5]]); await Promise.resolve();
  expect(layer.state().editing?.text).toBe('便签'); layer.finishEdit(null); expect(layer.state().count).toBe(0);
  layer.pick('callout'); chart.finish([[1, 5], [4, 9]]); await Promise.resolve();
  expect(layer.position(layer.state().editing!)).toEqual({ x: 40, y: 9 });
  layer.finishEdit('标注'); await saved(); expect(disk.get('A')![0]).toMatchObject({ tool: 'callout', text: '标注' });
  layer.edit(); layer.finishEdit('标注'); expect(layer.state()).toMatchObject({ count: 1, editing: null });
});

it('锁定：不能改、不能删，全部删除时留下，解锁后恢复', async () => {
  trend(); layer.lock(); trend(); await saved();
  expect(disk.get('A')!.map(d => d.locked)).toEqual([true, undefined]); expect(chart.overlays.map(o => !!o.lock)).toEqual([true, false]);
  chart.overlays[0].onClick(); layer.remove(); layer.style({ width: 4 });
  expect(layer.state()).toMatchObject({ count: 2, free: 1 }); expect(chart.overlays[0].extendData.width).toBe(1);
  layer.clear(); expect(layer.state()).toMatchObject({ count: 1, free: 0 });
  chart.overlays[0].onClick(); layer.lock(); expect(layer.state().selected).not.toHaveProperty('locked'); layer.remove(); expect(layer.state().count).toBe(0);
});
it('锁定全部：已有的和新画的都锁住，文字也不能改', async () => {
  layer.pick('note'); chart.finish([[1, 5]]); await Promise.resolve(); layer.finishEdit('便签');
  layer.toggle('locked'); trend(); expect(chart.overlays.map(o => o.lock)).toEqual([true, true]);
  layer.clear(); expect(layer.state()).toMatchObject({ count: 2, free: 0 });
  chart.overlays[0].onDoubleClick(); expect(layer.state().editing).toBeNull();
  layer.toggle('locked'); expect(chart.overlays.map(o => o.lock)).toEqual([false, false]);
});
it('复制：错开放，副本不锁定，接着贴往下排，不放到未来', () => {
  trend(); layer.lock(); layer.duplicate();
  const at = (i: number) => chart.overlays.at(i).points.map((p: any) => [p.timestamp, p.value]);
  expect(at(-1)).toEqual([[21, -5.88], [22, 4]]); expect(layer.state()).toMatchObject({ count: 2, free: 1 }); expect(layer.state().selected?.id).toBe(chart.overlays.at(-1).id); expect(chart.shown).toBe(chart.overlays.at(-1).id);
  layer.copy(); layer.paste(); layer.paste(); expect(at(-1)[0]).toEqual([61, -37.88]);
  layer.pick('avwap'); chart.finish([[95, 50]]); layer.duplicate(); expect(at(-1)[0][0]).toBe(75);
  layer.undo(); expect(layer.state().count).toBe(5);
});
it('连续画图：接着画，不选中刚画的，同一处的双击不算', async () => {
  layer.toggle('keep'); trend(); await Promise.resolve();
  expect(layer.state()).toMatchObject({ tool: 'trend', count: 1, selected: null }); expect(chart.shown).toBeUndefined();
  chart.finish([[3, 1], [4, 2]]); expect(layer.state().count).toBe(2);
  layer.pick('hline'); chart.finish([[1, 5]]); chart.finish([[1, 5]]); await Promise.resolve();
  expect(layer.state()).toMatchObject({ tool: 'hline', count: 3 });
  layer.pick('note'); chart.finish([[1, 5]]); await Promise.resolve(); layer.finishEdit('一'); expect(layer.state()).toMatchObject({ tool: 'note', count: 4, selected: null });
  chart.finish([[2, 5]]); await Promise.resolve(); layer.finishEdit(null); expect(layer.state()).toMatchObject({ tool: null, count: 4 });
});
it('橡皮擦：点一条删一条，期间拖不动，锁定的不删，可以撤销', async () => {
  trend(); layer.lock(); trend(); trend(); layer.pick('eraser');
  expect(layer.state().selected).toBeNull(); expect(chart.overlays.map(o => o.lock)).toEqual([true, true, true]);
  chart.overlays[0].onClick(); expect(layer.state().count).toBe(3);
  chart.overlays[1].onClick(); await Promise.resolve(); expect(layer.state()).toMatchObject({ count: 2, tool: 'eraser', selected: null }); expect(chart.shown).toBeUndefined();
  layer.undo(); layer.pick(null); expect(chart.overlays.map(o => o.lock)).toEqual([true, false, false]);
});
it('隐藏着画线时选工具会重新显示；开关可以恢复', () => {
  trend(); layer.toggle('hidden'); layer.pick('eraser'); expect(layer.state().hidden).toBe(false); expect(chart.overlays[0].visible).toBe(true);
  store.set({ keep: true, locked: true }); expect(layer.state()).toMatchObject({ keep: true, locked: true, magnet: false, free: 0 });
});

it('两格看同一个品种：画线、撤销都同步，互不覆盖', async () => {
  const other = new FakeChart(), two = new DrawingLayer(store, () => '#000'); two.attach(other as unknown as Chart); await two.open('A', 2);
  trend(); expect(other.overlays).toHaveLength(1); expect(two.state()).toMatchObject({ count: 1, selected: null, canUndo: true });
  two.pick('hline'); other.finish([[3, 5]]); expect(chart.overlays).toHaveLength(2); await saved(); expect(disk.get('A')!.map(d => d.tool)).toEqual(['trend', 'hline']);
  layer.undo(); expect(two.state()).toMatchObject({ count: 1, selected: null }); expect(other.overlays).toHaveLength(1);
  // 一格换走后不再跟着变，再换回来读到的是最新的
  await two.open('B', 2); layer.remove(); trend(); trend(); expect(two.state().count).toBe(0); await saved(); await two.open('A', 2); expect(two.state().count).toBe(layer.state().count);
});
it('换格子时工具跟着走，开关几格一起变，隐藏只管自己', async () => {
  const two = new DrawingLayer(store, () => '#000'); two.attach(new FakeChart() as unknown as Chart); await two.open('B', 2);
  trend(); layer.pick('fib'); expect(layer.leave()).toBe('fib'); expect(layer.state()).toMatchObject({ tool: null, selected: null });
  two.toggle('magnet'); two.toggle('locked'); expect(layer.state()).toMatchObject({ magnet: true, locked: true, free: 0 }); two.toggle('hidden'); expect(layer.state().hidden).toBe(false);
});

it('单独隐藏：图上看不到、不再选中，保存、撤销、重做都对，锁定的也能隐藏', async () => {
  trend(); const a = layer.state().selected!.id; layer.lock(); layer.hide(a); trend(); await saved();
  expect(disk.get('A')!.map(d => d.hidden)).toEqual([true, undefined]); expect(chart.overlays.map(o => o.visible)).toEqual([false, true]);
  layer.select(a); expect(layer.state().selected).toBeNull(); layer.remove(); expect(layer.state().count).toBe(2);
  layer.hide(a); expect(layer.state().items[0]).not.toHaveProperty('hidden'); expect(layer.state().items[0]!.locked).toBe(true);
  layer.undo(); expect(chart.overlays[0].visible).toBe(false); layer.redo(); expect(chart.overlays[0].visible).toBe(true);
  layer.select(a); expect(layer.state().selected?.id).toBe(a); expect(chart.shown).toBe(a); layer.hide(a); expect(layer.state().selected).toBeNull(); expect(chart.shown).toBeUndefined();
  layer.duplicate(layer.state().items[0]!); expect(layer.state().selected).not.toHaveProperty('hidden');
});
it('在列表里指定某一条锁定和删除，锁定的删不掉，全部删除连隐藏的一起删', () => {
  trend(); trend(); trend(); const [a, b, c] = layer.state().items.map(d => d.id) as [string, string, string];
  layer.lock(a); layer.remove(a); layer.remove(b); expect(layer.state().items.map(d => d.id)).toEqual([a, c]); expect(layer.state().selected?.id).toBe(c);
  layer.hide(a); layer.hide(c); expect(layer.state()).toMatchObject({ free: 1, freeHidden: 1 }); layer.clear(); expect(layer.state().items.map(d => d.id)).toEqual([a]);
  layer.lock('没有'); layer.hide('没有'); layer.undo(); expect(layer.state().count).toBe(2);
});
it('两格看同一个品种时，单独隐藏一起变，选中的也取消', async () => {
  const other = new FakeChart(), two = new DrawingLayer(store, () => '#000'); two.attach(other as unknown as Chart); await two.open('A', 2);
  trend(); const id = layer.state().selected!.id; two.select(id); expect(two.state().selected?.id).toBe(id);
  layer.hide(id); expect(other.overlays[0].visible).toBe(false); expect(two.state()).toMatchObject({ selected: null, freeHidden: 1 });
});
it('按住 Ctrl 点选几条，拖一条其他的跟着走，一次撤销全部回去', () => {
  let press = (_: any) => {}; const same = (n: number) => n; (chart as any).getChartStore = () => ({ setClickOverlayInfo() {}, timestampToFloatIndex: same, floatIndexToTimestamp: same, timestampToDataIndex: same, dataIndexToTimestamp: same }); (chart as any).getDom = () => ({ addEventListener: (n: string, f: any) => { if (n === 'pointerdown') press = f; }, removeEventListener() {}, getBoundingClientRect: () => ({ top: 0 }) }); layer.attach(chart as unknown as Chart);
  layer.pick('trend'); chart.finish([[10, 5], [20, 6]]); layer.pick('trend'); chart.finish([[30, 7], [40, 8]]); layer.pick('trend'); chart.finish([[50, 1], [60, 2]]); const own = () => chart.overlays.filter(o => o.name === 'om_trend'), [a, b] = own().map(o => o.id), of = (id: string) => own().find(o => o.id === id)!;
  const click = (id: string, ctrlKey: boolean) => { press({ ctrlKey }); const o = of(id); o.onPressedMoveStart?.({ overlay: o }); o.onClick({ overlay: o }); };
  click(a, false); click(b, true); expect([...layer.state().picked].sort()).toEqual([a, b].sort()); click(b, true); expect(layer.state().picked.size).toBeLessThan(2); click(b, true); expect(layer.state().picked.size).toBe(2);
  press({ ctrlKey: false }); const o = of(b); o.onPressedMoveStart({ overlay: o }); const moved = { ...o, points: [{ timestamp: 35, value: 9 }, { timestamp: 45, value: 10 }] }; o.onPressedMoveEnd({ overlay: moved, figure: { key: 'line' } });
  const at = (id: string) => of(id).points.map((p: any) => [p.timestamp, p.value]); expect([at(a), at(b)]).toEqual([[[15, 7], [25, 8]], [[35, 9], [45, 10]]]); layer.undo(); expect([at(a), at(b)]).toEqual([[[10, 5], [20, 6]], [[30, 7], [40, 8]]]);
});
const PLAIN = { color: '#e6b04c', width: 1, dash: false, text: '', name: '', frames: undefined, locked: false, options: {} }, fill = (id: string, points: any[]) => layer.change(id, { ...PLAIN, points });
it('直接填价格和时间：填不全、两点重合、锁定的不收', () => {
  trend(); const id = layer.state().selected!.id, at = () => layer.state().selected!.points; expect(fill(id, [{ time: 5, value: 1.234 }, { time: 9, value: 3 }])).toBe(''); expect(disk && at()).toEqual([{ time: 5, value: 1.23 }, { time: 9, value: 3 }]);
  expect(fill(id, [{ time: NaN, value: 1 }, { time: 9, value: 3 }])).toContain('没有填完整'); expect(fill(id, [{ time: 9, value: 3 }, { time: 9, value: 3 }])).toContain('同一个位置'); expect(fill('x', [])).toContain('删掉'); layer.undo(); expect(chart.overlays[0].points[0]).toMatchObject({ timestamp: 1, value: 10.12 });
});

/** 能模拟鼠标的图 */
function mouse() {
  const on: Record<string, (e: any) => void> = {}, same = (n: number) => n, raw = chart as any;
  raw.getChartStore = () => ({ setClickOverlayInfo: (i: any) => { chart.shown = i.overlay?.id; }, getHoverOverlayInfo: () => ({ overlay: raw.over ?? null }), timestampToFloatIndex: same, floatIndexToTimestamp: same, timestampToDataIndex: same, dataIndexToTimestamp: same });
  raw.overrideOverlay = (o: any) => { Object.assign(chart.overlays.find(x => x.id === o.id)!, o); };
  raw.getDom = () => ({ addEventListener: (n: string, f: any) => { on[n] = f; }, removeEventListener() {}, getBoundingClientRect: () => ({ top: 0 }) }); layer.attach(chart as unknown as Chart); return (n: string, e: object) => on[n]!({ clientY: 0, ...e });
}
it('按住 Ctrl 拖画线：原来的留着，拖过去的是新的一条，一次撤销', () => {
  const act = mouse(); trend(); const id = layer.state().selected!.id, o = chart.overlays[0], points = [{ timestamp: 5, value: 30 }, { timestamp: 6, value: 40 }]; act('pointerdown', { ctrlKey: true });
  const e = { overlay: { ...o, points }, figure: { key: 'line' } }; o.onPressedMoveStart(e); o.onPressedMoving(e); expect(chart.overlays.map(x => x.id)).toContain(`ghost-${id}`); o.onPressedMoving(e); expect(chart.overlays).toHaveLength(2); o.onPressedMoveEnd(e);
  const [a, b] = layer.state().items; expect(layer.state().count).toBe(2); expect(a).toMatchObject({ id, points: [{ time: 1, value: 10.12 }, { time: 2, value: 20 }] }); expect(b!.id).not.toBe(id); expect(b!.points).toEqual([{ time: 5, value: 30 }, { time: 6, value: 40 }]);
  expect(layer.state().selected?.id).toBe(b!.id); expect(chart.overlays.some(x => String(x.id).startsWith('ghost-'))).toBe(false); layer.undo(); expect(layer.state().count).toBe(1);
  // 拖的是一个点时，照常改这一条
  const p = chart.overlays[0], one = { overlay: { ...p, points }, figure: { key: 'overlay_figure_point_1' } }; act('pointerdown', { ctrlKey: true }); p.onPressedMoveStart(one); p.onPressedMoving(one); p.onPressedMoveEnd(one); expect(layer.state().count).toBe(1);
});
it('方向键挪动：左右一根，上下一点，锁定的不动', () => {
  mouse(); trend(); const at = () => layer.state().items[0]!.points; layer.nudge(1, 0); expect(at()).toEqual([{ time: 2, value: 10.12 }, { time: 3, value: 20 }]); const was = at()[0]!.value; layer.nudge(0, 1); expect(at()[0]!.value).toBeGreaterThan(was); expect(at()[0]!.time).toBe(2);
  layer.lock(); const held = at(); layer.nudge(1, 1); expect(at()).toEqual(held); layer.lock(); layer.pick('hline'); chart.finish([[1, 5]]); const n = layer.state().items; layer.nudge(3, 0); expect(layer.state().items).toBe(n);
});
it('按住 Shift：接近哪个方向就摆成哪个方向', () => {
  expect(align(100, 10)).toEqual([100, 0]); expect(align(5, -80)).toEqual([0, -80]); expect(align(50, -70)).toEqual([50, -50]); expect(align(60, 3, true)).toEqual([60, 60]); expect(align(0, 5, true)).toEqual([0, 5]);
  const act = mouse(); layer.pick('trend'); const pts = [{ timestamp: 1, dataIndex: 1, value: 100 }], p = { timestamp: 21, dataIndex: 21, value: 103 }; act('pointermove', { shiftKey: true, clientY: 103 }); expect(snapping.shift).toBe(true);
  expect(snapping.straight!('trend', pts, 1, p)).toBe(true); expect(p.value).toBe(100); expect(snapping.straight!('long', pts, 1, p)).toBe(false); expect(snapping.straight!('channel', [...pts, ...pts], 2, p)).toBe(false); expect(snapping.straight!('trend', pts, 0, p)).toBe(false);
  act('pointermove', { shiftKey: false }); expect(snapping.shift).toBe(false);
});
it('按住 Shift 点图：空白处开始量，画线上面和正在画时不管', () => {
  mouse(); trend(); (chart as any).over = { name: 'om_trend' }; layer.rule(); expect(layer.state().tool).toBeNull(); (chart as any).over = null; layer.rule(); expect(layer.state().tool).toBe('ruler'); layer.pick('hline'); layer.rule(); expect(layer.state().tool).toBe('hline');
});
it('双击打开设置：一起改算一步，锁着的只改名字，取消时换回原样', () => {
  mouse(); trend(); const d = layer.state().selected!; layer.select('没有'); chart.overlays[0].onDoubleClick(); expect(layer.state()).toMatchObject({ setting: d.id, selected: { id: d.id } }); layer.setup(null); expect(layer.state().setting).toBeNull();
  layer.preview(d.id, { color: '#ff0000', width: 3, dash: true, text: '', options: {} }); expect(chart.overlays[0].extendData).toMatchObject({ color: '#ff0000', width: 3 }); expect(layer.state().items[0]).toBe(d); layer.preview(d.id, null); expect(chart.overlays[0].extendData.width).toBe(1);
  expect(layer.change(d.id, { ...PLAIN, color: '#ff0000', width: 2, name: ' 支撑 ', frames: 'mh', points: [{ time: 3, value: 7 }, { time: 4, value: 8 }] })).toBe(''); expect(layer.state().items[0]).toMatchObject({ color: '#ff0000', width: 2, name: '支撑', frames: 'mh', points: [{ time: 3, value: 7 }, { time: 4, value: 8 }] });
  layer.undo(); expect(layer.state().items[0]).toEqual(d); expect(layer.change(d.id, { ...PLAIN, points: d.points, color: d.color })).toBe(''); expect(layer.state().canRedo).toBe(true);
  expect(layer.change(d.id, { ...PLAIN, points: d.points, width: 4, locked: true })).toBe(''); expect(layer.state().items[0]).toMatchObject({ locked: true, width: 4 });
  expect(layer.change(d.id, { ...PLAIN, points: [], width: 2, name: '锁', locked: true })).toBe(''); expect(layer.state().items[0]).toMatchObject({ locked: true, name: '锁', width: 4, points: d.points });
});
it('图片：先挑再放，按原来的比例放在画面中间', () => {
  mouse(); (chart as any).getSize = () => ({ width: 1000, height: 400 }); layer.pick('image'); expect(layer.state()).toMatchObject({ tool: null, choosing: true }); layer.unchoose(); expect(layer.state().choosing).toBe(false);
  layer.pick('image'); layer.picture('b'.repeat(32), 800, 400); const d = layer.state().selected!; expect(layer.state().choosing).toBe(false); expect(d).toMatchObject({ tool: 'image', image: 'b'.repeat(32) });
  expect(d.points).toEqual([{ time: 30, value: -100 }, { time: 70, value: -300 }]); expect(isDrawing(d)).toBe(true); layer.duplicate(); expect(layer.state().selected!.image).toBe(d.image);
});
it('档位、延长和仓位：存得下、能撤销、去掉就回到默认，选了“以后也这样”新画的跟着用', () => {
  mouse(); trend(); const d = layer.state().selected!, put = (options: object, more: object = {}) => layer.change(d.id, { ...PLAIN, points: d.points, options, ...more }), now = () => layer.state().items[0]!;
  expect(put({ extend: 'left', stats: 'pa', levels: [{ at: 1, on: true, color: '#ffffff' }] }, { text: ' 上升\n趋势 ' })).toBe(''); expect(now()).toMatchObject({ extend: 'left', stats: 'pa', text: '上升 趋势' }); expect(now().levels).toBeUndefined(); expect(chart.overlays[0].extendData).toMatchObject({ extend: 'left', stats: 'pa', text: '上升 趋势' });
  layer.preview(d.id, { ...PLAIN, options: { extend: 'both' } }); expect(chart.overlays[0].extendData).toMatchObject({ extend: 'both', text: undefined }); layer.preview(d.id, null); expect(chart.overlays[0].extendData.extend).toBe('left');
  put({}); expect(Object.keys(now())).not.toContain('extend'); expect(now().text).toBeUndefined(); layer.undo(); expect(now().extend).toBe('left'); trend(); expect(layer.state().selected!.extend).toBeUndefined();
  put({ extend: 'both' }, { always: true }); trend(); expect(layer.state().selected!.extend).toBe('both'); expect(layer.usual('long')).toBeUndefined();
});

it('两个窗口：别处画的马上出现，各画各的都留着，撤销只退自己的', async () => {
  const mine = () => layer.state().items.map(d => d.points[0]!.value), far = (id: string, value: number): Drawing => ({ id, tool: 'hline', points: [{ time: 1, value }], color: null, width: 1, dash: false });
  layer.pick('hline'); chart.finish([[1, 5]]); await saved();
  disk.set('A', [...disk.get('A')!, far('x', 7)]); store.refresh('A'); await vi.waitFor(() => expect(mine()).toEqual([5, 7])); expect(chart.overlays).toHaveLength(2);
  // 没收到通知时也不盖掉别处的
  disk.set('A', [...disk.get('A')!, far('y', 8)]); layer.pick('hline'); chart.finish([[2, 6]]); await vi.waitFor(() => { expect(mine().toSorted()).toEqual([5, 6, 7, 8]); expect(disk.get('A')).toHaveLength(4); });
  layer.undo(); await vi.waitFor(() => expect(disk.get('A')).toHaveLength(3)); expect(mine().toSorted()).toEqual([5, 7, 8]); layer.undo(); await vi.waitFor(() => expect(disk.get('A')!.map(d => d.id)).toEqual(['x', 'y']));
  disk.set('A', [far('y', 9)]); store.refresh(); await vi.waitFor(() => expect(mine()).toEqual([9]));
});
