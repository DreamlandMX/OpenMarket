import { expect, it } from 'vitest';
import { canFeed, compute, ema, feedLines, mainLine, PRICES, type Feed, DATA_INDICATORS, highest, indicatorOf, INDICATORS, isZeroLine, paramOk, rma, sma } from './indicators.ts';
import { profile, spans, valueArea } from './profile.ts';

const bar = (close: number, high = close, low = close, open = close, volume = 1, timestamp = 0) => ({ timestamp, open, high, low, close, volume });
/** 看起来像行情的固定数据 */
const market = Array.from({ length: 400 }, (_, i) => {
  const c = 100 + 10 * Math.sin(i / 9) + 4 * Math.sin(i * 1.7), o = 100 + 10 * Math.sin((i - 1) / 9) + 4 * Math.sin((i - 1) * 1.7);
  return bar(c, Math.max(c, o) + 1 + Math.cos(i) ** 2, Math.min(c, o) - 1 - Math.sin(i) ** 2, o, 1000 + 500 * Math.sin(i * 2.3), i * 9e5);
});
const run = (code: string, bars = market, params?: number[]) => { const d = indicatorOf(code)!; return compute(d, bars, params ?? d.params.map(p => p.value)); };
const closes = (...v: number[]) => v.map(x => bar(x));

