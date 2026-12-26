import { beforeAll, expect, it } from 'vitest';
import type { Candle } from '@om/shared';
import { quick, rewrite } from './direct.ts';
import { pack } from './market.ts';
import { runScript } from './run.ts';
import { SAMPLES } from './samples.ts';

const BARS: Candle[] = (() => { let p = 100; return Array.from({ length: 260 }, (_, i) => { const open = p; p += Math.sin(i / 7) * 2 + ((i * 7919) % 13 - 6) / 5; return { time: 1_700_006_400_000 + i * 900_000, open, close: i % 9 ? p : open, high: Math.max(open, p) + 0.5, low: Math.min(open, p) - 0.5, volume: 10 + i % 5 }; }); })();
const run = async (source: string, fast: boolean) => {
  try { return JSON.stringify(await runScript({ source, inputs: {}, bars: pack(BARS, '15m'), info: { ticker: 'BITGET:NVDAUSDT', name: 'NVDA', tick: 0.01, digits: 2, currency: 'USDT', stock: true }, timeframe: '15' }, async () => ({ bars: pack(BARS.filter((_, i) => i % 4 === 0), '1h'), info: { ticker: 'BITGET:NVDAUSDT', name: 'NVDA', tick: 0.01, digits: 2, currency: 'USDT', stock: true } }), { quick: fast, slow: Infinity })); }
  catch (e) { return `出错：${(e as Error).message}`; }
};
const head = '//@version=6\nindicator("a", overlay=true)\n';
const CASES: Record<string, string> = {
  比较和空值: 'x = close > open ? close : na\nplot(x > 100 ? 1 : 0, "a")\nplot(na(x == x) ? 1 : 0, "b")\nplot(close >= close + 0.00000000001 ? 1 : 0, "c")\nplot(x != close[1] ? 1 : 0, "d")\nplot(str.length("a") == 1 and "x" != "y" ? 1 : 0, "e")\nplot(close <= high ? 1 : 0, "f")\nplot(close < open ? 1 : 0, "g")',
  循环和数组: 'a = array.new<float>(5, 0.0)\nfor i = 0 to 4\n    a.set(i, close[i] / 3)\ns = 0.0\nfor v in a\n    s += v\nplot(s, "a")\nplot(a.get(-1), "b")\nplot(array.get(a, 2), "c")\nn = array.new_int(3, 1)\nn.set(1, bar_index)\nplot(n.get(1) + n.size(), "d")\nwhile a.size() > 2\n    a.pop()\nplot(a.size(), "e")',
  矩阵: 'var m = matrix.new<float>(0, 3)\nif bar_index % 3 == 0\n    m.add_row(0, array.from(close, open, float(bar_index)))\nif m.rows() > 20\n    m.remove_row(m.rows() - 1)\nr = m.row(m.rows() - 1)\nr.push(1)\nr.set(0, 7)\nplot(r.sum(), "a")\nplot(m.get(m.rows() - 1, 0), "b")\nplot(m.row(0).avg(), "c")\nk = matrix.new<int>(2, 2, 3)\nplot(k.row(0).get(1), "d")',
  函数历史和嵌套: 'f(x, n) =>\n    var float t = 0\n    t := t * 0.5 + nz(x[n])\n    math.max(t, x[1], x)\ng(x) => f(x, 1) + f(x + 1, 2)\nplot(g(close), "a")\nplot(g(open), "b")\nh(x) =>\n    s = 0.0\n    for i = 1 to 3\n        s += math.abs(math.min(x * i, 100)) + ta.sma(x, 3)\n    s\nplot(h(close), "c")',
  自定义类型: 'type P\n    float v\n    int n = 2\nmethod up(P p, float d) =>\n    p.v += d\n    p\nvar ps = array.new<P>()\nps.push(P.new(close))\nif ps.size() > 4\n    ps.shift()\nq = ps.last()\nq.up(1.5).up(0.5)\nplot(q.v * q.n, "a")\nplot(ps.first().v, "b")\nold = q[1]\nplot(na(old) ? 0 : old.v, "c")',
  字符串里像代码: 's = "$.get(x, 0) , undefined, \'p1\') $.pine.math.__gt("\nt = \'it\\\'s $.init(\'\nif barstate.islast\n    label.new(bar_index, high, s + t + "\\\\")\nplot(close, "$.set(")',
  开关和多返回值: '[a, b, c] = ta.macd(close, 12, 26, 9)\nplot(a, "a")\nplot(b, "b")\nx = switch\n    close > open => 1\n    close < open => -1\n    => 0\nplot(x, "x")\nbool u = close > open\nplot(u[1] ? 1 : 0, "u")\nplot(ta.change(close)[2], "y")\nplot(math.round(close, 1) + math.pow(2, 0.5) + int(close), "z", color=color.from_gradient(close, 90, 110, color.red, color.blue))',
  别的周期: 'plot(request.security(syminfo.tickerid, "60", ta.ema(close, 5)), "a")',
  数组越界: 'a = array.new<float>(2, 1.0)\nplot(a.get(5))',
  死循环: 'i = 0\nwhile i >= 0\n    i += 1\nplot(i)',
};
const strategy = '//@version=6\nstrategy("s", overlay=true)\nif ta.crossover(ta.sma(close, 5), ta.sma(close, 12))\n    strategy.entry("L", strategy.long)\nif ta.crossunder(ta.sma(close, 5), ta.sma(close, 12))\n    strategy.close("L")\nplot(strategy.equity, "e")\nplot(strategy.position_size, "p")';
/** 提速会换掉共用的数组方法，所以原来的结果要全部先算好 */
const before = new Map<string, string>();
beforeAll(async () => { for (const s of [...Object.values(CASES).map(b => head + b), ...SAMPLES, strategy]) before.set(s, await run(s, false)); }, 30_000);
it.each(Object.entries(CASES))('提速前后逐值一致：%s', async (name, body) => {
  const slow = before.get(head + body)!, fast = await run(head + body, true);
  expect(fast).toBe(slow); expect(slow.startsWith('出错')).toBe(['数组越界', '死循环'].includes(name));
}, 20_000);
it('示例和策略提速前后一致', async () => {
  for (const s of [...SAMPLES, strategy]) { const slow = before.get(s)!; expect(slow.startsWith('出错')).toBe(false); expect(await run(s, true)).toBe(slow); }
});
it('字符串里的内容不改，认不出来的写法原样保留', () => {
  const out = rewrite(`async $ => {\n  const p1 = $.param($.get(a, 0), undefined, 'p1');\n  const p2 = $.param(b, 1, 'p2');\n  const p3 = ta.param(c, undefined, $$.id + 'p3');\n  const p4 = math.param(d, undefined, $$.id + 'p4');\n  x = "$.get(" + '\\'$.set(' + $$.get(1) + $.getter(2);\n}`)!;
  expect(out).toContain('const p1 = $param($get(a, 0), $, 1);'); expect(out).toContain("const p2 = $.param(b, 1, 'p2');"); expect(out).toContain("const p3 = ta.param(c, undefined, $$.id + 'p3');");
  expect(out).toContain('const p4 = $mathParam(d, $$, 4);'); expect(out).toContain(`x = "$.get(" + '\\'$.set(' + $$.get(1) + $.getter(2);`);
  expect(rewrite('function (a) { return a }')).toBeUndefined(); const other = (a: number) => a; expect(quick(other)).toBe(other);
});
