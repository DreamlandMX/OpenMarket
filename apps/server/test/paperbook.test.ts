import { mkdtempSync, existsSync, readFileSync, writeFileSync, copyFileSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { newPaper, type PaperFill } from '@om/shared';
import { machineId, PaperStore } from '../src/paper/book.ts';

const dirs: string[] = [], open: PaperStore[] = []; afterEach(() => { for (const s of open.splice(0)) try { s.close(); } catch { /* 关过了 */ } for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const place = () => { const d = mkdtempSync(join(tmpdir(), 'om-paper-')); dirs.push(d); return join(d, 'paper.db'); };
const load = (file: string, machine = 'machine-aaaaaaaaaaaaaaaa') => { const s = new PaperStore(file, machine); open.push(s); return s; }, shut = (s: PaperStore) => { s.close(); open.splice(open.indexOf(s), 1); };
const fill = (n: number): PaperFill => ({ n, symbol: 'hl:BTC', side: 1, qty: 1, price: 100, fee: 0, at: 1000 + n, why: 'hand', how: 'live', open: true, pos: 'p', group: 'p' });
const A = 'account-1', account = (seq: number) => ({ ...newPaper(A, '手动', 1), seq, count: seq });

describe('模拟交易的账本', () => {
  it('账户、成交和回执一起写，有一样写不进去就都不写', () => {
    const s = load(place()); s.write({ accounts: [account(1)], fills: [{ account: A, fill: fill(1) }], reply: { id: 'r-1', ok: true, text: '', at: 1 } });
    expect(() => s.write({ accounts: [account(2)], fills: [{ account: A, fill: fill(2) }], reply: { id: 'r-1', ok: true, text: '再来', at: 2 } })).toThrow(); expect(s.accounts()[0]!.seq).toBe(1); expect(s.fills(A, 9)).toHaveLength(1); expect(s.reply('r-1')!.text).toBe('');
  });
  it('正常重开还能接着记；刚写完账本就断电，旁边的记录晚一步也没关系', () => {
    const f = place(), note = join(f, '../paper.mark.json'); let s = load(f); s.write({ accounts: [account(1)] }); const old = readFileSync(note); s.write({ accounts: [account(2)] }); shut(s); writeFileSync(note, old); s = load(f); expect(s.frozen).toBe(''); s.write({ accounts: [account(3)] });
  });
  it('账本被换成旧的，就只能看；确认以后换成新账户接着用', () => {
    const f = place(); let s = load(f); s.write({ accounts: [account(1)], fills: [{ account: A, fill: fill(1) }] }); shut(s); copyFileSync(f, `${f}.old`); s = load(f); s.write({ accounts: [account(5)] }); shut(s); copyFileSync(`${f}.old`, f);
    s = load(f); expect(s.frozen).toContain('缺了 4 笔'); expect(() => s.write({ accounts: [account(9)] })).toThrow(); shut(s); s = load(f); expect(s.frozen).not.toBe('');
    s.thaw(a => ({ ...a, id: 'account-2' })); expect(s.accounts().map(a => a.id)).toEqual(['account-2']); expect(s.fills('account-2', 9)).toHaveLength(1); shut(s); expect(load(f).frozen).toBe('');
  });
  it('整个文件夹复制到另一台电脑，那边只能看', () => { const f = place(), s = load(f); s.write({ accounts: [account(1)] }); shut(s); expect(load(f, 'machine-bbbbbbbbbbbbbbbb').frozen).toContain('另一台电脑'); });
  it('账本坏了就用最近的备份，并写明可能缺了；坏的留着', () => {
    const f = place(); let s = load(f); s.write({ accounts: [account(1)] }); s.backup(1e12); s.write({ accounts: [account(2)] }); shut(s); for (const t of ['-wal', '-shm']) rmSync(f + t, { force: true }); writeFileSync(f, '不是数据库'.repeat(500));
    s = load(f); expect(s.accounts()[0]!.seq).toBe(1); expect(s.frozen).toContain('可能缺了'); expect(readdirSync(join(f, '..')).some(n => n.includes('坏的'))).toBe(true);
  });
  it('账本不见了也看得出来', () => { const f = place(), s = load(f); s.write({ accounts: [account(1)] }); shut(s); for (const t of ['', '-wal', '-shm']) rmSync(f + t, { force: true }); expect(load(f).frozen).not.toBe(''); });
  it('备份一天一份，只留 7 份', () => { const f = place(), s = load(f); s.write({ accounts: [account(1)] }); for (let d = 0; d < 10; d++) { s.backup(1e12 + d * 864e5); s.backup(1e12 + d * 864e5 + 1000); } expect(readdirSync(join(f, '../backup/paper'))).toHaveLength(7); });
  it('电脑编号只生成一次，写不了就没有', () => { const f = join(place(), '../device/id.txt'), a = machineId(f); expect(a).toBe(machineId(f)); expect(existsSync(f)).toBe(true); expect(machineId(join(f, 'x.txt'))).toBeUndefined(); });
  it('从以前的版本升级：余额逐笔补上，成交变成委托记录，写明从什么时候开始记；再开一次不重复', () => {
    const f = place(); let s = load(f); shut(s); const db = new DatabaseSync(f), one = (n: number, v: object) => ({ ...fill(n), ...v }), fills = [one(1, { fee: 1 }), one(2, { side: -1, open: false, price: 130, entry: 100, fee: 2, profit: 27 }), one(3, { fee: 1, pos: 'q', group: 'q' })];
    db.prepare('INSERT INTO accounts VALUES (?, ?)').run(A, JSON.stringify({ ...account(3), balance: 10_026, orders: [{ id: 'wait-1', symbol: 'hl:BTC', side: 1, type: 'limit', qty: 1, price: 90, at: 5, why: 'hand' }] })); for (const x of fills) db.prepare('INSERT INTO fills VALUES (?, ?, ?)').run(A, x.n, JSON.stringify(x)); db.close();
    s = load(f); expect(s.frozen).toBe(''); expect(s.fills(A, 9).map(x => x.balance)).toEqual([10_026, 10_027, 9999]); const a = s.accounts()[0]!; expect(a.since).toBeGreaterThan(0); expect(a.orders[0]!.no).toBe(4); expect(s.past(A, 9).map(p => [p.no, p.state, p.close])).toEqual([[3, 'done', false], [2, 'done', true], [1, 'done', false]]); const logs = s.logs(A, 99).length; shut(s); s = load(f); expect(s.past(A, 9)).toHaveLength(3); expect(s.logs(A, 99)).toHaveLength(logs);
  });
  it('有一笔成交坏了：软件照样打得开，先只能看，接着用以后就好了', () => {
    const f = place(); let s = load(f); s.write({ accounts: [account(1)], fills: [{ account: A, fill: fill(1) }] }); s.write({ accounts: [account(2)], fills: [{ account: A, fill: fill(2) }] }); shut(s); const db = new DatabaseSync(f); db.prepare('UPDATE fills SET body = ? WHERE n = 1').run('{坏'); db.close();
    s = load(f); expect(s.frozen).toContain('坏了'); expect(s.fills(A, 9).map(x => x.n)).toEqual([2]); s.thaw(a => ({ ...a, id: 'account-2' })); expect(s.frozen).toBe(''); shut(s); expect(load(f).frozen).toBe('');
  });
  it('平仓单挂着，在旧版里先碰到了止损：记成止损，平仓单写没有记原因', () => {
    const f = place(); let s = load(f); const held = { ...newPaper(A, '手动', 1), seq: 1, count: 1, nos: 2, positions: [{ id: 'p', group: 'p', symbol: 'hl:BTC', side: 1 as const, qty: 1, price: 100, at: 1, last: 100, fee: 0, made: 0, stop: 90 }], orders: [{ id: 'close-1', no: 2, pos: 'p', symbol: 'hl:BTC', side: -1 as const, type: 'market' as const, qty: 1, price: 100, at: 5, why: 'hand' as const }] }; s.write({ accounts: [held], fills: [{ account: A, fill: { ...fill(1), no: 1, balance: 10_000 } as PaperFill }] }); shut(s);
    const db = new DatabaseSync(f); db.prepare('UPDATE accounts SET body = ?').run(JSON.stringify({ ...held, seq: 9, count: 2, balance: 9990, positions: [], orders: [] })); db.prepare('INSERT INTO fills VALUES (?, ?, ?)').run(A, 2, JSON.stringify({ ...fill(2), side: -1, open: false, price: 90, entry: 100, profit: -10, why: 'stop' })); db.close(); s = load(f);
    expect(s.frozen).toBe(''); expect(s.past(A, 9).find(p => p.id === 'close-1')).toMatchObject({ state: 'lost' }); expect(s.past(A, 9).find(p => p.why === 'stop' || p.close && p.id !== 'close-1')).toMatchObject({ state: 'done' });
  });
  it('装回旧版用了一阵再升级：能对上成交的写成交，对不上的写没有记原因，不猜', () => {
    const f = place(); let s = load(f); const order = (id: string, no: number) => ({ id, no, symbol: 'hl:BTC', side: 1 as const, type: 'limit' as const, qty: 1, price: 90, at: 5, why: 'hand' as const }); s.write({ accounts: [{ ...account(0), orders: [order('order-a', 1), order('order-b', 2), order('order-c', 3)], nos: 3 }] }); shut(s);
    const db = new DatabaseSync(f); db.prepare('UPDATE accounts SET body = ?').run(JSON.stringify({ ...account(1), seq: 9, nos: 3, balance: 9999, orders: [order('order-c', 3)] })); db.prepare('INSERT INTO fills VALUES (?, ?, ?)').run(A, 1, JSON.stringify({ ...fill(1), fee: 1, pos: 'order-a', group: 'order-a' })); db.close(); s = load(f);
    expect(s.frozen).toBe(''); expect(s.past(A, 9).map(p => [p.id, p.state]).sort()).toEqual([['order-a', 'done'], ['order-b', 'lost']]); expect(s.past(A, 9).find(p => p.id === 'order-b')!.why).toBe('当时没有记原因'); expect(s.accounts()[0]!.orders).toHaveLength(1); expect(s.accounts()[0]!.since).toBeUndefined();
  });
});
