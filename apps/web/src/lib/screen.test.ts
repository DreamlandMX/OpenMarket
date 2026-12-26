import { expect, test } from 'vitest';
import type { Instrument, Quote } from '@om/shared';
import { aboutScreen, dollars, FIRST, parseFilters, parseScreens, sameScreen, passes, picky, rowsOf, screen, tiles, readNumber, ruleReady, ruleText, sift, fits, type Rule } from './screen.ts';

const inst = (id: string, kind: Instrument['kind'], code = id.split(':')[1]!) => ({ id, code, name: `${code}名`, kind }) as Instrument, q = (last: number, prev: number, turnover: number, more: Partial<Quote> = {}): Quote => ({ last, prev, turnover, ...more });
const all = [inst('bitget:NVDA', 'stock-perp'), inst('hl:BTC', 'crypto-perp'), inst('binance:BTCJPY', 'crypto-spot', 'BTC/JPY'), inst('binance:AXYZ', 'crypto-spot', 'A/XYZ'), inst('hl:xyz:GOLD', 'commodity-perp', 'GOLD'), inst('hl:DEAD', 'crypto-perp')];
const quotes = { 'bitget:NVDA': q(110, 100, 5e6, { high: 120, low: 100, funding: 0.0001, fundingHours: 4 }), 'hl:BTC': q(90, 100, 9e8, { funding: 0.00001, fundingHours: 1 }), 'binance:BTCJPY': q(1e7, 1e7, 3e9), 'binance:AXYZ': q(1, 1.02, 9e12), 'hl:xyz:GOLD': q(101, 100, 2e5), 'binance:USDTJPY': q(150, 150, 1) };
const rows = rowsOf(all, quotes), ids = (f: object, mine = new Set<string>()) => screen(rows, { ...FIRST, ...f }, mine).map(r => r.i.code);
test('算出涨跌、振幅、位置，成交额换成美元，资金费率换成 8 小时', () => {
  expect(rows).toHaveLength(5); const [n, b, j, a] = rows; expect(n!.change).toBeCloseTo(10); expect(n!.swing).toBeCloseTo(18.18, 1); expect(n!.place).toBe(50); expect(n!.funding).toBeCloseTo(0.02); expect(b!.funding).toBeCloseTo(0.008); expect(b!.swing).toBeUndefined();
  expect(j!.turnover).toBeCloseTo(2e7); expect(a!.turnover).toBeNaN(); expect(dollars('USDC', {})).toBe(1); expect(dollars('BTC', { 'binance:BTCUSDT': q(5, 5, 1) })).toBe(5);
});
test('筛选和排序，没有数的在最后', () => {
  expect(ids({})).toEqual(['BTC', 'BTC/JPY', 'NVDA', 'GOLD', 'A/XYZ']); expect(ids({ down: false })).toEqual(['GOLD', 'NVDA', 'BTC/JPY', 'BTC', 'A/XYZ']);
  expect(ids({ kind: 'stock' })).toEqual(['NVDA']); expect(ids({ kind: 'other' })).toEqual(['GOLD']); expect(ids({ move: 'up' })).toEqual(['NVDA', 'GOLD']); expect(ids({ move: 'down5' })).toEqual(['BTC']); expect(ids({ floor: 1e6 })).toEqual(['BTC', 'BTC/JPY', 'NVDA']);
  expect(ids({ text: 'nvda名' })).toEqual(['NVDA']); expect(ids({ mine: 'now' }, new Set(['hl:xyz:GOLD']))).toEqual(['GOLD']); expect(ids({ sort: 'code', down: false })[0]).toBe('A/XYZ'); expect(ids({ sort: 'funding' }).slice(0, 2)).toEqual(['NVDA', 'BTC']);
});
test('存的筛选条件坏了就用默认的', () => { expect(parseFilters('{')).toEqual(FIRST); expect(parseFilters('{"kind":"toString","sort":"x","floor":7}')).toEqual(FIRST); expect(parseFilters('{"kind":"stock","floor":1000000,"map":true}')).toMatchObject({ kind: 'stock', floor: 1000000, map: true }); });
test('热力图的块铺满、不出界、不重叠，大小按比例', () => {
  const v = [40, 30, 12, 8, 5, 3, 1, 1], t = tiles(v, x => x, 300, 200); expect(t).toHaveLength(8); expect(t.reduce((s, b) => s + b.w * b.h, 0)).toBeCloseTo(60000);
  for (const b of t) { expect(b.w * b.h).toBeCloseTo(b.item / 100 * 60000); expect(b.x + b.w).toBeLessThan(300.001); expect(b.y + b.h).toBeLessThan(200.001); }
  for (const [i, a] of t.entries()) for (const b of t.slice(i + 1)) expect(Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1e-6 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1e-6).toBe(false);
  expect(tiles([], () => 1, 10, 10)).toEqual([]); expect(tiles([1], x => x, 0, 10)).toEqual([]);
});
test('按指标筛：没算出来的不算符合，关掉后不再按指标排', () => {
  const any = parseFilters('{"tech":{"on":true}}').tech; expect(picky(any)).toBe(false); expect(passes({}, any)).toBe(true); const f = { ...any, rsi: 'low30' as const }; expect(picky(f)).toBe(true); expect(passes({}, f)).toBe(false); expect(passes({ rsi: 25 }, f)).toBe(true); expect(passes({ rsi: 35 }, f)).toBe(false);
  expect(passes({ off20: 1 }, { ...any, ma: 'over20' })).toBe(true); expect(passes({ cross20: 'down' }, { ...any, ma: 'up20' })).toBe(false); expect(passes({ grade: 2 }, { ...any, grade: 'up1' })).toBe(true); expect(passes({}, { ...any, grade: 'down1' })).toBe(false);
  expect(parseFilters('{"sort":"rsi"}').sort).toBe(FIRST.sort); expect(parseFilters('{"sort":"rsi","tech":{"on":true,"rsi":"x"}}')).toMatchObject({ sort: 'rsi', tech: { rsi: 'any' } });
});
test('MACD、布林带、新高新低、放量：没算出来的不算符合', () => {
  const any = parseFilters('{"tech":{"on":true}}').tech; for (const [k, v, yes, no] of [['macd', 'golden', { macd: 'up' }, { macd: 'down' }], ['macd', 'below', { hist: -1 }, { hist: 1 }], ['band', 'over', { band: 101 }, { band: 99 }], ['band', 'low', { band: 5 }, { band: 50 }], ['peak', 'h60', { high: 250 }, { high: 20 }], ['peak', 'l20', { low: 20 }, { high: 20 }], ['surge', 'x2', { surge: 2 }, { surge: 1.9 }]] as const) { const f = { ...any, [k]: v }; expect(picky(f), v).toBe(true); expect(passes(yes, f), v).toBe(true); expect(passes(no, f), v).toBe(false); expect(passes({}, f), v).toBe(false); }
});
test('存几套条件：坏的去掉，一样的认得出，说得清在筛什么', () => {
  const f = parseFilters('{"kind":"stock","move":"up","tech":{"on":true,"peak":"h60","surge":"x2"}}'), [s, ...rest] = parseScreens(JSON.stringify([{ id: 'a', name: '突破', f }, { id: 'b', name: '' }, 5, { name: 'x' }])); expect(rest).toEqual([]); expect(s!.f).toEqual(f); expect(parseScreens('{')).toEqual([]);
  expect(sameScreen(f, { ...f, text: 'nv', map: true })).toBe(true); expect(sameScreen(f, { ...f, floor: 1e6 })).toBe(false); expect(sameScreen(FIRST, { ...FIRST, tech: { ...FIRST.tech, rsi: 'low30' } })).toBe(true); expect(aboutScreen(f)).toBe('美股合约，上涨，创 60 根新高，放量 2 倍以上'); expect(aboutScreen(FIRST)).toBe('不限');
});

