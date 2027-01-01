import { expect, it } from 'vitest';
import type { Candle, Instrument } from '@om/shared';
import { flatOf } from './direct.ts';
import { ScriptMarket } from './market.ts';
import { tableSize } from './paint.ts';
import { prune } from './prune.ts';
import type { Plot } from './result.ts';
import { runScript, type Fetch } from './run.ts';
import type { Limits } from './step.ts';

const H = 3_600_000, START = Date.UTC(2024, 0, 1), INFO = { ticker: 'BITGET:NVDAUSDT', name: 'NVDA', tick: 0.01, digits: 2, currency: 'USDT', stock: true };
/** 1 小时线从图的起点之前 60 天开始，别的周期都由它合成，这样每个值都能另外算出来核对 */
const HOURS: Candle[] = (() => { let p = 100; return Array.from({ length: 24 * 100 }, (_, i) => { const open = p; p += Math.sin(i / 9) * 2 + ((i * 7919) % 13 - 6) / 5; return { time: START + (i - 60 * 24) * H, open, close: p, high: Math.max(open, p) + 1, low: Math.min(open, p) - 1, volume: 10 + i % 5 }; }); })();
const join = (hours: number) => { const out: Candle[] = []; for (const b of HOURS) { const time = Math.floor(b.time / (hours * H)) * hours * H, l = out.at(-1); if (l?.time === time) Object.assign(l, { close: b.close, high: Math.max(l.high, b.high), low: Math.min(l.low, b.low), volume: l.volume + b.volume }); else out.push({ ...b, time }); } return out; };
const packed = (bars: Candle[], ms: number) => Float64Array.from(bars.flatMap(b => [b.time, b.time + ms - 1, b.open, b.high, b.low, b.close, b.volume]));
const market = (since = 0): Fetch => async (_t, frame, from = 0, to = Infinity) => { const n = Number(frame) / 60; return { bars: packed(join(n).filter(b => b.time >= Math.max(from, since) && b.time <= to), n * H), info: INFO }; };
const run = (body: string, hours: number, limits: Partial<Limits> = {}, since = 0, head = 'indicator("a", overlay=true)') =>
  runScript({ source: `//@version=6\n${head}\n${body}`, inputs: {}, bars: packed(join(hours).filter(b => b.time >= START), hours * H), info: INFO, timeframe: String(hours * 60) }, market(since), limits);
const values = (r: Awaited<ReturnType<typeof run>>, title: string) => [...r.layers.find((l): l is Plot => l.kind === 'plot' && l.title === title)!.values];
/** 到 end 为止最后一根收完的大周期 K 线 */
const closed = (hours: number, end: number) => join(hours).filter(b => b.time + hours * H <= end).at(-1)!;

const NESTED = `f() =>
    [t, c] = request.security(syminfo.tickerid, "360", [time_close, close])
    [time_close, time_close >= t ? c : na]
[ends, sixes] = request.security_lower_tf(syminfo.tickerid, "120", f())
n = array.size(ends)
plot(n, "n")
plot(n > 0 ? array.get(ends, 0) : na, "first")
plot(n > 0 ? array.get(ends, n - 1) : na, "end")
plot(n > 0 ? array.get(sixes, n - 1) : na, "six")`;

