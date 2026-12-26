import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { CAP_COINS, pairOf } from '@om/shared';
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
