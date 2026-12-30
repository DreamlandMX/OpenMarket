import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { Store } from '../src/db/store.ts';
import { History } from '../src/market/history.ts';
import { intervalMs, nextTime } from '@om/shared';
import { Fake } from './fake.ts';

const MIN = 60_000, T0 = Date.UTC(2026, 11, 1);
let fake: Fake, store: Store, now: number, h: History;
beforeEach(() => { fake = new Fake(); store = new Store(':memory:'); now = T0 + 30_000; fake.now = now; fake.start0 = T0 - 3000 * MIN; h = new History(store, () => now); });
const step = (n: number) => { now += n * MIN; fake.now = now; };
const noGap = (c: { time: number }[]) => c.every((x, i) => !i || x.time - c[i - 1]!.time === MIN);

describe('K 线历史', () => {
  it('没走完的 K 线不落库', async () => {
    const { candles } = await h.page(fake, 'hl:BTC', '1m', undefined, 10);
    expect(candles).toHaveLength(10);
    expect(candles.at(-1)!.time).toBe(T0);
    const saved = store.candles('hl:BTC', '1m', [0, Infinity]);
    expect(saved.at(-1)!.time).toBeLessThan(now - 2 * MIN + 1);
  });
  it('第二次只请求尾部', async () => {
    await h.page(fake, 'hl:BTC', '1m', undefined, 500);
    fake.calls = [];
    const { candles } = await h.page(fake, 'hl:BTC', '1m', undefined, 500);
    expect(candles).toHaveLength(500); expect(noGap(candles)).toBe(true);
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0]!.range[1] - fake.calls[0]!.range[0]).toBeLessThan(5 * MIN);
  });
  it('存着的不联网就能拿到，和重新取的一样；没看过、太旧、不够一页就不给', async () => {
    expect(h.stored(fake, 'hl:BTC', '1m', 500)).toEqual([]);
    await h.page(fake, 'hl:BTC', '1m', undefined, 500); step(30); fake.calls = [];
    const kept = h.stored(fake, 'hl:BTC', '1m', 500); expect(fake.calls).toEqual([]); expect(kept.length).toBeGreaterThan(460); expect(noGap(kept)).toBe(true);
    const more = await h.range(fake, 'hl:BTC', '1m', [kept.at(-1)!.time, now + 1]), whole = (await h.page(fake, 'hl:BTC', '1m', undefined, 500)).candles, joined = [...kept.slice(0, -1), ...more];
    expect(joined.slice(-whole.length)).toEqual(whole.slice(-joined.length));
    expect(h.stored(fake, 'hl:BTC', '1m', 2000)).toEqual([]);
    step(200); expect(h.stored(fake, 'hl:BTC', '1m', 500)).toEqual([]);
  });
  it('合出来的周期也能先给存着的，最后一根补过以后和重新取的一样', async () => {
    fake.start0 = T0 - 400 * 24 * 60 * MIN; await h.page(fake, 'hl:BTC', '1w', undefined, 20); fake.calls = [];
    const kept = h.stored(fake, 'hl:BTC', '1w', 20); expect(fake.calls).toEqual([]); expect(kept.length).toBeGreaterThan(18);
    const more = await h.range(fake, 'hl:BTC', '1w', [kept.at(-1)!.time, now + 1]), whole = (await h.page(fake, 'hl:BTC', '1w', undefined, 20)).candles, joined = [...kept.slice(0, -1), ...more];
    expect(joined.slice(-19)).toEqual(whole.slice(-19));
  });
  it('停 30 分钟后补齐，没有缺口和重复', async () => {
    const first = await h.page(fake, 'hl:BTC', '1m', undefined, 100);
    step(30);
    const more = await h.range(fake, 'hl:BTC', '1m', [first.candles.at(-1)!.time, now + 1]);
    expect(more).toHaveLength(31); expect(noGap(more)).toBe(true);
    const all = (await h.page(fake, 'hl:BTC', '1m', undefined, 130)).candles;
    expect(all).toHaveLength(130); expect(noGap(all)).toBe(true);
  });
  it('一直向前翻到最早，然后停止', async () => {
    let to: number | undefined, total = 0, pages = 0;
    for (;; pages++) {
      const p = await h.page(fake, 'hl:BTC', '1m', to, 1000);
      if (!p.hasMore) break;
      expect(noGap(p.candles)).toBe(true);
      if (to) expect(p.candles.at(-1)!.time).toBe(to - MIN);
      to = p.candles[0]!.time; total += p.candles.length;
      if (pages > 10) throw new Error('没有停下来');
    }
    expect(total).toBe(3001);
  });
  it('请求失败时不会误标为已取过', async () => {
    fake.fail = true;
    await expect(h.page(fake, 'hl:BTC', '1m', undefined, 50)).rejects.toThrow('断网');
    expect(store.coverage('hl:BTC', '1m')).toEqual([]);
    fake.fail = false;
    expect((await h.page(fake, 'hl:BTC', '1m', undefined, 50)).candles).toHaveLength(50);
  });
  it('丢弃异常 K 线', async () => {
    const get = fake.getCandles.bind(fake);
    fake.getCandles = async (...a) => (await get(...a)).map((c, i) => i === 3 ? { ...c, low: -1 } : c);
    expect((await h.page(fake, 'hl:BTC', '1m', undefined, 20)).candles.every(c => c.low > 0)).toBe(true);
  });
  it('同时请求同一段只下载一次', async () => {
    await Promise.all([1, 2, 3].map(() => h.page(fake, 'hl:BTC', '1m', undefined, 500)));
    expect(fake.calls.filter(c => c.range[1] - c.range[0] > 100 * MIN)).toHaveLength(1);
  });
  it('后台存档在等额度时，不挡住前台', async () => {
    const get = fake.getCandles.bind(fake); let release = () => {};
    fake.getCandles = async (s: string, i, r, o?: { background?: boolean }) => { if (o?.background) await new Promise<void>(f => { release = f; }); return get(s, i, r); };
    const back = h.range(fake, 'hl:BTC', '1m', [T0 - 500 * MIN, now], { background: true });
    expect((await h.page(fake, 'hl:BTC', '1m', undefined, 50)).candles).toHaveLength(50);
    release(); await back;
    expect(noGap(store.candles('hl:BTC', '1m', [0, Infinity]))).toBe(true);
  });
  it('周线由完整的日线合成', async () => {
    fake.start0 = 0;
    const { candles } = await h.page(fake, 'hl:BTC', '1w', undefined, 5);
    expect(candles).toHaveLength(5);
    expect(candles.every(c => new Date(c.time).getUTCDay() === 1)).toBe(true);
    expect(candles.slice(0, 4).every(c => c.volume === 7)).toBe(true);
    expect(fake.calls.every(c => c.interval === '1d')).toBe(true);
  });
});

