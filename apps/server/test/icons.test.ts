import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Icons, iconUrls, imageType } from '../src/icons.ts';

const PNG = Buffer.from('89504e470d0a1a0a00', 'hex'), BTC = { kind: 'crypto-spot', underlying: 'BTC' } as const;
let dir: string; beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'om-icons-')); }); afterEach(() => rmSync(dir, { recursive: true }));
const web = (f: (url: string) => Response) => vi.fn(async (u: unknown) => f(String(u)));

it('按品种选图标的地址', () => {
  expect(iconUrls({ kind: 'stock-perp', underlying: 'NVDA' })[0]).toBe('https://app.hyperliquid.xyz/coins/xyz:NVDA.svg');
  expect(iconUrls({ kind: 'commodity-perp', underlying: 'XAU' })).toEqual(['https://app.hyperliquid.xyz/coins/xyz:GOLD.svg']);
  expect(iconUrls({ kind: 'crypto-perp', underlying: 'kPEPE' }).some(u => u.endsWith('/PEPE.png'))).toBe(true); expect(iconUrls({ kind: 'crypto-spot', underlying: '1000SATS' }).some(u => u.endsWith('/SATS.png'))).toBe(true);
  expect(iconUrls({ kind: 'crypto-perp', underlying: '../x?' }).every(u => !u.includes('../') && !u.includes('?'))).toBe(true);
});
it('只认真正的图片', () => {
  expect(imageType(PNG)).toBe('image/png'); expect(imageType(Buffer.from('<?xml version="1.0"?>\n<svg xmlns="x"/>'))).toBe('image/svg+xml');
  expect(imageType(Buffer.from('<!doctype html><svg/>'))).toBeNull(); expect(imageType(Buffer.concat([PNG, Buffer.alloc(300_001)]))).toBeNull();
});
it('取一次就存下来；同时要同一个只取一次', async () => {
  const f = web(() => new Response(PNG)), a = new Icons(dir, f as never); const [x, y] = await Promise.all([a.get(BTC), a.get(BTC)]);
  expect(x).toEqual({ type: 'image/png', body: PNG }); expect(y).toEqual(x); expect(f).toHaveBeenCalledTimes(1);
  expect(await new Icons(dir, web(() => { throw new Error('断网'); }) as never).get(BTC)).toEqual(x);
});
it('第一家没有就问下一家，网页不算图片', async () => {
  const f = web(u => u.includes('bnbstatic') ? new Response('<!doctype html>') : new Response('<svg/>')); expect((await new Icons(dir, f as never).get(BTC))?.type).toBe('image/svg+xml');
});
it('确定没有的先记住，断网不算没有', async () => {
  const down = web(() => { throw new Error('断网'); }); await expect(new Icons(dir, down as never).get(BTC)).rejects.toThrow('断网');
  const none = web(() => new Response('', { status: 404 })), a = new Icons(dir, none as never); expect(await a.get(BTC)).toBeNull(); const n = none.mock.calls.length; expect(n).toBeGreaterThan(0); expect(await a.get(BTC)).toBeNull(); expect(none).toHaveBeenCalledTimes(n);
});
