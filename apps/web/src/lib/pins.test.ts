import { expect, it } from 'vitest';
import type { YieldDay } from '@om/shared';
import { readHidden, readPins } from './pins.ts';
import { screenWith } from './screen.ts';
import { dayAt, linesOf } from './yields.ts';

it('侧栏固定的工具：没存过给默认的，全拿掉了就是空的，坏的和重复的不要', () => { expect(readPins(null)).toEqual(['yields', 'options']); expect(readPins('[]')).toEqual([]); expect(readPins('["keys","x","keys","shot"]')).toEqual(['keys', 'shot']); expect(readPins('{')).toEqual(['yields', 'options']); });
it('自选整页藏起来的列', () => { expect(readHidden(null)).toEqual(['high', 'low', 'year']); expect(readHidden('[]')).toEqual([]); expect(readHidden('["rsi",3]')).toEqual(['rsi']); });
const d = (day: string, v = 1): YieldDay => ({ day, y: [v] });
it('收益率：周末用前面最近的一天，太久没有的不凑数；几个国家画同一天', () => {
  const us = [d('2026-12-23'), d('2026-12-24')]; expect(dayAt(us, '2026-12-27')?.day).toBe('2026-12-24'); expect(dayAt(us, '2027-02-01')).toBeUndefined(); expect(dayAt(us, '2026-12-01')).toBeUndefined();
  const old = { us, 'us 2008-01-01': [d('2007-12-31')], 'us 2008-01-02': [d('2008-01-02')], eu: [d('2026-12-23')], 'eu 2008-01-02': [d('2008-01-02')] };
  expect(linesOf(old, ['us'], '2008-01-01').at(-1)).toEqual({ name: '选的那天', d: d('2007-12-31') }); expect(linesOf(old, ['us', 'eu'], '2008-01-02').map(l => [l.name, l.d.day])).toEqual([['美国', '2008-01-02'], ['欧元区', '2008-01-02']]); expect(linesOf(old, ['us', 'eu'], '').map(l => l.d.day)).toEqual(['2026-12-24', '2026-12-23']);
});
it('用脚本筛：只筛正在看的自选表，先选第一个提醒', () => {
  const of = (source: string) => screenWith({ script: { id: 'a', source, on: false, inputs: {} } as never, every: '4h' }); const f = of('//@version=6\nindicator("我的")\nalertcondition(true, "上穿")\nplot(close)');
  expect(f.mine).toBe('now'); expect(f.rules).toEqual([{ what: 'script', script: 'a', name: '我的', every: '4h', out: 's:上穿', outName: '触发“上穿”', min: null, max: null }]); expect(of('indicator("x")\nplot(close)').rules[0]).toMatchObject({ out: '' });
});