describe('自选列表', () => {
  it('13 分钟线由 1 分钟线合成，每天 0 点重新起算，分页接得上', async () => {
    fake.start0 = 0;
    const a = await h.page(fake, 'hl:BTC', '13m', undefined, 150), b = await h.page(fake, 'hl:BTC', '13m', a.candles[0]!.time, 150), all = [...b.candles, ...a.candles];
    expect(fake.calls.every(c => c.interval === '1m')).toBe(true); expect(all.length).toBeGreaterThan(200);
    all.slice(1).forEach((c, i) => expect(c.time).toBe(nextTime('13m', all[i]!.time)));
    for (const c of all.slice(0, -1)) expect(c.volume).toBe((nextTime('13m', c.time) - c.time) / MIN);
    expect(all.some(c => c.volume < 13 && (c.time + c.volume * MIN) % (1440 * MIN) === 0)).toBe(true);
    expect(store.candles('hl:BTC', '13m', [0, Infinity])).toEqual([]);
  });
  it('冷门周期给图看时一页少给几根，让普通的图先取；提醒要的还是给全', async () => {
    fake.start0 = 0; const a = await h.page(fake, 'hl:BTC', '777m', undefined, 500, { short: true }), n = fake.calls.reduce((s, c) => s + (c.range[1] - c.range[0]) / intervalMs(c.interval), 0);
    expect(a.candles.length).toBeGreaterThan(5); expect(a.candles.length).toBeLessThan(60); expect(a.hasMore).toBe(true); expect(n).toBeLessThan(15_000);
    expect((await h.page(fake, 'hl:BTC', '777m', undefined, 40)).candles).toHaveLength(40); expect((await h.page(fake, 'hl:BTC', '1h', undefined, 300, { short: true })).candles).toHaveLength(300);
  });
  it('8 小时线由 4 小时线合成', async () => {
    const { candles } = await h.page(fake, 'hl:BTC', '8h', undefined, 3);
    expect(fake.calls.every(c => c.interval === '4h')).toBe(true);
    expect(candles.map(c => c.time % (480 * MIN))).toEqual([0, 0, 0]);
  });
  it('自选表：默认只写一次，清空后不会恢复；旧版的一张表原样搬过来', () => {
    const items = (s: Store) => s.watchlists().map(l => l.items), dir = mkdtempSync(join(tmpdir(), 'om-')), path = join(dir, 'a.db');
    let s = new Store(path); expect(items(s)[0]!.length).toBeGreaterThan(5); s.setWatchlist({ id: 'main', name: '自选列表', items: [] }); s.close(); s = new Store(path); expect(items(s)).toEqual([[]]); s.close();
    const raw = new DatabaseSync(path); raw.exec("DELETE FROM watchlists; INSERT INTO watchlist VALUES ('hl:ETH', 1), ('#组', 0); INSERT INTO cache VALUES ('watchlist-ready', '3'), ('watchlist-flags', '{\"hl:ETH\":\"red\"}') ON CONFLICT(key) DO UPDATE SET value = excluded.value"); raw.close();
    s = new Store(path); expect(s.watchlists()).toEqual([{ id: 'main', name: '自选列表', items: ['#组', 'hl:ETH'] }]); expect(s.flags()).toEqual({ 'hl:ETH': 'red' }); s.close(); rmSync(dir, { recursive: true });
  });
});