it('均线：手工核对，开头不够时没有值', () => {
  expect(sma([1, 2, 3, 4], 2)).toEqual([NaN, 1.5, 2.5, 3.5]);
  expect(ema([1, 2, 3, 7], 3)).toEqual([NaN, NaN, 2, 4.5]);
  expect(rma([NaN, 3, 3, 3, 6], 3)).toEqual([NaN, NaN, NaN, 3, 4]);
});
it('区间最高：和逐个比较的结果一致', () => {
  const x = [NaN, NaN, ...market.map(b => Math.round(b.close))];
  for (const n of [1, 2, 7, 50, 500]) expect(highest(x, n)).toEqual(x.map((_, i) => i - 2 < n - 1 ? NaN : Math.max(...x.slice(i - n + 1, i + 1))));
});
it('RSI：和逐步推算的结果一致，只涨是 100，只跌是 0', () => {
  // Wilder 原书的算法：先取前 14 次涨跌的平均，之后逐根平滑
  let up = 0, down = 0; const n = 14, out: number[] = [];
  market.forEach((b, i) => {
    if (!i) return; const d = b.close - market[i - 1]!.close, u = Math.max(d, 0), w = Math.max(-d, 0);
    if (i <= n) { up += u / n; down += w / n; } else { up = (up * (n - 1) + u) / n; down = (down * (n - 1) + w) / n; }
    if (i >= n) out[i] = 100 - 100 / (1 + up / down);
  });
  const got = run('RSI'); expect(got[13]).toEqual({});
  for (const i of [14, 15, 100, 399]) expect(got[i]!.v).toBeCloseTo(out[i]!, 9);
  expect(run('RSI', closes(1, 2, 3, 4), [2]).at(-1)!.v).toBe(100); expect(run('RSI', closes(4, 3, 2, 1), [2]).at(-1)!.v).toBe(0);
});
it('MACD：柱子是 DIF 减 DEA，不乘 2', () => {
  const g = run('MACD'), x = g.at(-1)!; expect(x.hist).toBeCloseTo(x.dif! - x.dea!, 12);
  expect(g[24]).toEqual({}); expect(g[25]!.dif).toBeDefined(); expect(g[32]!.dea).toBeUndefined(); expect(g[33]!.dea).toBeDefined();
});
it('布林带、唐奇安、ATR、肯特纳：手工核对', () => {
  const b = run('BOLL', closes(1, 2, 3, 4), [4, 2]).at(-1)!; expect(b.mid).toBe(2.5); expect(b.up).toBeCloseTo(2.5 + 2 * Math.sqrt(1.25)); expect(b.low).toBeCloseTo(2.5 - 2 * Math.sqrt(1.25));
  expect(run('DC', [bar(5, 9, 4), bar(5, 6, 2), bar(5, 7, 3)], [2]).at(-1)).toEqual({ up: 7, mid: 4.5, low: 2 });
  // 跳空时按前收盘算：第二根 12 - 5 = 7
  expect(run('ATR', [bar(5, 6, 4), bar(11, 12, 10)], [2]).at(-1)!.v).toBe(4.5);
  expect(run('KC', [bar(5, 6, 4), bar(5, 6, 4)], [2, 3, 2]).at(-1)).toEqual({ up: 11, mid: 5, low: -1 });
});
it('KDJ、WR、随机 RSI：位置计算和没有波动时', () => {
  expect(run('WR', [bar(5, 10, 0), bar(8, 10, 0)], [2]).at(-1)!.v).toBeCloseTo(-20);
  const k = run('KDJ', [bar(8, 10, 0)], [1, 3, 3])[0]!; expect(k.k).toBeCloseTo(60); expect(k.d).toBeCloseTo(160 / 3); expect(k.j).toBeCloseTo(3 * 60 - 2 * 160 / 3);
  expect(run('WR', closes(3, 3), [2]).at(-1)!.v).toBe(-50);
  run('STOCHRSI').slice(40).forEach(x => { expect(x.k).toBeGreaterThanOrEqual(-1e-9); expect(x.k).toBeLessThanOrEqual(100 + 1e-9); });
});
it('CCI 和 DMI：和按定义直接算的一致', () => {
  const n = 20, i = 200, t = market.map(b => (b.high + b.low + b.close) / 3), w = t.slice(i - n + 1, i + 1), m = w.reduce((a, b) => a + b) / n, dev = w.reduce((a, b) => a + Math.abs(b - m), 0) / n;
  expect(run('CCI')[i]!.v).toBeCloseTo((t[i]! - m) / (0.015 * dev), 9);
  // 每根都抬高 1：没有向下的动能，趋势最强
  const up = run('DMI', Array.from({ length: 60 }, (_, x) => bar(10 + x, 11 + x, 9 + x))).at(-1)!;
  expect(up.plus).toBeCloseTo(50); expect(up.minus).toBe(0); expect(up.adx).toBeCloseTo(100);
});
it('SAR：一直涨时在下方，跌破后翻到上方', () => {
  const up = Array.from({ length: 12 }, (_, i) => bar(10 + i, 10.5 + i, 9.5 + i)), all = [...up, bar(8, 12, 7)], g = run('SAR', all);
  expect(g[0]).toEqual({}); expect(g[1]!.v).toBeLessThanOrEqual(9.5);
  g.slice(1, 12).forEach((x, i) => expect(x.v).toBeLessThan(up[i + 1]!.low)); expect(g.at(-1)!.v).toBeGreaterThanOrEqual(21.5);
});
it('超级趋势：每根只有一边，翻转和突破对应', () => {
  const g = run('SUPERTREND').slice(9); let flips = 0;
  g.forEach((x, i) => { expect('up' in x).not.toBe('down' in x); const c = market[i + 9]!.close; if (x.up !== undefined) expect(c).toBeGreaterThanOrEqual(x.up); else expect(c).toBeLessThanOrEqual(x.down!); if (i && 'up' in x !== 'up' in g[i - 1]!) flips++; });
  expect(flips).toBeGreaterThan(3);
});
it('VWAP：每天 UTC 0 点重新开始，没有成交时用价格', () => {
  const g = run('VWAP', [bar(10, 10, 10, 10, 1, 0), bar(20, 20, 20, 20, 3, 6e4), bar(50, 50, 50, 50, 2, 864e5), bar(7, 7, 7, 7, 0, 2 * 864e5)]);
  expect(g.map(x => x.v)).toEqual([10, 17.5, 50, 7]);
});
it('成交量类：手工核对', () => {
  const b = [bar(10, 10, 10, 10, 5), bar(11, 11, 11, 11, 2), bar(9, 9, 9, 9, 3), bar(9, 9, 9, 9, 4)];
  expect(run('OBV', b, [2]).map(x => x.v)).toEqual([0, 2, -1, -1]);
  expect(run('VR', b, [4, 1]).at(-1)!.v).toBeCloseTo(100 * (2 + 4.5) / (3 + 4.5));
  expect(run('MFI', b, [3]).at(-1)!.v).toBeCloseTo(100 - 100 / (1 + 22 / 27));
  expect(run('CMF', [bar(3, 4, 0, 1, 10), bar(4, 4, 0, 1, 10)], [2]).at(-1)!.v).toBeCloseTo(0.75);
  expect(run('PSY', b, [4, 1]).at(-1)!.v).toBe(25);
});
it('全部指标：没有重复，参数合理，任何长度都不报错，也不出现无效数字', () => {
  expect(new Set(INDICATORS.map(d => d.code)).size).toBe(98);
  const flat = Array.from({ length: 200 }, (_, i) => bar(5, 5, 5, 5, 0, i * 6e4));
  for (const d of INDICATORS) {
    d.params.forEach(p => expect(paramOk(p, p.value), d.code).toBe(true)); expect(new Set(d.lines.map(l => l.key)).size).toBe(d.lines.length);
    const full = run(d.code).at(-1)!; for (const l of d.lines) if (d.code !== 'SUPERTREND' && !(d.code === 'SQZ' && l.key !== 'v')) expect(full[l.key], `${d.code} ${l.key}`).toBeTypeOf('number');
    for (const bars of [[], market.slice(0, 1), market.slice(0, 5), flat]) expect(run(d.code, bars), d.code).toHaveLength(bars.length);
    // 参数全部取最小时也能算
    expect(compute(d, market, d.params.map(p => p.min)).at(-1), d.code).not[d.lines.length ? 'toEqual' : 'toBeUndefined']({} as never);
    // 新增一根不改变以前的值，不会偷看未来
    const some = run(d.code, market.slice(0, 300)); expect(run(d.code)[250], d.code).toEqual(some[250]);
  }
});
it('参数检查', () => {
  const n = indicatorOf('MA')!.params[0]!; expect([1, 500].every(v => paramOk(n, v))).toBe(true);
  for (const v of [0, 501, 1.5, NaN, '5', null]) expect(paramOk(n, v)).toBe(false);
});
it('VWAP 通道、本周、本月和枢轴点：手工核对', () => {
  const day = 864e5, one = (c: number, v: number, t: number) => bar(c, c, c, c, v, t);
  const g = run('VWAPB', [one(10, 1, 0), one(20, 3, 6e4)], [1, 2]).at(-1)!, w = Math.sqrt((1 * 7.5 ** 2 + 3 * 2.5 ** 2) / 4);
  expect(g.v).toBe(17.5); expect(g.up1).toBeCloseTo(17.5 + w); expect(g.low2).toBeCloseTo(17.5 - 2 * w);
  // 1970-01-04 是周日，05 是周一
  expect(run('VWAPW', [one(10, 1, 3 * day), one(20, 1, 4 * day), one(40, 1, 5 * day)]).map(x => x.v)).toEqual([10, 20, 30]);
  expect(run('VWAPM', [one(10, 1, 29 * day), one(20, 1, 30 * day), one(40, 1, 31 * day)]).map(x => x.v)).toEqual([10, 15, 40]);
  const v = run('PIVOT', [bar(10, 12, 8, 9, 1, 0), bar(11, 13, 9, 9, 1, 6e4), bar(20, 20, 20, 20, 1, day)]).at(-1)!;
  for (const [k, want] of Object.entries({ p: 32 / 3, r1: 64 / 3 - 8, s1: 64 / 3 - 13, r2: 32 / 3 + 5, s2: 32 / 3 - 5 })) expect(v[k], k).toBeCloseTo(want, 9);
});
it('累积派发、正负成交量指数、多条均线、均线通道、均势：手工核对', () => {
  expect(run('AD', [bar(3, 4, 0, 1, 10), bar(0, 4, 0, 1, 10)]).map(x => x.v)).toEqual([5, -5]);
  const b = [bar(10, 10, 10, 10, 5), bar(11, 11, 11, 11, 2), bar(22, 22, 22, 22, 9)]; expect(run('NVI', b, [1]).at(-1)!.v).toBeCloseTo(1100); expect(run('PVI', b, [1]).at(-1)!.v).toBeCloseTo(2000);
  expect(run('MAS', closes(1, 2, 3), [1, 2, 3, 1, 1]).at(-1)).toEqual({ n0: 3, n1: 2.5, n2: 2, n3: 3, n4: 3 }); expect(run('EMAS').at(-1)!.n2).toBeCloseTo(run('EMA').at(-1)!.v!);
  expect(run('ENV', closes(100), [1, 10]).at(-1)!.up).toBeCloseTo(110); expect(run('BOP', [bar(3, 4, 0, 1)], [1])[0]!.v).toBe(0.5);
});

