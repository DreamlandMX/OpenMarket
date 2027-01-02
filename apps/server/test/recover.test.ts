import { renameSync, closeSync, mkdtempSync, openSync, readdirSync, rmSync, writeFileSync, writeSync, statSync, readFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { Backups, isFile } from '../src/backup.ts';
import { Store } from '../src/db/store.ts';
import { Net, proxyUrl } from '../src/net.ts';
import { dropRecovered, isBroken, markHurt, openStore, readRecovered } from '../src/recover.ts';

let dir: string, db: string, auto: string;
const line = { id: 'd', tool: 'hline' as const, points: [{ time: 1, value: 5 }], color: null, width: 1, text: '', locked: false, hidden: false };
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'om-bad-')); db = join(dir, 'openmarket.db'); auto = join(dir, 'backup', 'auto'); const s = openStore(db, auto); s.setWatchlist({ id: 'main', name: '我的', items: ['hl:BTC'] }); s.setDrawings('hl:BTC', [line as never]); new Backups(s, auto).save(); s.setWatchlist({ id: 'main', name: '改过的', items: ['hl:ETH'] }); s.close(); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });
const hit = (at: number, n = 4096) => { const f = openSync(db, 'r+'); writeSync(f, Buffer.alloc(n, 0x5a), 0, n, at); closeSync(f); };

