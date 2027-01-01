import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { CAP_COINS, capFormula, pairOf } from '@om/shared';
import { CapFeed } from '../src/market/caps.ts';

afterEach(() => { vi.unstubAllGlobals(); });
const answer = (path: string) => path.includes('/global') ? { data: { total_market_cap: { usd: 2000 } } } : path.includes('stablecoins') ? [{ id: 'tether', market_cap: 200 }, { id: 'x', market_cap: null }] : CAP_COINS.map(([, id], i) => ({ id, circulating_supply: i + 1, market_cap: i ? 100 : 1000 })).toReversed();
it('取数量：次序对好，其余的币是总数减去已知的；存下来，下次先用存的', async () => {
  const asked = vi.fn(async (url: string) => new Response(JSON.stringify(answer(url)))); vi.stubGlobal('fetch', asked); const file = join(await mkdtemp(join(tmpdir(), 'caps-')), 'a', 'caps.json'), feed = new CapFeed(file, 'http://x');
  expect(await feed.load()).toMatchObject({ supply: [1, 2, 3, 4, 5, 6, 7, 8], stable: 200, other: 100, alts: 700 });
  await feed.start(); await vi.waitFor(async () => expect(JSON.parse(await readFile(file, 'utf8')).stable).toBe(200)); feed.stop(); const n = asked.mock.calls.length;
  const again = new CapFeed(file, 'http://x'); await again.start(); await new Promise(r => setTimeout(r, 20)); again.stop(); expect(asked.mock.calls).toHaveLength(n); expect(pairOf('cap:BTC.D')!.op).toContain('+200)');
});
it('给的数不完整时报错，不覆盖原来的；存的文件坏了也能启动', async () => {
  vi.stubGlobal('fetch', async (url: string) => new Response(JSON.stringify(url.includes('ids=') ? [] : answer(url)))); const file = join(await mkdtemp(join(tmpdir(), 'caps-')), 'caps.json'), quiet = vi.spyOn(console, 'warn').mockImplementation(() => {}); await writeFile(file, '{坏');
  const feed = new CapFeed(file, 'http://x'); await expect(feed.load()).rejects.toThrow('不完整'); await feed.start(); await vi.waitFor(() => expect(quiet).toHaveBeenCalled()); feed.stop(); expect(await readFile(file, 'utf8')).toBe('{坏'); quiet.mockRestore();
});
it('总市值是几个币加上其余的和稳定币，单位十亿美元；每个占比加起来对得上', () => {
  const caps = { supply: [20e6, 120e6, 130e6, 60e9, 600e6, 95e9, 157e9, 37e9], stable: 280e9, other: 160e9, alts: 380e9, at: 1 }, px = [90000, 3000, 800, 2, 180, 0.3, 0.2, 0.8], run = (coin: number) => Function(...'ABCDEFGH', `return ${capFormula(coin, caps)}`)(...px) as number, alt = caps.supply.slice(1).reduce((a, s, i) => a + s * px[i + 1]!, 0) * (1 + 160 / 380), all = 20e6 * 90000 + alt + 280e9;
  expect(run(-1)).toBeCloseTo(all / 1e9, -1); expect(run(0)).toBeCloseTo(1.8e12 / all * 100, 1); expect(run(4)).toBeCloseTo(600e6 * 180 / all * 100, 1); expect(pairOf('cap:TOTAL')!.op.length).toBeLessThanOrEqual(121);
});
