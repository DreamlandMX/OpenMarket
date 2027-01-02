import { afterEach, expect, it, vi } from 'vitest';
import type { AlertInput, Drawing, Shared } from '@om/shared';
import { inviteText, pairText, readInvite, readPair, relayHost, relayUrl } from '@om/shared';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DEFAULT_WATCHLIST, Store } from '../src/db/store.ts';
import { Images } from '../src/images.ts';
import { Box, newSecret } from '../src/sync/box.ts';
import { collect, type Kind } from '../src/sync/parts.ts';
import { Sync } from '../src/sync/sync.ts';
// @ts-expect-error 中转是单独的 js 文件
import { startRelay } from '../../../relay/local.mjs';

const stops: (() => unknown)[] = []; afterEach(async () => { for (const s of stops.splice(0).reverse()) await s(); });
const until = async (ok: () => unknown, ms = 2500) => { const end = Date.now() + ms; while (!ok()) { if (Date.now() > end) throw new Error(`没有等到：${ok}`); await new Promise(r => setTimeout(r, 15)); } };
const relay = async (port = 0, daily?: number) => { const r = await startRelay({ port, code: 'open-sesame', daily }) as { port: number; stop: () => Promise<void> }; stops.push(() => r.stop()); return r; };
const line = (id: string, value = 100): Drawing => ({ id, tool: 'hline', points: [{ time: 1000, value }], color: '#e6b04c', width: 1, dash: false }) as Drawing;
const pane = (symbol: string, items: unknown[] = []) => ({ symbol, interval: '1h', type: 'candle_solid', items, compare: [], scripts: {}, folded: false });
const tab = (id: string, panes: unknown[], layout = 'one') => ({ id, layout: null, grid: { layout, active: 0, panes, sync: { cross: true }, x: 0.5, y: 0.5 } });
const page = (at: string, ...all: unknown[]) => ({ 'om.tabs': JSON.stringify({ at, all }), 'om.view': '{"theme":"dark"}' });
function device(kind: Kind = 'pc', more: { page?: Record<string, string> | null; clock?: () => number; path?: string; limits?: { minute: number; day: number; connects: number }; rest?: number } = {}) {
  const store = new Store(more.path ?? ':memory:'), alerts = new Map<string, AlertInput>(), images = new Images(mkdtempSync(join(tmpdir(), 'om-sync-'))), told: Shared[] = []; let backups = 0;
  if (more.page !== null && !store.page().page) store.setPage(more.page ?? page('first', tab('first', [pane('hl:BTC')])));
  const has = new Set(['hl:BTC', 'hl:ETH']), sync = new Sync({ store, kind, has: s => has.has(s), alerts: { put: a => { store.setAlert({ ...a, created: 1 }); return ''; }, remove: id => store.removeAlert(id), drawn: () => {}, listed: () => {} } }, { images, soon: 20, backup: () => { backups++; return ''; }, ...(more.clock && { clock: more.clock }), ...(more.limits && { limits: more.limits }), ...(more.rest && { rest: more.rest }) });
  sync.on = t => { told.push(t.what); }; stops.push(() => { try { sync.close(); store.close(); } catch { /* 测试里已经关过 */ } });
  return { store, sync, images, told, has, alerts, get backups() { return backups; }, tabs: () => JSON.parse(store.page().page!['om.tabs']!) as { at: string; all: ReturnType<typeof tab>[] }, setTabs: (at: string, ...all: unknown[]) => { store.patchPage({ set: { 'om.tabs': JSON.stringify({ at, all }) }, drop: [] }); sync.touch(); }, draw: (...d: Drawing[]) => { store.setDrawings('hl:BTC', d); sync.touch(); }, lines: () => store.drawings('hl:BTC').map(d => d.id) };
}
const ready = (d: ReturnType<typeof device>) => until(() => d.sync.state.phase === 'ready' && !d.sync.state.left);
async function pair(a = device(), b = device('phone')) { const real = process.env.OM_TEST_RELAY, r = real ? { port: Number(real), stop: async () => {} } : await relay(); expect(a.sync.create(`127.0.0.1:${r.port}`, 'open-sesame')).toBe(''); await ready(a); expect(b.sync.join(a.sync.pair!)).toBe(''); await ready(b); return { a, b, r }; }

