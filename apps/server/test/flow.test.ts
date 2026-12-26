import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import type { FlowPage, Instrument, Trade } from '@om/shared';
import { Store } from '../src/db/store.ts';
import { Flows } from '../src/market/flow.ts';
import type { MarketProvider } from '../src/providers/provider.ts';

const M = 60_000, T0 = 1_000_000 * M, i = { id: 'x:A', priceTick: 0.01 } as Instrument, store = () => new Store(':memory:');
/** 每 10 秒一笔，价格 100 或 101 */
const trade = (n: number): Trade => ({ id: String(1000 + n), time: T0 + n * 10_000, price: 100 + n % 2, size: 1, buy: n % 3 === 0 });
function tape(count: number, size = 10) { const s = { count, asks: 0, down: false, p: { async tradesBefore(_: string, before?: string) { s.asks++; if (s.down) throw new Error('断网'); const end = before === undefined ? s.count : +before - 1000, from = Math.max(0, end - size); return Array.from({ length: end - from }, (_, k) => trade(from + k)); } } as unknown as MarketProvider }; return s; }
const all = (p: FlowPage) => p.minutes.flatMap(([, c]) => c.filter((_, n) => n % 3)).reduce((a, b) => a + b, 0), at = (n: number) => T0 + n * 10_000 - 1;

it('往前取到要的那么早，再往后接，不重复也不漏', async () => {
  const s = tape(60), clock = { now: T0 + 600_000 }, f = new Flows(store(), () => clock.now), one = await f.page(s.p, i, 'A', T0 + 5 * M);
  expect(one.step).toBe(0.01); expect(one.since).toBe(T0 + 5 * M); expect(one.more).toBe(true); expect(all(one)).toBe(30);
  s.count = 75; clock.now += 5000; const two = await f.page(s.p, i, 'A', T0 - 1, T0 + 5 * M, T0 + 9 * M); expect(two.since).toBe(T0); expect(two.more).toBe(false); expect(two.minutes.map(([m]) => (m - T0) / M)).toEqual([0, 1, 2, 3, 4, 9, 10, 11, 12]); expect(all(two)).toBe(30 + 21);
  const asks = s.asks; await f.page(s.p, i, 'A', T0, T0, T0 + 12 * M); expect(s.asks).toBe(asks);
});
it('服务重开以后，存过的还在，中间空着的补上，一笔不重复', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'om-flow-')), file = join(dir, 'a.db'); let db: Store | undefined;
  try {
    const s = tape(60), clock = { now: at(60) }; db = new Store(file); await new Flows(db, () => clock.now).page(s.p, i, 'A', T0); db.close();
    s.count = 600; clock.now = at(600); db = new Store(file); const f = new Flows(db, () => clock.now); let p = await f.page(s.p, i, 'A', T0), n = 0; expect(p.since).toBeGreaterThan(T0); while (p.more && n++ < 20) p = await f.page(s.p, i, 'A', T0); expect(p.since).toBe(T0); expect(p.spans).toHaveLength(1); expect(p.spans[0]![0]).toBe(T0); expect(all(p)).toBe(600);
    db.close(); s.down = true; db = new Store(file); p = await new Flows(db, () => clock.now).page(s.p, i, 'A', T0); expect(all(p)).toBe(600); expect(p.more).toBe(false);
  } finally { db?.close(); rmSync(dir, { recursive: true }); }
});
it('停得太久补不回来，空着的那段照实说', async () => {
  const s = tape(60), db = store(), clock = { now: at(60) }; await new Flows(db, () => clock.now).page(s.p, i, 'A', T0);
  // 隔了四天多，交易所那边只往回要三天
  const day = 8640, big = tape(60 + 4 * day + 6, 1000); clock.now = at(big.count); const f = new Flows(db, () => clock.now); let p = await f.page(big.p, i, 'A', T0), n = 0;
  while (p.more && p.since! > T0 && n++ < 50) p = await f.page(big.p, i, 'A', T0, p.since!, clock.now); expect(p.since).toBe(T0); expect(p.spans).toHaveLength(2); expect(p.spans[0]).toEqual([T0, T0 + 9 * M]); expect(clock.now - p.spans[1]![0]).toBeGreaterThan(3 * 864e5 - M);
  const whole = await f.page(big.p, i, 'A', T0); expect(all(whole)).toBeGreaterThan(60 + 3 * day - 6); expect(whole.minutes.filter(([m]) => m >= T0 + 11 * M && m < whole.spans[1]![0] - 200 * M)).toEqual([]);
});
it('断开太久接不上就另起一段，页面手上那份整个换掉', async () => {
  const s = tape(20), clock = { now: at(20) }, f = new Flows(store(), () => clock.now); await f.page(s.p, i, 'A', T0); s.count = 5000; clock.now = at(5000);
  const p = await f.page(s.p, i, 'A', T0 + 4990 * 10_000, T0, T0 + M); expect(p.since).toBeGreaterThan(T0); expect(p.minutes.every(([m]) => m >= p.since!)).toBe(true); expect(p.minutes.length).toBeGreaterThan(0); expect(p.more).toBe(true);
});
it('没人看的时候接着存最近看过的，空档也补上；很久没看过的不存', async () => {
  const s = tape(60), db = store(), clock = { now: at(60) }, find = () => ({ p: s.p, i, symbol: 'A' }); await new Flows(db, () => clock.now).page(s.p, i, 'A', T0);
  s.count = 2000; clock.now = at(2000); const f = new Flows(db, () => clock.now); await f.record(find); expect(db.flowTape('x:A')!.spans).toHaveLength(1); expect(db.flowMinutes('x:A', 0).flatMap(([, c]) => c.filter((_, n) => n % 3)).reduce((a, b) => a + b, 0)).toBe(2000);
  clock.now += 8 * 864e5; const asks = s.asks; await f.record(find); expect(s.asks).toBe(asks);
});
it('没有存成时不算有，下次重新取', async () => {
  const s = tape(60), db = store(), clock = { now: at(60) }, f = new Flows(db, () => clock.now), save = db.saveFlow.bind(db); db.saveFlow = () => { throw new Error('硬盘满了'); };
  await expect(f.page(s.p, i, 'A', T0)).rejects.toThrow('硬盘满了'); db.saveFlow = save; expect(all(await f.page(s.p, i, 'A', T0))).toBe(60);
});
it('没有历史成交的数据源直说没有', async () => expect(await new Flows(store()).page({} as MarketProvider, i, 'A', 0)).toEqual({ step: 0.01, since: null, more: false, spans: [], minutes: [] }));
