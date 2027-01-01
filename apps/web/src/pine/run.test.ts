import { expect, it, vi } from 'vitest';
import { ema, INTERVALS, type Candle, type Instrument } from '@om/shared';
import { fits } from './convert.ts';
import { findInstrument, fromTimeframe, infoOf, pack, ScriptMarket, toTimeframe } from './market.ts';
import { explain } from './messages.ts';
import type { Marks, Plot } from './result.ts';
import { follow, left, runScript, type Fetch } from './run.ts';
import { SAMPLES } from './samples.ts';
import { Stepper } from './step.ts';

const inst = (id: string, code: string, underlying: string): Instrument => ({ id, code, name: code, kind: 'stock-perp', underlying, priceTick: 0.01, pricePrecision: 2, volumePrecision: 2, session: '24x7' });
const NVDA = inst('bitget:NVDAUSDT', 'NVDA', 'NVDA'), BTC: Instrument = { ...inst('binance:BTCUSDT', 'BTC/USDT', 'BTC'), kind: 'crypto-spot' }, HL = inst('hl:BTC', 'BTC', 'BTC'), ALL = [HL, BTC, NVDA];
const candles = (n: number, step: number): Candle[] => { let p = 100; return Array.from({ length: n }, (_, i) => { const open = p; p += Math.sin(i / 7) * 2 + ((i * 7919) % 13 - 6) / 5; return { time: 1_700_006_400_000 + i * step, open, close: p, high: Math.max(open, p) + 0.5, low: Math.min(open, p) - 0.5, volume: 10 + i % 5 }; }); };
const BARS = candles(300, 900_000), none: Fetch = async () => { throw new Error('没有行情'); };
const run = (source: string, inputs: Record<string, unknown> = {}, fetch = none) => runScript({ source, inputs, bars: pack(BARS, '15m'), info: infoOf(NVDA), timeframe: '15' }, fetch);
const head = '//@version=6\nindicator("测试", overlay=true)\n';
const plot = (r: Awaited<ReturnType<typeof run>>, title: string) => r.layers.find((l): l is Plot => l.kind === 'plot' && l.title === title)!;