it('脚本要 6 小时、45 分钟时，直接向后台要这个周期', async () => {
  const asked: string[] = [], m = new ScriptMarket(async (_s, i) => { asked.push(i); return { candles: join(6), hasMore: false }; }), one = { id: 'bitget:NVDAUSDT', code: 'NVDA', name: 'NVDA', underlying: 'NVDA', kind: 'stock-perp' } as Instrument;
  const { bars } = await m.bars(one.id, '360', undefined, undefined, [one], one), want = join(6); await m.bars(one.id, '45', undefined, undefined, [one], one);
  expect(asked).toEqual(['6h', '45m']); expect([...bars.subarray(70, 72)]).toEqual([want[10]!.time, want[10]!.time + 6 * H - 1]); await expect(m.bars(one.id, '7000', undefined, undefined, [one], one)).rejects.toThrow('不支持');
});
it('小周期里再取大周期，取到的是真的大周期，时间也是每根自己的', async () => {
  const r = await run(NESTED, 4), chart = join(4).filter(b => b.time >= START), n = values(r, 'n'), first = values(r, 'first'), end = values(r, 'end'), six = values(r, 'six');
  for (let i = 0; i < chart.length - 1; i++) {
    const stop = chart[i]!.time + 4 * H;
    expect(n[i]).toBe(2); expect(first[i]).toBe(stop - 2 * H - 1); expect(end[i]).toBe(stop - 1); expect(six[i]).toBeCloseTo(closed(6, stop).close, 6);
  }
});
it('大周期往前多取，图上第一根就有长均线', async () => {
  const r = await run('plot(request.security(syminfo.tickerid, "240", ta.sma(close, 100)), "a")', 1), at = values(r, 'a'), day = join(4), i = day.findIndex(b => b.time + 4 * H === START);
  expect(at[0]).toBeCloseTo(day.slice(i - 99, i + 1).reduce((s, b) => s + b.close, 0) / 100, 6);
});
it('省掉用不到的语句和历史后，结果和原来逐值一致', async () => {
  const body = `var float keep = 0.0
keep := keep * 0.5 + close
var list = array.new<float>()
list.push(close)
if list.size() > 5
    list.shift()
unused = ta.ema(close, 50) + list.sum()
g(x) =>
    var float s = 0.0
    s := s + nz(x[1]) - nz(x[3])
    math.max(s, x)
plot(unused, "u")
plot(request.security(syminfo.tickerid, "240", keep + nz(keep[2])), "keep")
plot(request.security(syminfo.tickerid, "240", list.sum()), "list")
plot(request.security(syminfo.tickerid, "360", g(close) + g(open)[1]), "g")
${NESTED.replaceAll('"120"', '"60"').replaceAll('"360"', '"240"')}`;
  for (const head of ['indicator("a", overlay=true)', 'strategy("a", overlay=true)']) {
    const all = await Promise.all([{}, { lazy: false }, { trim: { main: false, side: false } }].map(l => run(body, 2, l, 0, head)));
    for (const r of all.slice(1)) for (const l of r.layers) if (l.kind === 'plot') expect(values(r, l.title), l.title).toEqual(values(all[0]!, l.title));
    expect(values(all[0]!, 'keep').filter(Number.isFinite).length).toBeGreaterThan(400);
  }
}, 30_000);
it('小周期没有数据的地方给空数组，并说明从哪天开始有', async () => {
  const since = START + 20 * 24 * H, r = await run(`${NESTED}\nif n > 1 and barstate.isconfirmed and strategy.position_size == 0\n    strategy.entry("L", strategy.long)`, 4, {}, since, 'strategy("a", overlay=true)'), n = values(r, 'n');
  expect(n.slice(0, 100)).toEqual(Array(100).fill(0)); expect(n.at(-2)).toBe(2); expect(r.warnings.join()).toContain('2024-01-21');
});
it('只有能证明不读历史的名字才不存历史', () => {
  const f = flatOf("async $ => {\n  $.let.a = $.init($.let.a, 1);\n  $.let.b = $.init($.let.b, $.get($.let.a, 0));\n  $.let.c = $.init($.let.c, $.get($.let.b, 1));\n  const p1 = ta.param($.let.c, undefined, 'p1');\n  const p2 = math.param(2, undefined, 'p2');\n  const p3 = math.param(3, undefined, 'p3');\n  const t = math.max(p2, p3);\n  const u = math.sum(p3, p2);\n}");
  expect(f.top.map(([, n]) => n)).toEqual(['a']); expect([...f.params]).toEqual([]);
});
it('去语句时，账户状态不能省，看不懂的格式不动', () => {
  const code = (x: string) => `async $ => {\n  const {ta} = $.pine;\n  $.let.a = $.init($.let.a, 1);\n  $.let.b = $.init($.let.b, 2);\n  const p1 = request.param(${x}, undefined, 'p1');\n}`;
  expect(prune(code('$.get($.let.a, 0)'), 'p1')).not.toContain('$.let.b'); expect(prune(code('$.get($.let.a, 0)'), 'p1')).toContain('$.let.a');
  expect(prune(code('strategy.equity'), 'p1')).toBeUndefined(); expect(prune('function x() {}', 'p1')).toBeUndefined();
});
it('策略声明画在 K 线上时，线也画在 K 线上', async () => {
  const on = await run('plot(close, "a")\nhline(3)', 4, {}, 0, 'strategy("a", overlay=true)'), off = await run('plot(close, "a")\nplot(open, "b", force_overlay=true)', 4, {}, 0, 'strategy("a")');
  expect(on.layers.map(l => l.main)).toEqual([true, true]); expect(off.layers.map(l => l.main)).toEqual([false, true]);
});
it('策略写的标签和线的上限有效，不写时是 50', async () => {
  const body = 'label.new(bar_index, high, "x")\nline.new(bar_index, low, bar_index + 1, low)', count = async (more: string) => { const { main } = (await run(body, 4, {}, 0, `strategy("a", overlay=true${more})`)).drawings; return [main.labels.length, main.lines.length]; };
  expect(await count(', max_labels_count=200, max_lines_count=120')).toEqual([200, 120]); expect(await count('')).toEqual([50, 50]);
});
it('表格的合并格子和百分比宽高', async () => {
  const body = 'var t = table.new(position.top_right, 4, 3)\nif barstate.islast\n    table.cell(t, 0, 0, "", width=1)\n    table.cell(t, 1, 1, "长长的标题", text_halign=text.align_right)\n    table.merge_cells(t, 1, 1, 3, 1)\n    table.cell(t, 1, 2, "", bgcolor=color.red, width=2, height=0.5)';
  const t = (await run(body, 4)).drawings.main.tables[0]!; expect(t.rows[1]![1]).toMatchObject({ cols: 3, rows: 1, align: 'right' }); expect(t.rows[1]!.slice(2)).toEqual([null, null]);
  const { w, h } = tableSize(t, 1000, 600, c => c.text.length * 20); expect(w[0]).toBe(10); expect(w[1]! + w[2]! + w[3]!).toBe(114); expect(h[0]).toBeGreaterThan(10); expect(h[2]).toBe(3);
});

