import { beforeEach, afterEach, expect, it, vi } from 'vitest';
vi.mock('klinecharts', () => ({ registerYAxis() {}, registerXAxis() {}, registerIndicator() {}, registerOverlay() {} }));
import { parseGrid } from '../../web/src/lib/panes.ts';
import { makeLink as long } from '../../web/src/lib/link.ts';
import { create } from '../../web/src/chart/indicators.ts';
import { makeLink, readLink } from '../src/shell/link.ts';
import { askOnce, Thrift, type Live } from '../src/thrift.ts';
import { notesIn } from '../src/notes.ts';
import { widthFor } from '../src/scale.ts';

const view = { symbol: 'hl:BTC', interval: '1h', type: 'area', scale: 'log', flip: false, only: false, lock: null } as const;
const grid = () => { const vol = create('VOL', []), ma = create('MA', [vol]), on = create('MA', [vol, ma], vol); ma.params = [7, 14]; return parseGrid(JSON.stringify({ layout: 'cols', active: 1, sync: { interval: true }, x: 0.6, panes: [{ symbol: 'binance:BTCUSDT', interval: '15m', type: 'candle_solid', items: [vol, ma, on], frames: { [ma.id]: '1h' }, compare: [{ id: 'binance:ETHUSDT', color: 0 }] }, { symbol: 'bitget:NVDAUSDT', interval: '1h', type: 'candle_solid', items: [] }] }), { ...view }, { items: [], favorites: [], folded: false }); };
const plain = (g: unknown) => { const ids: string[] = []; return JSON.stringify(g).replace(/[\da-f]{8}-[\da-f-]{27}/g, x => { if (!ids.includes(x)) ids.push(x); return `#${ids.indexOf(x)}`; }); };
it('短链接打开和长链接一样，没有百分号；旧链接也认', () => {
  const g = grid(), short = makeLink(g, 'https://a.b/'), old = long(g, 'https://a.b/'), at = (l: string) => l.slice(l.indexOf('#')); expect(short).toMatch(/^https:\/\/a\.b\/#view=1[\w-]+$/); expect(short.length).toBeLessThan(old.length / 2);
  expect(plain(readLink(at(short), { ...view }))).toBe(plain(readLink(at(old), { ...view }))); expect(readLink(at(short), { ...view })!.panes[1]!.items).toEqual([]);
  const one = makeLink(parseGrid(JSON.stringify({ panes: [{ symbol: 'binance:BTCUSDT', interval: '15m', type: 'candle_solid' }] }), { ...view }, { items: [], favorites: [], folded: false }), 'https://a.b/'); expect(one.length).toBeLessThan(200); expect(readLink(at(one), { ...view })!.panes[0]!.type).toBe('candle_solid');
  for (const bad of ['#view=1', '#view=1abc', '#view=', '#x']) expect(readLink(bad, { ...view })).toBeNull();
});

beforeEach(() => { vi.useFakeTimers(); }); afterEach(() => { vi.useRealTimers(); });
const q = (last: number) => ({ last, prev: 1, turnover: 0 }) as never;
it('省流量：收到一条就断开，隔几秒再接上；关掉以后一直收', async () => {
  const on = new Map<string, (x: never) => void>(), log: string[] = [], live: Live = (id, f) => { on.set(id, f as never); log.push(`+${id}`); return () => { log.push(`-${id}`); on.delete(id); }; }, t = new Thrift(live, () => undefined, 1000), got: number[] = [];
  const off = t.subscribe('a', x => got.push(x.last)); on.get('a')!(q(1)); t.set(true); expect(log).toEqual(['+a', '-a']); vi.advanceTimersByTime(1000); expect(log.at(-1)).toBe('+a'); on.get('a')!(q(2)); expect(log.at(-1)).toBe('-a');
  t.set(false); expect(log.at(-1)).toBe('+a'); on.get('a')!(q(3)); expect(log.at(-1)).toBe('+a'); expect(got).toEqual([1, 2, 3]); off(); expect(log.at(-1)).toBe('-a'); vi.advanceTimersByTime(5000); expect(on.size).toBe(0);
});
it('省流量时 Bitget 一个个问，不反复订', async () => {
  let n = 0; const on: ((x: never) => void)[] = [], t = new Thrift((_, f) => { n++; on.push(f as never); return () => {}; }, askOnce((async () => new Response(JSON.stringify({ data: [{ lastPr: '9', open24h: '8' }] }))) as never), 1000), got: number[] = [];
  t.set(true); t.subscribe('bitget:X', x => got.push(x.last)); on[0]!(q(1)); await vi.advanceTimersByTimeAsync(2000); expect(n).toBe(1); expect(got).toEqual([1, 9, 9]); t.set(false);
});
it('更新说明只留一种语言；字放大时最窄不小于 320', () => {
  expect(notesIn('## 0.3\n- 修好了 `图`\n- Fixed it\n文字', false)).toEqual(['修好了 图']); expect(notesIn('- 修好了\r\n* Fixed it', true)).toEqual(['Fixed it']);
  expect([widthFor(412, 1), widthFor(412, 1.15), widthFor(412, 2), widthFor(300, 1.3)]).toEqual([412, 358, 320, 300]);
});
