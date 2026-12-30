/* 切到后台再回来时，引擎的事后补查和手机的“刚建好时补响”碰到一起，同一条只响一次 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Alert, AlertInput, Candle, Interval } from '@om/shared';
import { Alerts } from '../../server/src/alerts/watch.ts';
import { Store } from '../../server/src/db/store.ts';
import { Market } from '../../server/src/market/market.ts';
import { Fake } from '../../server/test/fake.ts';
import { catchMissed } from '../src/missed.ts';

const MIN = 60_000, T0 = Date.UTC(2026, 11, 1), ID = 'hl:BTC';
/** 一个周期可以有几个人在看 */
class Many extends Fake { on = new Set<(c: Candle) => void>(); override subscribeCandle(_s: string, _i: Interval, f: (c: Candle) => void) { this.on.add(f); return () => { this.on.delete(f); }; } }
let fake: Many, store: Store, now: number, market: Market, alerts: Alerts, notes: string[], peak: number;
const wait = (ms = 60) => new Promise(r => setTimeout(r, ms));
beforeEach(async () => {
  vi.spyOn(console, 'info').mockImplementation(() => {}); vi.spyOn(console, 'warn').mockImplementation(() => {});
  notes = []; peak = 0; now = T0 + 30_000; fake = new Many(); fake.now = now; fake.start0 = T0 - 3000 * MIN; store = new Store(':memory:');
  const real = fake.getCandles.bind(fake); fake.getCandles = async (...a) => (await real(...a)).map(c => c.time === peak ? { ...c, high: 1005 } : c);
  market = new Market(store, [fake], () => now); market.start(); await market.instruments();
  alerts = new Alerts(store, market, async n => { notes.push(n.text); return ''; }, { run: async () => ({ signals: [], lines: {} }), drop() {}, stop() {} }, () => now); await alerts.start();
});
afterEach(() => { alerts.stop(); market.stop(); store.close(); vi.restoreAllMocks(); });

const make = (o: Partial<AlertInput> = {}): AlertInput => ({ id: 'p', symbol: ID, interval: '1m', rule: { kind: 'price', cross: 'up', value: 1000 }, when: 'once', note: '', sound: true, on: true, ...o });
/** 和 engine.ts 里一样：引擎没响就补响，只响一次的停用 */
const add = async (a = make()) => {
  alerts.put(a); const off = catchMissed({ subscribeCandle: (...x) => market.subscribeCandle(...x), get: id => alerts.state().alerts.find(x => x.id === id), fire: (x: Alert, price) => { store.addEvent({ alert: x.id, symbol: x.symbol, interval: x.interval, time: now, price, title: '', text: '补响' }); alerts.put({ ...x, on: x.when !== 'once' }); notes.push('补响'); } }, a, 900); await wait(); return off;
};
/** 离开几分钟再回来。先发现自己停过，再是连接重连 */
const away = async (minutes: number, spike?: number) => { if (spike !== undefined) peak = Math.floor(now / MIN) * MIN + spike * MIN; now += minutes * MIN; fake.now = now; alerts.slept(minutes * MIN); await wait(5); fake.resync.forEach(f => f()); await wait(); };
const push = (close: number) => { const time = Math.floor(now / MIN) * MIN; for (const f of [...fake.on]) f({ time, open: close, high: close, low: close, close, volume: 1 }); };

it('刚建好就切走，回来时价格还在上面：只响一次', async () => { const off = await add(); await away(5, 2); push(1002); await wait(3300); off(); expect(alerts.state().events).toHaveLength(1); expect(notes).toHaveLength(1); });
it('刚建好就切走，中途冲高又回落：只补报一次，写明事后发现', async () => { const off = await add(); await away(5, 2); await wait(3300); off(); expect(notes).toHaveLength(1); expect(notes[0]).toContain('事后发现'); });
it('来回切很多次，没到过价就一次都不响；到过的那次以后也不会再报', async () => {
  await add(make({ when: 'bar' })); for (let n = 0; n < 5; n++) await away(3); await wait(1700); expect(notes).toEqual([]); await away(5, 2); await wait(1700); expect(notes).toHaveLength(1); for (let n = 0; n < 3; n++) await away(3); await wait(1700); expect(notes).toHaveLength(1); expect(alerts.state().alerts[0]!.on).toBe(true);
}, 15_000);