it('中转地址和配对码', () => {
  expect(relayHost(' https://openmarket-relay.someone.workers.dev/ ')).toBe('openmarket-relay.someone.workers.dev'); expect(relayHost('192.168.1.5')).toBe(null); expect(relayHost('http://evil.com')).toBe(null); expect(relayHost('a b.com')).toBe(null); expect(relayHost('localhost:4320')).toBe('localhost:4320');
  const s = newSecret(); expect(s).toMatch(/^[\w-]{43}$/); expect(readPair(` ${pairText('a.workers.dev', s)}\n`)).toEqual({ host: 'a.workers.dev', secret: s }); expect(readPair('OMSYNC1.a.workers.dev.short')).toBe(null); expect(readPair(`x${pairText('a.dev', s)}`)).toBe(null); expect(relayUrl('a.dev', 'r')).toBe('wss://a.dev/v1/r'); expect(relayUrl('127.0.0.1:1', 'r')).toBe('ws://127.0.0.1:1/v1/r');
});

it('封好的内容看不出是什么，换了名字或时间就打不开', async () => {
  const secret = newSecret(), box = await Box.open(secret), other = await Box.open(newSecret()), one = await box.seal('draw:hl:BTC|a', '{"note":"秘密"}', 5); expect(JSON.stringify(one)).not.toMatch(/BTC|draw|note/); expect(box.room).toMatch(/^[0-9a-f]{32}$/); expect(box.room).not.toBe(other.room); expect(secret.includes(box.token)).toBe(false);
  expect(await (await Box.open(secret)).unseal(one)).toEqual({ key: 'draw:hl:BTC|a', value: '{"note":"秘密"}', at: 5 }); await expect(other.unseal(one)).rejects.toThrow(); await expect(box.unseal({ ...one, at: 6 })).rejects.toThrow(); await expect(box.unseal({ ...one, k: (await box.seal('x', null, 5)).k })).rejects.toThrow(); expect((await box.unseal(await box.seal('x', null, 7))).value).toBe(null);
});

it('一边画线、加指标、改自选，另一边马上有；删掉也跟着删', async () => {
  const { a, b } = await pair(); expect(b.backups).toBe(1);
  b.draw(line('p1'), line('p2')); await until(() => a.lines().length === 2); expect(a.told).toContain('drawings');
  a.draw(line('p1', 200)); await until(() => b.lines().join() === 'p1' && JSON.stringify(b.store.drawings('hl:BTC')).includes('200'));
  b.setTabs('first', tab('first', [pane('hl:BTC', [{ code: 'MACD' }])])); await until(() => JSON.stringify(a.tabs()).includes('MACD')); expect(a.told).toContain('page');
  a.store.setWatchlist({ id: 'tech', name: '科技', items: ['hl:BTC'] }); a.store.setFlags({ 'hl:BTC': 'red' }); a.store.setNotes({ 'hl:BTC': '看这里' }); a.store.setScript({ id: 's1', source: 'indicator("x")', on: true, hidden: false, inputs: {} }); a.sync.touch();
  await until(() => b.store.watchlists().length === 2 && b.store.flags()['hl:BTC'] === 'red' && b.store.notes()['hl:BTC'] && b.store.scripts().length === 1); b.store.deleteWatchlist('tech'); b.store.removeScript('s1'); b.sync.touch(); await until(() => a.store.watchlists().length === 1 && !a.store.scripts().length);
  expect(JSON.parse(b.store.page().page!['om.view']!)).toEqual({ theme: 'dark' }); await ready(a); await ready(b); expect(a.sync.state.devices).toBe(2);
});

it('自选表的先后跟着同步，删掉又撤销的表两边都回来', async () => {
  const { a, b } = await pair(), names = (d: typeof a) => d.store.watchlists().map(l => l.id).sort().join(); a.store.setWatchlist({ id: 'tech', name: '科技', items: ['hl:BTC'] }); a.store.patchPage({ set: { 'om.listorder': '["tech","main"]' }, drop: [] }); a.sync.touch();
  await until(() => b.store.page().page!['om.listorder'] === '["tech","main"]' && names(b) === 'main,tech'); b.store.deleteWatchlist('tech'); b.sync.touch(); await until(() => names(a) === 'main');
  b.store.setWatchlist({ id: 'tech', name: '科技', items: ['hl:BTC'] }); b.sync.touch(); await until(() => names(a) === 'main,tech'); expect(a.store.watchlists().find(l => l.id === 'tech')!.items).toEqual(['hl:BTC']);
});

