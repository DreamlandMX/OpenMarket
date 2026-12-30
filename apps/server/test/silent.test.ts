/* 最容易悄悄算错的几处：取到一半、时钟不准、中断期间的提醒、按张数换算、小周期合大周期 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aggregate, floorTime, INTERVALS, type AlertInput, type Candle, type Interval, type Range } from '@om/shared';
import { Alerts } from '../src/alerts/watch.ts';
import type { Note } from '../src/alerts/notify.ts';
import type { Runner } from '../src/alerts/script.ts';
import { Clock } from '../src/clock.ts';
import { Store } from '../src/db/store.ts';
import { stampLogs } from '../src/log.ts';
import { History, holes } from '../src/market/history.ts';
import { Market } from '../src/market/market.ts';
import { Binance } from '../src/providers/binance.ts';
import { Mexc } from '../src/providers/mexc.ts';
import { Sizes } from '../src/providers/sizes.ts';
import { BinanceFutures } from '../src/providers/binancef.ts';
import { Fake } from './fake.ts';

const MIN = 60_000, T0 = Date.UTC(2026, 11, 1), ID = 'hl:BTC';
let fake: Fake, store: Store, now: number, h: History;
beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.spyOn(console, 'info').mockImplementation(() => {}); fake = new Fake(); store = new Store(':memory:'); now = T0 + 30_000; fake.now = now; fake.start0 = T0 - 3000 * MIN; h = new History(store, () => now); });
afterEach(() => { vi.restoreAllMocks(); store.close(); });
/** 交易所少给一些 */
const only = (keep: (c: Candle) => boolean) => { const real = Fake.prototype.getCandles.bind(fake); fake.getCandles = async (...a) => (await real(...a)).filter(keep); return () => { fake.getCandles = real; }; };
const whole = (c: Candle[], n: number) => { expect(c).toHaveLength(n); c.forEach((x, i) => { if (i) expect(x.time - c[i - 1]!.time).toBe(MIN); }); };

