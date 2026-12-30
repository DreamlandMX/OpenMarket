import { expect, it } from 'vitest';
import { isAlien, isOld, modernize } from './modernize.ts';
import { hints, inks } from './paintCode.ts';

it('v4 的常见写法换成 v5，文字、注释和自己起的名字不动', () => {
  const s = modernize(`//@version=4
study("sma of close", overlay=true)
len = input(14, minval=1, title="Length")
src = input(close, title="Source")
on = input(defval=true, type=input.bool)
tf = input("60", type=input.resolution)
m = sma(src, len) // sma here
hi = security(syminfo.tickerid, tf, highest(high, 10))
myavg(x) => (x + x[1]) / 2
plot(on ? m : na, color=color.red, transp=40)
bgcolor(crossover(close, m) ? color.green : na, transp=80)
plot(iff(close > open, 1, 0))
label.new(bar_index, high, tostring(max(1, 2)))`);
  expect(s).toContain('//@version=5'); expect(s).toContain('indicator("sma of close", overlay=true)'); expect(s).toContain('input.int(14, minval=1, title="Length")'); expect(s).toContain('input.source(close'); expect(s).toContain('input.bool(defval=true)'); expect(s).toContain('input.timeframe("60")');
  expect(s).toContain('m = ta.sma(src, len) // sma here'); expect(s).toContain('request.security(syminfo.tickerid, tf, ta.highest(high, 10))'); expect(s).toContain('color=color.new(color.red, 40)'); expect(s).toContain('bgcolor(color.new(ta.crossover(close, m) ? color.green : na, 80))'); expect(s).toContain('((close > open) ? (1) : (0))'); expect(s).toContain('str.tostring(math.max(1, 2))');
});
it('旧版、新版和不是脚本的分得清', () => {
  expect(isOld('//@version=4\nstudy("a")')).toBe(true); expect(isOld('study("a")\nplot(close)')).toBe(true); expect(isOld('//@version=6\nindicator("a")')).toBe(false); expect(isOld('indicator("a")\nplot(close)')).toBe(false);
  expect(isAlien('今天天气不错')).toBe(true); expect(isAlien('print("hi")')).toBe(true); expect(isAlien('indicator("a")\nplot(close)')).toBe(false); expect(isAlien('//@version=5\nx')).toBe(false);
});
it('上色以后连起来还是原文；补全只在打名字时出现', () => {
  const src = '//@version=6\nindicator("a // b", overlay=true) // 说明\nx = ta.sma(close, 14) + .5 * #ff0000\n字 = 1'; expect(inks(src).map(x => x[0]).join('')).toBe(src); expect(inks(src)[0]).toEqual(['//@version=6', 'note']);
  expect(hints('x = ta.sm', 9)?.list[0]).toBe('ta.sma'); expect(hints('x = cross', 9)?.list).toContain('ta.crossover'); expect(hints('// cross', 8)).toBeNull(); expect(hints('x = "cross', 10)).toBeNull(); expect(hints('a', 1)).toBeNull(); expect(hints('length = 5\ny = len', 18)?.list).toContain('length');
});
