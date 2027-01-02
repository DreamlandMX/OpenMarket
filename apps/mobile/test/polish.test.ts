/* 0.2.9.4 查错时改的几处：断网、空间满、线程没了、快速切换 */
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { Backups } from '../../server/src/backup.ts';
import { Store } from '../../server/src/db/store.ts';
import { openMain } from '../src/mend.ts';
import { fork } from '../src/node/process.ts';
import { ifRoom } from '../src/roomy.ts';
import { quoted } from '../src/talk.ts';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const FULL = new Error('SQLITE_FULL: database or disk is full');

it('数据文件坏了、换新的时空间又满：不留下空文件，原来那份还在，腾出空间再打开就能读回来', () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {}); const dir = mkdtempSync(join(tmpdir(), 'om-full-')), at = (n: string) => join(dir, n), shelf = { names: () => readdirSync(dir).filter(n => n.endsWith('.db')).map(n => `/${n}`), drop: (p: string) => rmSync(at(p.slice(1))) }, make = (p: string) => new Store(at(p.slice(1))), open = (now: number, how = make) => openMain('/openmarket', shelf, at('backup'), true, now, how);
  try {
    const a = make('/openmarket.db'); a.setWatchlist({ id: 'x', name: '我的', items: ['hl:BTC'] }); new Backups(a, at('backup')).save(); a.close();
    expect(() => open(100, p => { const s = make(p); if (p !== '/openmarket.db') s.restore = () => { throw FULL; }; return s; })).toThrow('SQLITE_FULL'); expect(shelf.names()).toEqual(['/openmarket.db']);
    expect(() => open(200, p => { if (p === '/openmarket.db') return make(p); writeFileSync(at(p.slice(1)), ''); throw FULL; })).toThrow('SQLITE_FULL'); expect(shelf.names()).toEqual(['/openmarket.db']);
    const c = open(300); expect(c.store.watchlists().map(l => l.name)).toContain('我的'); c.store.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
it('空间满了记不下次要的事：别的照做；别的错照样报出来', () => { vi.spyOn(console, 'warn').mockImplementation(() => {}); expect(() => ifRoom(() => { throw FULL; })).not.toThrow(); expect(() => ifRoom(() => { throw new Error('别的'); })).toThrow('别的'); });
it('算脚本的线程没了，会说出错，也会说已经退出', () => {
  const made: { onerror?: (e: object) => void; terminate: () => void }[] = []; vi.stubGlobal('Worker', class { onerror?: (e: object) => void; terminate = vi.fn(); constructor() { made.push(this); } });
  const c = fork(), said: string[] = []; c.on('error', (e: Error) => said.push(e.message)).on('exit', () => said.push('exit')); made[0]!.onerror!({ message: '没内存了' }); expect(said).toEqual(['没内存了', 'exit']); expect(c.connected).toBe(false); expect(made[0]!.terminate).toHaveBeenCalled();
});
it('只看开头就认得出是哪个品种的报价，写法和引擎发出来的对得上', () => {
  expect(quoted(JSON.stringify({ type: 'quote', symbol: 'hl:xyz:GOLD', quote: { last: 1 } }))).toBe('hl:xyz:GOLD'); expect(quoted('{"type":"candle","symbol":"hl:BTC"}')).toBeUndefined();
  expect(readFileSync(new URL('../../server/src/app.ts', import.meta.url), 'utf8')).toMatch(/type: 'quote', symbol/);
});

/** 把 sw.js 放进假的环境里跑 */
function worker(open: { url: string; visibilityState: string }[]) {
  const on: Record<string, (e: object) => void> = {}, shown: [string, { silent: boolean }][] = [], went: string[] = [], told: unknown[] = [], scope = 'https://x.test/OpenMarket/', clients = open.map(c => ({ ...c, postMessage: (m: unknown) => { told.push(m); }, focus: async () => { went.push(`focus ${c.url}`); } }));
  const self = { addEventListener: (n: string, f: (e: object) => void) => { on[n] = f; }, registration: { scope, getNotifications: async () => [], showNotification: async (t: string, o: { silent: boolean }) => { shown.push([t, o]); } }, clients: { matchAll: async () => clients, openWindow: async (u: string) => { went.push(`open ${u}`); } } };
  new Function('self', 'caches', 'location', readFileSync(new URL('../sw.js', import.meta.url), 'utf8').replace('__FILES__', '[]'))(self, {}, { origin: 'https://x.test' });
  const fire = async (n: string, e: object) => { let done: unknown; on[n]!({ ...e, waitUntil: (p: unknown) => { done = p; } }); await done; }; return { fire, shown, went, told };
}
const click = { notification: { close() {}, data: { open: 'hl:BTC', every: '1h' } } }, push = { data: { json: () => ({ t: 'BTC', b: '到价' }) } };
it('只开着介绍页时，提醒照样响，点了通知会打开软件', async () => { const w = worker([{ url: 'https://x.test/OpenMarket/home/', visibilityState: 'visible' }]); await w.fire('push', push); expect(w.shown[0]![1].silent).toBe(false); await w.fire('notificationclick', click); expect(w.went).toEqual(['open https://x.test/OpenMarket/?app=&open=hl%3ABTC&every=1h']); expect(w.told).toEqual([]); });
it('软件开着时，点了通知回到那一页，不再开新的；正看着就不响', async () => { const w = worker([{ url: 'https://x.test/OpenMarket/home/', visibilityState: 'hidden' }, { url: 'https://x.test/OpenMarket/?app#view=1', visibilityState: 'visible' }]); await w.fire('push', push); expect(w.shown[0]![1].silent).toBe(true); await w.fire('notificationclick', click); expect(w.went).toEqual(['focus https://x.test/OpenMarket/?app#view=1']); expect(w.told).toEqual([{ open: 'hl:BTC', every: '1h' }]); });