it('算出来的 EMA 和内置指标一致，改参数后也一致', async () => {
  const src = `${head}n = input.int(9, "周期", minval=1)\nplot(ta.ema(close, n), "E")`, close = BARS.map(b => b.close);
  for (const [inputs, n] of [[{}, 9], [{ n: 21 }, 21], [{ n: 0 }, 9], [{ n: 'x' }, 9], [{ gone: 5 }, 9]] as const) {
    const r = await run(src, inputs), got = plot(r, 'E').values, want = ema(close, n);
    expect(got).toHaveLength(300); expect(got.at(-1)!).toBeCloseTo(want.at(-1)!, 6); expect(got[150]!).toBeCloseTo(want[150]!, 6);
    expect(r.inputs[0]).toMatchObject({ key: 'n', type: 'int', defval: 9, value: n, min: 1 });
  }
});
it('示例都能运行，也都画了东西', async () => {
  const [ribbon, fvg, rsi, ma] = await Promise.all(SAMPLES.map(s => run(s)));
  expect(ma!.backtest!.deals.length).toBeGreaterThan(3); expect(ribbon!.backtest).toBeUndefined();
  expect(ribbon!.main).toBe(true); expect(ribbon!.layers.map(l => l.kind)).toEqual(['plot', 'plot', 'fill', 'marks', 'marks']);
  expect((ribbon!.layers[3] as Marks).marks[0]).toMatchObject({ shape: 'labelup', place: 'belowbar', text: '买' });
  expect(fvg!.drawings.main.boxes.length).toBeGreaterThan(3); expect(fvg!.drawings.main.tables[0]!.rows[0]!.map(c => c?.text)).toContain('上涨缺口');
  expect(rsi!.main).toBe(false); expect(rsi!.short).toBe('RSI+'); expect(rsi!.layers.filter(l => l.kind === 'plot' && l.style === 'hline')).toHaveLength(2);
  expect(rsi!.layers.every(l => !l.main)).toBe(true);
});
it('隐藏、断开、偏移、强制画在 K 线上', async () => {
  const r = await run(`//@version=6\nindicator("a")\nplot(close, "藏", display=display.none)\nplot(close > open ? close : na, "断", style=plot.style_linebr, offset=-3)\nplot(close, "上", force_overlay=true)\nplot(close - open, "柱", style=plot.style_columns, color=close > open ? color.red : na)\nif barstate.islast\n    label.new(bar_index, high, "顶", force_overlay=true)\n    line.new(bar_index - 5, low, bar_index, high)`);
  expect(plot(r, '藏').hidden).toBe(true); expect(plot(r, '断')).toMatchObject({ broken: true, offset: -3 }); expect(plot(r, '断').values.some(Number.isNaN)).toBe(true);
  expect(plot(r, '上').main).toBe(true); expect(plot(r, '柱').main).toBe(false); expect(plot(r, '柱').style).toBe('columns');
  expect(new Set(plot(r, '柱').colors.map(c => c === null))).toEqual(new Set([true, false]));
  expect(r.drawings.main.labels.map(l => l.text)).toEqual(['顶']); expect(r.drawings.sub.lines[0]).toMatchObject({ x2: 299, time: false });
});
it('跨周期、跨品种取数据，取不到的说明原因', async () => {
  const asked: unknown[] = [], day = candles(4, 86_400_000);
  const fetch: Fetch = async (ticker, tf) => { asked.push([ticker, tf]); if (tf === '45') throw new Error('不支持 45 周期'); return { bars: pack(day, '1d'), info: infoOf(NVDA) }; };
  const r = await run(`${head}plot(request.security(syminfo.tickerid, "D", close), "D")\nplot(request.security("BINANCE:BTCUSDT", "45", close), "X")`, {}, fetch);
  expect(asked).toEqual([['NVDAUSDT', 'D'], ['BTCUSDT', '45']]);
  expect(day.some(d => Math.abs(d.close - plot(r, 'D').values.at(-1)!) < 1e-6)).toBe(true); expect(plot(r, 'X').values.every(Number.isNaN)).toBe(true);
  expect(r.warnings).toContain('不支持 45 周期');
});
it('常见错误说成中文，语法错误带行号', async () => {
  const error = async (src: string) => { try { await run(src); return { text: '没有报错' }; } catch (e) { return explain((e as Error).message); } };
  expect((await error('//@version=4\nstudy("x")')).text).toContain('Pine v4');
  expect((await error('study("x")\nplot(close)')).text).toContain('旧版');
  expect((await error('//@version=6\nplot(close)')).text).toContain('缺少 indicator()');
  expect((await error(`${head}plot(clos)`)).text).toContain('“clos”');
  expect((await error(`${head}plot(ta.foo(close, 5))`)).text).toContain('ta.foo');
  expect(await error(`${head}x = = 3`)).toMatchObject({ line: 3 });
  expect(await error('你好，帮我画一条线')).toEqual({ text: '第 1 行用了中文标点“，”，代码里要换成英文标点。', line: 1 });
  expect(await error(`${head}plot(close，1)`)).toMatchObject({ text: expect.stringContaining('中文标点“，”'), line: 3 });
  expect((await error(`${head}画线`)).text).toContain('不是 Pine 代码'); expect((await error(`${head}s = "abc\nplot(close)`)).text).toContain('引号没有成对');
  expect(await error(`${head}plot(close`)).toMatchObject({ text: expect.stringContaining('少了右括号'), line: 3 });
  expect((await error(`${head}import TradingView/ta/7\nplot(close)`)).text).toContain('外部库 TradingView/ta/7');
  expect((await error(`${head}n = 0\nwhile true\n    n += 1\nplot(n)`)).text).toContain('死循环');
  expect((await error(`${head}a = array.new<int>(0)\nplot(array.get(a, 3))`)).text).toContain('只有 0 个元素');
});
it('策略和做不到的功能会提醒', async () => {
  const r = await run('//@version=6\nstrategy("策略", overlay=true)\nplot(close)\nif close > open\n    strategy.entry("L", strategy.long)');
  expect(r).toMatchObject({ strategy: true, title: '策略', main: true }); expect(r.warnings).toEqual([]); expect(r.backtest!.deals.length).toBeGreaterThan(0);
  expect((await run('//@version=6\nstrategy("a", calc_on_every_tick=true)\nplot(close)')).warnings[0]).toContain('收盘后');
  expect((await run(`${head}plot(request.earnings("NASDAQ:AAPL"))\nalertcondition(close > open, "a")`)).warnings).toHaveLength(2);
  expect((await run(`${head}// alert("x")\nplot(close)`)).warnings).toEqual([]);
});
it('周期写法互相转换', () => {
  expect(INTERVALS.map(toTimeframe)).toEqual(['1', '3', '5', '15', '30', '60', '120', '240', '480', '720', 'D', '3D', 'W', 'M']);
  expect(INTERVALS.map(i => fromTimeframe(toTimeframe(i)))).toEqual([...INTERVALS]);
  expect(['1D', '1W', '1M', '', '45', '360', '7000', '2W', 'x'].map(fromTimeframe)).toEqual(['1d', '1w', '1M', undefined, '45m', '6h', undefined, '2w', undefined]);
});
it('按代码找品种：先看当前品种，再看同一家', () => {
  expect(findInstrument('NVDAUSDT', ALL, NVDA)).toBe(NVDA); expect(findInstrument('BTCUSDT', ALL, NVDA)).toBe(BTC); expect(findInstrument('BINANCE:BTCUSDT.P', ALL, HL)).toBe(HL);
  expect(findInstrument('NASDAQ:NVDA', ALL, BTC)).toBe(NVDA); expect(findInstrument('FOO', ALL, NVDA)).toBeUndefined();
});
it('取行情：翻页、截掉多余的、短时间内不重复取', async () => {
  const all = candles(5000, 60_000), get = vi.fn(async (_s: string, _i: string, to?: number) => { const rest = all.filter(c => to === undefined || c.time < to); return { candles: rest.slice(-2000), hasMore: rest.length > 2000 }; });
  const m = new ScriptMarket(get), ask = () => m.bars('BTCUSDT', '1', all[1500]!.time, undefined, ALL, BTC), r = await ask();
  expect(r.bars).toHaveLength(3500 * 7); expect(r.bars[0]).toBe(all[1500]!.time); await ask(); expect(get).toHaveBeenCalledTimes(2);
  await expect(m.bars('FOO', '1', 0, undefined, ALL, BTC)).rejects.toThrow('没有 FOO 的行情');
});
it('参数检查', () => {
  expect(fits({ type: 'int', minval: 1 }, 1.5)).toBe(false); expect(fits({ type: 'string', options: ['a'] }, 'b')).toBe(false); expect(fits({ type: 'color' }, '#fff')).toBe(true); expect(fits({ type: 'bool' }, 1)).toBe(false);
});