describe('交易所一次没给全', () => {
  const want = (): Range => [T0 - 1000 * MIN, T0 - 10 * MIN];
  it.each<[string, (c: Candle) => boolean]>([['少了前面', c => c.time > T0 - 100 * MIN], ['少了后面', c => c.time < T0 - 900 * MIN], ['少了中间', c => c.time < T0 - 700 * MIN || c.time > T0 - 300 * MIN], ['只少一根', c => c.time !== T0 - 500 * MIN], ['一根都没有', () => false]])('%s：恢复以后会补齐', async (_, keep) => {
    const back = only(keep); await h.range(fake, ID, '1m', want()); back(); whole(await h.range(fake, ID, '1m', want()), 990);
    fake.calls = []; whole(await h.range(fake, ID, '1m', want()), 990); expect(fake.calls).toEqual([]);
  });
  it('真的停过牌：隔一分钟再问还是空的，以后就不再问了', async () => {
    only(c => c.time < T0 - 700 * MIN || c.time > T0 - 300 * MIN); await h.range(fake, ID, '1m', want()); await h.range(fake, ID, '1m', want()); expect(fake.calls).toHaveLength(2);
    now += 2 * MIN; await h.range(fake, ID, '1m', want()); fake.calls = []; expect((await h.range(fake, ID, '1m', want())).length).toBe(589); expect(fake.calls).toEqual([]);
  });
  it('上市以前的空白分几次翻到，也只要等一次', async () => {
    fake.start0 = T0 - 9000 * MIN; only(c => c.time >= T0 - 500 * MIN); await h.range(fake, ID, '1m', [T0 - 2000 * MIN, T0 - 10 * MIN]); now += 2 * MIN;
    await h.range(fake, ID, '1m', [T0 - 900 * MIN, T0 - 10 * MIN]); await h.range(fake, ID, '1m', [T0 - 2000 * MIN, T0 - 10 * MIN]); fake.calls = []; expect(await h.range(fake, ID, '1m', [T0 - 2000 * MIN, T0 - 10 * MIN])).toHaveLength(490); expect(fake.calls).toEqual([]);
  });
  it('上市不久的，看过一次、重新打开软件也能马上画出来；往前翻还会再问', async () => {
    fake.start0 = T0 - 9000 * MIN; const back = only(c => c.time >= T0 - 200 * MIN); await h.page(fake, ID, '1m', undefined, 500); h = new History(store, () => now); expect(h.stored(fake, ID, '1m', 500).length).toBeGreaterThan(190); expect(h.stored(fake, ID, '1m', 2000)).toEqual([]);
    back(); expect((await h.page(fake, ID, '1m', T0 - 200 * MIN, 100)).candles).toHaveLength(100);
  });
  it('中间真的空着的，关掉软件再开也接着算，第二次问过就能马上画', async () => {
    only(c => c.time !== T0 - 100 * MIN); await h.page(fake, ID, '1m', undefined, 500); expect(h.stored(fake, ID, '1m', 500)).toEqual([]);
    now += 2 * MIN; fake.now = now; h = new History(store, () => now); await h.page(fake, ID, '1m', undefined, 500); expect(h.stored(fake, ID, '1m', 500).length).toBeGreaterThan(490); expect(store.doubts(ID, '1m')).toEqual([]);
  });
  it('本来就经常没有成交的，不会一直重复取；突然空出一大段才再问', () => {
    const rare = Array.from({ length: 600 }, (_, i) => T0 + i * MIN).filter((_, i) => i % 3 !== 1 && i % 7 !== 2); expect(holes(rare, '1m', [T0, T0 + 600 * MIN])).toEqual([]);
    expect(holes(rare.filter(t => t < T0 + 200 * MIN || t >= T0 + 300 * MIN), '1m', [T0, T0 + 600 * MIN])).toHaveLength(1);
    // 一大段和一小段一起缺，小的也要认出来
    const full = Array.from({ length: 600 }, (_, i) => T0 + i * MIN), cut = (...gone: [number, number][]) => holes(full.filter((_, i) => !gone.some(([p, q]) => i >= p && i < q)), '1m', [T0, T0 + 600 * MIN]).map(([p, q]) => [(p - T0) / MIN, (q - T0) / MIN]); expect(cut([0, 300], [400, 414])).toEqual([[0, 300], [400, 414]]); expect(cut([50, 51], [90, 91])).toEqual([[50, 51], [90, 91]]);
    const days = Array.from({ length: 200 }, (_, i) => T0 + i * 1440 * MIN).filter(t => ![0, 6].includes(new Date(t).getUTCDay())); expect(holes(days, '1d', [T0, T0 + 200 * 1440 * MIN])).toEqual([]);
  });
  it('以前存的没核对过：看到时重新取，存错的换成对的，取不到的原样留着', async () => {
    const old = T0 - 5000 * MIN; store.saveCandles(ID, '1m', [{ ...Fake.bar(T0 - 50 * MIN), close: 101.5 }, Fake.bar(old)], [old, T0 - 10 * MIN], []);
    const got = await h.range(fake, ID, '1m', [old, T0 - 10 * MIN]); expect(got.find(c => c.time === T0 - 50 * MIN)).toEqual(Fake.bar(T0 - 50 * MIN)); expect(got[0]).toEqual(Fake.bar(old));
  });
});

describe('电脑时钟不准', () => {
  it.each([5, 180, -5])('差 %i 分钟：没走完的一根不会存成定稿', async fast => {
    h = new History(store, () => now + fast * MIN); const real = fake.getCandles.bind(fake); fake.getCandles = async (...a) => (await real(...a)).map(c => c.time === T0 ? { ...c, high: 999, close: 999 } : c);
    await h.page(fake, ID, '1m', undefined, 50); now += 30 * MIN; fake.now = now; fake.getCandles = real;
    const { candles } = await h.page(fake, ID, '1m', undefined, 60); expect(candles.find(c => c.time === T0)).toEqual(Fake.bar(T0)); expect(candles.every((c, i) => !i || c.time - candles[i - 1]!.time === MIN)).toBe(true);
  });
  it('两家说的一样才校准；一家乱说、太慢、中途缓存过的都不信；改准了马上不再校准', () => {
    let wall = T0, tick = 0; const c = new Clock(() => wall, () => tick), http = (off: number) => new Date(wall + off).toUTCString(), seen: number[] = []; c.onChange(o => seen.push(o));
    c.hear('a', http(-300_000), wall - 100, wall); expect(c.off).toBe(0); c.hear('b', http(-300_000), wall - 9000, wall); c.hear('b', http(-300_000), wall - 100, wall, '30'); c.hear('b', null, wall, wall); expect(c.off).toBe(0);
    c.hear('b', http(-300_000), wall - 100, wall); expect(Math.abs(c.off + 300_000)).toBeLessThan(1500); expect(Math.abs(c.now() - (T0 - 300_000))).toBeLessThan(1500);
    c.hear('c', http(9e6), wall - 100, wall); expect(Math.abs(c.off + 300_000)).toBeLessThan(1500);
    wall += 60_000 - 300_000; tick += 60_000; expect(c.off).toBe(0); expect(seen).toHaveLength(2);
    c.hear('a', http(0), wall - 100, wall); c.hear('b', http(400), wall - 100, wall); expect(c.off).toBe(0);
  });
});

