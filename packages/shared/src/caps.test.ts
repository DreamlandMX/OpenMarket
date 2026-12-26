import { expect, it } from 'vitest';
import { CAP_IDS, CAP_LEGS, capFormula, isCaps, setCaps, type Caps } from './caps.ts';
import { formulaOf } from './formula.ts';
import { combine, isPair, isSpread, legsOf, pairOf, swapped } from './ratio.ts';

const caps: Caps = { supply: [20, 120, 130, 60000, 600, 95000, 157000, 37000], stable: 300, other: 100, alts: 400, at: 1 }, prices = [50, 1, 1, 1 / 600, 1 / 6, 1 / 950, 1 / 1570, 1 / 370];
it('占比 = 自己的市值 ÷ 总市值：其余的币跟着涨跌，稳定币不变', () => {
  const own = caps.supply.map((s, i) => s * prices[i]!), total = own[0]! + own.slice(1).reduce((a, b) => a + b) * 1.25 + 300, run = (coin: number) => formulaOf(capFormula(coin, caps))!.run(prices);
  expect(run(0)).toBeCloseTo(own[0]! / total * 100, 3); expect(run(1)).toBeCloseTo(own[1]! / total * 100, 3);
});
it('现在的数量也能写成合规的算式，用到 8 个币', () => {
  for (const id of CAP_IDS) { const p = pairOf(id)!; expect(formulaOf(p.op.slice(1))).toMatchObject({ used: 8, signed: false }); expect(p.legs).toEqual(CAP_LEGS); expect(p.op.length).toBeLessThanOrEqual(121); }
  // 2026-12-25 的价格，CoinGecko 那天写的是 54.4 和 10.5
  const now = [49668, 1583.47, 466.16, 0.816058, 61.11, 0.286349, 0.04997356, 0.129389]; expect(combine(pairOf('cap:BTC.D')!.op, ...now)).toBeCloseTo(54.7, 0); expect(combine(pairOf('cap:ETH.D')!.op, ...now)).toBeCloseTo(10.6, 0);
});
it('算合成的品种，但不能再套进别的算式，也不能对调', () => {
  expect(isPair('cap:BTC.D')).toBe(true); expect(isSpread('cap:BTC.D')).toBe(false); expect(swapped('cap:BTC.D')).toBe('cap:BTC.D'); expect(pairOf('cap:XXX.D')).toBeUndefined(); expect(pairOf('cap:toString')).toBeUndefined(); expect(legsOf('ratio:cap:BTC.D|hl:ETH')).toBeUndefined();
});
it('取到的数不完整就不用', () => {
  expect(isCaps(caps)).toBe(true); for (const bad of [null, {}, { ...caps, stable: NaN }, { ...caps, supply: caps.supply.slice(1) }, { ...caps, other: -5 }, { ...caps, supply: [null, ...caps.supply.slice(1)] }]) expect(isCaps(bad)).toBe(false);
  const before = pairOf('cap:BTC.D')!.op; setCaps(caps); expect(pairOf('cap:BTC.D')!.op).not.toBe(before);
});
