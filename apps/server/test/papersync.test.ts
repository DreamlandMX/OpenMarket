import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { newPaper, type PaperAct, type PaperFill } from '@om/shared';
import type { Runner } from '../src/alerts/script.ts';
import { Store } from '../src/db/store.ts';
import { Market } from '../src/market/market.ts';
import { PaperStore } from '../src/paper/book.ts';
import { PaperDesk } from '../src/paper/desk.ts';
import { PaperRelay } from '../src/paper/relay.ts';
import { PaperRemote } from '../src/paper/remote.ts';
import { Sync, type Tools } from '../src/sync/sync.ts';
import { Fake } from './fake.ts';
// @ts-expect-error 中转是单独的 js 文件
import { startRelay } from '../../../relay/local.mjs';

const stops: (() => unknown)[] = []; afterEach(async () => { for (const s of stops.splice(0).reverse()) await s(); vi.restoreAllMocks(); });
const until = async (ok: () => unknown, ms = 4000) => { const end = Date.now() + ms; while (!ok()) { if (Date.now() > end) throw new Error(`没有等到：${ok}`); await new Promise(r => setTimeout(r, 15)); } }, pause = (ms: number) => new Promise(r => setTimeout(r, ms));
const relay = async (port = 0) => { const r = await startRelay({ port, code: 'open-sesame' }) as { port: number; stop: () => Promise<void> }; stops.push(() => r.stop()); return r; };
const idle: Runner = { async run() { return { signals: [], lines: {} }; }, drop() {}, stop() {} };
const markets = async () => { const fake = new Fake(); fake.now = Date.now(); fake.start0 = Date.now() - 864e5; const m = new Market(new Store(':memory:'), [fake]); m.start(); await m.instruments(); stops.push(() => m.stop()); return m; };
async function pc(o: { file?: string; store?: Store; limits?: Tools['limits'] } = {}) {
  const market = await markets(), store = o.store ?? new Store(':memory:'), book = new PaperStore(o.file ?? ':memory:', 'machine-aaaaaaaaaaaaaaaa'); let sync: Sync;
  const desk = new PaperDesk({ store: book, market, runner: idle, scripts: () => [] }), paper = new PaperRelay({ desk, store: book, machine: 'machine-aaaaaaaaaaaaaaaa', now: Date.now, changed: () => sync?.touch() }); sync = new Sync({ store, kind: 'pc', has: () => true, paper }, { soon: 10, ...(o.limits && { limits: o.limits }) });
  await desk.start(); if (!desk.frozen) desk.ensure(); let shut = false; const close = () => { if (shut) return; shut = true; sync.close(); desk.stop(); }; stops.push(close); return { desk, sync, store, book, paper, close };
}
async function phone(keep: { text?: string | undefined } = {}, store = new Store(':memory:')) {
  const market = await markets(); let sync: Sync; const paper = new PaperRemote({ market, keep: { get: () => keep.text, set: t => { keep.text = t; } }, now: Date.now, changed: () => sync?.touch(), paired: () => sync.state.on }); sync = new Sync({ store, kind: 'phone', has: () => true, paper }, { soon: 10 }); stops.push(() => sync.close()); return { paper, sync, keep, store };
}
const join2 = async (a: Awaited<ReturnType<typeof pc>>, b: Awaited<ReturnType<typeof phone>>, port: number) => { expect(a.sync.create(`127.0.0.1:${port}`, 'open-sesame')).toBe(''); await until(() => a.sync.state.phase === 'ready' && !a.sync.state.left); expect(b.sync.join(a.sync.pair!)).toBe(''); await until(() => b.paper.book().accounts.length === 1); };
let n = 0; const ask = (b: Awaited<ReturnType<typeof phone>>, act: Partial<PaperAct> & { do: PaperAct['do'] }, id = `phone-request-${++n}`) => b.paper.request({ id, at: 1, act: { account: b.paper.book().accounts[0]?.id ?? 'none-none', symbol: 'hl:BTC', side: 1, type: 'market', qty: 1, ...act } as PaperAct }), answer = (b: Awaited<ReturnType<typeof phone>>, id: string) => b.paper.book().replies.find(r => r.id === id);

