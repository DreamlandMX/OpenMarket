import { expect, it, vi } from 'vitest';
vi.mock('klinecharts', () => ({ registerIndicator() {}, registerYAxis() {} }));
import { indicatorOf, isAlertInput, PRICE_LINE, type AlertRule } from '@om/shared';
import { create } from '../chart/indicators.ts';
import { draftOf, draftOn, draftOnScript, ruleOf } from './Condition.tsx';

const none = { scripts: [], lines: [] }, from = { indicators: [], scripts: [], lines: [], price: 100, digits: 2 }, rsi = indicatorOf('RSI')!, params = rsi.params.map(p => p.value), line = rsi.lines[0]!.key, ma = indicatorOf('BOLL')!, lines = ma.lines.map(l => l.key);
it('存好的条件打开再存，一点不变', () => {
  const rules: AlertRule[] = [{ kind: 'price', cross: 'up', value: 5 }, { kind: 'price', cross: 'enter', value: 5, low: 3 }, { kind: 'price', cross: 'fallP', value: 2.5, bars: 7 }, { kind: 'indicator', code: 'RSI', params, line, cross: 'inside', value: 70, low: 30 }, { kind: 'indicator', code: 'RSI', params, line, cross: 'rise', value: 8, bars: 3 },
    { kind: 'indicator', code: 'BOLL', params: ma.params.map(p => p.value), line: PRICE_LINE, cross: 'outside', value: lines[0]!, low: lines[1]! }, { kind: 'script', name: 'x', source: 'indicator("x")\nalertcondition(true, "A", "m")', inputs: { n: 1 }, signal: 'A' }];
  for (const r of rules) { expect(ruleOf(draftOf(r, from), none, 'hl:BTC')).toEqual(r); expect(isAlertInput({ id: 'a', symbol: 'hl:BTC', interval: '1h', rule: r, when: 'close', note: '', sound: true, on: true })).toBe(true); }
});
it('没填好说清楚哪里不对', () => {
  const d = draftOf(undefined, from), ask = (more: object, symbol = 'hl:BTC') => ruleOf({ ...d, ...more }, none, symbol);
  expect(ask({})).toEqual({ kind: 'price', cross: 'any', value: 100 }); expect(ask({ value: '' })).toContain('大于 0'); expect(ask({ value: '-1' }, 'spread:hl:A|hl:B')).toMatchObject({ value: -1 });
  expect(ask({ cross: 'enter', low: '200' })).toBe('上边要比下边高'); expect(ask({ cross: 'rise', bars: '0' })).toContain('根数'); expect(ask({ cross: 'rise', amount: '0' })).toContain('幅度'); expect(ask({ kind: 'script' })).toContain('还没有脚本');
  expect(ask({ kind: 'indicator', code: 'RSI', line, target: line })).toBe('两条线不能相同');
});
it('套着的指标：从图上选，存好再打开不变', () => {
  const r = create('RSI', []), a = { ...create('MA', [r], r), params: [9] }, h = { ...create('EMA', [r, a]), from: 'high' as const }, s = { ...from, indicators: [a, r, h] }, key = indicatorOf('MA')!.lines[0]!.key;
  expect(ruleOf(draftOn(a, s), none, 'hl:BTC')).toEqual({ kind: 'indicator', code: 'MA', params: [9], line: '$source', cross: 'any', value: key, feed: { code: 'RSI', params: [14], line } });
  expect(ruleOf(draftOn(h, s), none, 'hl:BTC')).toMatchObject({ code: 'EMA', line: PRICE_LINE, feed: 'high' }); expect(ruleOf(draftOn(r, s), none, 'hl:BTC')).toMatchObject({ code: 'RSI', params: [14], line }); expect(ruleOf(draftOn(r, s), none, 'hl:BTC')).not.toHaveProperty('feed');
  // 图上已经没有了，打开再存也不变
  for (const x of [a, h]) { const rule = ruleOf(draftOn(x, s), none, 'hl:BTC') as AlertRule; expect(ruleOf(draftOf(rule, from), none, 'hl:BTC')).toEqual(rule); }
  expect(draftOf(undefined, s).code).toBe('RSI');
});
it('脚本：写好的提醒和画的线都能选，套在线上的指标带着代码', () => {
  const quiet = 'indicator("甲")\nplot(close, "P")\nplot(open, "Q")', loud = quiet + '\nalertcondition(true, "A", "m")', script = (id: string, source: string) => ({ id, source, on: true, hidden: false, inputs: { n: 2 } });
  const row = (pine: string) => ({ id: pine, name: '甲', lines: ['P', 'Q'].map(line => ({ pine, line, main: true, name: `甲 ${line}` })) }), s = { ...from, scripts: [script('q', quiet), script('l', loud)], lines: [row('q'), row('l')] }, own = { source: quiet, inputs: { n: 2 } };
  const first = ruleOf(draftOnScript('q', s), s, 'hl:BTC'); expect(first).toEqual({ kind: 'plot', name: '甲', ...own, line: 'P', cross: 'any', value: 0, main: true, names: { P: '甲 P' } });
  expect(ruleOf(draftOnScript('l', s), s, 'hl:BTC')).toMatchObject({ kind: 'script', signal: 'A' }); expect(ruleOf(draftOnScript('l', s), s, 'hl:BTC', true)).toMatchObject({ kind: 'plot', line: 'P' });
  const two = ruleOf({ ...draftOnScript('q', s), plot: 'Q', target: 'P', cross: 'enter', lowTarget: '$price' }, s, 'hl:BTC') as AlertRule; expect(two).toMatchObject({ line: 'Q', value: 'P', low: '$price', names: { P: '甲 P', Q: '甲 Q' } }); expect(ruleOf({ ...draftOnScript('q', s), plot: 'Q', target: 'Q' }, s, 'hl:BTC')).toBe('两条线不能相同');
  const ma = create('MA', [], s.lines[0]!.lines[0]!), on = ruleOf(draftOn(ma, { ...s, indicators: [ma] }), s, 'hl:BTC') as AlertRule; expect(on).toMatchObject({ code: 'MA', line: '$source', feed: { ...own, plot: 'P', name: '甲 P', main: true } });
  // 脚本后来删了，打开旧的再存还是一样
  for (const r of [first as AlertRule, two, on]) { expect(isAlertInput({ id: 'a', symbol: 'hl:BTC', interval: '1h', rule: r, when: 'close', note: '', sound: true, on: true })).toBe(true); expect(ruleOf(draftOf(r, from), none, 'hl:BTC')).toEqual(r); }
  expect(ruleOf(draftOnScript('q', s), { ...s, lines: [] }, 'hl:BTC')).toContain('放到图上');
});