const fed = (code: string, feed: Feed, bars = market, params?: number[]) => { const d = indicatorOf(code)!; return compute(d, bars, params ?? d.params.map(p => p.value), feed); };
const able = INDICATORS.filter(d => canFeed(d.code));
it('能换来源的指标只看收盘价，别的都变了结果也一样', () => {
  const other = market.map((b, i) => ({ ...b, open: i, high: 1e4, low: 1, volume: i * 7 }));
  for (const d of able) expect(run(d.code, other), d.code).toEqual(run(d.code));
});
it('RSI 上的均线：和手工平均一样，从够数的那根开始', () => {
  const rsi = run('RSI').map(r => r['v'] ?? r[indicatorOf('RSI')!.lines[0]!.key]), line = indicatorOf('RSI')!.lines[0]!.key, key = indicatorOf('MA')!.lines[0]!.key, from = rsi.findIndex(v => v !== undefined);
  const got = fed('MA', { code: 'RSI', params: [14], line }, market, [9]);
  got.forEach((r, i) => { if (i < from + 8) return expect(r).toEqual({}); let s = 0; for (let j = i - 8; j <= i; j++) s += rsi[j]!; expect(r[key]).toBeCloseTo(s / 9, 8); });
});
it('MACD 信号线就是 DIF 的 EMA；套两层和一层层算一样', () => {
  const macd = run('MACD'), key = indicatorOf('EMA')!.lines[0]!.key, dif: Feed = { code: 'MACD', params: [12, 26, 9], line: 'dif' }, dea = indicatorOf('MACD')!.lines[2]!.key;
  const one = fed('EMA', dif, market, [9]); one.forEach((r, i) => { if (macd[i]![dea] === undefined) expect(r).toEqual({}); else expect(r[key]).toBeCloseTo(macd[i]![dea]!, 8); });
  const two = fed('MA', { code: 'EMA', params: [9], line: key, feed: dif }, market, [3]), at = 200; expect(Object.values(two[at]!)[0]).toBeCloseTo((one[at]![key]! + one[at - 1]![key]! + one[at - 2]![key]!) / 3, 8);
});
it('换成别的价格', () => {
  const key = indicatorOf('MA')!.lines[0]!.key, b = market[50]!, last = (f: keyof typeof PRICES) => fed('MA', f, market, [1])[50]![key];
  for (const k of ['open', 'high', 'low'] as const) expect(last(k)).toBeCloseTo(b[k], 10); expect(last('hl2')).toBeCloseTo((b.high + b.low) / 2, 10); expect(last('hlc3')).toBeCloseTo((b.high + b.low + b.close) / 3, 10); expect(last('ohlc4')).toBeCloseTo((b.open + b.high + b.low + b.close) / 4, 10);
});
it('来源穿过零、K 线很少、线不存在时都不出错，算出来后不断', () => {
  for (const src of INDICATORS) for (const l of feedLines(src)) for (const d of able) {
    const rows = fed(d.code, { code: src.code, params: src.params.map(p => p.value), line: l.key }), key = d.lines.at(-1)!.key, from = rows.findIndex(r => r[key] !== undefined);
    if (from >= 0) expect(rows.slice(from).every(r => r[key] !== undefined), `${d.code} 套 ${src.code} ${l.key}`).toBe(true);
  }
  for (const d of able) { expect(fed(d.code, { code: 'RSI', params: [14], line: 'v' }, market.slice(0, 3))).toHaveLength(3); expect(fed(d.code, { code: 'RSI', params: [14], line: '没有' }, market.slice(0, 40))).toEqual(Array(40).fill({})); }
  expect(mainLine(indicatorOf('MACD')!)!.key).toBe('dif'); expect(mainLine(indicatorOf('SAR')!)).toBeUndefined();
}, /* 要算几千种搭配，电脑忙时会慢 */ 20_000);
it('外面来的数列：结果和手算一样，中间的空用前一个补，最后没数的不接着算；后台的提醒不收', async () => {
  const { compute, indicatorOf, isFeed, outside } = await import('./indicators.ts'), ma = indicatorOf('MA')!, bars = Array.from({ length: 8 }, (_, i) => ({ timestamp: i * 60_000, open: 1, high: 2, low: 0, close: 1, volume: 1 }));
  outside.set('t', () => [NaN, 1, 2, NaN, 4, 5, 9, NaN]); const got = compute(ma, bars, [3], { outer: 't', rev: 1 }).map(x => Object.values(x)[0] ?? NaN); outside.delete('t');
  expect(got.map(v => Number.isFinite(v) ? +v.toFixed(6) : null)).toEqual([null, null, null, 1.666667, 2.666667, 3.666667, 6, null]);
  expect(compute(ma, bars, [3], { outer: 't', rev: 1 }).map(x => Object.values(x)[0] ?? NaN).some(Number.isFinite)).toBe(false); expect(isFeed({ outer: 't', rev: 1 })).toBe(false);
});
it('成交量分布：分段、七成区间和上一段的价位', () => {
  const day = 864e5, b = [bar(10, 11, 10, 11, 10, 0), bar(11, 12, 11, 12, 50, 36e5), bar(12, 13, 12, 13, 10, 72e5), bar(20, 20, 20, 20, 1, day), bar(21, 21, 21, 21, 1, day + 36e5)], rows = run('SVP', b, [30, 60]);
  expect(spans(b)).toEqual([{ from: 0, to: 2 }, { from: 3, to: 4 }]); expect(rows[2]).toEqual({}); expect(rows[3]!.poc).toBeGreaterThan(10.9); expect(rows[3]!.poc).toBeLessThan(12.1); expect(rows[4]).toEqual(rows[3]);
  expect(rows[3]!.val!).toBeLessThan(rows[3]!.poc!); expect(rows[3]!.vah!).toBeGreaterThan(rows[3]!.poc!);
  const p = profile(b, 0, 2, 3), v = valueArea(p); expect([...p.up, ...p.down].reduce((x, y) => x + y)).toBeCloseTo(70); expect(v.low).toBeLessThanOrEqual(p.price); expect(v.high).toBeGreaterThanOrEqual(p.price);
  // 日线图按月分
  expect(spans(Array.from({ length: 40 }, (_, i) => ({ timestamp: i * day })))).toEqual([{ from: 0, to: 30 }, { from: 31, to: 39 }]);
});
it('平均日波幅、滚动 VWAP、回归斜率、布林带趋势：手工核对', () => {
  expect(run('ADR', [bar(1, 3, 1, 2), bar(1, 5, 1, 2)], [2]).at(-1)!.v).toBe(3); expect(run('RVWAP', [bar(10, 10, 10, 10, 1), bar(20, 20, 20, 20, 3)], [2]).at(-1)!.v).toBe(17.5);
  expect(run('LRSLOPE', closes(1, 3, 5, 7), [4]).at(-1)!.v).toBeCloseTo(2); expect(run('BBTREND', closes(...Array.from({ length: 80 }, (_, i) => 100 + i))).at(-1)!.v).toBeTypeOf('number');
  // 波动固定时，止损就是高低点退开一倍波幅
  const flat = Array.from({ length: 40 }, () => bar(10, 11, 9, 10)); expect(run('CKSTOP', flat, [10, 1, 9]).at(-1)).toEqual({ short: 11, long: 9 });
});