it('手机下单，电脑成交，手机看到持仓、成交和回执；平仓也一样', async () => {
  const r = await relay(), a = await pc(), b = await phone(); await join2(a, b, r.port); expect(b.paper.book().remote).toHaveProperty('seen');
  expect(await ask(b, { do: 'order' }, 'first-order')).toEqual({ id: 'first-order', waiting: true }); await until(() => answer(b, 'first-order')?.ok && b.paper.book().accounts[0]!.positions.length === 1); await until(() => b.paper.fills(b.paper.book().accounts[0]!.id, 9).length === 1); expect(b.paper.book().asked).toEqual([]);
  await ask(b, { do: 'close', pos: a.desk.accounts[0]!.positions[0]!.id }, 'then-close'); await until(() => answer(b, 'then-close')?.ok && !b.paper.book().accounts[0]!.positions.length); expect(a.desk.accounts[0]!.count).toBe(2);
});
it('断网时点了五次重试，连上以后只买一份', async () => {
  const r = await relay(), a = await pc(), b = await phone(); await join2(a, b, r.port); b.sync.close(); for (let i = 0; i < 5; i++) expect(await ask(b, { do: 'order', type: 'limit', price: 1 }, 'same-order')).toHaveProperty('waiting'); expect(b.paper.book().asked).toMatchObject([{ id: 'same-order', sent: false }]);
  b.sync.start(); await until(() => answer(b, 'same-order')?.ok, 8000); expect(a.desk.accounts[0]!.orders).toHaveLength(1); expect(await ask(b, { do: 'order', type: 'limit', price: 1 }, 'same-order')).toMatchObject({ ok: true });
}, 15_000);
it('20 条都在等时不再收新的，也不覆盖；平仓、撤单还有位置', async () => {
  const r = await relay(), a = await pc(), b = await phone(); await join2(a, b, r.port); a.sync.close(); for (let i = 0; i < 20; i++) expect(await ask(b, { do: 'order', type: 'limit', price: 1, qty: 1 }, `queue-${i}-order`)).toHaveProperty('waiting');
  expect(await ask(b, { do: 'order', type: 'limit', price: 1 })).toMatchObject({ ok: false, text: expect.stringContaining('20 条') }); expect(await ask(b, { do: 'cancel', order: 'queue-0-order' }, 'urgent-cancel')).toHaveProperty('waiting'); a.sync.start(); await until(() => answer(b, 'queue-19-order') && answer(b, 'urgent-cancel'), 8000); expect(a.desk.accounts[0]!.orders.length + (answer(b, 'urgent-cancel')!.ok ? 1 : 0)).toBe(20); expect(await ask(b, { do: 'order', type: 'limit', price: 1 }, 'queue-again')).toHaveProperty('waiting'); await until(() => answer(b, 'queue-again')?.ok);
}, 20_000);
it('断开再配对、手机从头重取，做过的指令不会再做一遍；手机断开后账户不再显示，电脑上还在', async () => {
  const r = await relay(), a = await pc(), b = await phone(); await join2(a, b, r.port); await ask(b, { do: 'order' }, 'only-once'); await until(() => answer(b, 'only-once')?.ok); const code = a.sync.pair!; b.sync.leave(); expect(b.paper.book()).toMatchObject({ accounts: [], remote: { paired: false } }); expect(a.desk.accounts[0]!.positions).toHaveLength(1);
  expect(b.sync.join(code)).toBe(''); await until(() => b.paper.book().accounts[0]?.positions.length === 1); a.sync.close(); a.sync.start(); await pause(150); expect(a.desk.accounts[0]).toMatchObject({ count: 1 }); expect(a.desk.accounts[0]!.positions[0]!.qty).toBe(1);
}, 15_000);
it('手机离线时下的单，电脑重置以后才送到，进不了新账户', async () => { const r = await relay(), a = await pc(), b = await phone(); await join2(a, b, r.port); a.sync.close(); await ask(b, { do: 'order', type: 'limit', price: 1 }, 'before-reset'); await a.desk.request({ id: 'reset-it', at: 1, act: { do: 'reset', account: a.desk.accounts[0]!.id, start: 500, fee: 0, slip: 0 } }); a.sync.start(); await until(() => answer(b, 'before-reset')); expect(answer(b, 'before-reset')!.ok).toBe(false); await until(() => b.paper.book().accounts[0]?.balance === 500 && b.paper.book().accounts.length === 1); expect(a.desk.accounts[0]!.orders).toEqual([]); }, 15_000);
it('账本被换成旧的，连上以后发现中转上的更新，就停下来', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {}); const dir = mkdtempSync(join(tmpdir(), 'om-ps-')); stops.push(() => rmSync(dir, { recursive: true, force: true })); const r = await relay(), store = new Store(':memory:'), a = await pc({ store }), b = await phone(); await join2(a, b, r.port); await ask(b, { do: 'order' }, 'will-be-lost'); await until(() => b.paper.book().accounts[0]!.positions.length); const id = a.desk.accounts[0]!.id, seq = a.desk.accounts[0]!.seq; a.close();
  const old = new PaperStore(join(dir, 'paper.db'), 'machine-aaaaaaaaaaaaaaaa'); old.write({ accounts: [{ ...newPaper(id, '手动账户', 1), seq: seq - 1 }] }); old.close(); const c = await pc({ file: join(dir, 'paper.db'), store }); store.saveSync({ ...store.syncSaved<object>(), cursor: 0 }); c.sync.start(); await until(() => c.desk.frozen); expect(c.desk.frozen).toContain('比这台电脑上的新'); await pause(200); expect(b.paper.book().accounts[0]!.positions).toHaveLength(1);
}, 15_000);
it('模拟交易当天的次数用完，自选照样同步，平仓的指令还送得出去', async () => {
  const r = await relay(), a = await pc({ limits: { minute: 400, day: 3000, connects: 99, paper: 0, urgent: 50 } }), b = await phone(); expect(a.sync.create(`127.0.0.1:${r.port}`, 'open-sesame')).toBe(''); await until(() => a.sync.state.phase === 'ready'); expect(b.sync.join(a.sync.pair!)).toBe(''); await until(() => b.sync.state.phase === 'ready'); a.store.setFlags({ 'hl:BTC': 'red' }); a.sync.touch(); await until(() => b.store.flags()['hl:BTC'] === 'red'); expect(b.paper.book().accounts).toEqual([]); expect(a.sync.state.left).toBe(0);
});
it('成交很多时只放最近的 11 块，位置轮着用；没收齐的不给看', async () => {
  const a = await pc(), id = a.desk.accounts[0]!.id, one = (i: number): PaperFill => ({ n: i, symbol: 'hl:BTC', side: 1, qty: 1, price: 1, fee: 0, at: i, why: 'hand', how: 'live', open: true, pos: 'p', group: 'p' }); a.desk.accounts[0]!.count = 3000; a.book.write({ fills: Array.from({ length: 3000 }, (_, i) => ({ account: id, fill: one(i + 1) })) });
  const rows = [...a.paper.mine()].filter(([k]) => k.startsWith('pfil:')); expect(rows).toHaveLength(11); const b = await phone(); for (const [k, v] of a.paper.mine()) b.paper.take(k, v); expect(b.paper.fills(id, 500)).toHaveLength(500); expect(b.paper.fills(id, 9999).at(-1)!.n).toBe(801); b.paper.take(rows[3]![0], null); const got = b.paper.fills(id, 9999); expect(got.map(f => f.n)).toEqual(got.map((_, i) => 3000 - i)); expect(got.length).toBeLessThan(2200); expect([...a.paper.mine().keys()].every(k => a.paper.owns(k))).toBe(true);
});
it('没配对、没收到账户时说得清楚；重装以后是新编号', async () => { const b = await phone(); expect(b.paper.book().remote).toEqual({ paired: false }); expect(await ask(b, { do: 'order' })).toMatchObject({ ok: false, text: expect.stringContaining('配对') }); const c = await phone(), d = await phone(b.keep); expect(JSON.parse(c.keep.text!).device).not.toBe(JSON.parse(b.keep.text!).device); expect([...d.paper.mine()]).toEqual([...b.paper.mine()]); });
it('数据文件也一起换成旧的，靠中转上的那份发现', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {}); const dir = mkdtempSync(join(tmpdir(), 'om-ps-')); stops.push(() => rmSync(dir, { recursive: true, force: true })); const r = await relay(), a = await pc(), b = await phone(); await join2(a, b, r.port); const id = a.desk.accounts[0]!.id, { seq } = a.desk.accounts[0]!, saved = a.store.syncSaved<object>(); await ask(b, { do: 'order' }, 'will-be-lost'); await until(() => b.paper.book().accounts[0]!.positions.length); a.close();
  const old = new PaperStore(join(dir, 'paper.db'), 'machine-aaaaaaaaaaaaaaaa'); old.write({ accounts: [{ ...newPaper(id, '手动账户', 1), seq }] }); old.close(); const store = new Store(':memory:'); store.saveSync(saved!); const c = await pc({ file: join(dir, 'paper.db'), store }); c.sync.start(); await until(() => c.desk.frozen); await pause(200); expect(b.paper.book().accounts[0]!.positions).toHaveLength(1);
}, 15_000);
it('手机看得到委托、日志和每笔交易，能选账户、设限额；重置以前的交易也在', async () => {
  const r = await relay(), a = await pc(), b = await phone(); await join2(a, b, r.port); expect(b.paper.book().remote).toMatchObject({ does: 2 }); const first = a.desk.accounts[0]!.id, send = async (act: object, id: string) => { await ask(b, act as never, id); await until(() => answer(b, id)); return answer(b, id)!; };
  expect(await send({ do: 'open', name: '练习二', start: 900, fee: 0, slip: 0 }, 'open-second')).toMatchObject({ ok: true }); await until(() => b.paper.book().accounts.length === 2); const two = b.paper.book().accounts.find(x => x.name === '练习二')!.id; expect(await send({ do: 'order', account: two, v: 2 }, 'order-second')).toMatchObject({ ok: true }); expect(await send({ do: 'order', account: two }, 'order-oldway')).toMatchObject({ ok: false }); expect(a.desk.accounts.find(x => x.id === first)!.count).toBe(0);
  await send({ do: 'order', account: two, side: -1, v: 2 }, 'close-second'); await until(() => b.paper.trades().trades.length === 1 && b.paper.past(two, 9).length >= 2); expect(b.paper.trades()).toEqual(a.desk.trades()); expect(b.paper.past(two, 99)).toEqual(a.desk.past(two, 99).slice(-b.paper.past(two, 99).length)); await send({ do: 'reset', account: two, start: 500, fee: 0, slip: 0 }, 'reset-second'); await until(() => !b.paper.book().accounts.some(x => x.id === two)); expect(b.paper.trades().trades).toHaveLength(1); expect(b.paper.trades().names[two]).toBe('练习二');
  const next = b.paper.book().accounts.find(x => x.root === two)!.id; expect(await send({ do: 'limits', account: next, limits: { deals: 1 } }, 'limits-second')).toMatchObject({ ok: true }); await until(() => b.paper.book().accounts.find(x => x.id === next)?.limits?.deals === 1);
}, 20_000);
it('旧电脑不会的指令不送过去，不占位置；更新的手机发来不认识的，电脑也回一声', async () => {
  const r = await relay(), a = await pc(), b = await phone(); await join2(a, b, r.port); const key = [...a.paper.mine().keys()].find(k => k.startsWith('pacc:'))!, { does: _, ...old } = JSON.parse(a.paper.mine().get(key)!) as Record<string, unknown>; b.paper.take(key, JSON.stringify(old)); for (const act of [{ do: 'limits', limits: {} }, { do: 'rename', name: '新名字' }, { do: 'order', type: 'stop', price: 1 }]) expect(await ask(b, act as never)).toMatchObject({ ok: false, text: expect.stringContaining('先更新') }); expect(b.paper.book().asked ?? []).toEqual([]);
  a.paper.take('preq:phone-device-1|0', JSON.stringify({ to: 'machine-aaaaaaaaaaaaaaaa', req: { id: 'future-request-1', at: 1, act: { do: 'fly' } } })); expect(JSON.parse(a.paper.mine().get('prep:phone-device-1|0')!)).toMatchObject({ id: 'future-request-1', reply: { ok: false, text: expect.stringContaining('先更新') } });
});
it('记录很多时，手机拿到最近的 500 条，中间缺一块就停在那里', async () => {
  const a = await pc(), x = a.desk.accounts[0]!, b = await phone(); x.notes = 1234; a.book.write({ logs: Array.from({ length: 1234 }, (_, i) => ({ account: x.id, log: { n: i + 1, at: i, do: 'pause' as const } })) }); for (const [k, v] of a.paper.mine()) b.paper.take(k, v); const got = b.paper.logs(x.id, 9999); expect(got.length).toBeGreaterThanOrEqual(500); expect(got.map(l => l.n)).toEqual(got.map((_, i) => 1234 - i)); expect(b.paper.logs(x.id, 50, 1200)[0]!.n).toBe(1199);
  const keys = [...a.paper.mine().keys()].filter(k => k.startsWith('plog:')); expect(keys).toHaveLength(11); b.paper.take(keys[5]!, null); const less = b.paper.logs(x.id, 9999); expect(less.length).toBeLessThan(300); expect(less.map(l => l.n)).toEqual(less.map((_, i) => 1234 - i));
});
