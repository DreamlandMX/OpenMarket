import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { sayVersion, newer } from '@om/shared';
import { Store } from '../src/db/store.ts';
import { Keys } from '../src/providers/keys.ts';
import { Sync } from '../src/sync/sync.ts';
// @ts-expect-error 中转是单独的 js 文件
import { startRelay } from '../../../relay/local.mjs';

const KEY = 'abcd1234abcd1234abcd', SECRET = 'wxyz5678wxyz5678wxyz5678', ends: (() => unknown)[] = []; afterEach(async () => { for (const f of ends.splice(0).reverse()) await f(); });
const until = async (ok: () => unknown) => { const end = Date.now() + 3000; while (!ok()) { if (Date.now() > end) throw new Error(`没有等到：${ok}`); await new Promise(r => setTimeout(r, 15)); } };
function device(kind: 'pc' | 'phone') {
  const dir = mkdtempSync(join(tmpdir(), 'om-keysync-')), file = join(dir, 'om.db'), store = new Store(file), asked: { url: string; head: Headers }[] = [], got: string[][] = [];
  const keys = new Keys(join(dir, 'stocks.json'), { web: kind === 'phone', get: (async (url: string, o?: RequestInit) => { asked.push({ url, head: new Headers(o?.headers) }); return new Response('[{"price":1}]'); }) as typeof fetch });
  const sync = new Sync({ store, kind, keys, has: () => true, extra: k => { got.push(k); } }, { soon: 15 }); ends.push(() => { sync.close(); keys.stop(); store.close(); rmSync(dir, { recursive: true, force: true }); }); return { dir, file, store, keys, sync, asked, got };
}
const ready = (d: ReturnType<typeof device>) => until(() => d.sync.state.phase === 'ready' && !d.sync.state.left);
async function pair(a = device('pc'), b = device('phone')) { const r = await startRelay({ port: 0, code: 'open-sesame' }) as { port: number; stop: () => Promise<void> }; ends.push(() => r.stop()); expect(a.sync.create(`127.0.0.1:${r.port}`, 'open-sesame')).toBe(''); await ready(a); expect(b.sync.join(a.sync.pair!)).toBe(''); await ready(b); return { a, b }; }
const still = () => new Promise(r => setTimeout(r, 200));

it('不打开开关，密钥不会离开电脑；打开后手机才有，关掉手机也没了', async () => {
  const { a, b } = await pair(); a.keys.keep('alpaca', { key: KEY, secret: SECRET, used: { day: 1, n: 9 } }); a.sync.touch(); await still(); expect(b.keys.kept('alpaca')).toBeUndefined();
  a.keys.setShare(true); a.keys.prefer('alpaca'); a.sync.touch(); await until(() => b.keys.kept('alpaca') && b.keys.first); expect(b.keys.kept('alpaca')).toMatchObject({ key: KEY, secret: SECRET }); expect(b.keys.kept('alpaca')!.used).toBeUndefined(); expect(b.keys.first).toBe('alpaca'); expect(b.got.flat()).toContain('key:alpaca');
  a.keys.keep('alpaca', { key: `${KEY}new1`, secret: SECRET }); a.sync.touch(); await until(() => b.keys.kept('alpaca')?.key === `${KEY}new1`);
  a.keys.keep('twelve', { key: KEY }); a.sync.touch(); await until(() => b.keys.kept('twelve')); a.keys.drop('twelve'); a.sync.touch(); await until(() => !b.keys.kept('twelve')); expect(b.keys.kept('alpaca')).toBeDefined();
  a.keys.setShare(false); a.sync.touch(); await until(() => !b.keys.kept('alpaca') && !b.keys.first); expect(a.keys.kept('alpaca')!.key).toBe(`${KEY}new1`);
});

it('在手机上删掉，电脑的还在，也不会自己回来；电脑关掉再打开就拿回来', async () => {
  const { a, b } = await pair(); a.keys.keep('massive', { key: KEY }); a.keys.setShare(true); a.sync.touch(); await until(() => b.keys.kept('massive'));
  b.keys.drop('massive'); b.sync.touch(); await still(); expect(a.keys.kept('massive')).toBeDefined(); expect(b.keys.kept('massive')).toBeUndefined();
  a.keys.setShare(false); a.sync.touch(); await ready(a); await still(); a.keys.setShare(true); a.sync.touch(); await until(() => b.keys.kept('massive'));
});