it('正在看的品种和一屏几张图，各台设备各记各的', async () => {
  const { a, b } = await pair(device('pc', { page: page('first', tab('first', [pane('hl:BTC'), pane('hl:ETH')], 'two'), tab('b', [pane('hl:BTC')])) })); expect(b.tabs().all.map(t => t.id)).toEqual(['first', 'b']); expect(b.tabs().all[0]!.grid.layout).toBe('one'); expect(b.tabs().all[0]!.grid.panes).toHaveLength(2); expect(JSON.stringify(b.tabs().all[0])).toContain('hl:BTC');
  b.setTabs('first', tab('first', [pane('hl:SOL', [{ code: 'RSI' }]), pane('hl:ETH')]), tab('b', [pane('hl:SOL')])); await until(() => JSON.stringify(a.tabs()).includes('RSI') && JSON.stringify(a.tabs().all[1]).includes('SOL'));
  const first = a.tabs().all[0]!; expect((first.grid.panes[0] as { symbol: string }).symbol).toBe('hl:BTC'); expect(first.grid.layout).toBe('two'); expect(a.tabs().at).toBe('first');
  // 这里没有动过，不会把自己的品种送回去
  await ready(a); await new Promise(r => setTimeout(r, 150)); expect(JSON.stringify(b.tabs().all[0])).toContain('hl:SOL');
  b.setTabs('b', b.tabs().all[1]); await until(() => a.tabs().all.length === 1); expect(a.tabs().at).toBe('b');
});

it('第一次连上时两边的都留着，自选表合在一起', async () => {
  const a = device(), b = device('phone'); a.draw(line('a1')); b.draw(line('b1')); a.store.setWatchlist({ id: 'main', name: '自选列表', items: ['hl:BTC'] }); b.store.setWatchlist({ id: 'main', name: '我的', items: ['hl:ETH', 'hl:BTC'] }); a.store.setWatchlist({ id: 'x1', name: '科技', items: [] }); b.store.setWatchlist({ id: 'x2', name: '科技', items: ['hl:ETH'] });
  await pair(a, b); await until(() => a.lines().length === 2 && b.lines().length === 2); const main = (d: typeof a) => d.store.watchlists().find(l => l.id === 'main')!; await until(() => main(a).items.join() === 'hl:BTC,hl:ETH'); expect(main(b)).toEqual({ id: 'main', name: '自选列表', items: ['hl:BTC', 'hl:ETH'] });
  await until(() => [a, b].every(d => d.store.watchlists().map(l => l.name).sort().join() === ['自选列表', '科技', '科技 2'].sort().join()));
  const c = device(); expect(c.store.watchlists()[0]!.items).toEqual(DEFAULT_WATCHLIST); expect(c.sync.join(a.sync.pair!)).toBe(''); await ready(c); expect(main(c).items).toEqual(['hl:BTC', 'hl:ETH']); expect(main(a).items).toEqual(['hl:BTC', 'hl:ETH']);
});

it('中转停了照样能用，恢复以后自己连上，把改动补齐', async () => {
  const r = await relay(), dead = device(); dead.sync.create('127.0.0.1:1', 'x'); await until(() => dead.sync.state.phase === 'waiting'); dead.draw(line('k')); expect(dead.lines()).toEqual(['k']); expect(dead.sync.state.on).toBe(true);
  const { a, b } = await pair(); await r.stop(); b.sync.close(); a.draw(line('q')); await ready(a); b.sync.start(); await until(() => b.lines().join() === 'q');
});

it('离线的改动存在本机，重新打开软件后接着送；钟差一小时也不影响', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'om-db-')), path = join(dir, 'a.db'), a = device('pc', { path }), b = device('phone', { clock: () => Date.now() - 3_600_000 }); await pair(a, b); a.draw(line('x'), line('y')); await until(() => b.lines().length === 2); await ready(a);
  a.sync.close(); a.store.setDrawings('hl:BTC', [line('x', 1), line('y'), line('a')]); a.sync.close(); await new Promise(r => setTimeout(r, 30)); b.draw(line('x', 2), line('b')); await ready(b); await new Promise(r => setTimeout(r, 150)); await ready(b);
  const again = device('pc', { path }); again.sync.start(); await ready(again); await until(() => again.lines().sort().join() === 'a,b,x' && b.lines().sort().join() === 'a,b,x'); for (const d of [again, b]) expect(JSON.stringify(d.store.drawings('hl:BTC').find(l => l.id === 'x'))).toContain('"value":2');
});

