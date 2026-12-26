import { afterEach, beforeEach, expect, it } from 'vitest';
import { floorTime, type AlertInput, type Candle, type Drawing, type Interval } from '@om/shared';
import { Alerts } from '../src/alerts/watch.ts';
import { Store } from '../src/db/store.ts';
import { Market } from '../src/market/market.ts';
import { Fake } from './fake.ts';

const MIN = 60_000, settle = () => new Promise(r => setTimeout(r, 30));
/** 每个品种各走各的 */
class Many extends Fake { feeds = new Map<string, (c: Candle) => void>(); override subscribeCandle(s: string, i: Interval, on: (c: Candle) => void) { const k = `${s} ${i}`; this.feeds.set(k, on); return () => { this.feeds.delete(k); }; } }
let fake: Many, store: Store, market: Market, alerts: Alerts, now: number, t0: number, notes: string[];
const make = async () => { alerts = new Alerts(store, market, async n => { notes.push(n.title); return ''; }, { async run() { return { signals: [], lines: {} }; }, drop() {}, stop() {} }, () => now, Object.assign(async () => '', { stop() {} })); await alerts.start(); };
beforeEach(async () => { now = (Math.floor(Date.now() / MIN / 50) - 1) * 50 * MIN + 25 * MIN + 10_000; t0 = floorTime('1m', now); notes = []; fake = new Many(); fake.now = now; fake.start0 = now - 86400_000 * 5; store = new Store(':memory:'); market = new Market(store, [fake], () => now); market.start(); await market.instruments(); await make(); });
afterEach(() => { alerts.stop(); market.stop(); });
const push = (s: string, n: number, close: number) => { fake.feeds.get(`${s} 1m`)?.({ time: t0 + n * MIN, open: close, high: close, low: close, close, volume: 1 }); alerts.tick(); }, events = () => alerts.state().events, one = () => alerts.state().alerts[0]!;
const draw = (a: number, b: number): Drawing => ({ id: 'd', tool: 'trend', points: [{ time: t0 - 10 * MIN, value: a }, { time: t0, value: b }], color: null, width: 1, text: '', locked: false, hidden: false } as unknown as Drawing);
const input = (o: Partial<AlertInput>): AlertInput => ({ id: 'a', symbol: 'hl:BTC', interval: '1m', rule: { kind: 'drawing', drawing: 'd', name: '趋势线', tool: 'trend', points: draw(900, 1000).points, cross: 'up' }, when: 'once', note: '', sound: false, on: true, ...o });

it('价格穿过趋势线往后延长的那一段', async () => {
  store.setDrawings('hl:BTC', [draw(900, 1000)]); expect(alerts.put(input({}))).toBe(''); await settle(); push('BTC', 0, 950); push('BTC', 0, 999); expect(events()).toHaveLength(0);
  push('BTC', 1, 1005); expect(events()).toHaveLength(0); push('BTC', 1, 1010); expect(events()).toHaveLength(1); expect(events()[0]!.title).toContain('上穿“趋势线”'); expect(one().on).toBe(false);
});
it('画线挪了跟着挪，不会因为挪过价格就响；删掉会说明，撤销后接着看，重启也记得', async () => {
  store.setDrawings('hl:BTC', [draw(900, 1000)]); alerts.put(input({})); await settle(); push('BTC', 0, 950);
  const moved = [draw(800, 900)]; store.setDrawings('hl:BTC', moved); alerts.drawn('hl:BTC', moved); await settle(); push('BTC', 0, 951); expect(events()).toHaveLength(0); push('BTC', 0, 890); push('BTC', 0, 901); expect(events()).toHaveLength(1);
  alerts.put(input({ id: 'b' })); const b = () => alerts.state().alerts.find(a => a.id === 'b')!; alerts.drawn('hl:BTC', []); expect(b().error).toContain('删掉'); store.setDrawings('hl:BTC', moved); alerts.drawn('hl:BTC', moved); expect(b().error).toBeUndefined();
  store.setDrawings('hl:BTC', []); alerts.stop(); await make(); expect(b().error).toContain('删掉');
});
it('整张表：每个品种各响一次，表里加了删了马上跟上，重启不重复', async () => {
  store.setWatchlist({ id: 'main', name: '自选', items: ['#组', 'hl:BTC', 'hl:ETH'] }); expect(alerts.put(input({ list: 'main', rule: { kind: 'price', cross: 'riseP', value: 500, bars: 1 } }))).toBe(''); await settle(); expect(fake.feeds.size).toBe(2);
  push('BTC', 0, 5000); push('BTC', 0, 5001); expect(events()).toHaveLength(1); expect(one().on).toBe(true); alerts.stop(); await make(); await settle(); push('BTC', 0, 5002); expect(events()).toHaveLength(1);
  push('ETH', 0, 5000); expect(events().map(e => e.symbol).sort()).toEqual(['hl:BTC', 'hl:ETH']);
  alerts.put(input({ id: 'c', list: 'main', rule: { kind: 'price', cross: 'riseP', value: 900, bars: 1 }, when: 'bar' })); await settle(); store.setWatchlist({ id: 'main', name: '自选', items: ['hl:ETH'] }); alerts.listed(); await settle(); expect([...fake.feeds.keys()].filter(k => k.includes('BTC'))).toEqual([]);
  store.deleteWatchlist('main'); alerts.listed(); expect(alerts.state().alerts.find(a => a.id === 'c')!.error).toContain('自选表');
});
it('盯整张表的最多开五条', async () => { store.setWatchlist({ id: 'main', name: '自选', items: ['hl:BTC'] }); const rule = { kind: 'price', cross: 'riseP', value: 500, bars: 1 } as const; for (let i = 0; i < 5; i++) expect(alerts.put(input({ id: `l${i}`, list: 'main', rule }))).toBe(''); expect(alerts.put(input({ id: 'l6', list: 'main', rule }))).toContain('最多'); });