test('自己打的数：能写万、亿、k、m，看不懂的不当成 0', () => { for (const [a, b] of [['35', 35], [' 1,000 ', 1000], ['1000万', 1e7], ['1.5亿', 1.5e8], ['2.5m', 2.5e6], ['-3%', -3], ['−3', -3], ['', null], ['abc', undefined], ['5-3', undefined], ['.5', 0.5]] as const) expect(readNumber(a), a).toBe(b); });
test('自定义条件：便宜的先筛，再算指标，最后跑脚本，缺数的不算符合', () => {
  const rules: Rule[] = [{ what: 'last', every: '1d', min: 80, max: 200 }, { what: 'rsi', every: '1h', min: null, max: 40 }, { what: 'macd', every: '1d', is: 'golden' }, { what: 'script', script: 's', name: '我的', every: '1d', out: 'l:a', outName: '线', min: 1, max: null }], f = { ...FIRST, rules };
  const a = sift(rows, f, { techs: {}, scripts: {} }); expect(a.found).toEqual([]); expect(a.ask.every.sort()).toEqual(['1d', '1h']); expect(a.ask.symbols.sort()).toEqual(['bitget:NVDA', 'hl:BTC', 'hl:xyz:GOLD']); expect(a.ask.scripts[0]!.symbols).toEqual([]);
  const techs = { '1h': { left: 0, rows: { 'bitget:NVDA': { rsi: 35 }, 'hl:BTC': { rsi: 39 }, 'hl:xyz:GOLD': { rsi: 60 } } }, '1d': { left: 0, rows: { 'bitget:NVDA': { macd: 'up' as const }, 'hl:BTC': { macd: 'up' as const } } } };
  const b = sift(rows, f, { techs, scripts: {} }); expect(b.ask.scripts[0]!.symbols).toEqual(['hl:BTC', 'bitget:NVDA']); expect(b.found).toEqual([]);
  expect(sift(rows, f, { techs, scripts: { 's 1d': { left: 0, lines: [], rows: { 'bitget:NVDA': { v: { a: 2 }, hit: [] }, 'hl:BTC': { v: { a: 0 }, hit: [] } } } } }).found.map(r => r.i.code)).toEqual(['NVDA']);
  expect(rules.map(ruleText)).toEqual(['现价 80 到 200 美元'.replace(' 美元', ''), '1 小时 RSI 不高于 40', '日线 MACD 刚金叉', '日线 我的 线 不低于 1']); expect(ruleText({ what: 'turnover', every: '1d', min: 1.5e8, max: null })).toBe('24h 成交额 不低于 1.5 亿 美元');
  expect(ruleReady({ what: 'rsi', every: '1d', min: 5, max: 3 })).toBe(false); expect(sift(rows, { ...FIRST, rules: [{ what: 'rsi', every: '1d', min: null, max: null }] }, { techs: {}, scripts: {} }).found).toHaveLength(5);
  expect(fits({ what: 'script', script: 's', name: '', every: '1d', out: 's:金叉', outName: '', min: null, max: null }, { ...rows[0]!, ran: { 's 1d': { v: {}, hit: ['金叉'] } } })).toBe(true);
  expect(parseFilters(JSON.stringify(f))).toEqual(f); expect(parseFilters('{"rules":[5,{"what":"x"},{"what":"macd","is":"zz"},{"what":"rsi","min":"a"}]}').rules).toEqual([{ what: 'rsi', every: '1d', min: null, max: null }]); expect(sameScreen(f, FIRST)).toBe(false);
});
test('满足一个就行：不先筛掉，谁满足就留；收起来照样算', () => {
  const rules: Rule[] = [{ what: 'last', every: '1d', min: 80, max: 95 }, { what: 'rsi', every: '1w', min: null, max: 40 }], f = { ...FIRST, rules, any: true, open: false };
  const techs = { '1w': { left: 0, rows: { 'bitget:NVDA': { rsi: 35 }, 'hl:BTC': { rsi: 70 }, 'hl:xyz:GOLD': { rsi: 60 } } } }, a = sift(rows, f, { techs, scripts: {} });
  expect(a.ask.symbols).toHaveLength(5); expect(a.found.map(r => r.i.code).sort()).toEqual(['BTC', 'NVDA']); expect(sift(rows, { ...f, any: false }, { techs, scripts: {} }).found).toEqual([]);
  expect(sameScreen(f, { ...f, any: false })).toBe(false); expect(sameScreen(f, { ...f, open: true })).toBe(true); expect(aboutScreen(f)).toBe('现价 80 到 95 或者 周线 RSI 不高于 40'); expect(parseFilters(JSON.stringify(f))).toEqual(f);
});
test('覆盖数量：候选、算好、没算成、还剩和没扫描都对得上', () => {
  const many = Array.from({ length: 420 }, (_, i) => ({ ...rows[0]!, i: { ...rows[0]!.i, id: `hl:X${i}` }, turnover: 1000 - i })), rule: Rule = { what: 'script', script: 's', name: '我的', every: '1d', out: 'l:a', outName: '线', min: 1, max: null };
  const ran = Object.fromEntries([...Array.from({ length: 10 }, (_, i) => [`hl:X${i}`, { v: { a: i }, hit: [] }]), ['hl:X10', null]]), { cover, found, ask } = sift(many, { ...FIRST, rules: [rule] }, { techs: {}, scripts: { 's 1d': { left: 289, lines: [], rows: ran } } });
  expect(cover.script).toEqual({ all: 420, done: 10, failed: 1, left: 289, skipped: 120 }); expect(cover.tech).toBeUndefined(); expect(found).toHaveLength(9); expect(ask.scripts[0]!.symbols).toHaveLength(300);
});