it('密钥不写进两边的数据库，也不进备份', async () => {
  const { a, b } = await pair(); a.keys.keep('alpaca', { key: KEY, secret: SECRET }); a.keys.setShare(true); a.sync.touch(); await until(() => b.keys.kept('alpaca')); await ready(a); await ready(b); await still();
  for (const d of [a, b]) { expect(JSON.stringify([d.store.syncRows(), d.store.dump(), d.store.extras()])).not.toMatch(new RegExp(`${KEY}|${SECRET}`)); for (const f of [d.file, `${d.file}-wal`]) try { expect(readFileSync(f, 'latin1').includes(KEY)).toBe(false); } catch (e) { if ((e as { code?: string }).code !== 'ENOENT') throw e; } }
});

it('先打开再配对，手机一连上就有；电脑断开同步后开关自己关上', async () => {
  const a = device('pc'); a.keys.keep('oanda', { key: `${KEY}-${KEY}` }); const { b } = await pair(a); a.keys.setShare(true); a.sync.touch(); await until(() => b.keys.kept('oanda')); const c = device('phone'); expect(c.sync.join(a.sync.pair!)).toBe(''); await until(() => c.keys.kept('oanda')); a.sync.leave(); expect(a.keys.share).toBe(false); expect(a.keys.kept('oanda')).toBeDefined();
});

it('两台电脑都打开时，各用各的密钥，不会互相换掉', async () => {
  const { a, b } = await pair(device('pc'), device('pc')); a.keys.keep('twelve', { key: KEY }); a.keys.setShare(true); a.sync.touch(); await ready(a); await still(); expect(b.keys.kept('twelve')).toBeUndefined();
  b.keys.keep('twelve', { key: `${KEY}bbbb` }); b.keys.setShare(true); b.sync.touch(); await ready(b); await still(); expect(a.keys.kept('twelve')!.key).toBe(KEY); expect(b.keys.kept('twelve')!.key).toBe(`${KEY}bbbb`);
});

it('看过的股票两边都认得，送来的东西不对就不要', async () => {
  const { a, b } = await pair(); a.keys.pick({ c: 'AAPL', n: '苹果' }); a.sync.touch(); await until(() => b.keys.picked.length === 1); b.keys.pick({ c: 'BRK.B', n: '伯克希尔' }); b.sync.touch(); await until(() => a.keys.picked.length === 2); expect(a.keys.picked).toContainEqual({ c: 'BRK.B', n: '伯克希尔' });
  expect(b.keys.take('alpaca', '{"key":"short"}')).toBe(false); expect(b.keys.take('nobody', `{"key":"${KEY}"}`)).toBe(false); expect(b.keys.known('bad code', 'x')).toBe(false); expect(b.keys.known('AAPL', '苹果')).toBe(false);
});

it('手机网页里不改 user-agent，FMP 的密钥放在网址里', async () => {
  const b = device('phone'); b.keys.take('fmp', JSON.stringify({ key: KEY })); b.keys.take('twelve', JSON.stringify({ key: KEY })); await b.keys.meter('fmp').ask('/stable/quote?symbol=AAPL'); await b.keys.meter('twelve').ask('/quote?symbol=AAPL');
  expect(b.asked[0]!.url).toContain(`apikey=${KEY}`); expect([...b.asked[0]!.head.keys()]).toEqual([]); expect(b.asked[1]!.url).not.toContain(KEY); expect([...b.asked[1]!.head.keys()]).toEqual(['authorization']);
});

it('小修的版本写成四段，新旧也排得对', () => { expect(sayVersion('0.2.901')).toBe('0.2.9.1'); expect(sayVersion('0.2.912')).toBe('0.2.9.12'); expect(sayVersion('0.2.9')).toBe('0.2.9'); expect(sayVersion('0.2.10')).toBe('0.2.10'); expect(newer('0.2.901', '0.2.9')).toBe(true); expect(newer('0.3.0', '0.2.901')).toBe(true); });

it('浏览器里 fetch 不能挂在别的东西上叫', async () => { const real = function (this: unknown) { if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation'); return Promise.resolve(new Response('{"ok":1}')); } as unknown as typeof fetch, k = new Keys(undefined, { get: real, web: true }); k.take('alpaca', JSON.stringify({ key: KEY, secret: SECRET })); expect(await k.meter('alpaca').ask('/v2/x')).toEqual({ ok: 1 }); k.stop(); });