it('会在 0 上下走的都有零线，建提醒先填的数值没变', () => {
  // 用模拟行情跑一遍：有正有负、又不是累计值的，都要有 0
  const sums = ['OBV', 'PVT', 'AD'], both = INDICATORS.filter(d => !d.main && !sums.includes(d.code)).filter(d => { const all = compute(d, market, d.params.map(p => p.value)).flatMap(r => Object.values(r)).filter(Number.isFinite), lo = Math.min(...all), hi = Math.max(...all); return lo < 0 && hi > 0 && Math.min(-lo, hi) > (hi - lo) * 0.2; });
  expect(both.length).toBeGreaterThan(25); expect(both.filter(d => !d.levels?.includes(0)).map(d => d.code)).toEqual([]);
  for (const code of ['FUNDING', 'FIN', 'EPS']) expect(DATA_INDICATORS.find(d => d.code === code)!.levels).toEqual([0]);
  expect(['CCI', 'CMO', 'SMI', 'MACD'].map(c => indicatorOf(c)!.levels![0])).toEqual([100, 50, 40, 0]);
  expect([isZeroLine([0], 0), isZeroLine([100, -100, 0], 0), isZeroLine([1, 0.5, 0], 0), isZeroLine([100, -100, 0], 100)]).toEqual([true, true, false, false]);
});
