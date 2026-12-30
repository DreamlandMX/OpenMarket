import { expect, it } from 'vitest';
import type { Instrument } from '@om/shared';
import { score } from '../panels/Search.tsx';
import { alike, countOf, fits, groupsOf } from './find.ts';
import { findCode } from './listFile.ts';
import { findInstrument } from '../pine/market.ts';

const at = (id: string, code: string, kind: Instrument['kind'], underlying = code.split('/')[0]!) => ({ id, code, name: code, kind, underlying, priceTick: 1, pricePrecision: 0, volumePrecision: 0, session: '24x7' }) as Instrument;
const HL = at('hl:BTC', 'BTC', 'crypto-perp'), BG = at('bitget:BTCUSDT', 'BTC', 'crypto-perp'), BN = at('binance:BTCUSDT', 'BTC/USDT', 'crypto-spot'), EUR = at('binance:BTCEUR', 'BTC/EUR', 'crypto-spot'), NV = at('bitget:NVDAUSDT', 'NVDA', 'stock-perp'), NH = at('hl:xyz:NVDA', 'NVDA', 'stock-perp');
const XAU = at('bitget:XAUUSDT', 'XAU', 'commodity-perp'), GOLD = at('hl:xyz:GOLD', 'GOLD', 'commodity-perp'), STX = at('bitget:STXSTOCKUSDT', 'STX', 'stock-perp'), COIN = at('bitget:STXUSDT', 'STX', 'crypto-perp'), SHARE = { ...at('cap:BTC.D', 'BTC.D', 'share'), legs: [BN] } as Instrument;
const ALL = [HL, BG, BN, EUR, NV, NH, XAU, GOLD, STX, COIN, SHARE], ids = (p: Parameters<typeof fits>[1]) => ALL.filter(i => fits(i, p)).map(i => i.id);

it('按来源、类型和交易所类型筛选，几项可以一起用', () => {
  expect(ids({})).toHaveLength(ALL.length); expect(ids({ cat: 'crypto', source: 'bitget' })).toEqual([BG.id, COIN.id]); expect(ids({ venue: 'dex' })).toEqual([HL.id, NH.id, GOLD.id]);
  expect(ids({ cat: 'crypto', form: 'spot' })).toEqual([BN.id, EUR.id]); expect(ids({ form: 'share' })).toEqual([SHARE.id]); expect(ids({ source: 'hl', venue: 'cex' })).toEqual([]);
});
it('每个选项后面的数量是选了它以后能看到的个数', () => {
  for (const [dim, v] of [['source', 'hl'], ['form', 'perp'], ['venue', 'cex'], ['cat', 'stock']] as const) for (const p of [{}, { cat: 'crypto' }, { source: 'bitget' }] as const) expect(countOf(ALL, p, dim, v)).toBe(ids({ ...p, [dim]: v }).length);
});
it('同一个标的归到一起；现货和合约分开，重名的股票和币也分开', () => {
  const g = groupsOf(ALL).map(x => [x.head.id, ...x.rest.map(i => i.id)]);
  expect(g).toEqual([[HL.id, BG.id], [BN.id, EUR.id], [NV.id, NH.id], [XAU.id, GOLD.id], [STX.id], [COIN.id], [SHARE.id]]);
  const k = groupsOf([at('hl:kPEPE', 'kPEPE', 'crypto-perp'), at('bitget:PEPEUSDT', 'PEPE', 'crypto-perp'), at('bitget:1000BONKUSDT', '1000BONK', 'crypto-perp'), at('binance:1INCHUSDT', '1INCH/USDT', 'crypto-spot')]); expect(k.map(x => x.rest.length)).toEqual([1, 0, 0]);
});
it('两家叫法不同的也能一起搜到', () => { expect(score(XAU, 'gold')).toBe(0); expect(score(GOLD, 'xau')).toBeGreaterThanOrEqual(0); expect(score(GOLD, 'xau')).toBeLessThanOrEqual(1); expect(score(GOLD, 'gold')).toBe(0); expect(score(NV, 'gold')).toBe(-1); });
it('多了 Bitget 的加密合约以后，导入代码表和脚本认的还是原来那个', () => {
  expect(findCode('BTCUSDT', ALL)).toBe(BN.id); expect(findCode('BINANCE:BTCUSDT', ALL)).toBe(BN.id); expect(findCode('BITGET:BTCUSDT.P', ALL)).toBe(BG.id); expect(findCode('BTC', ALL)).toBe(HL.id); expect(findCode('NASDAQ:NVDA', ALL)).toBe(NV.id);
  expect(findInstrument('BINANCE:BTCUSDT', ALL, NV)?.id).toBe(BN.id); expect(findInstrument('BINANCE:BTCUSDT', ALL, BG)?.id).toBe(BN.id); expect(findInstrument('BITGET:BTCUSDT.P', ALL, BN)?.id).toBe(BG.id); expect(findInstrument('BTCUSDT', ALL, BN)?.id).toBe(BN.id); expect(findInstrument('BYBIT:BTCUSDT', ALL, BG)?.id).toBe(BG.id);
});

it('搜俗称也能找到指数，同名的股票不受影响', () => {
  const us30 = at('mexc:US30_USDT', 'US30', 'index-perp'), dow = at('x:DOW', 'DOW', 'stock-perp'), ton = at('hl:GRAM', 'GRAM', 'crypto-perp');
  expect(['dow', '道指', 'DJI', 'us30'].map(q => alike(us30, q))).toEqual([true, true, true, false]); expect(alike(dow, 'us30')).toBe(false); expect(alike(ton, 'dow')).toBe(false);
});
