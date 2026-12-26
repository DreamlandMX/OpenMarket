import { expect, it } from 'vitest';
import type { Instrument } from '@om/shared';
import { pairsFor, score, tidy, typing } from './Search.tsx';

const ins = (code: string, name: string, kind: Instrument['kind'] = 'crypto-spot') => ({ id: `binance:${code}`, code, name, kind, underlying: code.split('/')[0] }) as Instrument;
it('只记得名字时，美元计价的排在前面', () => {
  expect(score(ins('ETH/USDT', '以太坊'), '以太')).toBeLessThan(score(ins('ETH/BTC', '以太坊'), '以太')); expect(score(ins('ETH/USDT', '以太坊'), 'zzz')).toBe(-1);
});
it('没输入时先列股票', () => expect(score(ins('NVDA', '英伟达', 'stock-perp'), '')).toBeLessThan(score(ins('PAXG', '黄金代币', 'commodity-perp'), '')));
it('写成 A/B 时给出比值：同一家的排前面，不会自己除自己，名字没对上就没有', () => {
  const at = (p: string, code: string, name = code) => ({ ...ins(code, name, 'stock-perp'), id: `${p}:${code}` }), all = [at('bitget', 'NVDA', '英伟达'), at('hl', 'NVDA'), at('bitget', 'AAPL'), at('hl', 'BTC'), at('binance', 'BTC/USDT'), at('binance', 'ETH/BTC'), at('hl', 'NVDAX')], ids = (q: string) => pairsFor(q, all).map(r => r.id);
  expect(ids('nvda/aapl')).toEqual(['ratio:bitget:NVDA|bitget:AAPL', 'ratio:hl:NVDA|bitget:AAPL']); expect(ids('nvda/btc')[0]).toBe('ratio:hl:NVDA|hl:BTC'); expect(ids('nvda/btc')).toHaveLength(3);
  expect(ids('nvda/nvda')).toEqual(['ratio:bitget:NVDA|hl:NVDA', 'ratio:hl:NVDA|bitget:NVDA']); expect(ids('英伟达/aapl')[0]).toBe('ratio:bitget:NVDA|bitget:AAPL');
  for (const q of ['nvda', 'nvda/', '/btc', 'nvda/zzz', 'nvda/btc/zzz']) expect(ids(q)).toEqual([]);
});
it('连着写三个：依次相除，同一家的排前面', () => {
  const all = ['bitget', 'hl'].flatMap(p => ['NVDA', 'AAPL', 'TSLA'].map(c => ({ ...ins(c, c, 'stock-perp'), id: `${p}:${c}`, pricePrecision: 2 }))); expect(pairsFor('nvda/aapl/tsla', all)[0]).toMatchObject({ id: 'ratio:bitget:NVDA|bitget:AAPL|bitget:TSLA', code: 'NVDA/AAPL/TSLA' }); expect(pairsFor('nvda-aapl-tsla', all)[0]!.kind).toBe('spread');
  for (const q of ['nvda/aapl/', 'nvda/nvda/nvda']) expect(pairsFor(q, all)).toEqual([]);
});
it('写成 A-B 时给出价差', () => {
  const at = (code: string) => ({ ...ins(code, code, 'stock-perp'), id: `bitget:${code}`, pricePrecision: 2 }), all = [at('NVDA'), at('AAPL')]; expect(pairsFor('nvda-aapl', all)).toMatchObject([{ id: 'spread:bitget:NVDA|bitget:AAPL', code: 'NVDA-AAPL', kind: 'spread' }]);
  for (const q of ['nvda-', '-aapl', 'a-b-c', 'nvda-aapl/x']) expect(pairsFor(q, all)).toEqual([]);
});
it('能写算式：加减乘除、括号、数字和百分号；点过的品种就用那一个', () => {
  const at = (p: string, c: string) => ({ ...ins(c, c, 'crypto-perp'), id: `${p}:${c}`, pricePrecision: 2 }), all = ['bitget', 'hl'].flatMap(p => ['BTC', 'ETH', 'XAU'].map(c => at(p, c)));
  expect(pairsFor('btc/(btc+eth)*100', all)[0]).toMatchObject({ id: 'calc:A/(A+B)*100|bitget:BTC|bitget:ETH', code: 'BTC/(BTC+ETH)*100', name: 'BTC ÷ (BTC + ETH) × 100', kind: 'calc' });
  expect(pairsFor('(btc/xau)%', all)[0]!.code).toBe('((BTC/XAU))*100'); expect(pairsFor('1/btc', all)[0]!.id).toBe('calc:1/A|bitget:BTC');
  expect(pairsFor('btc*xau', all, new Map([['xau', at('hl', 'XAU')], ['btc', at('hl', 'BTC')]])).map(i => i.id)).toEqual(['calc:A*B|hl:BTC|hl:XAU']);
  for (const q of ['btc+', '(btc', 'btc+zzz', '1+2', 'btc**eth']) expect(pairsFor(q, all)).toEqual([]);
  expect(typing('btc/(eth+x')).toEqual({ before: 'btc/(eth+', word: 'x' }); expect(typing('btc')).toBeNull(); expect(tidy('ＢTC ÷（黄金）'.replace('Ｂ', 'B'))).toBe('btc/(黄金)');
});