describe('中断期间的提醒', () => {
  let alerts: Alerts, market: Market, notes: Note[]; const wait = (ms = 40) => new Promise(r => setTimeout(r, ms)), runner: Runner = { run: async () => ({ signals: [], lines: {} }), drop() {}, stop() {} };
  let peak: number;
  beforeEach(async () => {
    notes = []; peak = 0; const real = fake.getCandles.bind(fake); fake.getCandles = async (...a) => (await real(...a)).map(c => c.time === peak ? { ...c, high: 1005 } : c);
    market = new Market(store, [fake], () => now); market.start(); await market.instruments(); alerts = new Alerts(store, market, async n => { notes.push(n); return ''; }, runner, () => now); await alerts.start();
  });
  afterEach(() => { alerts.stop(); market.stop(); });
  const add = async (o: Partial<AlertInput> = {}) => { expect(alerts.put({ id: 'p', symbol: ID, interval: '1m', rule: { kind: 'price', cross: 'up', value: 1000 }, when: 'once', note: '', sound: true, on: true, ...o })).toBe(''); await wait(); };
  /** 断了 20 分钟，第 8 分钟冲高又回落 */
  const gap = async () => { peak = T0 + 8 * MIN; now += 20 * MIN; fake.now = now; fake.resync.forEach(f => f()); await wait(); };
  it('断线时冲高又回落：补报一次，写明是事后发现的，只提醒一次的就停掉', async () => {
    await add(); await gap(); await wait(1600); const { events, alerts: all, gap: g } = alerts.state();
    expect(events).toHaveLength(1); expect(events[0]!.price).toBe(1000); expect(events[0]!.text).toMatch(/^事后发现：.* 左右到过。.* 到 .* 行情中断，没有在看$/); expect(notes[0]!.text).toMatch(/^到过 1,000/); expect(all[0]!.on).toBe(false); expect(g).toMatchObject({ hits: 1, left: 0 }); expect(g!.to - g!.from).toBeGreaterThan(19 * MIN);
  });
  it('电脑睡着时一样补查；没到过就只说中断过，不弹通知', async () => {
    await add(); now += 20 * MIN; fake.now = now; alerts.slept(20 * MIN); await wait(400); expect(alerts.state().events).toEqual([]); expect(notes).toEqual([]); expect(alerts.state().gap).toMatchObject({ hits: 0, left: 0 });
  });
  it('收盘才算的，冲高又回落不算；中断前已经在上面的也不算', async () => {
    await add({ when: 'close' }); await add({ id: 'q', rule: { kind: 'price', cross: 'up', value: 50 } }); await gap(); await wait(1600); expect(alerts.state().events).toEqual([]);
  });
  it('脚本提醒没法补查，如实说；中断期间到期的，到期前到过也报', async () => {
    await add({ rule: { kind: 'script', source: 'x', inputs: {}, signal: '', name: 'x', script: 's' } as never, when: 'close' }); await add({ id: 'u', until: now + 10 * MIN }); await add({ id: 'v', until: now + 5 * MIN });
    peak = T0 + 8 * MIN; now += 20 * MIN; fake.now = now; fake.resync.forEach(f => f()); alerts.tick(); await wait(1700); alerts.tick(); const s = alerts.state(); expect(s.events.map(e => e.alert)).toEqual(['u']); expect(s.gap!.left).toBe(1); expect(s.alerts.find(a => a.id === 'v')!.on).toBe(false);
  });
  it('一次补报很多条时，记录都写，通知只发一条', async () => {
    for (let k = 0; k < 5; k++) await add({ id: `p${k}` }); await gap(); await wait(1600); expect(alerts.state().events).toHaveLength(5); expect(alerts.state().events.every(e => e.quiet)).toBe(true); expect(notes.map(n => n.title)).toEqual(['中断期间有 5 条提醒到过价']);
  });
});

