import { expect, it } from 'vitest';
import { spanWords } from '@om/shared';
import type { Instrument } from '@om/shared';
import { classNamed, groupFor } from './watch.ts';
import { foreignCode } from './listFile.ts';
import { readInterval } from './typedInterval.ts';
import { readDate } from '../ui/DatePick.tsx';
import { comma, priceText, shortest } from '@om/shared';

it('新加的品种放进同一类的那组', () => {
  const list = ['#股票', 'nv', 'ap', '#指数和商品', 'sp', '#币', 'btc', '#加密货币'], kind = (id: string) => ({ nv: 'stock', ap: 'stock', sp: 'other', btc: 'coin' })[id];
  expect(groupFor(list, 'stock', kind, classNamed)).toBe('#股票'); expect(groupFor(list, 'coin', kind, classNamed)).toBe('#币'); expect(groupFor(['#加密货币'], 'coin', kind, classNamed)).toBe('#加密货币'); expect(groupFor(['nv'], 'stock', kind, classNamed)).toBeNull(); expect(groupFor(['#观察', 'btc'], 'stock', kind, classNamed)).toBeNull();
});
it('导出成 TradingView 认得的代码', () => {
  const i = (id: string, code: string, kind: string, underlying = code) => ({ id, code, kind, underlying }) as unknown as Instrument, of = (x: Instrument) => foreignCode(x, x.id);
  expect(of(i('binance:BTCUSDT', 'BTC/USDT', 'crypto-spot', 'BTC'))).toBe('BINANCE:BTCUSDT'); expect(of(i('hl:BTC', 'BTC', 'crypto-perp'))).toBe('HYPERLIQUID:BTCUSDC.P'); expect(of(i('bitget:BTCUSDT', 'BTC', 'crypto-perp'))).toBe('BITGET:BTCUSDT.P'); expect(of(i('okx:BTC-USDT-SWAP', 'BTC', 'crypto-perp'))).toBe('OKX:BTCUSDT.P'); expect(of(i('bitget:XAUUSDT', 'XAU', 'commodity-perp'))).toBe('TVC:GOLD');
});
it('打秒的周期说没有，不去搜品种', () => { expect(readInterval('10s')).toHaveProperty('bad'); expect(readInterval('30秒')).toHaveProperty('bad'); expect(readInterval('4h')).toEqual({ interval: '4h' }); });
it('手打的日期', () => { expect(readDate('2026-1-5', true)).toBe('2026-01-05'); expect(readDate('2026/12/30 9:05', false)).toBe('2026-12-30T09:05'); expect(readDate('2026年12月30日', true)).toBe('2026-12-30'); expect(readDate('2026-02-30', true)).toBeUndefined(); expect(readDate('12/30/2026', true)).toBeUndefined(); });
it('提醒的句子里周期写成中文', () => { expect(spanWords('BTC 15m 价格 上穿 1,000')).toBe('BTC 15分 价格 上穿 1,000'); expect(spanWords('1d 价格 大于 5，并且 4h RSI 14 大于 70')).toBe('日线 价格 大于 5，并且 4时 RSI 14 大于 70'); expect(comma(1234567.89)).toBe('1,234,567.89'); expect(comma(0.0000012)).toBe('0.0000012'); expect(priceText(-1234.5, 2)).toBe('-1,234.50'); expect(shortest).toBeTypeOf('function'); });
