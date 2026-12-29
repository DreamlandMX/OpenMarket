import { expect, it, vi } from 'vitest';
vi.mock('klinecharts', () => ({ registerIndicator() {}, registerOverlay() {}, registerFigure() {}, registerYAxis() {} }));
import type { Drawing, Instrument } from '@om/shared';
import { groupNames, join, leaveGroup, listed, moveTo, newGroup, step, toEdge } from '../chart/drawOrder.ts';
import { create } from '../chart/indicators.ts';
import { wings, worth } from '../panels/marks.ts';
import { makeLink, openLink, readLink } from './link.ts';
import { findCode, listText, parseList } from './listFile.ts';
import { arrange, parseGrid } from './panes.ts';
import { DEFAULT } from './view.ts';
import { arrangeList, nextSort } from './watch.ts';

const ins = (id: string, code: string, kind: Instrument['kind'], underlying = code.split('/')[0]!) => ({ id, code, name: code, kind, underlying }) as Instrument;
const ALL = [ins('bitget:NVDAUSDT', 'NVDA', 'stock-perp'), ins('hl:xyz:NVDA', 'NVDA', 'stock-perp'), ins('hl:BTC', 'BTC', 'crypto-perp'), ins('binance:BTCUSDT', 'BTC/USDT', 'crypto-spot'), ins('binance:ETHBTC', 'ETH/BTC', 'crypto-spot')];
it('自选导出再导入一样', () => {
  const l = { id: 'x', name: '科技', items: ['#美股', 'bitget:NVDAUSDT', '#币', 'hl:BTC', 'ratio:hl:BTC|bitget:NVDAUSDT'] }, text = listText(l, { 'hl:BTC': 'red' }, { 'hl:BTC': '看\t6 万\n突破', 'bitget:NVDAUSDT': '财报' });
  expect(parseList(text, ALL)).toEqual({ items: l.items, flags: { 'hl:BTC': 'red' }, notes: { 'hl:BTC': '看 6 万 突破', 'bitget:NVDAUSDT': '财报' }, unknown: [], same: 0, over: 0 });
});
it('认得别处导出的代码表，认不出的列出来，重复的只留一个', () => {
  expect(parseList('###SECTION 1,NASDAQ:NVDA,BINANCE:BTCUSDT,HYPERLIQUID:BTC,FOO:ZZZ\nNVDA', ALL)).toMatchObject({ items: ['#SECTION 1', 'bitget:NVDAUSDT', 'binance:BTCUSDT', 'hl:BTC'], unknown: ['FOO:ZZZ'] });
  expect(findCode('BTC', ALL)).toBe('hl:BTC'); expect(findCode('ETHBTC', ALL)).toBe('binance:ETHBTC'); expect(findCode('', ALL)).toBeUndefined();
  const many = Array.from({ length: 2005 }, (_, i) => ins(`hl:T${i}`, `T${i}`, 'crypto-perp')); expect(parseList(many.map(i => i.id).join('\n'), many)).toMatchObject({ over: 5, unknown: [] });
});
it('美股和指数不会认成同名的币，指数、期货对到同一标的的合约', () => {
  const all = [...ALL, ins('hl:SPX', 'SPX', 'crypto-perp'), ins('bitget:FUSDT', 'F', 'crypto-perp'), ins('bitget:SP500USDT', 'SP500', 'index-perp'), ins('hl:xyz:SP500', 'SP500', 'index-perp'), ins('hl:xyz:XYZ100', 'XYZ100', 'index-perp'), ins('bitget:XAUUSDT', 'XAU', 'commodity-perp'), ins('hl:xyz:GOLD', 'GOLD', 'commodity-perp'), ins('bitget:BRKBUSDT', 'BRKB', 'stock-perp'), ins('bitget:SKHYNIXUSDT', 'SKHYNIX', 'stock-perp'), ins('bitget:VUSDT', 'V', 'stock-perp'), ins('cap:BTC.D', 'BTC.D', 'share' as Instrument['kind'])], to = (t: string) => findCode(t, all);
  expect(['NYSE:F', 'KRX:F', 'LSE:V', 'TVC:IXIC', 'HKEX:HTI1!', 'NASDAQ:BTC'].map(to)).toEqual(Array(6).fill(undefined));
  expect(['TVC:SPX', 'BLACKBULL:SPX500', 'OANDA:SPX500USD', 'CME_MINI:ES1!'].map(to)).toEqual(Array(4).fill('bitget:SP500USDT'));
  expect(['HYPERLIQUID:SPX', 'BYBIT:SPXUSDT.P', 'BLACKBULL:NAS100', 'CME_MINI:NQ1!', 'TVC:GOLD', 'NYSE:V', 'NYSE:BRK.B', 'KRX:000660', 'CRYPTOCAP:BTC.D', 'CME:BTC1!', 'CAPITALCOM:NVDA'].map(to)).toEqual(['hl:SPX', 'hl:SPX', 'hl:xyz:XYZ100', 'hl:xyz:XYZ100', 'bitget:XAUUSDT', 'bitget:VUSDT', 'bitget:BRKBUSDT', 'bitget:SKHYNIXUSDT', 'cap:BTC.D', 'hl:BTC', 'bitget:NVDAUSDT']);
  expect(['BINANCE:BTCUSDT/TVC:GOLD', 'NASDAQ:NVDA-TVC:SPX', 'NYSE:F/TVC:GOLD', 'TVC:GOLD/TVC:GOLD', 'TVC:GOLD*2/TVC:SPX', '(NASDAQ:NVDA+NYSE:V)/TVC:SPX'].map(to)).toEqual(['ratio:binance:BTCUSDT|bitget:XAUUSDT', 'spread:bitget:NVDAUSDT|bitget:SP500USDT', undefined, undefined, undefined, undefined]);
  expect(parseList('###\u2064股票,TVC:SPX,CME_MINI:ES1!,NYSE:F', all)).toEqual({ items: ['#股票', 'bitget:SP500USDT'], flags: {}, notes: {}, unknown: ['NYSE:F'], same: 1, over: 0 });
});
it('点列标题：先从大到小，再反过来，第三下恢复', () => {
  let s = nextSort(null, 'pct'); expect(s).toEqual({ by: 'pct', down: true }); s = nextSort(s, 'pct'); expect(s).toEqual({ by: 'pct', down: false }); expect(nextSort(s, 'pct')).toBeNull(); expect(nextSort(s, 'name')).toEqual({ by: 'name', down: false });
});
it('只在组里排，没有数值的在后面；筛选后空的组不显示', () => {
  const v: Record<string, number> = { a: 1, b: 3, d: 5, e: 9 }, list = ['a', 'b', '#G', 'c', 'd', 'e', '#H', 'f'], ids = (x: { id: string }[]) => x.map(l => l.id).join('');
  expect(ids(arrangeList(list, null, { by: 'pct', down: true }, id => v[id]))).toBe('ba#Gedc#Hf'); expect(ids(arrangeList(list, null, { by: 'pct', down: false }, id => v[id]))).toBe('ab#Gdec#Hf'); expect(arrangeList(list, id => id === 'd', null, () => 0)).toEqual([{ id: '#G', at: 2 }, { id: 'd', at: 4 }]);
});