describe('合约按张换算', () => {
  it('还不知道一张是多少时不给数量，知道了才开始；停掉以后不再开始', async () => {
    let ok = false, asked = 0; const sizes: Sizes = new Sizes('某家', async () => { asked++; if (ok) sizes.set('A', 0.0001); }), got: number[] = []; const stop = sizes.when('A', n => { got.push(n); return () => got.push(-1); });
    await expect(sizes.need('A')).rejects.toThrow('没有说一张合约是多少'); expect(sizes.get('A')).toBeUndefined(); expect(got).toEqual([]); expect(asked).toBe(1); ok = true; vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 9000);
    expect(await sizes.need('A')).toBe(0.0001); stop(); const off = sizes.when('A', n => { got.push(n); return () => got.push(-1); }); expect(got).toEqual([0.0001]); off(); expect(got).toEqual([0.0001, -1]); for (const bad of [0, NaN, -1, Infinity]) { sizes.set('B', bad); expect(sizes.get('B')).toBeUndefined(); }
  });
  it('MEXC 没给一张是多少时，K 线报错，行情不写持仓，不会当成 1', async () => {
    const m = new Mexc('http://x', 'ws://127.0.0.1:1', () => T0); vi.stubGlobal('fetch', async (url: string) => Response.json({ success: true, data: url.includes('/detail') ? [{ symbol: 'FSTOCK_USDT', baseCoin: 'FSTOCK', quoteCoin: 'USDT', state: 0, priceUnit: 0.01, priceScale: 2, conceptPlate: ['mc-trade-zone-tradfi', 'mc-trade-zone-usstocks'] }] : [{ symbol: 'FSTOCK_USDT', lastPrice: 12, holdVol: 100, riseFallRatesOfTimezone: [0] }] }));
    try { await expect(m.getCandles('FSTOCK_USDT', '1m', [T0 - MIN, T0])).rejects.toThrow('没有说一张合约是多少'); const [[, q]] = await m.allQuotes() as [[string, object]]; expect(q).toMatchObject({ last: 12 }); expect(q).not.toHaveProperty('openInterest'); } finally { vi.unstubAllGlobals(); }
  });
});

describe('小周期合成大周期', () => {
  const made = (from: number, n: number, ms: number) => Array.from({ length: n }, (_, i): Candle => ({ time: from + i * ms, open: 100 + i % 17, high: 130 + i % 23, low: 80 - i % 19, close: 100 + (i * 7) % 17, volume: 1 + i % 5 }));
  it.each<[Interval, Interval]>([['1m', '4h'], ['1h', '8h'], ['1d', '3d'], ['1d', '1w'], ['1d', '1M']])('%s 合成 %s：开高低收和量都和逐根数的一样', (small, big) => {
    const src = made(floorTime(big, T0), 900, ({ '1m': MIN, '1h': 60 * MIN, '1d': 1440 * MIN } as Record<string, number>)[small]!), out = aggregate(src, big); expect(out.reduce((a, c) => a + c.volume, 0)).toBe(src.reduce((a, c) => a + c.volume, 0));
    for (const c of out) { const mine = src.filter(s => floorTime(big, s.time) === c.time); expect(c).toEqual({ time: c.time, open: mine[0]!.open, high: Math.max(...mine.map(m => m.high)), low: Math.min(...mine.map(m => m.low)), close: mine.at(-1)!.close, volume: mine.reduce((a, m) => a + m.volume, 0) }); }
  });
  it('币安的 3 日线从另一天数起，要用日线合成', () => { for (const p of [new Binance(), new BinanceFutures()]) expect(p.missing).toContain('3d'); expect(INTERVALS).toContain('3d'); });
});

it('日志每行有时间；同一句刷屏时只写几次，并说明重复了多少', () => {
  const out: string[] = [], to = { log: () => {}, info: () => {}, warn: (s: string) => { out.push(s); }, error: () => {} }; let t = T0; stampLogs(to as never, () => t); for (let i = 0; i < 50; i++) to.warn('断了'); expect(out).toHaveLength(5); expect(out[0]).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\.\d{3} 注意 断了$/); t += 61_000; to.warn('断了'); expect(out.at(-1)).toContain('重复了 45 次');
});