it('好的数据文件原样打开，不留说明', () => { const s = openStore(db, auto); expect(s.watchlists()[0]!.name).toBe('改过的'); expect(readRecovered(dir)).toBeNull(); expect(readdirSync(dir).some(n => n.includes('坏的'))).toBe(false); s.close(); });
it('文件头坏了、整个坏了、变成空的：都换上最近的备份，坏的留着，说明是哪一刻的', () => {
  for (const spoil of [() => hit(0, 100), () => writeFileSync(db, '乱七八糟'.repeat(500)), () => writeFileSync(db, '')]) {
    spoil(); const s = openStore(db, auto); expect(s.watchlists()[0]).toMatchObject({ name: '我的', items: ['hl:BTC'] }); expect(s.drawings('hl:BTC')).toHaveLength(1); s.close();
    expect(readRecovered(dir)!.from).toBeGreaterThan(1e12); expect(readdirSync(dir).some(n => n.includes('坏的'))).toBe(true); dropRecovered(dir); expect(readRecovered(dir)).toBeNull();
  }
});
it('只有 K 线坏了：用的时候发现，下次启动时把自选和画线从坏文件里救出来，不用旧备份', () => {
  let s = new Store(db); for (let i = 0; i < 40; i++) s.saveCandles('hl:BTC', '1m', Array.from({ length: 500 }, (_, k) => ({ time: (i * 500 + k) * 60_000, open: 1, high: 1, low: 1, close: 1, volume: 1 })), [i * 500 * 60_000, (i + 1) * 500 * 60_000]); s.flush(); s.close();
  const size = statSync(db).size; hit(Math.floor(size * 0.6 / 4096) * 4096, 4096 * 60); s = openStore(db, auto); let bad: unknown; try { s.candles('hl:BTC', '1m', [0, 1e13]); } catch (e) { bad = e; } expect(isBroken(bad)).toBe(true); s.close();
  markHurt(db); s = openStore(db, auto); expect(s.watchlists()[0]!.name).toBe('改过的'); expect(readRecovered(dir)!.from).toBe(0); expect(s.candles('hl:BTC', '1m', [0, 1e13])).toEqual([]); s.close(); expect(readdirSync(dir)).not.toContain('openmarket.db.hurt');
});
it('换到一半断电，下次启动还会接着恢复', () => {
  hit(0, 100); const tmp = new Store(`${db}.new`); tmp.close(); let s = openStore(db, auto); expect(s.watchlists()[0]!.name).toBe('我的'); s.close(); expect(readdirSync(dir).filter(n => /\.(?:new|ready)/.test(n))).toEqual([]);
  // 旧的已经挪走、新的还没换上
  renameSync(db, `${db}.ready`); s = openStore(db, auto); expect(s.watchlists()[0]!.name).toBe('我的'); s.close();
});
it('时间调到过 2030 年再调回来：照样每小时存，恢复时不挑那一份', () => { const s = openStore(db, auto), far = Date.UTC(2035, 0, 1); new Backups(s, auto, () => far).save(); s.setWatchlist({ id: 'main', name: '现在的', items: ['hl:BTC'] }); const b = new Backups(s, auto); b.save(); expect(b.latest()!.data.watchlists.find(w => w.id === 'main')!.name).toBe('现在的'); expect(readdirSync(auto).filter(n => n.startsWith('hour-')).length).toBeGreaterThan(1); s.close(); });
it('没有备份时也能打开；不是坏了的错照样报', () => { rmSync(auto, { recursive: true }); hit(0, 100); const s = openStore(db, auto); expect(s.watchlists()).toHaveLength(1); expect(readRecovered(dir)!.from).toBeNull(); s.close(); expect(isBroken(new Error('database is locked'))).toBe(false); });
it('备份存成文件带走，换一台电脑能读回来；别的文件不认', () => {
  const a = openStore(db, auto), text = JSON.stringify(new Backups(a, auto).file()), b = new Store(':memory:'), to = new Backups(b, join(dir, 'b')); expect(text).not.toContain('secret');
  to.take(JSON.parse(text)); expect(b.dump()).toEqual(a.dump()); expect(to.list().some(x => x.before)).toBe(true); a.close();
  const v = JSON.parse(text); for (const x of [null, {}, [], { ...v, app: 'x' }, { ...v, data: { ...v.data, drawings: [{ symbol: 'a', items: '{坏' }] } }, { ...v, data: { ...v.data, watchlists: [] } }, { ...v, data: { ...v.data, scripts: [null] } }]) { expect(isFile(x)).toBe(false); expect(() => to.take(x)).toThrow('不是 OpenMarket 的备份'); }
});
it('代理：跟着系统、自己填、不走，都马上换；填错说清楚', async () => {
  expect(['127.0.0.1:7890', 'http://127.0.0.1:7890/', ' 10.0.0.2:80 ', 'socks5://127.0.0.1:1080', 'https://a.b:1', '127.0.0.1', 'http://u:p@a:1', ''].map(proxyUrl)).toEqual(['http://127.0.0.1:7890', 'http://127.0.0.1:7890', 'http://10.0.0.2:80', undefined, undefined, undefined, undefined, undefined]);
  const seen: string[] = [], server = http.createServer(); server.on('connect', (q, c) => { seen.push(q.url!); c.end('HTTP/1.1 502 Bad Gateway\r\n\r\n'); }); await new Promise<void>(r => server.listen(0, '127.0.0.1', r)); const at = `127.0.0.1:${(server.address() as net.AddressInfo).port}`, file = join(dir, 'proxy.json'), ask = () => fetch('https://openmarket.invalid/', { signal: AbortSignal.timeout(3000) }).catch(() => {});
  const n = new Net(file, ''); try {
    await ask(); expect(seen).toEqual([]); n.hear({ proxy: `http://${at}` }); expect(n.state()).toMatchObject({ mode: 'auto', using: `http://${at}`, socks: false }); await ask(); expect(seen).toEqual(['openmarket.invalid:443']);
    n.set('off', ''); await ask(); expect(seen).toHaveLength(1); expect(n.set('manual', '乱写')).toContain('代理地址'); expect(n.set('manual', at)).toBe(''); await ask(); expect(seen).toHaveLength(2); expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ mode: 'manual', url: `http://${at}` });
    n.set('auto', ''); n.hear({ proxy: 'socks' }); expect(n.state()).toMatchObject({ using: '', socks: true });
  } finally { n.set('off', ''); server.close(); }
});