it('提醒的品种这台设备还没有，先留着，有了再放进去，不会当成删掉', async () => {
  const { a, b } = await pair(); b.has.delete('hl:ETH'); a.store.setAlert({ id: 'al', symbol: 'hl:ETH', interval: '1h', rule: { kind: 'price', cross: 'any', value: 5 }, when: 'once', note: '', sound: true, on: true, created: 1 } as never); a.sync.touch(); await until(() => b.sync.state.held === 1); expect(b.store.alerts()).toHaveLength(0);
  b.sync.touch(); await new Promise(r => setTimeout(r, 150)); expect(a.store.alerts()).toHaveLength(1); b.has.add('hl:ETH'); b.sync.touch(); await until(() => b.store.alerts().length === 1 && !b.sync.state.held);
});

it('画在图上的图片，切成几段也能拼回来', async () => {
  const { a, b } = await pair(), body = Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), Buffer.from(Array.from({ length: 1_300_000 }, () => Math.floor(Math.random() * 256)))]), id = await a.images.put(body); a.draw({ ...line('pic'), tool: 'image', points: [{ time: 1, value: 1 }, { time: 2, value: 2 }], image: id } as Drawing); await until(() => b.lines().length === 1); expect((await b.images.get(id))!.body.equals(body)).toBe(true);
});

it('页面还没取到新的就写回旧的，不会把别处改的冲掉', async () => {
  const { a, b } = await pair(), old = a.store.page().page!; b.setTabs('first', tab('first', [pane('hl:BTC', [{ code: 'KDJ' }])])); await until(() => JSON.stringify(a.tabs()).includes('KDJ')); a.store.patchPage({ set: { 'om.tabs': old['om.tabs']! }, drop: [] }); a.sync.touch(); await until(() => JSON.stringify(a.tabs()).includes('KDJ')); await ready(a); expect(JSON.stringify(b.tabs())).toContain('KDJ');
});

it('没有开通码不能新建；断开这台不影响别的；全部断开会清空中转，自己的内容都还在', async () => {
  const r = await relay(), bad = device(); bad.sync.create(`127.0.0.1:${r.port}`, 'wrong'); await until(() => bad.sync.state.phase === 'stopped'); expect(bad.sync.state.why).toBe('code'); expect(bad.sync.pair).toBe(null); expect(bad.sync.create(`127.0.0.1:${r.port}`, 'open-sesame')).toBe(''); await ready(bad);
  const { a, b } = await pair(); a.draw(line('k')); await until(() => b.lines().length === 1); const code = a.sync.pair!; b.sync.leave(); expect(b.sync.state.on).toBe(false); expect(b.lines()).toEqual(['k']); await until(() => a.sync.state.devices === 1); b.draw(line('k'), line('m')); expect(b.sync.join(code)).toBe(''); await until(() => a.lines().length === 2);
  expect(await a.sync.end()).toBe(''); await until(() => b.sync.state.why === 'gone'); expect(a.sync.state.on).toBe(false); expect(a.lines()).toHaveLength(2); expect(b.lines()).toHaveLength(2);
  const late = device(); late.sync.join(code); await until(() => late.sync.state.why === 'gone');
});

it('密钥不进备份，也不在页面设置里', async () => {
  const { a } = await pair(), secret = readPair(a.sync.pair!)!.secret; expect(JSON.stringify(a.store.dump())).not.toContain(secret); expect(JSON.stringify(a.sync.state)).not.toContain(secret); expect(new DatabaseSync(':memory:')).toBeTruthy();
});

