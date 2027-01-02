import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { dayKey, journalText, type JournalEntry } from '@om/shared';
import { buildApp } from '../src/app.ts';
import { Backups, isFile } from '../src/backup.ts';
import { Store } from '../src/db/store.ts';
import { Market } from '../src/market/market.ts';
import { Sync, type Tools } from '../src/sync/sync.ts';
import { Fake } from './fake.ts';
// @ts-expect-error 中转是单独的 js 文件
import { startRelay } from '../../../relay/local.mjs';

const stops: (() => unknown)[] = []; afterEach(async () => { for (const s of stops.splice(0).reverse()) await s(); });
const until = async (ok: () => unknown, ms = 6000) => { const end = Date.now() + ms; while (!ok()) { if (Date.now() > end) throw new Error(`没有等到：${ok}`); await new Promise(r => setTimeout(r, 10)); } }, pause = (ms: number) => new Promise(r => setTimeout(r, ms));
const relay = async () => { const r = await startRelay({ port: 0, code: 'open-sesame' }) as { port: number; stop: () => Promise<void> }; stops.push(() => r.stop()); return r; };
const device = (kind: 'pc' | 'phone', tools: Tools = {}, store = new Store(':memory:')) => { const sync = new Sync({ store, kind, has: () => true }, { soon: 10, calm: { idle: 0, most: 0 }, ...tools }); stops.push(() => sync.close()); return { store, sync }; };
type D = ReturnType<typeof device>; const K = dayKey('2027-01-01'), E = (text: string, more: Partial<JournalEntry> = {}): JournalEntry => ({ edited: Date.now(), text, ...more });
const read = (d: D, key = K) => JSON.parse(d.store.journal().get(key) ?? 'null') as JournalEntry | null, write = (d: D, text: string, key = K, more = {}) => { d.store.setJournal(key, journalText(E(text, more))); d.sync.touch(); };
const pair = async (a: D, port: number, ...rest: D[]) => { expect(a.sync.create(`127.0.0.1:${port}`, 'open-sesame')).toBe(''); await until(() => a.sync.state.phase === 'ready' && !a.sync.state.left); for (const b of rest) { expect(b.sync.join(a.sync.pair!)).toBe(''); await until(() => b.sync.state.phase === 'ready' && !b.sync.state.left); } };
const count = (s: string, x: string) => s.split('\n').filter(l => l === x).length;

