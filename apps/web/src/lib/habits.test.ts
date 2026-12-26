import { expect, it } from 'vitest';
import type { Alert, AlertEvent } from '@om/shared';
import { crossLines, isCursor } from '../chart/cursor.ts';
import { arrangeAlerts, forEach, popsNow, type AlertSort } from './alertList.ts';
import { fitWithin } from './images.ts';
import { readInterval } from './typedInterval.ts';

it('直接打周期：没有单位是分钟，大写 M 是月，不像周期的拿去搜品种', () => {
  const ok = (t: string) => (readInterval(t) as { interval: string }).interval;
  expect(['5', '13', '60', '240', '1440', '4h', '4H', '1D', '2 w', '3M', '3m', '15分钟', '2小时'].map(ok)).toEqual(['5m', '13m', '1h', '4h', '1d', '4h', '4h', '1d', '2w', '3M', '3m', '15m', '2h']);
  expect(readInterval('')).toBeNull(); expect(readInterval('0')).toEqual({ bad: '分钟只能填 1 到 1440' }); expect(readInterval('30h')).toEqual({ bad: '小时只能填 1 到 24' }); expect(readInterval('1000PEPE')).toEqual({ word: '1000PEPE' }); expect(readInterval('NVDA')).toEqual({ word: 'NVDA' });
});
const a = (id: string, symbol: string, more: Partial<Alert> = {}) => ({ id, symbol, on: true, ...more }) as Alert;
it('提醒：搜索、只看一个品种、排序', () => {
  const all = [a('1', 'NVDA', { hit: 5 }), a('2', 'BTC', { on: false }), a('3', 'NVDA', { hit: 9, on: false }), a('4', 'AAPL', { list: 'main' })];
  const ids = (text = '', sort: AlertSort = 'new', only = '') => arrangeAlerts(all, { text, sort, only }, x => `${x.symbol} 上穿 ${x.on ? '运行中' : '已停用'}`, x => x.symbol, (_, id) => id === 'BTC').map(x => x.id).join('');
  expect(ids()).toBe('4321'); expect(ids('', 'old')).toBe('1234'); expect(ids('', 'code')).toBe('4231'); expect(ids('', 'hit')).toBe('3142'); expect(ids('', 'state')).toBe('4132');
  expect(ids('nvda 停用')).toBe('3'); expect(ids('', 'new', 'NVDA')).toBe('31'); expect(ids('', 'new', 'BTC')).toBe('42'); expect(ids('没有')).toBe('');
});
it('一起改：有的没成也接着做，最后说几条没成', async () => {
  const done: number[] = []; expect(await forEach([1, 2, 3], async n => { if (n === 2) throw new Error('断开'); done.push(n); })).toBe('有 1 条没有改成：断开'); expect(done).toEqual([1, 3]); expect(await forEach([1], async () => {})).toBe('');
});
it('弹出的提醒平时只露最新一条，展开才全列', () => { const e = (n: number) => Array.from({ length: n }, (_, id) => ({ id }) as AlertEvent), ids = (n: number, all: boolean) => popsNow(e(n), all).shown.map(x => x.id); expect(ids(4, false)).toEqual([0]); expect(popsNow(e(4), false).more).toBe(3); expect(ids(4, true)).toEqual([0, 1, 2, 3]); expect(popsNow(e(4), true).more).toBe(0); expect(popsNow(e(1), false).more).toBe(0); });
it('光标画哪几条线，大图缩到多大', () => {
  expect(crossLines()).toEqual({ horizontal: true, vertical: true }); expect(crossLines('horizontal')).toEqual({ horizontal: true, vertical: false }); expect(crossLines('dot')).toEqual({ horizontal: false, vertical: false }); expect(isCursor('toString')).toBe(false);
  expect(fitWithin(3200, 1000)).toEqual({ width: 1600, height: 500 }); expect(fitWithin(300, 200)).toEqual({ width: 300, height: 200 }); expect(fitWithin(5000, 1)).toEqual({ width: 1600, height: 1 });
});
