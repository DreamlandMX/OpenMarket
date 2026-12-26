import { describe, expect, it } from 'vitest';
import { alertText, crossed, isAlertInput, meets, PRICE_LINE, ruleText, signalsOf, SOURCE_LINE, type AlertInput, type AlertRule, type Cross } from './alerts.ts';
import { INDICATORS } from './indicators.ts';

const rsi = INDICATORS.find(d => d.code === 'RSI')!, ma = INDICATORS.find(d => d.code === 'MA')!;
const base: AlertInput = { id: 'a', symbol: 'hl:BTC', interval: '1h', rule: { kind: 'price', cross: 'up', value: 100 }, when: 'once', note: '', sound: true, on: true };

describe('提醒', () => {
  it('从一边到另一边才算穿过，停在线上再离开不算', () => {
    expect(crossed('up', 99, 100, 100, 100)).toBe(true); expect(crossed('up', 100, 100, 101, 100)).toBe(false);
    expect(crossed('up', 101, 100, 99, 100)).toBe(false); expect(crossed('down', 101, 100, 99, 100)).toBe(true);
    expect(crossed('any', 101, 100, 99, 100)).toBe(true); expect(crossed('any', 99, 100, 101, 100)).toBe(true);
    // 两条线都在动
    expect(crossed('up', 5, 6, 7, 6.5)).toBe(true); expect(crossed('any', NaN, 100, 101, 100)).toBe(false);
  });
  it('检查格式', () => {
    const rule = (r: unknown) => isAlertInput({ ...base, rule: r });
    expect(isAlertInput(base)).toBe(true);
    for (const bad of [null, [], { ...base, id: '../x' }, { ...base, interval: '60m' }, { ...base, when: 'toString' }, { ...base, until: '明天' }, { ...base, sound: 1 }, { ...base, note: 'x'.repeat(501) }]) expect(isAlertInput(bad)).toBe(false);
    for (const bad of [null, { kind: 'price', cross: 'up', value: 0 }, { kind: 'price', cross: 'side', value: 5 }, { kind: 'price', cross: 'up', value: NaN }, { kind: 'x' }]) expect(rule(bad)).toBe(false);
    // 价差能是零和负数
    for (const value of [0, -3]) expect(isAlertInput({ ...base, symbol: 'spread:hl:A|hl:B', rule: { kind: 'price', cross: 'up', value } })).toBe(true);
    const params = rsi.params.map(p => p.value), line = rsi.lines[0]!.key;
    expect(rule({ kind: 'indicator', code: 'RSI', params, line, cross: 'up', value: 70 })).toBe(true);
    expect(rule({ kind: 'indicator', code: 'RSI', params, line, cross: 'up', value: line })).toBe(false);
    expect(rule({ kind: 'indicator', code: 'RSI', params: [], line, cross: 'up', value: 70 })).toBe(false);
    expect(rule({ kind: 'indicator', code: 'NOPE', params, line, cross: 'up', value: 70 })).toBe(false);
    expect(rule({ kind: 'indicator', code: 'MA', params: ma.params.map(p => p.value), line: PRICE_LINE, cross: 'up', value: ma.lines[0]!.key })).toBe(true);
    expect(rule({ kind: 'script', name: 'x', source: 'indicator("x")', inputs: { n: 1 }, signal: '' })).toBe(true);
    expect(rule({ kind: 'script', name: 'x', source: 5, inputs: {}, signal: '' })).toBe(false);
  });
  it('条件写成一句话', () => {
    expect(ruleText(base.rule)).toBe('价格 上穿 100');
    expect(ruleText({ kind: 'indicator', code: 'RSI', params: rsi.params.map(p => p.value), line: rsi.lines[0]!.key, cross: 'down', value: 30 })).toMatch(/^RSI.* 下穿 30（/);
    expect(ruleText({ kind: 'indicator', code: 'MA', params: ma.params.map(p => p.value), line: PRICE_LINE, cross: 'up', value: ma.lines[0]!.key })).toBe(`价格 上穿 MA（${ma.params[0]!.value}）`);
    expect(ruleText({ kind: 'script', name: 'My', source: '', inputs: {}, signal: 'Buy' })).toBe('My：Buy');
  });
  it('找出脚本里的提醒，跳过注释和文字', () => {
    expect(signalsOf(`// alertcondition(x, "No")
plot(close, "alert(1)")
alertcondition(ta.crossover(a, b), 'Long, "A"', "m")
alertcondition(title = "Named", condition = x[1], message = "m")
alertcondition(
     longSignal,
     "Multi",
     "msg")
alertcondition(x, title="Third")
alertcondition(x)
myalert("no")`)).toEqual({ titles: ['Long, "A"', 'Named', 'Multi', 'Third'], any: false, orders: false });
    expect(signalsOf('if x\n    alert("hi " + str.tostring(close), alert.freq_all)')).toEqual({ titles: [], any: true, orders: false });
    expect(signalsOf('plot(close, "unclosed')).toEqual({ titles: [], any: false, orders: false });
  });
});
it('十三种条件各自什么时候满足', () => {
  const go = (cross: Cross, prices: number[], more: { value: number; low?: number; bars?: number }) => meets({ kind: 'price', cross, ...more }, (k, back) => typeof k === 'number' ? k : prices.at(-1 - back) ?? NaN);
  expect([go('above', [9, 11], { value: 10 }), go('above', [9, 10], { value: 10 }), go('below', [9], { value: 10 }), go('below', [10], { value: 10 })]).toEqual([true, false, true, false]);
  const band = { value: 20, low: 10 }, all = (prices: number[]) => (['enter', 'exit', 'inside', 'outside'] as const).map(c => go(c, prices, band));
  expect(all([5, 15])).toEqual([true, false, true, false]); expect(all([15, 25])).toEqual([false, true, false, true]); expect(all([12, 15])).toEqual([false, false, true, false]); expect(all([5, 25])).toEqual([false, false, false, true]); expect(all([15, 10])).toEqual([false, false, true, false]); expect(all([NaN, 15])).toEqual([false, false, true, false]);
  expect([go('rise', [100, 104, 103], { value: 3, bars: 1 }), go('rise', [100, 104, 103], { value: 3, bars: 2 }), go('fall', [100, 104, 101], { value: 3, bars: 1 }), go('fall', [100, 104, 102], { value: 3, bars: 9 })]).toEqual([false, true, true, false]);
  expect([go('riseP', [200, 209], { value: 5, bars: 1 }), go('riseP', [200, 210], { value: 5, bars: 1 }), go('fallP', [200, 190], { value: 5, bars: 1 }), go('riseP', [-200, -190], { value: 5, bars: 1 }), go('riseP', [0, 5], { value: 5, bars: 1 })]).toEqual([false, true, true, true, false]);
  expect([go('any', [9, 11], { value: 10 }), go('up', [11, 9], { value: 10 }), go('down', [11, 9], { value: 10 })]).toEqual([true, false, true]);
});
it('通道、涨跌和多个条件的格式', () => {
  const ok = (r: object, more: object = {}) => isAlertInput({ ...base, rule: { kind: 'price', ...r }, ...more }), price = { cross: 'up', value: 5 }, extra = { kind: 'price', cross: 'above', value: 3 };
  expect([ok({ cross: 'enter', value: 5, low: 3 }), ok({ cross: 'enter', value: 5 }), ok({ cross: 'enter', value: 3, low: 5 }), ok({ cross: 'enter', value: 5, low: 5 }), ok({ cross: 'enter', value: 5, low: -1 })]).toEqual([true, false, false, false, false]);
  expect([ok({ cross: 'riseP', value: 5, bars: 3 }), ok({ cross: 'riseP', value: 5 }), ok({ cross: 'riseP', value: -5, bars: 3 }), ok({ cross: 'fall', value: 5, bars: 501 }), ok({ cross: 'fall', value: 5, bars: 1.5 })]).toEqual([true, false, false, false, false]);
  expect([ok(price, { also: [extra] }), ok(price, { also: Array(5).fill(extra) }), ok(price, { also: [null] }), ok(price, { also: [{ kind: 'script', name: 'x', source: 'x', inputs: {}, signal: '' }] }), ok(price, { name: 'x'.repeat(101) }), ok(price, { name: '到了' })]).toEqual([true, false, false, false, false, true]);
  expect(alertText({ rule: { kind: 'price', cross: 'enter', value: 5, low: 3 }, also: [{ kind: 'price', cross: 'fallP', value: 2, bars: 3 } as AlertRule] })).toBe('价格 进入通道 3 到 5，并且 价格 3 根 K 线内下跌 2%');
});
it('套着的指标：格式检查和写成的话', () => {
  const feed = { code: 'RSI', params: [14], line: 'v' }, key = ma.lines[0]!.key, rule = (r: object) => isAlertInput({ ...base, rule: { kind: 'indicator', code: 'MA', params: [20], line: SOURCE_LINE, cross: 'up', value: key, feed, ...r } });
  expect([rule({}), rule({ value: 50 }), rule({ line: key, value: 50 }), rule({ feed: 'high' }), rule({ feed: 'high', line: PRICE_LINE }), rule({ feed: { ...feed, code: 'EMA', params: [9], feed: { code: 'MACD', params: [12, 26, 9], line: 'dif' } } })]).toEqual(Array(6).fill(true));
  const deep = { code: 'EMA', params: [9], line: 'v', feed: { code: 'EMA', params: [9], line: 'v', feed } };
  expect([rule({ line: PRICE_LINE }), rule({ value: SOURCE_LINE }), rule({ feed: undefined }), rule({ feed: null }), rule({ feed: 'nope' }), rule({ feed: { ...feed, code: 'NOPE' } }), rule({ feed: { ...feed, params: [] } }), rule({ feed: { ...feed, line: 'x' } }), rule({ feed: deep }), rule({ code: 'ATR', params: [14], line: 'v', value: 5 }), rule({ feed: { code: 'ATR', params: [14], line: 'v', feed: 'high' } })]).toEqual(Array(11).fill(false));
  const say = (r: object) => ruleText({ kind: 'indicator', code: 'MA', params: [20], line: SOURCE_LINE, cross: 'up', value: key, feed, ...r } as AlertRule);
  expect(say({})).toBe('RSI 14 上穿 MA 20'); expect(say({ line: key, value: 50 })).toBe('MA 20 上穿 50（算在 RSI 14 上）'); expect(say({ feed: 'high', line: PRICE_LINE })).toBe('价格 上穿 MA 20（算在 最高价 上）');
  expect(say({ code: 'BOLL', params: [20, 2], value: INDICATORS.find(d => d.code === 'BOLL')!.lines[0]!.key, feed: { ...feed, code: 'EMA', params: [9], feed } })).toMatch(/^EMA 9 · RSI 14 上穿 BOLL 20 2 /);
});