/* 只更新最后一根，结果要和从头算完全一样 */
const LIVE: Record<string, string> = {
  指标: 'plot(ta.ema(close, 9), "a")\nplot(ta.rsi(close, 14), "b")\nplot(ta.stdev(close, 20), "c")\nplot(ta.percentrank(close, 50), "d")\nplot(ta.cum(volume), "e")\nplot(ta.barssince(close > open), "f")\nplot(ta.valuewhen(close > open, close, 1), "g")\nplot(ta.vwma(close, 10), "h")\nplot(ta.atr(14), "i")\nplot(ta.pivothigh(3, 3), "j")',
  数组: 'var a = array.new<float>()\na.push(close)\nif a.size() > 280\n    a.shift()\nplot(a.size(), "a")\nplot(a.sum(), "b")',
  矩阵: 'var m = matrix.new<float>(0, 2)\nm.add_row(0, array.from(close, open))\nplot(m.rows(), "a")\nplot(m.get(1 % m.rows(), 0), "b")',
  映射: 'var m = map.new<int, float>()\nm.put(bar_index % 7, nz(m.get(bar_index % 7)) + close)\nplot(m.get(bar_index % 7), "a")',
  自定义类型: 'type T\n    int n = 0\n    array<float> v\nvar t = T.new(0, array.new<float>())\nt.n += 1\nt.v.push(close)\nplot(t.n, "a")\nplot(t.v.size(), "b")',
  函数里的变量: 'f(x) =>\n    var c = 0\n    var a = array.new<float>()\n    c += 1\n    a.push(x)\n    a.size() + c\nplot(f(close), "a")\nplot(f(open), "b")',
  画线: 'var ls = array.new<label>()\nif close > open\n    ls.push(label.new(bar_index, high, str.tostring(close)))\nif ls.size() > 5\n    label.delete(ls.shift())\nvar line l = line.new(0, close, 1, close)\nline.set_xy2(l, bar_index, close)\nbgcolor(close > open ? color.red : na)\nplotshape(close > open, "s")\nbox.new(bar_index, high, bar_index + 1, low)',
  折线和带标签的类型: 'type W\n    array<chart.point> ps\n    label tag\n    line edge\nvar ws = array.new<W>()\nif barstate.isconfirmed and bar_index % 20 == 0 and bar_index > 20\n    for p in polyline.all\n        polyline.delete(p)\n    ws.push(W.new(array.from(chart.point.new(time[9], bar_index[9], low[9]), chart.point.new(time, bar_index, high))))\n    if ws.size() > 3\n        w = ws.shift()\n        label.delete(w.tag)\n        line.delete(w.edge)\n    for [i, w] in ws\n        label.delete(w.tag)\n        w.edge.delete()\n        polyline.new(w.ps, false, false, xloc.bar_time, color.aqua)\n        w.edge := line.new(w.ps.first(), w.ps.last(), xloc.bar_time, color=chart.fg_color)\n        w.tag := label.new(w.ps.last(), str.tostring(i), xloc.bar_time)\nplot(close, "a", offset=5)',
};
it.each(Object.entries(LIVE))('只更新最后一根和从头算一样：%s', async (_, body) => {
  const src = `//@version=6\nindicator("a", overlay=true)\n${body}`, job = (bars: Candle[]) => ({ source: src, inputs: {}, bars: pack(bars, '15m'), info: infoOf(NVDA), timeframe: '15' });
  const seen: number[] = []; const spy = { slow: 0, step: (n: number) => { seen.push(n); } };
  await runScript(job(BARS.slice(0, 280)), none, spy);
  for (let n = 280; n <= 300; n += n < 290 ? 1 : 5) for (const w of [0.98, 1.03, 1]) {
    const bars = BARS.slice(0, n).map((b, i) => i === n - 1 ? { ...b, close: b.close * w, high: b.high * 1.03 } : b), begun = performance.now();
    const quick = JSON.stringify(await runScript(job(bars), none, spy)), took = performance.now() - begun; expect(took).toBeLessThan(2000);
    if (w !== 1.03 && n !== 300) continue;
    vi.resetModules(); const clean = await import('./run.ts'); expect(quick).toBe(JSON.stringify(await clean.runScript(job(bars), none, { slow: Infinity, quick: false })));
  }
});
it('只有最后一根变了或后面多了几根，才接着上次算', () => {
  const p = (n: number, from = 0, last = 1) => pack(BARS.slice(from, n).map((b, i, a) => i === a.length - 1 ? { ...b, close: b.close * last } : b), '15m');
  expect(follow(p(10), p(10, 0, 2))).toHaveLength(70); expect(follow(p(10, 0, 2), p(12))).toHaveLength(84); expect(follow(p(10, 3), p(11))).toHaveLength(56);
  expect(follow(p(10), p(9))).toBeUndefined(); expect(follow(p(10), p(12, 1))).toBeUndefined();
  const fixed = p(12); fixed[3 * 7 + 5]!++; expect(follow(p(10), fixed)).toBeUndefined();
});
it('往前补了历史会重算；太慢的脚本只算最近一段，并说明算了多少根', async () => {
  const src = '//@version=6\nindicator("a")\nvar n = 0\nn += 1\nplot(n, "n")', job = (bars: Candle[], source = src) => ({ source, inputs: {}, bars: pack(bars, '15m'), info: infoOf(NVDA), timeframe: '15' });
  await runScript(job(BARS.slice(100)), none, { slow: 0 }); expect(plot(await runScript(job(BARS), none, { slow: 0 }), 'n').values).toHaveLength(300);
  // 用时超过预算六分之一的脚本，补历史时保留已经算好的
  await runScript(job(BARS.slice(100)), none, { slow: 0, budget: 0.001 }); const kept = await runScript(job(BARS), none, { slow: 0, budget: 0.001 });
  expect(kept.count).toBe(200); expect(kept.first).toBe(BARS[100]!.time); expect(kept.warnings.join()).toContain('最近 200 根');
  const slow = `${src}\ns = 0.0\nfor i = 0 to 60000\n    s += math.sin(i)\nplot(s, "s")`, r = await runScript(job(BARS, slow), none, { budget: 300 });
  expect(r.count).toBeLessThan(300); expect(r.count).toBeGreaterThanOrEqual(50); expect(r.first).toBe(BARS.at(-r.count!)!.time);
  expect(plot(r, 'n').values).toHaveLength(r.count!); expect(r.warnings.join()).toContain(`只算了最近 ${r.count} 根`);
  const again = await runScript(job([...BARS.slice(0, -1), { ...BARS.at(-1)!, close: 1 }], slow), none, { budget: 300 }); expect(again.count).toBe(r.count); expect(plot(again, 'n').values.at(-1)).toBe(r.count);
}, 30_000);