it('两台设备出错互相改个不停，也会自己停下来', async () => {
  const limits = { minute: 1000, day: 25, connects: 50 }, a = device('pc', { limits }), b = device('phone', { limits }); let n = 0; await pair(a, b);
  // 故意让两边一收到就改回自己的，正常不会这样
  for (const [d, v] of [[a, 1], [b, 2]] as const) { const on = d.sync.on; d.sync.on = t => { on(t); if (t.what === 'drawings') { n++; d.draw(line('fight', v * 1000 + n)); } }; } a.draw(line('fight'));
  await until(() => a.sync.state.why === 'busy' || b.sync.state.why === 'busy', 4500); const at = n; await new Promise(r => setTimeout(r, 400)); expect(n).toBe(at); expect(n).toBeLessThan(60); expect(a.lines()).toEqual(['fight']);
});
it('一分钟送得太多就等一等，剩下的先存着', async () => {
  const a = device('pc', { limits: { minute: 3, day: 1000, connects: 50 } }); await pair(a); for (let i = 0; i < 6; i++) { a.draw(line('m', i)); await new Promise(r => setTimeout(r, 60)); } expect(a.sync.state.left).toBeGreaterThan(0); expect(a.sync.state.phase).toBe('ready');
});
it('中转自己也有每天的上限，超过就不再处理', async () => {
  const r = await relay(0, 12), a = device(); a.sync.create(`127.0.0.1:${r.port}`, 'open-sesame'); await ready(a); for (let i = 0; i < 20 && a.sync.state.why !== 'busy'; i++) { a.draw(line('d', i)); await new Promise(x => setTimeout(x, 50)); } await until(() => a.sync.state.why === 'busy'); expect(a.sync.state.on).toBe(true); expect(a.lines()).toEqual(['d']);
});
it('一连上就断时，越等越久，不会一秒连一次', async () => {
  let n = 0; const { WebSocketServer } = await import('ws'), wss = new WebSocketServer({ host: '127.0.0.1', port: 0 }); await new Promise(r => wss.on('listening', r)); stops.push(() => wss.close()); wss.on('connection', ws => { n++; ws.on('message', () => { ws.send(JSON.stringify({ t: 'hi', now: Date.now() })); ws.send(JSON.stringify({ t: 'new', items: [], seq: 0, done: true })); setTimeout(() => ws.terminate(), 10); }); });
  const a = device(); a.sync.create(`127.0.0.1:${(wss.address() as { port: number }).port}`, 'x'); await new Promise(r => setTimeout(r, 3800)); expect(n).toBe(3);
});
it('手机原来布置过的图组另存成一组，空的不留', async () => {
  const a = device(), b = device('phone', { page: page('first', tab('first', [pane('hl:ETH', [{ code: 'RSI' }])])) }); await pair(a, b); expect(b.tabs().all).toHaveLength(2); expect(JSON.stringify(b.tabs().all[0])).not.toContain('RSI'); expect(JSON.stringify(b.tabs().all[1])).toContain('RSI'); await until(() => a.tabs().all.length === 2);
  const c = device(); c.sync.join(a.sync.pair!); await ready(c); expect(c.tabs().all).toHaveLength(2);
});

