import { beforeAll, expect, it, vi } from 'vitest';
vi.mock('node:sqlite', () => import('../src/node/sqlite.ts'));
import { openMemory } from '../src/node/sqlite.ts';
import { Store } from '../../server/src/db/store.ts';

const T = Date.UTC(2026, 0, 1), bar = (n: number) => ({ time: T + n * 60_000, open: 1.1, high: 2.25, low: 0.5, close: 1.75, volume: n });
beforeAll(openMemory);

it('电脑版的存储代码在手机的数据库上照常工作', () => {
  const s = new Store(':memory:');
  expect(s.watchlists()[0]!.items).toContain('binance:BTCUSDT');
  s.saveCandles('a', '1m', [bar(0), bar(1)], [T, T + 120_000]); s.saveCandles('a', '1m', [bar(2)], [T + 120_000, T + 180_000]);
  expect(s.candles('a', '1m', [T, T + 180_000])).toEqual([bar(0), bar(1), bar(2)]);
  expect(s.coverage('a', '1m')).toEqual([[T, T + 180_000]]);
  expect(s.dropBars({ symbol: 'a', interval: '1m' }, T + 60_000)).toBe(false);
  expect(s.candles('a', '1m', [T, T + 180_000])).toHaveLength(2);
  s.setPage({ 'om.view': '{}' }); expect(s.page().page).toEqual({ 'om.view': '{}' });
  s.setWatchlist({ id: 'x', name: '我的', items: ['hl:BTC'] });
  const d = s.dump(); s.deleteWatchlist('x'); expect(s.watchlists()).toHaveLength(1); s.restore(d); expect(s.watchlists().map(l => l.name)).toEqual(['自选列表', '我的']);
  s.close();
});

it('中途出错时整批撤回', () => {
  const s = new Store(':memory:');
  expect(() => s.saveCandles('a', '1m', [bar(0), { ...bar(1), open: null as never }], [T, T + 120_000])).toThrow();
  expect(s.candles('a', '1m', [T, T + 180_000])).toEqual([]); expect(s.coverage('a', '1m')).toEqual([]);
  // 出过错以后还能接着写
  s.saveCandles('a', '1m', [bar(0)], [T, T + 60_000]); expect(s.candles('a', '1m', [T, T + 60_000])).toHaveLength(1);
});

it('提醒记录的编号连续，新的在前', () => {
  const s = new Store(':memory:'), e = { alert: 'a', title: 't', text: 'x', time: T } as never;
  expect([s.addEvent(e).id, s.addEvent(e).id]).toEqual([1, 2]); expect(s.events().map(x => x.id)).toEqual([2, 1]);
});