it('每根新 K 线存档时不带着上一份存档，开多久内存都不会一直涨', async () => {
  const chained: boolean[] = [], was = Stepper.prototype._snapshotVarState, spy = vi.spyOn(Stepper.prototype, '_snapshotVarState').mockImplementation(function (this: Stepper, c) { const r = was.call(this, c); chained.push((c as { _varSnapshot?: unknown })._varSnapshot !== undefined); return r; });
  try { const src = '//@version=6\nindicator("a")\nvar a = array.new<float>()\na.push(close)\nplot(a.size(), "a")'; for (let n = 250; n < 260; n++) await runScript({ source: src, inputs: {}, bars: pack(BARS.slice(0, n), '15m'), info: infoOf(NVDA), timeframe: '15' }, none, { slow: 0 }); } finally { spy.mockRestore(); }
  expect(chained.length).toBeGreaterThanOrEqual(10); expect(chained.some(x => x)).toBe(false);
});
it('换了新线程，照上次截到的那根开始算', async () => {
  const bars = pack(BARS, '15m'), job = { source: `${head}plot(bar_index, "n")`, inputs: {}, bars, info: infoOf(NVDA), timeframe: '15' }, from = BARS[100]!.time;
  const r = await runScript({ ...job, cut: { from, brief: false } }, none); expect(r.first).toBe(from); expect(r.count).toBe(200); expect(left().cut).toEqual({ from, brief: false });
  const all = await runScript({ ...job, inputs: { x: 1 } }, none); expect(all.count).toBe(300); expect(left().cut).toBeUndefined();
});