it('一边写，另一边看得到；配对以前各自写的合在一起', async () => {
  const r = await relay(), a = device('pc'), b = device('phone'); a.store.setJournal(K, journalText(E('电脑写的'))); b.store.setJournal(K, journalText(E('手机写的', { mood: 'calm' }))); await pair(a, r.port, b); await until(() => read(a)?.text?.includes('手机写的') && read(b)?.text?.includes('电脑写的')); expect(read(a)!.text).toBe(read(b)!.text); expect(read(a)!.mood).toBe('calm');
  write(b, '改成这样'); await until(() => read(a)?.text === '改成这样');
});
it('断网时两边都改了同一篇，连上以后字都在，来回几次也不变长', async () => {
  const r = await relay(), a = device('pc'), b = device('phone'); write(a, '计划\n复盘'); await pair(a, r.port, b); await until(() => read(b)?.text === '计划\n复盘'); b.sync.close(); await pause(30); write(a, '计划\n买 BTC\n复盘'); await until(() => !a.sync.state.left); b.store.setJournal(K, journalText(E('计划\n复盘\n做错了'))); b.sync.start();
  await until(() => read(a)?.text === read(b)?.text && read(a)!.text!.includes('做错了')); const t = read(a)!.text!; for (const l of ['计划', '买 BTC', '复盘', '做错了']) expect(count(t, l)).toBe(1); for (let i = 0; i < 3; i++) { a.sync.touch(); b.sync.touch(); await pause(40); } expect(read(a)!.text).toBe(t); expect(read(b)!.text).toBe(t);
}, 15_000);
it('一台早改晚送、一台晚改早送，路上错开了：合好的那份最后两边都有', async () => {
  // 送出去都要走 300 毫秒，两份一定在路上错开
  class Slow extends WebSocket { override send(data: string) { setTimeout(() => { if (this.readyState === 1) super.send(data); }, 300); } } const slow = { Socket: Slow as unknown as typeof WebSocket }, go = async (first: JournalEntry, second: JournalEntry, want: string) => {
    const r = await relay(), a = device('pc', { ...slow, soon: 200 }), b = device('phone', { ...slow, soon: 10 }), put = (d: D, e: JournalEntry) => { d.store.setJournal(K, journalText(e)); d.sync.touch(); }; write(a, '原来'); await pair(a, r.port, b); await until(() => read(b)?.text === '原来'); await pause(400); put(a, first); await pause(5); put(b, second); await pause(2500); expect([read(a)?.text, read(b)?.text]).toEqual([want, want]); expect(a.sync.state.left).toBeFalsy(); const c = device('phone'); expect(c.sync.join(a.sync.pair!)).toBe(''); await until(() => read(c)?.text === want);
  }; const now = Date.now(); await Promise.all([go({ edited: now, gone: now }, { edited: now + 5, text: '原来\n补一句' }, '原来\n补一句'), go(E('原来今天'), E('原来今天涨了才卖'), '原来今天涨了才卖')]);
}, 20_000);
it('两台同一时间送出去，谁的都不丢', async () => {
  const r = await relay(), a = device('pc'), b = device('phone'); write(a, '开头'); await pair(a, r.port, b); await until(() => read(b)?.text === '开头');
  for (let i = 0; i < 6; i++) { const was = read(a)!.text!; write(a, `${was}\n甲 ${i}`); write(b, `${was}\n乙 ${i}`); await until(() => { const x = read(a)!.text!, y = read(b)!.text!; return x === y && count(x, `甲 ${i}`) === 1 && count(x, `乙 ${i}`) === 1; }); await pause(40); } expect(read(a)!.text!.split('\n')).toHaveLength(13);
}, 30_000);
it('两台同时改、其中一台又马上接着写，来回交错，一行都不丢也不重复', async () => {
  // 每一台送出去的快慢都不一样，写的时候常常还没看到别处刚写的
  const run = async (seed: number) => {
    let n = seed; const rnd = () => (n = n * 1103515245 + 12345 & 0x7fffffff) / 0x7fffffff; class Late extends WebSocket { #q = Promise.resolve(); override send(data: string) { const ms = rnd() * 60; this.#q = this.#q.then(() => pause(ms)).then(() => { if (this.readyState === 1) super.send(data); }); } }
    const r = await relay(), all = [device('pc', { Socket: Late as unknown as typeof WebSocket }), device('phone', { Socket: Late as unknown as typeof WebSocket }), device('pc', { Socket: Late as unknown as typeof WebSocket })]; write(all[0]!, '开头'); await pair(all[0]!, r.port, ...all.slice(1)); await until(() => all.every(d => read(d)?.text === '开头')); const want = ['开头'];
    for (let i = 0; i < 25; i++) { const d = all[Math.floor(rnd() * 3)]!, l = `第 ${i} 行`; want.push(l); write(d, `${read(d)!.text}\n${l}`); await pause(rnd() * 50); }
    await until(() => all.every(d => !d.sync.state.left && read(d)!.text === read(all[0]!)!.text && want.every(l => read(d)!.text!.includes(l))), 9000).catch(() => { /* 下面会说清楚少了哪一行 */ }); for (const d of all) expect(read(d)!.text!.split('\n').sort()).toEqual([...want].sort());
  }; await Promise.all([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(run));
}, 30_000);
it('和旧版一起同步：旧版不带来历也能合，来历不会混进日记里', async () => {
  const r = await relay(), a = device('pc'), b = device('phone'); write(a, '原来'); await pair(a, r.port, b); await until(() => read(b)?.text === '原来'); write(b, '原来\n手机'); await until(() => read(a)?.text === '原来\n手机'); expect(Object.keys(read(a)!).sort()).toEqual(['edited', 'text']); for (let i = 0; i < 70; i++) write(a, `原来\n${i}`); await until(() => read(b)?.text === '原来\n69');
});
it('旧版把“没有了”送过来，日记不删，还会补送回去；用户自己删的才真的删', async () => {
  const r = await relay(), a = device('pc'), b = device('phone'); write(a, '第一篇'); write(a, '第二篇', 'jtr:g1'); await pair(a, r.port, b); await until(() => b.store.journal().size === 2);
  // 装回旧版的电脑看不到日记那张表，会把每一条都当成删掉了送出去
  const old = device('pc'); expect(old.sync.join(a.sync.pair!)).toBe(''); await until(() => old.store.journal().size === 2); old.sync.close(); await pause(30); const rows = old.store.syncRows().filter(x => x.key.startsWith('j')); const blank = new Store(':memory:'); blank.saveSync(old.store.syncSaved<object>()!); blank.putSyncRows(rows.map(x => ({ ...x, value: null, at: Date.now(), dirty: true, wait: null }))); const c = device('pc', {}, blank); c.sync.start(); await until(() => c.sync.state.phase === 'ready'); await pause(150);
  expect(read(a)!.text).toBe('第一篇'); expect(read(b, 'jtr:g1')!.text).toBe('第二篇'); const late = device('phone'); expect(late.sync.join(a.sync.pair!)).toBe(''); await until(() => late.store.journal().size === 2);
  a.store.setJournal(K, journalText({ edited: Date.now(), gone: Date.now() })); a.sync.touch(); await until(() => read(b)?.gone && read(late)?.gone); expect(read(b, 'jtr:g1')!.text).toBe('第二篇');
}, 20_000);
it('一台删了、另一台断网时改了，留改过的', async () => {
  const r = await relay(), a = device('pc'), b = device('phone'); write(a, '原来'); await pair(a, r.port, b); await until(() => read(b)?.text === '原来'); b.sync.close(); await pause(30); a.store.setJournal(K, journalText({ edited: Date.now(), gone: Date.now() })); a.sync.touch(); await until(() => !a.sync.state.left); b.store.setJournal(K, journalText(E('原来\n补一句'))); b.sync.start(); await until(() => read(a)?.text === '原来\n补一句' && read(b)?.text === '原来\n补一句');
}, 15_000);
it('一直在写时不会一个字送一次，离开那一页马上送', async () => {
  const r = await relay(), a = device('pc', { calm: { idle: 400, most: 900 } }), b = device('phone'); await pair(a, r.port, b); let seen = 0, last = ''; const t = setInterval(() => { const x = read(b)?.text ?? ''; if (x !== last) { last = x; seen++; } }, 5); stops.push(() => clearInterval(t));
  for (let i = 0; i < 60; i++) { write(a, `写到 ${i}`); await pause(20); } expect(seen).toBeGreaterThan(0); expect(seen).toBeLessThanOrEqual(4); const at = Date.now(); write(a, '写完了'); a.sync.hurry(); await until(() => read(b)?.text === '写完了'); expect(Date.now() - at).toBeLessThan(350);
}, 15_000);
it('恢复昨天的备份，今天的日记还在；删掉的能找回来；旧备份里没有日记时不动', () => {
  const dir = mkdtempSync(join(tmpdir(), 'om-journal-')); stops.push(() => rmSync(dir, { recursive: true, force: true })); const s = new Store(':memory:'), b = new Backups(s, dir), put = (k: string, v: JournalEntry) => s.setJournal(k, journalText(v)), get = (k: string) => JSON.parse(s.journal().get(k)!) as JournalEntry;
  put('jday:2026-12-30', { edited: 1, text: '要误删的' }); put('jday:2026-12-31', { edited: 1, text: '旧的' }); const f = b.file(); expect(isFile(f)).toBe(true); put('jday:2026-12-30', { edited: 2, gone: 2 }); put('jday:2026-12-31', { edited: 5, text: '新的' }); put(K, { edited: 5, text: '今天' });
  b.take(JSON.parse(JSON.stringify(f))); expect(get('jday:2026-12-30')).toMatchObject({ text: '要误删的' }); expect(get('jday:2026-12-30').gone).toBeUndefined(); expect(get('jday:2026-12-31').text).toBe('新的'); expect(get(K).text).toBe('今天'); const { journal: _, ...data } = f.data, old = { ...f, data }; expect(isFile(old)).toBe(true); b.take(old); expect(s.journal().size).toBe(3);
});
it('接口：打开以后别处改过，保存时合起来；没变就不写；太长、不对的不收', async () => {
  const s = new Store(':memory:'), m = new Market(new Store(':memory:'), [new Fake()]), app = await buildApp(m, s); stops.push(() => app.close()); const put = async (body: object) => (await app.inject({ method: 'PUT', url: '/api/journal', payload: body })), one = (await put({ key: K, base: null, entry: E('一') })).json() as JournalEntry; expect(one.text).toBe('一'); await put({ key: K, base: one, entry: E('一\n二') });
  const two = (await put({ key: K, base: one, entry: E('一\n三', { score: 4 }) })).json() as JournalEntry; expect(two.text!.split('\n').sort()).toEqual(['一', '三', '二']); await pause(5); expect((await put({ key: K, base: two, entry: two })).json()).toEqual(two);
  for (const bad of [{ key: 'jday:x', entry: E('') }, { key: K, entry: E('x'.repeat(60_001)) }, { key: 'jset:zones', entry: E('') }, { key: K, entry: null }]) expect((await put(bad)).statusCode).toBe(400); expect((await app.inject('/api/journal')).json()).toMatchObject({ entries: { [K]: { score: 4 } }, zones: [{ from: 0 }] });
  expect((await app.inject({ method: 'PUT', url: '/api/journal/zone', payload: { zone: 'Asia/Shanghai' } })).json().at(-1).zone).toBe('Asia/Shanghai'); expect((await app.inject({ method: 'PUT', url: '/api/journal/zone', payload: { zone: 'Mars/Base' } })).statusCode).toBe(400);
});