it('用朋友的中转：邀请码另开一组，互相看不到；邀请码里没有密钥', async () => {
  const code = 'a.b 开通%码'; expect(readInvite(` ${inviteText('a.workers.dev', code)}\n`)).toEqual({ host: 'a.workers.dev', code }); for (const x of ['OMJOIN1.a.workers.dev.%E0%A4%A', 'OMJOIN1.http://a.dev.x', 'OMJOIN1.192.168.1.5.x', 'OMSYNC1.a.dev.x', '']) expect(readInvite(x)).toBe(null);
  const { a, b } = await pair(); a.draw(line('mine')); await until(() => b.lines().length === 1); expect(a.sync.state.invite).toBe(true); expect(b.sync.state.invite).toBeUndefined(); expect(b.sync.invite).toBe(null);
  const text = a.sync.invite!, secret = readPair(a.sync.pair!)!.secret; expect(text).not.toContain(secret); const f = device(), g = device('phone'); expect(f.sync.join(text)).toContain('邀请码'); expect(f.sync.accept(a.sync.pair!)).toContain('不对'); expect(f.sync.state.on).toBe(false);
  expect(f.sync.accept(text)).toBe(''); await ready(f); expect(f.sync.state.devices).toBe(1); expect(f.sync.invite).toBe(null); expect(readPair(f.sync.pair!)!.secret).not.toBe(secret); f.draw(line('theirs')); expect(g.sync.join(f.sync.pair!)).toBe(''); await until(() => g.lines().join() === 'theirs');
  expect(a.lines()).toEqual(['mine']); expect(b.lines()).toEqual(['mine']); expect(await f.sync.end()).toBe(''); await ready(a); expect(a.sync.state.phase).toBe('ready'); a.draw(line('mine'), line('two')); await until(() => b.lines().length === 2);
});
it('三台设备随便乱改、随便断线，最后都一样，停手以后就不再发东西', async () => {
  const limits = { minute: 5000, day: 5000, connects: 500 }, { a, b } = await pair(device('pc', { limits }), device('phone', { limits })), c = device('phone', { limits }); c.sync.join(a.sync.pair!); await ready(c); const all = [a, b, c]; let seed = Number(process.env.OM_SEED ?? 7); const rnd = (n: number) => (seed = seed * 48271 % 2147483647) % n;
  for (let i = 0; i < 150; i++) {
    const d = all[rnd(3)]!, have = d.store.drawings('hl:BTC') as Drawing[], id = `d${rnd(8)}`;
    if (rnd(12) === 0) { d.sync.close(); setTimeout(() => d.sync.start(), rnd(60)); } else if (rnd(3) === 0) d.draw(...have.filter(x => x.id !== id)); else d.draw(...have.filter(x => x.id !== id), line(id, 100 + i));
    if (rnd(4) === 0) d.store.setNotes({ ...d.store.notes(), 'hl:BTC': `n${i}` }); if (rnd(5) === 0) d.setTabs('first', tab('first', [pane('hl:BTC', [{ code: ['MACD', 'RSI', 'MA'][rnd(3)] }])]), ...(rnd(2) ? [tab(`t${rnd(3)}`, [pane('hl:ETH')])] : [])); await new Promise(r => setTimeout(r, rnd(12)));
  }
  // 正在看的品种和一屏几张图本来就各记各的，不比
  const view = (d: typeof a) => JSON.stringify([...collect({ store: d.store, kind: 'pc' })].filter(([k]) => !k.startsWith('lay:')).sort(([x], [y]) => x < y ? -1 : 1));
  await until(() => all.every(d => d.sync.state.phase === 'ready' && !d.sync.state.left) && view(a) === view(b) && view(b) === view(c), 9000);
  await new Promise(r => setTimeout(r, 300)); const send = vi.spyOn(WebSocket.prototype, 'send'); for (let i = 0; i < 20; i++) { for (const d of all) d.sync.touch(); await new Promise(r => setTimeout(r, 40)); } expect(send).not.toHaveBeenCalled(); send.mockRestore(); expect(view(a)).toBe(view(c));
}, 20_000);
it('乱发的内容中转不收，也不会坏', async () => {
  const { a, r } = await pair(), host = `127.0.0.1:${r.port}`, box = await Box.open(readPair(a.sync.pair!)!.secret);
  const talk = (room: string, ...msgs: string[]) => new Promise<string>(done => { const w = new WebSocket(relayUrl(host, room)); let last = ''; w.onopen = () => { for (const m of msgs) w.send(m); }; w.onmessage = e => { last = String(e.data); }; w.onclose = () => done(last); setTimeout(() => w.close(), 600); }), hi = JSON.stringify({ t: 'hi', token: box.token, since: 0 });
  const got = await Promise.all([talk(box.room, 'x'), talk(box.room, 'null'), talk(box.room, '{"t":"end"}'), talk(box.room, '{"t":"more","since":0}'), talk(box.room, JSON.stringify({ t: 'hi', token: 'a'.repeat(43) })), talk('0'.repeat(32), hi), talk(box.room, hi, '{"t":"put","n":1,"items":[]}'), talk(box.room, hi, '{"t":"put","n":1,"items":[{"k":"../x","at":1,"v":"x"}]}'), talk(box.room, hi, '{"t":"nope"}')]);
  expect(got.map(x => (JSON.parse(x) as { why?: string }).why)).toEqual(['bad', 'bad', 'bad', 'bad', 'token', 'gone', 'bad', 'bad', 'bad']); await ready(a); a.draw(line('ok')); await until(() => !a.sync.state.left); expect(a.sync.state.phase).toBe('ready');
});
it('今天的次数存在本机，重开软件不会从零算；第二天重新算', async () => {
  const path = join(mkdtempSync(join(tmpdir(), 'om-sync-')), 'a.db'), limits = { minute: 100, day: 100, connects: 3 }, { a } = await pair(device('pc', { path, limits })); a.sync.close(); a.store.close();
  let last = a; for (let i = 0; i < 3; i++) { last = device('pc', { path, limits }); last.sync.start(); if (i < 2) { await ready(last); last.sync.close(); last.store.close(); } }
  await until(() => last.sync.state.why === 'busy'); for (let i = 0; i < 5; i++) last.sync.wake(); expect(last.sync.state.phase).toBe('waiting'); last.sync.close(); last.store.close();
  const real = Date.now; vi.spyOn(Date, 'now').mockImplementation(() => real() + 86_400_000); try { const d = device('pc', { path, limits }); d.sync.start(); await ready(d); expect(d.sync.state.why).toBeUndefined(); } finally { vi.restoreAllMocks(); }
});
it('额度用完时改的都留在本机，第二天自己送上去，不用动手', async () => {
  const { a, b } = await pair(device('pc'), device('phone', { limits: { minute: 1000, day: 12, connects: 50 }, rest: 200 })); for (let i = 0; i < 30 && b.sync.state.why !== 'busy'; i++) { b.draw(line('x', i)); await new Promise(r => setTimeout(r, 50)); } await until(() => b.sync.state.why === 'busy');
  b.draw(line('x', 777), line('late')); b.store.setNotes({ 'hl:BTC': '额度用完时写的' }); b.sync.touch(); a.draw(...a.store.drawings('hl:BTC') as Drawing[], line('fromA')); await new Promise(r => setTimeout(r, 700)); expect(b.sync.state.left).toBeGreaterThan(0); expect(b.lines()).toContain('late'); expect(a.lines()).not.toContain('late');
  const real = Date.now; vi.spyOn(Date, 'now').mockImplementation(() => real() + 86_400_000);
  try { await until(() => a.lines().includes('late') && b.lines().includes('fromA'), 4000); await ready(b); expect(JSON.stringify(a.store.drawings('hl:BTC'))).toContain('777'); expect(a.store.notes()['hl:BTC']).toBe('额度用完时写的'); } finally { vi.restoreAllMocks(); }
});