// 存的时候先画的在前，列表里反过来，所以 abc 显示成 c b a
const d = (id: string, group?: string) => ({ id, tool: 'hline', points: [], color: null, width: 1, dash: false, ...(group && { group }) }) as unknown as Drawing, set = (...ids: string[]) => new Set(ids);
const show = (items: Drawing[]) => listed(items).map(x => x.id + (x.group ?? '')).join(' ');
it('画线顺序：拖动、上下一层、最上最下', () => {
  const l = [d('a'), d('b'), d('c')]; expect(show(l)).toBe('c b a'); expect(show(moveTo(l, set('a'), 'c', false))).toBe('a c b'); expect(show(moveTo(l, set('c'), 'a', true))).toBe('b a c'); expect(show(moveTo(l, set('c', 'a'), 'b', true))).toBe('b c a');
  expect(show(step(l, 'a', true))).toBe('c a b'); expect(show(step(l, 'c', true))).toBe('c b a'); expect(show(toEdge(l, set('b'), true))).toBe('b c a'); expect(show(toEdge(l, set('b'), false))).toBe('c a b');
});
it('画线分组：放进、拖进、移出、拆开，组里的总挨着', () => {
  const l = [d('a'), d('b'), d('c'), d('e')], g = join(l, set('a', 'c'), 'G'); expect(show(g)).toBe('e cG aG b'); expect(groupNames(g)).toEqual(['G']); expect(newGroup(join(l, set('a'), '第 1 组'))).toBe('第 2 组');
  expect(show(moveTo(g, set('b'), 'c', true))).toBe('e cG bG aG'); expect(show(moveTo(g, set('c'), 'b', true))).toBe('e aG b c'); expect(show(moveTo(g, set('a', 'c'), 'e', false))).toBe('cG aG e b'); expect(show(moveTo(g, set('b'), { group: 'G' }, false))).toBe('e b cG aG');
  expect(show(step(g, { group: 'G' }, true))).toBe('cG aG e b'); expect(show(step(g, 'b', true))).toBe('e b cG aG'); expect(show(step(g, 'a', true))).toBe('e aG cG b'); expect(show(leaveGroup(g, 'G'))).toBe('e c a b'); expect(show(leaveGroup(g, set('a')))).toBe('e a cG b');
  const two = join(g, set('b', 'e'), 'H'); expect(show(two)).toBe('eH bH cG aG'); expect(show(moveTo(two, set('c', 'a'), 'e', true))).toBe('eH bH cG aG'); expect(show(moveTo(two, set('c', 'a'), 'e', false))).toBe('cG aG eH bH'); expect(show(toEdge(two, set('a'), true))).toBe('a eH bH cG');
});

