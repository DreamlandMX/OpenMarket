import { expect, it } from 'vitest';
import type { Candle, HistoryPage, Instrument } from '@om/shared';
import { pairInstrument } from '@om/shared';
import { findInstrument, pack, ScriptMarket, tickerOf } from './market.ts';
import { runScript } from './run.ts';

const H = 3_600_000, D = 24 * H, BTC: Instrument = { id: 'hl:BTC', code: 'BTC', name: 'BTC', kind: 'crypto-perp', underlying: 'BTC', priceTick: 1, pricePrecision: 0, volumePrecision: 2, session: '24x7' }, ETH = { ...BTC, id: 'hl:ETH', code: 'ETH', name: 'ETH', underlying: 'ETH' };
const hours = Array.from({ length: 40 * 24 }, (_, i): Candle => ({ time: i * H, open: i, high: i + 2, low: i - 2, close: i + 1, volume: 1 }));
const days = Array.from({ length: 40 }, (_, d): Candle => { const all = hours.slice(d * 24, d * 24 + 24); return { time: d * D, open: all[0]!.open, high: all.at(-1)!.high, low: all[0]!.low, close: all.at(-1)!.close, volume: 24 }; });
const make = () => new ScriptMarket(async (_s, i, to): Promise<HistoryPage> => ({ candles: (i === '1d' ? days : hours).filter(c => to === undefined || c.time < to), hasMore: false }));

it('回放时正在走的大周期只含放出来的部分，刚好走完时和真实的一样', async () => {
  const m = make(), at = async (n: number, i = BTC) => Array.from((await m.bars(i.code, 'D', 0, undefined, [BTC, ETH], BTC, { until: n * H, bars: hours.slice(0, n) })).bars).slice(-7);
  expect(await at(10 * 24 + 5)).toEqual([10 * D, 11 * D - 1, 240, 246, 238, 245, 5]); expect(await at(11 * 24)).toEqual([10 * D, 11 * D - 1, 240, 265, 238, 264, 24]);
  // 别的品种不知道它走到哪了，停在上一根的收盘价
  expect(await at(10 * 24 + 5, ETH)).toEqual([10 * D, 11 * D - 1, 240, 240, 240, 240, 0]);
});
it('脚本里的大周期：没走完时是前一天的，走完那一刻才变；提前看的写法也看不到未来', async () => {
  const source = '//@version=6\nindicator("t")\nplot(request.security(syminfo.tickerid, "D", close), "c")\nplot(request.security(syminfo.tickerid, "D", high, lookahead = barmerge.lookahead_on), "h")';
  const at = async (n: number) => { const m = make(), bars = hours.slice(20 * 24, n), r = await runScript({ source, inputs: {}, bars: pack(bars, '1h'), info: { ticker: 'HYPERLIQUID:BTC', name: 'BTC', tick: 1, digits: 0, currency: 'USD', stock: false }, timeframe: '60' }, (t, f, from, to) => m.bars(t, f, from, to, [BTC], BTC, { until: n * H, bars: hours.slice(0, n) })); return r.layers.map(l => (l as { values: number[] }).values.at(-1)); };
  expect(await at(30 * 24 + 13)).toEqual([days[29]!.close, 30 * 24 + 12 + 2]); expect(await at(31 * 24)).toEqual([days[30]!.close, days[30]!.high]);
});
it('图上是比值时：脚本要它自己就给它，要其中一边就给那一边', () => {
  const r = pairInstrument('ratio', BTC, ETH, 0.5), all = [BTC, ETH]; expect(tickerOf(r)).toBe('RATIO:BTC/ETH');
  expect(findInstrument(tickerOf(r), all, r)).toBe(r); expect(findInstrument('BTC/ETH', all, r)).toBe(r); expect(findInstrument('ETH', all, r)?.id).toBe('hl:ETH'); expect(findInstrument('BTCUSD', all, r)?.id).toBe('hl:BTC');
});
it('同一只股票几家都有时，用和图上同一家的；总股数只取一次', async () => {
  const one = (id: string, code: string, kind = 'stock-perp') => ({ ...BTC, id, code, underlying: code.replace('USDT', ''), kind }) as Instrument, all = [one('hl:xyz:COST', 'COST'), one('bitget:COSTUSDT', 'COST'), one('hl:xyz:NVDA', 'NVDA'), one('bitget:NVDAUSDT', 'NVDA')];
  expect(findInstrument('NASDAQ:COST', all, all[3]!)?.id).toBe('bitget:COSTUSDT'); expect(findInstrument('NASDAQ:COST', all, all[2]!)?.id).toBe('hl:xyz:COST'); expect(findInstrument('NASDAQ:COST', all, BTC)?.id).toBe('hl:xyz:COST');
  let n = 0; const m = new ScriptMarket(async () => ({ candles: [], hasMore: false }), async () => { n++; return 5; }); for (let i = 0; i < 2; i++) expect((await m.bars('COST', '', undefined, undefined, all, all[3]!)).info).toMatchObject({ ticker: 'BITGET:COSTUSDT', shares: 5 }); expect(n).toBe(1);
});