it('名字和头像两边一样，各改各的都留着，清空也跟着清空', async () => {
  const { a, b } = await pair(); expect([...collect({ store: a.store, kind: 'pc' }).keys()].some(k => k.startsWith('me:'))).toBe(false);
  a.store.setMe({ name: '小明' }); b.store.setMe({ face: { pic: 'cat', ink: 'teal' } }); a.sync.touch(); b.sync.touch(); const both = { name: '小明', face: { pic: 'cat', ink: 'teal' } };
  await until(() => [a, b].every(d => d.store.me().name && d.store.me().face)); for (const d of [a, b]) expect(d.store.me()).toEqual(both); expect(b.told).toContain('me');
  b.store.setMe({ name: '', face: null }); b.sync.touch(); await until(() => a.store.me().name === '' && a.store.me().face === null);
  // 后来的设备自己设过的，不会被清空过的盖掉；别处设过的以别处的为准
  const c = device(); c.store.setMe({ name: '后来的' }); expect(c.sync.join(a.sync.pair!)).toBe(''); await until(() => [a, b].every(d => d.store.me().name === '后来的'));
  const d = device('phone'); d.store.setMe({ name: '再后来' }); expect(d.sync.join(a.sync.pair!)).toBe(''); await until(() => d.store.me().name === '后来的'); await ready(a); expect(a.store.me().name).toBe('后来的');
});

it('旧版收过却不认识的名字和头像，升级以后补回来，别的不受影响', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'om-old-')), path = join(dir, 'b.db'), b = device('phone', { path }), { a } = await pair(device(), b);
  a.store.setMe({ name: '小明' }); a.draw(line('k1')); a.sync.touch(); await until(() => b.store.me().name === '小明' && b.lines().join() === 'k1'); await ready(a); await ready(b); b.sync.close(); b.store.close();
  // 装成旧版：内容丢掉，只记着这一项来过
  const db = new DatabaseSync(path), saved = JSON.parse(db.prepare("SELECT value FROM cache WHERE key = 'sync'").get()!.value as string) as Record<string, unknown>; delete saved.knows;
  db.prepare("UPDATE cache SET value = ? WHERE key = 'sync'").run(JSON.stringify(saved)); db.exec("DELETE FROM cache WHERE key = 'me'; UPDATE sync SET value = NULL WHERE key LIKE 'me:%'"); db.close();
  const again = device('phone', { path }); again.draw(line('k1', 300)); expect(again.store.me().name).toBe(''); again.sync.start(); await until(() => again.store.me().name === '小明'); await ready(again);
  await until(() => JSON.stringify(a.store.drawings('hl:BTC')).includes('300')); expect(JSON.stringify(again.store.drawings('hl:BTC'))).toContain('300'); expect(a.store.me().name).toBe('小明');
});

it('断开同步以后，本机的文件里也找不到配对密钥', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'om-gone-')), path = join(dir, 'a.db'), { a } = await pair(device('pc', { path })), code = a.sync.pair!, secret = readPair(code)!.secret, left = () => readdirSync(dir).filter(f => readFileSync(join(dir, f)).includes(secret));
  a.store.flush(); expect(left()).not.toEqual([]); a.sync.leave(); expect(left()).toEqual([]);
});