it('链接：打开后是同样的几张图，脚本和收起来的格子留着；坏的不认', () => {
  const old = parseGrid(null, DEFAULT, { items: [], favorites: [], folded: false }), from = arrange({ ...old, panes: [{ ...old.panes[0]!, symbol: 'hl:中/x', interval: '4h', items: [create('MA', [])], scripts: { secret: true } }] }, 'cols'), url = makeLink(from, 'http://127.0.0.1:4310/'); expect(url).not.toContain('secret');
  const got = readLink(url.slice(url.indexOf('#')), DEFAULT)!; expect(got).toMatchObject({ layout: 'cols', panes: [{ symbol: 'hl:中/x', interval: '4h' }, {}] }); expect(got.panes[0]!.items).toEqual(from.panes[0]!.items);
  const now = arrange({ ...old, panes: [{ ...old.panes[0]!, scripts: { mine: true } }] }, 'four'), opened = openLink(now, got); expect(opened.panes).toHaveLength(4); expect(opened.panes[0]!.scripts).toEqual({ mine: true }); expect(opened.layout).toBe('cols');
  for (const bad of ['', '#x', '#view=', '#view=%7B', '#view={}', '#view={"panes":[]}', '#view=%']) expect(readLink(bad, DEFAULT)).toBeNull();
});
it('涂改：没拖动的不算', () => {
  expect(worth({ kind: 'rect', color: '', size: 1, from: [0, 0], to: [1, 1] })).toBe(false); expect(worth({ kind: 'text', color: '', size: 1, at: [0, 0], text: ' ' })).toBe(false); expect(wings([0, 0], [10, 0], 5).every(([x]) => x < 10)).toBe(true);
});
it('品种详情不显示的几块：不认识的去掉', async () => { const { cardsOf } = await import('./view.ts'); expect(cardsOf(['about', 'x', 'range'])).toEqual(['range', 'about']); expect(cardsOf('range')).toEqual([]); });