/** 几个品种，价格是同一条线乘上不同倍数。C 缺最后两根，D 没有 */
const MANY = `f() =>
    var int up = 0
    up += close > open ? 1 : 0
    [close, ta.sma(close, 20), up, close * syminfo.shares_outstanding_total]
cell(t, r, v) => table.cell(t, 0, r, str.tostring(v))
make() => table.new(position.top_left, 1, 5)
names = str.split("X:A,X:B,X:C,X:D", ",")
sum = 0.0
avg = 0.0
ups = 0
cap = 0.0
n = 0
seen = array.new_float(0)
for s in names
    if str.length(s) > 0
        [c, a, u, m] = request.security(s, timeframe.period, f(), ignore_invalid_symbol = true)
        if not na(c)
            n += 1
            sum += c
            avg += a
            ups += u
            cap += nz(m)
            array.push(seen, c)
var table t = make()
if barstate.islast
    cell(t, 0, n)
    cell(t, 1, array.size(seen))
    cell(t, 2, array.size(names))
plot(n, "n")
plot(sum, "sum")
plot(avg, "avg")
plot(ups, "ups")
plot(cap, "cap")`;
const RATE: Record<string, number> = { A: 1, B: 2, C: 3 }, asks: string[] = [];
const several: Fetch = async (t, frame, from = 0, to = Infinity) => {
  const k = t.split(':').at(-1)!, x = RATE[k]; asks.push(`${k} ${frame}`); if (!x) throw new Error(`没有 ${t} 的行情，相关内容是空的`);
  const bars = HOURS.filter(b => b.time >= from && b.time <= to).map(b => ({ ...b, open: b.open * x, high: b.high * x, low: b.low * x, close: b.close * x })); return { bars: frame ? packed(k === 'C' ? bars.slice(0, -2) : bars, H) : new Float64Array(0), info: { ...INFO, ticker: t, ...(k !== 'C' && { shares: 10 }) } };
};
it('循环里取好几个品种：各算各的，没有的跳过，还没成交的沿用上一根，自己写的函数建的表格不会变空', async () => {
  const go = (limits: Partial<Limits>) => { asks.length = 0; return runScript({ source: `//@version=6\nindicator("a")\n${MANY}`, inputs: {}, bars: packed(HOURS.filter(b => b.time >= START), H), info: INFO, timeframe: '60' }, several, limits); };
  for (const limits of [{}, { lazy: false }]) {
    const r = await go(limits), all = HOURS.length, first = HOURS.findIndex(b => b.time >= START), v = Object.fromEntries(['n', 'sum', 'avg', 'ups', 'cap'].map(k => [k, values(r, k)]));
    const c = (i: number, x: number) => HOURS[x === 3 ? Math.min(i, all - 3) : i]!.close * x, begin = HOURS.findIndex(b => b.time >= START - 30 * 24 * H);
    for (let i = first; i < all; i++) {
      const j = i - first, at = (x: number) => x === 3 ? Math.min(i, all - 3) : i, mean = (x: number) => HOURS.slice(at(x) - 19, at(x) + 1).reduce((a, b) => a + b.close * x, 0) / 20;
      expect(v.n![j]).toBe(3); expect(v.sum![j]).toBeCloseTo(c(i, 1) + c(i, 2) + c(i, 3), 5); expect(v.avg![j]).toBeCloseTo(mean(1) + mean(2) + mean(3), 5); expect(v.cap![j]).toBeCloseTo(10 * (c(i, 1) + c(i, 2)), 4);
      expect(v.ups![j]).toBe([1, 2, 3].reduce((a, x) => a + HOURS.slice(begin, at(x) + 1).filter(b => b.close > b.open).length, 0));
    }
    expect([...new Set(asks.filter(a => !a.endsWith(' ')))].sort()).toEqual(['A 60', 'B 60', 'C 60', 'D 60']); expect(asks.filter(a => a === 'A 60')).toHaveLength(1);
    const { tables } = r.drawings.sub; expect(tables).toHaveLength(1); expect(tables[0]!.rows.slice(0, 3).map(x => x[0]?.text)).toEqual(['3', '3', '4']);
  }
});
it('后面的语句会留到下一根的改动，不能省', () => {
  const code = (after: string) => `async $ => {\n  $.var.glb1_v = $.initVar($.var.glb1_v, 0);\n  $.let.glb1_x = $.init($.let.glb1_x, 1);\n  for (const s of $.iter($.get($.let.glb1_l, 0))) {\n    const p1 = request.param(s, undefined, 'p1');\n    const p3 = request.param($.get($.var.glb1_v, 0) + $.get($.let.glb1_x, 0), undefined, 'p3');\n    const temp_1 = await request.security(p1, p1, p3);\n    ${after}\n  }\n  table.cell($.let.glb1_x);\n}`;
  expect(prune(code('$.set($.var.glb1_v, 5);'), 'p3')).toContain('$.set($.var.glb1_v, 5)');
  const short = prune(code('$.set($.let.glb1_x, 5);'), 'p3')!; expect(prune(code('foo.bar(temp_1);'), 'p3')).not.toContain('foo.bar'); expect(short).toBeTruthy(); expect(prune(code('foo.bar(temp_1);'), 'p3')).not.toContain('table.cell'); expect(() => new Function(`return ${prune(code('foo.bar(temp_1);'), 'p3')}`)).not.toThrow();
});
it('请求写在条件里：外面的条件在大周期上不成立，也照样有值，而且不错位', async () => {
  const body = `small = timeframe.in_seconds() < 5000
float a = na
if small
    a := request.security(syminfo.tickerid, "240", ta.sma(close, 3)[1], lookahead=barmerge.lookahead_on)
b = request.security(syminfo.tickerid, "240", ta.sma(close, 3)[1], lookahead=barmerge.lookahead_on)
f(tf) =>
    float r = na
    if not small
        r := 1
    else if close < 0
        r := 2
    else
        r := request.security(syminfo.tickerid, tf, ta.sma(close, 3)[1], lookahead=barmerge.lookahead_on)
    r
float c = na
if small
    c := f("240")
float d = na
if close > open
    d := request.security(syminfo.tickerid, "240", ta.sma(close, 3)[1], lookahead=barmerge.lookahead_on)
e = switch
    small => request.security(syminfo.tickerid, "240", ta.sma(close, 3)[1], lookahead=barmerge.lookahead_on)
    => 0.0
float g = na
if small
    [x, y] = request.security(syminfo.tickerid, "240", [ta.sma(close, 3)[1], close], lookahead=barmerge.lookahead_on)
    g := x
plot(a, "a")
plot(b, "b")
plot(c, "c")
plot(d, "d")
plot(e, "e")
plot(g, "g")
plot(close > open ? 1 : 0, "up")`;
  for (const limits of [{}, { lazy: false }, { quick: false }]) {
    const r = await run(body, 1, limits), b = values(r, 'b'), up = values(r, 'up'); expect(b.filter(Number.isFinite).length).toBe(b.length);
    for (const k of ['a', 'c', 'e', 'g']) expect(values(r, k), k).toEqual(b);
    expect(values(r, 'd').filter((_, i) => up[i])).toEqual(b.filter((_, i) => up[i]));
  }
});
it('要的周期一根都没有时当成空值，不报错', async () => {
  const nothing: Fetch = async () => ({ bars: new Float64Array(0), info: INFO });
  const r = await runScript({ source: '//@version=6\nindicator("a", overlay=true)\nx = request.security(syminfo.tickerid, "12M", ta.atr(14)[1])\n[p, q] = request.security(syminfo.tickerid, "3M", [open, close])\nl = request.security_lower_tf(syminfo.tickerid, "5", ta.ema(close, 3))\nplot(nz(x, 7) + nz(p, 1) + l.size(), "v")', inputs: {}, bars: packed(join(1).slice(-50), H), info: INFO, timeframe: '60' }, nothing);
  expect(values(r, 'v')).toEqual(Array(50).fill(8));
});
it('美元和美元稳定币之间的汇率是 1，别的货币给空值并说明', async () => {
  const r = await run('plot(close * request.currency_rate(syminfo.currency, "USD") - close, "a")\nplot(nz(request.currency_rate("USD", "EUR"), 5), "b")', 1);
  expect(new Set(values(r, 'a'))).toEqual(new Set([0])); expect(new Set(values(r, 'b'))).toEqual(new Set([5])); expect(r.warnings).toEqual(['没有 USD 和 EUR 之间的汇率，相关内容是空的']);
});
/** 循环里挨个取更大的周期，外面还有 if，算的是一整套带对象的状态，画图部分又引用到它们 */
const LADDER = `type Node
    float hi = na
    int n = 0
type Side
    float p1 = na
keep = input.bool(true, "k")
var Side gone = Side.new(1.0)
var array<Node> all = array.new<Node>()
var array<Node> queue = array.new<Node>()
var Node base = Node.new(0.0, 0)
base.n := base.n + 1
base.hi := math.max(nz(base.hi), high)
f_bump(Node s, float v) =>
    s.hi := na(s.hi) ? v : math.max(s.hi * 0.99, v)
    s.n := s.n + 1
    true
f_state(bool on) =>
    var Node s = Node.new()
    if on
        f_bump(s, high)
        if s.n > 20
            s := Node.new()
    [s.hi, s.n, base.n, base.hi]
[aHi, aN, aB, aH] = f_state(barstate.isconfirmed)
if barstate.isconfirmed
    array.push(all, Node.new(aHi, aN))
    array.push(queue, Node.new(aHi, aN))
var string[] tfs = array.from("60", "120", "240", "360", "D")
var array<float> best = array.new_float()
if barstate.isfirst
    for i = 0 to array.size(tfs) - 1
        array.push(best, na)
int used = 0
own = float(timeframe.in_seconds(timeframe.period))
float sum = 0.0
float count = 0.0
float deep = 0.0
if keep or array.size(all) < 0
    for i = 0 to array.size(tfs) - 1
        string tf = array.get(tfs, i)
        float secs = float(timeframe.in_seconds(tf))
        if secs > own and used < 3
            used += 1
            [mHi, mN, mB, mH] = request.security(syminfo.tickerid, tf, f_state(true), lookahead = barmerge.lookahead_on, calc_bars_count = 90)
            array.set(best, i, mHi)
            f_bump(gone.p1 > 0 ? array.get(all, 0) : Node.new(), nz(mHi))
            sum += nz(mHi)
            count += nz(mN)
            deep += nz(mB) * 1000 + nz(mH)
if array.size(queue) > 0
    for i = 0 to array.size(queue) - 1
        Node q = array.get(queue, i)
        if q.n < 0
            label.new(bar_index, q.hi)
    array.clear(queue)
plot(sum, "sum")
plot(count, "count")
plot(deep, "deep")`;
it('if 里的循环挨个取大周期：省掉画图部分后逐值一致，改对象里的一项也不会漏', async () => {
  // 标准答案：不用循环，每个周期单独写一行，不提速也不省略
  const rows = ['120', '240', '360'].map((tf, i) => `[h${i}, n${i}, b${i}, t${i}] = request.security(syminfo.tickerid, "${tf}", f_state(true), lookahead = barmerge.lookahead_on, calc_bars_count = 90)`), add = (f: (i: number) => string) => [0, 1, 2].map(f).join(' + ');
  const flat = `${LADDER.slice(LADDER.indexOf('type Node'), LADDER.indexOf('type Side'))}${LADDER.slice(LADDER.indexOf('var Node base'), LADDER.indexOf('[aHi'))}${rows.join('\n')}\nplot(${add(i => `nz(h${i})`)}, "sum")\nplot(${add(i => `nz(n${i})`)}, "count")\nplot(${add(i => `nz(b${i}) * 1000 + nz(t${i})`)}, "deep")`;
  const [fast, plain] = [await run(LADDER, 1), await run(flat, 1, { quick: false })];
  for (const t of ['sum', 'count', 'deep']) { const x = values(fast, t), y = values(plain, t); x.forEach((v, i) => expect(v).toBeCloseTo(y[i]!, 6)); } expect(values(fast, 'deep').at(-1)).toBeGreaterThan(200_000);
});
it('calc_bars_count 要多少根就算多少根，算不完时才少取；也一样报告进度', async () => {
  const body = 'plot(request.security(syminfo.tickerid, "240", bar_index, lookahead = barmerge.lookahead_on, calc_bars_count = 30), "n")\nplot(request.security(syminfo.tickerid, "240", bar_index, calc_bars_count = 300), "m")'; let beats = 0;
  const r = await run(body, 1, { step: () => { beats++; } }), n = values(r, 'n'), m = values(r, 'm');
  expect(n.at(-1)).toBe(29); expect(n[0]).toBeNaN(); expect(m.at(-1)).toBeGreaterThanOrEqual(298); expect(m.at(-1)).toBeLessThan(300);
  const heavy = 'g() =>\n    s = 0.0\n    for i = 0 to 20000\n        s += math.sin(i)\n    s + bar_index\nplot(request.security(syminfo.tickerid, "240", g(), calc_bars_count = 5000), "h")';
  await run(heavy, 1, { step: () => { beats++; } }); expect(beats).toBeGreaterThan(0);
});