it('两边断网时都改过同一张自选表，一个一个品种合起来', async () => {
  const { mergeList } = await import('../src/sync/parts.ts'), l = (name: string, ...items: string[]) => JSON.stringify({ name, items }), base = l('自选', '#股票', 'a', 'b', '#币', 'c');
  expect(JSON.parse(mergeList(base, l('自选', '#股票', 'a', 'x', 'b', '#币', 'c'), l('自选', '#股票', 'a', 'b', '#币', 'c', 'y'), true))).toEqual({ name: '自选', items: ['#股票', 'a', 'x', 'b', '#币', 'c', 'y'] });
  expect(JSON.parse(mergeList(base, l('长线', '#股票', 'b', '#币', 'c'), l('自选', '#股票', 'a', 'b', 'z', '#币', 'c'), false))).toEqual({ name: '长线', items: ['#股票', 'b', 'z', '#币', 'c'] });
  expect(JSON.parse(mergeList(base, base, l('短线', 'c'), true))).toEqual({ name: '短线', items: ['c'] }); expect(JSON.parse(mergeList(base, l('甲', 'c'), l('乙', 'a'), true)).name).toBe('甲');
});

it('电脑钟快一小时，断网时改的，连上照样送得出去；钟慢的补上差的那段', async () => {
  const real = Date.now, a = device('pc'), b = device('phone', { clock: () => real() + 3_600_000 }), c = device('pc', { clock: () => real() - 3_600_000 }); /* 打招呼慢一点，扫改动的时候还不知道钟准不准 */ class Slow extends WebSocket { override send(d: string) { if (String(d).includes('"hi"')) setTimeout(() => super.send(d), 200); else super.send(d); } } const { r } = await pair(a, b); expect(c.sync.join(a.sync.pair!)).toBe(''); await ready(c); expect(r).toBeTruthy();
  for (const [d, off] of [[b, 3_600_000], [c, -3_600_000]] as const) { const saved = d.store.syncSaved<object>()!; d.sync.close(); d.store.setDrawings('hl:BTC', [...d.store.drawings('hl:BTC'), line(`z${off}`)]); const again = new Sync({ store: d.store, kind: 'pc', has: () => true }, { soon: 5, clock: () => real() + off, Socket: Slow as unknown as typeof WebSocket }); stops.push(() => again.close()); expect(saved).toBeTruthy(); again.start(); again.touch(); await until(() => d.store.syncRows().some(x => x.dirty)); const wrote = d.store.syncRows().find(x => x.dirty)!.at; await until(() => again.state.phase === 'ready' && !again.state.left, 4000); const sent = d.store.syncRows().find(x => x.key.includes('z'))!.at; expect(Math.abs(sent - real())).toBeLessThan(5000); expect(Math.abs(wrote - real())).toBeGreaterThan(3_000_000); await until(() => a.lines().includes(`z${off}`)); }
}, 15_000);
it('加的品种送到了、回音丢了，断网时又删掉：连上以后不会自己回来', async () => {
  const { a, b } = await pair(), list = (...items: string[]) => a.store.setWatchlist({ id: 'main', name: '自选', items }); list('hl:BTC'); a.sync.touch(); await until(() => b.store.watchlists()[0]!.items.join() === 'hl:BTC'); await ready(a); let cut = false; const real = WebSocket.prototype.send;
  // 送出去以后马上断开，收不到回音
  const spy = vi.spyOn(WebSocket.prototype, 'send').mockImplementation(function (this: WebSocket, d) { real.call(this, d as string); if (!cut && String(d).includes('"put"')) { cut = true; this.onmessage = null; setTimeout(() => this.close(), 60); } });
  list('hl:BTC', 'hl:ETH'); a.sync.touch(); await until(() => cut && b.store.watchlists().some(w => w.items.includes('hl:ETH'))); list('hl:BTC'); a.sync.touch(); spy.mockRestore(); await new Promise(x => setTimeout(x, 100)); await until(() => a.sync.state.phase === 'ready' && !a.sync.state.left, 5000); await until(() => !b.store.watchlists().some(w => w.items.includes('hl:ETH')), 4000); expect(a.store.watchlists().some(w => w.items.includes('hl:ETH'))).toBe(false);
}, 15_000);
