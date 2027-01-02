import { createHash, randomUUID } from 'node:crypto';
import { isBroken } from '../recover.ts';
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fillChange, paperNo, paperNotes, type PaperAccount, type PaperFill, type PaperGone, type PaperLog, type PaperOrder, type PaperPast, type PaperReply } from '@om/shared';

/* 模拟交易的账本，单独一个文件。不和自选、画线放在一起：那边恢复旧备份时，这边的账不能跟着倒退 */
const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA synchronous = FULL;
CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS fills (account TEXT NOT NULL, n INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY (account, n)) WITHOUT ROWID;
-- 做过的指令。编号一直留着，旧指令再来一次也只还给它原来的结果
CREATE TABLE IF NOT EXISTS replies (id TEXT PRIMARY KEY, at INTEGER NOT NULL, body TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS curve (account TEXT NOT NULL, at INTEGER NOT NULL, equity REAL NOT NULL, PRIMARY KEY (account, at)) WITHOUT ROWID;
-- 每个品种看到哪里了：那一分钟的开始、最高、最低和最后的价
CREATE TABLE IF NOT EXISTS marks (symbol TEXT PRIMARY KEY, body TEXT NOT NULL);
-- 结束了的委托和做过什么，两张表一起编号
CREATE TABLE IF NOT EXISTS orders (account TEXT NOT NULL, n INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY (account, n)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS logs (account TEXT NOT NULL, n INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY (account, n)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;
/** 看到哪里了。at 是什么时候看到的 */
export interface Seen { time: number; high: number; low: number; last: number; at: number; /** 正股用的是哪家 */ via?: string }
/** 一次要写进去的全部东西，要么都写成，要么都不写 */
export interface Entry { accounts?: PaperAccount[]; drop?: string[]; /** 收起来，不再显示，成交还留在账本里 */ away?: string[]; fills?: { account: string; fill: PaperFill }[]; past?: { account: string; past: PaperPast }[]; logs?: { account: string; log: PaperLog }[]; reply?: PaperReply; /** 后来才知道的策略价 */ theory?: { account: string; n: number; price: number }[]; marks?: [string, Seen][]; curve?: [string, number, number][] }
/** 上次写账时还挂着的委托，和记到第几笔成交。旧版不会更新它，所以升级回来时能看出中间少了什么 */
interface Kept { orders: PaperOrder[]; count: number }
interface Mark { seq: number; count: number; sum: string }
const KEEP = 7, HOUR = 36e5;
/** 读不出来的一条跳过，不连累别的 */
const read = <T>(rows: Record<string, unknown>[]): T[] => rows.flatMap(r => { try { return [JSON.parse(r.body as string) as T]; } catch { return []; } });
const sumOf = (a: PaperAccount) => createHash('sha256').update(JSON.stringify([a.seq, a.count, a.balance, a.positions.map(({ last: _, ...p }) => p), a.orders])).digest('hex').slice(0, 24);

/** 这台电脑的编号。放在数据文件夹外面，整个文件夹被复制到另一台电脑时带不走 */
export function machineId(file = process.env.OM_MACHINE ?? join(process.env.LOCALAPPDATA ?? homedir(), 'OpenMarket-device', 'id.txt')): string | undefined {
  try { const had = readFileSync(file, 'utf8').trim(); if (/^[\w-]{20,64}$/.test(had)) return had; } catch { /* 第一次 */ }
  try { const id = randomUUID(); mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, id); return id; } catch { return undefined; }
}

export class PaperStore {
  #file: string; /** 账本打不开，现在是空的，不能当真 */ stuck = false; readonly #machine: string | undefined; #db: DatabaseSync; #marks: Record<string, Mark> = {}; /** 为什么只能看 */ frozen = '';
  constructor(file: string, machine: string | undefined = machineId(), now = Date.now()) {
    this.#file = file; this.#machine = machine; if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
    const note = this.#readMark(); let from = 0;
    try { if (file !== ':memory:' && !existsSync(file) && note) throw new Error('账本文件不见了'); this.#db = this.#open(file); }
    catch (e) {
      // 只是暂时打不开（硬盘满、没权限、被占用）：账本是好的，不能挪走。先空着、只能看，重开软件再试
      if (!isBroken(e) && !(e instanceof SyntaxError) && !/^账本/.test((e as Error).message)) { console.error('模拟交易的账本打不开', e); this.#file = ':memory:'; this.#db = this.#open(':memory:'); this.stuck = true; this.frozen = `账本暂时打不开，里面的内容没有动。看看硬盘是不是满了，再重开软件（${(e as Error).message}）`; return; }
      // 坏的挪到旁边留着，换最近的一份
      const bad = `${file}.坏的-${now}`; for (const t of ['', '-wal', '-shm']) if (existsSync(file + t)) renameSync(file + t, bad + t); const all0 = this.#copies(), copy = all0.findLast(n => Number(n.slice(6, -3)) <= now + HOUR) ?? all0.at(-1);
      if (copy) { writeFileSync(file, readFileSync(join(this.#dir, copy))); from = Number(copy.slice(6, -3)); }
      try { this.#db = this.#open(file); } catch { for (const t of ['', '-wal', '-shm']) rmSync(file + t, { force: true }); from = 0; this.#db = this.#open(file); }
      console.error('模拟交易的账本坏了，已换新的', e, from ? `用了 ${new Date(from).toISOString()} 的` : '没有备份'); if (note && Object.keys(note.accounts).length) this.frozen = from ? `账本坏了，现在看到的是 ${new Date(from).toLocaleString('zh-CN')} 存的一份，之后的成交可能缺了` : '账本坏了，也没有能用的备份';
    }
    if (file === ':memory:') return;
    const owner = this.#get('machine'), all = this.accounts();
    if (machine && !owner) this.#set('machine', machine); else if (machine && owner && owner !== machine && all.length) this.frozen ||= '这份账本是从另一台电脑复制来的。为了不让两台电脑同时记账，这里只能看';
    else if (machine && owner !== machine) this.#set('machine', machine);
    // 账本比旁边记的旧，说明它被换成了以前的
    if (note) for (const a of all) { const m = note.accounts[a.id]; if (m && (a.seq < m.seq || a.seq === m.seq && sumOf(a) !== m.sum)) this.frozen ||= `账本比最后一次记的旧，可能缺了 ${Math.max(1, m.count - a.count)} 笔成交`; }
    if (note && Object.keys(note.accounts).some(id => !all.some(a => a.id === id))) this.frozen ||= '账本里少了账户，可能被换成了以前的';
    this.#marks = this.frozen && note ? note.accounts : Object.fromEntries(all.map(a => [a.id, { seq: a.seq, count: a.count, sum: sumOf(a) }])); if (!this.frozen) { this.#writeMark(); this.#mend(now); }
  }
  /** 每次启动对一遍账：以前的版本没有存的余额、委托补上。能靠成交确认的写成交，不能的写明当时没有记，不猜 */
  #mend(now: number) {
    // 有一条坏了不能让整个软件打不开：还在用的账户坏了就只能看，收起来的跳过
    for (const a of [...this.accounts(), ...this.away()]) try { this.#mendOne(a, now); } catch (e) { console.error('模拟交易的账没有对上', a.id, e); if (!this.#isAway(a.id)) this.frozen ||= '有成交记录坏了，读不出来。现在只能看，接着用的话会少掉坏的那几笔'; }
  }
  #mendOne(a: PaperAccount, now: number) {
      if (this.#db.prepare('SELECT 1 FROM fills WHERE account = ? AND NOT json_valid(body) LIMIT 1').get(a.id)) throw new Error('有成交读不出来');
      const gone = this.#isAway(a.id), had = this.#get(`kept:${a.id}`), kept = had ? JSON.parse(had) as Kept : undefined, bare = this.#db.prepare(`SELECT 1 FROM fills WHERE account = ? AND json_extract(body, '$.balance') IS NULL LIMIT 1`).get(a.id), lost = (kept?.orders ?? []).filter(o => !a.orders.some(x => x.id === o.id)), fresh = a.count > (kept?.count ?? 0), unnamed = a.orders.some(o => o.no === undefined);
      if (!bare && !fresh && !lost.length && !unnamed && kept) return; const fixed: { account: string; fill: PaperFill }[] = [];
      if (bare) { let balance = a.balance; for (const f of this.fills(a.id, Number.MAX_SAFE_INTEGER)) { if (f.balance === undefined) fixed.push({ account: a.id, fill: { ...f, balance: Math.round(balance * 1e8) / 1e8 } }); balance = (f.balance ?? balance) - fillChange(f); } }
      const next: PaperAccount = { ...a, orders: a.orders.map(o => ({ ...o })), seq: a.seq + 1, nos: Math.max(a.nos ?? 0, a.count), ...(!kept && a.count > 0 && { since: now }) }; for (const o of next.orders) o.no ??= paperNo(next);
      // 旧版里一张单成交后，新开的持仓用的就是它的编号
      const fills = this.span(a.id, (kept?.count ?? 0) + 1, a.count).map(f => { const o = f.order ? undefined : lost.find(o => f.open && f.pos === o.id || !f.open && o.pos === f.pos && o.pos && o.why === f.why); return o ? { ...f, order: o.id } : f; }), none: PaperGone[] = lost.filter(o => !fills.some(f => f.order === o.id)).map(o => ({ id: o.id, state: 'lost', why: '当时没有记原因' }));
      const notes = paperNotes([...lost, ...next.orders], next, { fills: fills.map(f => f.order && !lost.some(o => o.id === f.order) ? (({ order: _, ...x }) => x)(f) : f), gone: none }, now); this.#fix(fixed); this.write({ accounts: [next], past: notes.past.map(past => ({ account: a.id, past })), logs: notes.logs.map(log => ({ account: a.id, log })), ...(gone && { away: [a.id] }) });
  }
  #fix(list: { account: string; fill: PaperFill }[]) { if (!list.length) return; const put = this.#db.prepare('UPDATE fills SET body = ? WHERE account = ? AND n = ?'); this.#db.exec('BEGIN IMMEDIATE'); try { for (const { account, fill } of list) put.run(JSON.stringify(fill), account, fill.n); this.#db.exec('COMMIT'); } catch (e) { this.#db.exec('ROLLBACK'); throw e; } }
  #isAway(id: string) { return this.#get(`away:${id}`) !== undefined; }

  get #dir() { return join(dirname(this.#file), 'backup', 'paper'); }
  get #note() { return join(dirname(this.#file), 'paper.mark.json'); }
  #open(file: string) { const db = new DatabaseSync(file); try { db.exec(SCHEMA); const ok = db.prepare('PRAGMA quick_check').get() as Record<string, unknown>; if (Object.values(ok)[0] !== 'ok') throw new Error('账本内容坏了'); for (const r of db.prepare('SELECT body FROM accounts').all()) JSON.parse(r.body as string); return db; } catch (e) { db.close(); throw e; } }
  #get(key: string) { return this.#db.prepare('SELECT value FROM meta WHERE key = ?').get(key)?.value as string | undefined; }
  #set(key: string, value: string) { this.#db.prepare('INSERT INTO meta VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value); }
  #readMark(): { accounts: Record<string, Mark> } | undefined { if (this.#file === ':memory:') return; try { const v = JSON.parse(readFileSync(this.#note, 'utf8')); return v && typeof v.accounts === 'object' ? v : undefined; } catch { return undefined; } }
  /** 先写到旁边、落盘，再换过去 */
  #writeMark() { if (this.#file === ':memory:') return; const tmp = `${this.#note}.tmp`, f = openSync(tmp, 'w'); try { writeFileSync(f, JSON.stringify({ accounts: this.#marks })); fsyncSync(f); } finally { closeSync(f); } renameSync(tmp, this.#note); }

  accounts(): PaperAccount[] { return this.#db.prepare(`SELECT body FROM accounts WHERE id NOT IN (SELECT substr(key, 6) FROM meta WHERE key LIKE 'away:%') ORDER BY rowid`).all().map(r => JSON.parse(r.body as string) as PaperAccount); }
  /** 收起来的和重置以前的，只能翻看。最近的在前 */
  away(): PaperAccount[] { return this.#db.prepare(`SELECT body FROM accounts WHERE id IN (SELECT substr(key, 6) FROM meta WHERE key LIKE 'away:%') ORDER BY rowid DESC`).all().map(r => JSON.parse(r.body as string) as PaperAccount); }
  /** 结束了的委托，从新到旧 */
  past(account: string, limit: number, before = Number.MAX_SAFE_INTEGER): PaperPast[] { return read(this.#db.prepare('SELECT body FROM orders WHERE account = ? AND n < ? ORDER BY n DESC LIMIT ?').all(account, before, limit)); }
  logs(account: string, limit: number, before = Number.MAX_SAFE_INTEGER): PaperLog[] { return read(this.#db.prepare('SELECT body FROM logs WHERE account = ? AND n < ? ORDER BY n DESC LIMIT ?').all(account, before, limit)); }
  /** 第几条到第几条，委托和日志分开放 */
  notes(account: string, from: number, to: number): { past: PaperPast[]; logs: PaperLog[] } { const all = (t: string) => read<unknown>(this.#db.prepare(`SELECT body FROM ${t} WHERE account = ? AND n >= ? AND n <= ? ORDER BY n`).all(account, from, to)); return { past: all('orders') as PaperPast[], logs: all('logs') as PaperLog[] }; }
  /** 正在用的“一天从几点算”。主数据坏了、换了，也还照原来的 */
  zones() { return this.#get('zones'); }
  setZones(text: string) { if (!this.frozen && this.zones() !== text) this.#set('zones', text); }
  /** 从新到旧。before 是只要更早的 */
  fills(account: string, limit: number, before = Number.MAX_SAFE_INTEGER): PaperFill[] { return read(this.#db.prepare('SELECT body FROM fills WHERE account = ? AND n < ? ORDER BY n DESC LIMIT ?').all(account, before, limit)); }
  /** 第几笔到第几笔，从旧到新 */
  span(account: string, from: number, to: number): PaperFill[] { return read(this.#db.prepare('SELECT body FROM fills WHERE account = ? AND n >= ? AND n <= ? ORDER BY n').all(account, from, to)); }
  reply(id: string): PaperReply | undefined { const r = this.#db.prepare('SELECT body FROM replies WHERE id = ?').get(id); return r && JSON.parse(r.body as string) as PaperReply; }
  replies(limit: number): PaperReply[] { return this.#db.prepare('SELECT body FROM replies ORDER BY at DESC LIMIT ?').all(limit).map(r => JSON.parse(r.body as string) as PaperReply); }
  marks(): Map<string, Seen> { return new Map(this.#db.prepare('SELECT symbol, body FROM marks').all().map(r => [r.symbol as string, JSON.parse(r.body as string) as Seen])); }
  curve(account: string, limit = 2000): [number, number][] { return this.#db.prepare('SELECT at, equity FROM curve WHERE account = ? ORDER BY at DESC LIMIT ?').all(account, limit).map(r => [r.at as number, r.equity as number] as [number, number]).reverse(); }

  /** 手机每个位置上一条指令的结果，留到那个位置换了新的为止 */
  slots(): [string, { id: string; reply: PaperReply }][] { return this.#db.prepare(`SELECT key, value FROM meta WHERE key LIKE 'slot:%'`).all().map(r => [(r.key as string).slice(5), JSON.parse(r.value as string)]); }
  slot(k: string) { const v = this.#get(`slot:${k}`); return v ? JSON.parse(v) as { id: string; reply: PaperReply } : undefined; }
  hasSlot(k: string) { return this.#get(`slot:${k}`) !== undefined; }
  setSlot(k: string, v: { id: string; reply: PaperReply }) { this.#set(`slot:${k}`, JSON.stringify(v)); }
  write(e: Entry) {
    if (this.frozen) throw new Error(this.frozen); const db = this.#db; db.exec('BEGIN IMMEDIATE');
    try {
      const acc = db.prepare('INSERT INTO accounts VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET body = excluded.body'), fill = db.prepare('INSERT INTO fills VALUES (?, ?, ?)'), mark = db.prepare('INSERT INTO marks VALUES (?, ?) ON CONFLICT(symbol) DO UPDATE SET body = excluded.body'), line = db.prepare('INSERT INTO curve VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET equity = excluded.equity');
      const order = db.prepare('INSERT INTO orders VALUES (?, ?, ?)'), log = db.prepare('INSERT INTO logs VALUES (?, ?, ?)');
      for (const a of e.accounts ?? []) { acc.run(a.id, JSON.stringify(a)); this.#set(`kept:${a.id}`, JSON.stringify({ orders: a.orders, count: a.count } satisfies Kept)); } for (const p of e.past ?? []) order.run(p.account, p.past.n, JSON.stringify(p.past)); for (const l of e.logs ?? []) log.run(l.account, l.log.n, JSON.stringify(l.log)); for (const f of e.fills ?? []) fill.run(f.account, f.fill.n, JSON.stringify(f.fill)); for (const [s, m] of e.marks ?? []) mark.run(s, JSON.stringify(m)); for (const c of e.curve ?? []) line.run(...c);
      for (const t of e.theory ?? []) { const r = db.prepare('SELECT body FROM fills WHERE account = ? AND n = ?').get(t.account, t.n); if (r) db.prepare('UPDATE fills SET body = ? WHERE account = ? AND n = ?').run(JSON.stringify({ ...JSON.parse(r.body as string), theory: t.price }), t.account, t.n); }
      if (e.reply) db.prepare('INSERT INTO replies VALUES (?, ?, ?)').run(e.reply.id, e.reply.at, JSON.stringify(e.reply));
      for (const id of e.drop ?? []) { for (const [t, k] of [['accounts', 'id'], ['fills', 'account'], ['curve', 'account'], ['orders', 'account'], ['logs', 'account']]) db.prepare(`DELETE FROM ${t} WHERE ${k} = ?`).run(id); db.prepare('DELETE FROM meta WHERE key = ?').run(`kept:${id}`); }
      for (const id of e.away ?? []) this.#set(`away:${id}`, '1');
      db.exec('COMMIT');
    } catch (x) { db.exec('ROLLBACK'); throw x; }
    const gone = [...e.drop ?? [], ...e.away ?? []]; if (!e.accounts?.length && !gone.length) return; for (const a of e.accounts ?? []) this.#marks[a.id] = { seq: a.seq, count: a.count, sum: sumOf(a) }; for (const id of gone) delete this.#marks[id];
    // 账本已经写成了，旁边这份没写上下次启动会补
    try { this.#writeMark(); } catch (x) { console.warn('账本旁边的记录没有写上', (x as Error).message); }
  }
  /** 用户看过了，把现在这份当成新的起点：每个账户换新编号，没做完的指令和挂单都不带 */
  thaw(copy: (a: PaperAccount) => PaperAccount) {
    if (this.stuck) throw new Error(this.frozen);
    const all = this.accounts(), now = Date.now(); this.frozen = ''; this.#marks = {}; if (this.#machine) this.#set('machine', this.#machine); const next = all.map(a => { const b = copy(a), notes = paperNotes(a.orders, b, { fills: [], gone: a.orders.map(o => ({ id: o.id, state: 'cancel', why: '账本换过，挂单都撤掉了' })), logs: [{ do: 'thaw' }] }, now); return { old: a.id, a: b, notes }; }), most = Number.MAX_SAFE_INTEGER;
    this.write({ accounts: next.map(n => n.a), fills: next.flatMap(n => this.span(n.old, 1, most).map(fill => ({ account: n.a.id, fill }))), past: next.flatMap(n => [...this.past(n.old, most), ...n.notes.past].map(past => ({ account: n.a.id, past }))), logs: next.flatMap(n => [...this.logs(n.old, most), ...n.notes.logs].map(log => ({ account: n.a.id, log }))), curve: next.flatMap(n => this.curve(n.old).map(([at, v]): [string, number, number] => [n.a.id, at, v])), drop: all.map(a => a.id) }); this.#mend(now);
  }

  #copies() { try { return readdirSync(this.#dir).filter(n => /^paper-\d+\.db$/.test(n)).sort((a, b) => Number(a.slice(6, -3)) - Number(b.slice(6, -3))); } catch { return []; } }
  /** 每天另存一份，留 7 份 */
  backup(now = Date.now()) {
    if (this.#file === ':memory:' || this.frozen || !this.accounts().length) return; /* 时间调到过以后的，那时存的不算 */ const last = this.#copies().map(n => Number(n.slice(6, -3))).filter(t => t <= now + HOUR).at(-1) ?? 0; if (now - last < 23 * HOUR) return;
    mkdirSync(this.#dir, { recursive: true }); this.#db.prepare('VACUUM INTO ?').run(join(this.#dir, `paper-${now}.db`)); for (const n of this.#copies().slice(0, -KEEP)) rmSync(join(this.#dir, n), { force: true });
  }
  close() { this.#db.close(); }
}
