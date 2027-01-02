import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { isJournalBody, isZones, journalText, ZONES_KEY, type JournalEntry, type ZoneSpan, isEconRemind, USUAL_REMIND, type EconRemind, isPageSettings, type PagePatch, type SavedPage, allSymbols, keepFlags, type Flags, type Template, type WatchList, MAX_EVENTS, mergeRanges, intervalMs, type Alert, type AlertEvent, type Candle, type Drawing, type Instrument, type Interval, type Range, type Script, type SymbolId, keepNotes, type Notes, NOBODY, type Me, type PageSettings } from '@om/shared';
import type { Minutes, Span } from '../market/flow.ts';

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
CREATE TABLE IF NOT EXISTS candles (
  symbol TEXT NOT NULL, interval TEXT NOT NULL, time INTEGER NOT NULL,
  open REAL NOT NULL, high REAL NOT NULL, low REAL NOT NULL, close REAL NOT NULL, volume REAL NOT NULL,
  PRIMARY KEY (symbol, interval, time)
) WITHOUT ROWID;
-- 已经向交易所完整取过的时间段，用来判断哪里还缺
CREATE TABLE IF NOT EXISTS coverage (
  symbol TEXT NOT NULL, interval TEXT NOT NULL, start INTEGER NOT NULL, end INTEGER NOT NULL,
  PRIMARY KEY (symbol, interval, start)
) WITHOUT ROWID;
-- 上面那些里，按现在的规则核对过、不会缺也没有存错的。以前存的都不在这里，看到时重新取一次
CREATE TABLE IF NOT EXISTS checked (
  symbol TEXT NOT NULL, interval TEXT NOT NULL, start INTEGER NOT NULL, end INTEGER NOT NULL,
  PRIMARY KEY (symbol, interval, start)
) WITHOUT ROWID;
-- 像是没给全的空缺，at 是第一次发现的时间。隔一会儿再问还是空的才算核对过，关掉软件也接着算
CREATE TABLE IF NOT EXISTS doubts (
  symbol TEXT NOT NULL, interval TEXT NOT NULL, start INTEGER NOT NULL, end INTEGER NOT NULL, at INTEGER NOT NULL,
  PRIMARY KEY (symbol, interval, start, end)
) WITHOUT ROWID;
-- 只有一张自选表时用的，已经搬到 watchlists，留着以防要退回旧版
CREATE TABLE IF NOT EXISTS watchlist (symbol TEXT PRIMARY KEY, position INTEGER NOT NULL);
-- 自选表，items 是 SymbolId[]，按新建的先后排列
CREATE TABLE IF NOT EXISTS watchlists (id TEXT PRIMARY KEY, name TEXT NOT NULL, items TEXT NOT NULL);
-- 每个品种的画线，items 是 Drawing[]
CREATE TABLE IF NOT EXISTS drawings (symbol TEXT PRIMARY KEY, items TEXT NOT NULL);
-- Pine 脚本，item 是 Script，按加入的先后排列
CREATE TABLE IF NOT EXISTS scripts (id TEXT PRIMARY KEY, item TEXT NOT NULL);
-- 提醒和触发历史，item 分别是 Alert 和 AlertEvent
CREATE TABLE IF NOT EXISTS alerts (id TEXT PRIMARY KEY, item TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS alert_events (id INTEGER PRIMARY KEY AUTOINCREMENT, item TEXT NOT NULL);
-- 设置模板，kind 是 look 或 indicators，按新建的先后排列
CREATE TABLE IF NOT EXISTS templates (id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL, body TEXT NOT NULL);
-- 足迹图用的真实成交，一分钟一行，cells 是每三个数一组：第几格、买、卖。spans 是哪几段是全的
CREATE TABLE IF NOT EXISTS flow_minutes (symbol TEXT NOT NULL, time INTEGER NOT NULL, cells TEXT NOT NULL, PRIMARY KEY (symbol, time)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS flow_tapes (symbol TEXT PRIMARY KEY, step REAL NOT NULL, spans TEXT NOT NULL, used INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sync (key TEXT PRIMARY KEY, value TEXT, at INTEGER NOT NULL, dirty INTEGER NOT NULL, wait TEXT);
-- 交易日记，一天一篇、一笔交易一条。body 是 JournalEntry；一天按哪里的时间算也在这里
CREATE TABLE IF NOT EXISTS journal (key TEXT PRIMARY KEY, body TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS cache (key TEXT PRIMARY KEY, value TEXT NOT NULL);
PRAGMA user_version = 1;
`;

export const DEFAULT_WATCHLIST = ['#股票', 'bitget:NVDAUSDT', 'bitget:AAPLUSDT', 'bitget:TSLAUSDT', 'bitget:GOOGLUSDT', '#指数和商品', 'hl:xyz:SP500', 'bitget:XAUUSDT', '#加密货币', 'hl:BTC', 'hl:ETH', 'binance:BTCUSDT', 'binance:ETHUSDT'];
/** 以前的默认列表：第 1 版没有分组，第 2 版的股票来自 Hyperliquid */
const V2 = ['#股票', 'hl:xyz:NVDA', 'hl:xyz:AAPL', 'hl:xyz:TSLA', 'hl:xyz:GOOGL', '#指数和商品', 'hl:xyz:SP500', 'hl:xyz:GOLD', '#加密货币', 'hl:BTC', 'hl:ETH', 'binance:BTCUSDT', 'binance:ETHUSDT'];
const OLD_DEFAULTS: Record<string, string[]> = { 1: V2.filter(s => !s.startsWith('#')), 2: V2 };

/** 用户自己的东西，不含 K 线。每张表一行一行原样存 */
export interface Dump { watchlists: { id: string; name: string; items: string }[]; drawings: { symbol: string; items: string }[]; scripts: Item[]; alerts: Item[]; events: { id: number; item: string }[]; templates: { id: string; kind: string; name: string; body: string }[]; /** 颜色标记和备注 */ marks: { key: string; value: string }[]; /** 浏览器里的页面设置 */ page: PageSettings | null; /** 交易日记。以前的备份里没有 */ journal?: { key: string; body: string }[] }
interface Item { id: string; item: string }
/** 同步时每一项上次对上的样子。value 是 null 表示删掉了，wait 是收到了但还放不进来的 */
export interface SyncRow { key: string; value: string | null; at: number; dirty: boolean; wait: string | null }
/** 像是没给全的空缺，和第一次发现的时间 */
export interface Doubt { span: Range; at: number }
export interface Series { symbol: SymbolId; interval: Interval }
/** 一根 K 线在数据库里大约占多少字节，实际量出来的 */
const ROW = 80;
const REMIND = 'econ-remind', ME = 'me', MARKS = ['watchlist-flags', 'watchlist-notes', REMIND, ME], PAGE = 'page-settings', PAGE_REV = 'page-rev', VOLUME = 'alert-volume', /** 有密钥，不进备份 */ SYNC = 'sync', /** 跟着同步走的小东西：手机的收信地址、电脑替手机取的数据。也不进备份 */ EXTRA = 'sync-extra';

export class Store {
  readonly #db: DatabaseSync;
  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.#db = new DatabaseSync(path);
    // 坏的也要放开，不然挪不走
    try { this.#open(); } catch (e) { this.#db.close(); throw e; }
  }
  #open() {
    this.#db.exec(SCHEMA);
    // 删掉的内容在文件里也抹掉。里面有同步的密钥
    this.#db.exec('PRAGMA secure_delete = ON');
    // 最后一张表不能删，所以一张都没有就是第一次启动，或刚从只有一张表的旧版升级。旧的默认列表没改动过就换成新的。
    if (this.watchlists().length) return;
    const ready = this.#get('watchlist-ready'), old = this.#db.prepare('SELECT symbol FROM watchlist ORDER BY position').all().map(r => r.symbol as string);
    this.setWatchlist({ id: 'main', name: '自选列表', items: !ready || OLD_DEFAULTS[ready]?.join() === old.join() ? DEFAULT_WATCHLIST : old });
  }
  close() { this.#db.close(); }

  #tx<T>(f: () => T): T {
    this.#db.exec('BEGIN IMMEDIATE');
    try { const r = f(); this.#db.exec('COMMIT'); return r; } catch (e) { this.#db.exec('ROLLBACK'); throw e; }
  }
  #get(key: string) { return this.#db.prepare('SELECT value FROM cache WHERE key = ?').get(key)?.value as string | undefined; }
  #set(key: string, value: string) { this.#db.prepare('INSERT INTO cache VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value); }

  candles(symbol: SymbolId, interval: Interval, [from, to]: Range): Candle[] {
    return this.#db.prepare('SELECT time, open, high, low, close, volume FROM candles WHERE symbol = ? AND interval = ? AND time >= ? AND time < ? ORDER BY time')
      .all(symbol, interval, from, to).map(r => ({ ...r }) as unknown as Candle);
  }
  #ranges(table: 'coverage' | 'checked', symbol: SymbolId, interval: Interval): Range[] { return this.#db.prepare(`SELECT start, end FROM ${table} WHERE symbol = ? AND interval = ? ORDER BY start`).all(symbol, interval).map(r => [r.start as number, r.end as number]); }
  #setRanges(table: 'coverage' | 'checked', symbol: SymbolId, interval: Interval, list: Range[]) {
    this.#db.prepare(`DELETE FROM ${table} WHERE symbol = ? AND interval = ?`).run(symbol, interval);
    const add = this.#db.prepare(`INSERT INTO ${table} VALUES (?, ?, ?, ?)`); for (const [a, b] of list) add.run(symbol, interval, a, b);
  }
  /** 取过的时间段，算占多少地方用 */
  coverage(symbol: SymbolId, interval: Interval) { return this.#ranges('coverage', symbol, interval); }
  doubts(symbol: SymbolId, interval: Interval): Doubt[] { return this.#db.prepare('SELECT start, end, at FROM doubts WHERE symbol = ? AND interval = ? ORDER BY at').all(symbol, interval).map(r => ({ span: [r.start as number, r.end as number], at: r.at as number })); }
  setDoubts(symbol: SymbolId, interval: Interval, list: Doubt[]) {
    this.#tx(() => { this.#db.prepare('DELETE FROM doubts WHERE symbol = ? AND interval = ?').run(symbol, interval); const add = this.#db.prepare('INSERT OR REPLACE INTO doubts VALUES (?, ?, ?, ?, ?)'); for (const { span: [a, b], at } of list) add.run(symbol, interval, a, b, at); });
  }
  /** 核对过、不用再取的时间段 */
  checked(symbol: SymbolId, interval: Interval) { return this.#ranges('checked', symbol, interval); }
  /** K 线和覆盖范围在同一个事务里写入，中途失败不会留下“看起来完整”的缺口 */
  saveCandles(symbol: SymbolId, interval: Interval, candles: Candle[], covered: Range, /** 里面确定没有缺的 */ sure: Range[] = [covered]) {
    this.#tx(() => {
      const put = this.#db.prepare('INSERT OR REPLACE INTO candles VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
      for (const c of candles) put.run(symbol, interval, c.time, c.open, c.high, c.low, c.close, c.volume);
      this.#setRanges('coverage', symbol, interval, mergeRanges([...this.coverage(symbol, interval), covered]));
      if (sure.length) this.#setRanges('checked', symbol, interval, mergeRanges([...this.checked(symbol, interval), ...sure]));
    });
  }

  /** 存过哪些 K 线 */
  series(): Series[] { return this.#db.prepare('SELECT DISTINCT symbol, interval FROM coverage').all().map(r => ({ symbol: r.symbol as string, interval: r.interval as Interval })); }
  /** 大约占多少字节。一根一根数太慢，按存过的时间段估 */
  barsSize({ symbol, interval }: Series): number {
    const at = (end: 'min' | 'max') => this.#db.prepare(`SELECT ${end}(time) t FROM candles WHERE symbol = ? AND interval = ?`).get(symbol, interval)?.t as number | null, first = at('min'), last = at('max'); if (first === null || last === null) return 0;
    const ms = intervalMs(interval); return this.coverage(symbol, interval).reduce((n, [a, b]) => n + Math.max(0, Math.round((Math.min(b, last + ms) - Math.max(a, first)) / ms)), 0) * ROW;
  }
  /** 从最早的开始删一批，还有就返回 true。覆盖范围一起缩短，停在哪一步都不会留下“看起来完整”的缺口 */
  dropBars({ symbol, interval }: Series, before: number, most = 50_000): boolean {
    const next = this.#db.prepare('SELECT time FROM candles WHERE symbol = ? AND interval = ? AND time < ? ORDER BY time LIMIT 1 OFFSET ?').get(symbol, interval, before, most)?.time as number | undefined, to = next ?? before;
    this.#tx(() => {
      this.#db.prepare('DELETE FROM candles WHERE symbol = ? AND interval = ? AND time < ?').run(symbol, interval, to);
      for (const table of ['coverage', 'checked'] as const) this.#setRanges(table, symbol, interval, this.#ranges(table, symbol, interval).filter(r => r[1] > to).map(([a, b]) => [Math.max(a, to), b]));
    });
    return next !== undefined;
  }
  /** 把删掉的地方还给硬盘。要临时占一份剩下数据那么大的地方，不够时不影响已经删掉的，空出来的以后接着用 */
  shrink() { try { this.#db.exec('VACUUM'); } catch (e) { console.warn('数据库没有缩小', (e as Error).message); } this.flush(); }
  flush() { this.#db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); }

  flowTape(symbol: SymbolId): { step: number; spans: Span[] } | undefined { const r = this.#db.prepare('SELECT step, spans FROM flow_tapes WHERE symbol = ?').get(symbol); return r && { step: r.step as number, spans: JSON.parse(r.spans as string) }; }
  flowMinutes(symbol: SymbolId, from: number, to = Number.MAX_SAFE_INTEGER): [time: number, cells: number[]][] { return this.#db.prepare('SELECT time, cells FROM flow_minutes WHERE symbol = ? AND time >= ? AND time < ? ORDER BY time').all(symbol, from, to).map(r => [r.time as number, JSON.parse(r.cells as string)]); }
  /** 新成交加到原来的上面。成交和“哪几段是全的”在同一个事务里写，中途失败不会重复也不会漏 */
  saveFlow(symbol: SymbolId, step: number, spans: Span[], add: Minutes, now: number) {
    this.#tx(() => {
      const had = this.#db.prepare('SELECT cells FROM flow_minutes WHERE symbol = ? AND time = ?'), put = this.#db.prepare('INSERT OR REPLACE INTO flow_minutes VALUES (?, ?, ?)');
      for (const [time, cells] of add) { const all = new Map(cells), old: number[] = JSON.parse((had.get(symbol, time)?.cells as string | undefined) ?? '[]'); for (let n = 0; n < old.length; n += 3) { const c = all.get(old[n]!); all.set(old[n]!, [old[n + 1]! + (c?.[0] ?? 0), old[n + 2]! + (c?.[1] ?? 0)]); } put.run(symbol, time, JSON.stringify([...all].flatMap(([n, [b, s]]) => [n, Number(b.toPrecision(12)), Number(s.toPrecision(12))]))); }
      this.#db.prepare('INSERT INTO flow_tapes VALUES (?, ?, ?, ?) ON CONFLICT(symbol) DO UPDATE SET step = excluded.step, spans = excluded.spans').run(symbol, step, JSON.stringify(spans), now);
    });
  }
  /** 记下有人在看 */
  useFlow(symbol: SymbolId, now: number) { this.#db.prepare('UPDATE flow_tapes SET used = ? WHERE symbol = ?').run(now, symbol); }
  /** 这个时间以后看过的，最近的在前 */
  flowSymbols(since: number, most: number): SymbolId[] { return this.#db.prepare('SELECT symbol FROM flow_tapes WHERE used >= ? ORDER BY used DESC LIMIT ?').all(since, most).map(r => r.symbol as SymbolId); }
  /** 太早的不留 */
  trimFlow(before: number) { this.#db.prepare('DELETE FROM flow_minutes WHERE time < ?').run(before); }

  watchlists(): WatchList[] { return this.#db.prepare('SELECT id, name, items FROM watchlists ORDER BY rowid').all().map(r => ({ id: r.id as string, name: r.name as string, items: JSON.parse(r.items as string) })); }
  setWatchlist({ id, name, items }: WatchList) {
    this.#tx(() => { this.#db.prepare('INSERT INTO watchlists VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, items = excluded.items').run(id, name, JSON.stringify(items)); this.#trimFlags(); });
  }
  deleteWatchlist(id: string) { this.#tx(() => { this.#db.prepare('DELETE FROM watchlists WHERE id = ?').run(id); this.#trimFlags(); }); }
  /** 所有自选表里的品种 */
  watched(): SymbolId[] { return allSymbols(this.watchlists()); }
  /** 品种的颜色标记，各张表共用，所有表里都没有它了才去掉 */
  flags(): Flags { return JSON.parse(this.#get('watchlist-flags') ?? '{}'); }
  setFlags(flags: Flags): Flags { const kept = keepFlags(flags, this.watched()); this.#set('watchlist-flags', JSON.stringify(kept)); return kept; }
  /** 品种的备注，和颜色一样跟着自选走 */
  notes(): Notes { return JSON.parse(this.#get('watchlist-notes') ?? '{}'); }
  setNotes(notes: Notes): Notes { const kept = keepNotes(notes, this.watched()); this.#set('watchlist-notes', JSON.stringify(kept)); return kept; }
  /** 名字和头像。没设过的不在里面，和设过又清空的不一样 */
  mine(): Partial<Me> { return JSON.parse(this.#get(ME) ?? '{}'); }
  me(): Me { return { ...NOBODY, ...this.mine() }; }
  setMe(patch: Partial<Me>): Me { this.#set(ME, JSON.stringify({ ...this.mine(), ...patch })); return this.me(); }
  #trimFlags() { this.setFlags(this.flags()); this.setNotes(this.notes()); }

  drawings(symbol: SymbolId): Drawing[] { return JSON.parse((this.#db.prepare('SELECT items FROM drawings WHERE symbol = ?').get(symbol)?.items as string | undefined) ?? '[]'); }
  setDrawings(symbol: SymbolId, items: Drawing[]) {
    if (items.length) this.#db.prepare('INSERT INTO drawings VALUES (?, ?) ON CONFLICT(symbol) DO UPDATE SET items = excluded.items').run(symbol, JSON.stringify(items));
    else this.#db.prepare('DELETE FROM drawings WHERE symbol = ?').run(symbol);
  }

  /** 每个品种的画线 */
  allDrawings(): [SymbolId, Drawing[]][] { return this.#db.prepare('SELECT symbol, items FROM drawings ORDER BY symbol').all().map(r => [r.symbol as SymbolId, JSON.parse(r.items as string)]); }

  syncSaved<T>(): T | null { return JSON.parse(this.#get(SYNC) ?? 'null'); }
  saveSync(v: object) { this.#set(SYNC, JSON.stringify(v)); }
  syncRows(): SyncRow[] { return this.#db.prepare('SELECT key, value, at, dirty, wait FROM sync').all().map(r => ({ key: r.key as string, value: r.value as string | null, at: r.at as number, dirty: r.dirty === 1, wait: r.wait as string | null })); }
  putSyncRows(rows: readonly SyncRow[]) { if (rows.length) this.#tx(() => { const put = this.#db.prepare('INSERT OR REPLACE INTO sync VALUES (?, ?, ?, ?, ?)'); for (const r of rows) put.run(r.key, r.value, r.at, r.dirty ? 1 : 0, r.wait); }); }
  /** 配对密钥在文件里也要抹干净。以前的版本改写时会留下旧的一份，所以整个文件重写一遍 */
  clearSync() { const had = this.#get(SYNC) !== undefined; this.#tx(() => { this.#db.exec('DELETE FROM sync'); const del = this.#db.prepare('DELETE FROM cache WHERE key = ?'); del.run(SYNC); del.run(EXTRA); }); this.#extra = undefined; if (had) this.shrink(); }
  #journal: Map<string, string> | undefined;
  /** 存着的每一条，写法固定，同步时直接拿去比 */
  journal(): ReadonlyMap<string, string> { return this.#journal ??= new Map(this.#db.prepare('SELECT key, body FROM journal ORDER BY key').all().map(r => [r.key as string, r.body as string])); }
  setJournal(key: string, body: string) { if (this.journal().get(key) === body) return; this.#db.prepare('INSERT INTO journal VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET body = excluded.body').run(key, body); this.#journal!.set(key, body); }
  /** 一天按哪里的时间算。还没定过就是空的 */
  zones(): ZoneSpan[] | undefined { const text = this.journal().get(ZONES_KEY); if (text === undefined) return undefined; if (this.#zones?.text !== text) { let v: unknown; try { v = JSON.parse(text); } catch { /* 坏的当没有 */ } this.#zones = { text, all: isZones(v) ? v : undefined }; } return this.#zones!.all; }
  #zones: { text: string; all: ZoneSpan[] | undefined } | undefined;
  /** 备份里的日记只补不退：没有的补上，两边都有的留较新的，删掉的找回来 */
  #addJournal(rows: readonly { key: string; body: string }[]) {
    for (const { key, body } of rows) { let v: unknown; try { v = JSON.parse(body); } catch { continue; } if (!isJournalBody(key, v)) continue; const had = this.journal().get(key); if (had === undefined) { this.setJournal(key, body); continue; } if (key === ZONES_KEY) continue;
      const old = v as JournalEntry, now = JSON.parse(had) as JournalEntry; if (old.gone !== undefined) continue; if (now.gone !== undefined) this.setJournal(key, journalText({ ...old, edited: Date.now() })); else if (old.edited > now.edited) this.setJournal(key, body); }
  }
  #extra: Record<string, string> | undefined;
  extras(): Readonly<Record<string, string>> { return this.#extra ??= JSON.parse(this.#get(EXTRA) ?? '{}') as Record<string, string>; }
  setExtra(key: string, value: string | null) { this.setExtras({ [key]: value }); }
  setExtras(list: Readonly<Record<string, string | null>>) { const all = { ...this.extras() }; let moved = false; for (const [k, v] of Object.entries(list)) { if (v === (all[k] ?? null)) continue; moved = true; if (v === null) delete all[k]; else all[k] = v; } if (moved) { this.#extra = all; this.#set(EXTRA, JSON.stringify(all)); } }

  templates(): Template[] { return this.#db.prepare('SELECT id, kind, name, body FROM templates ORDER BY rowid').all().map(r => ({ id: r.id as string, kind: r.kind as Template['kind'], name: r.name as string, body: JSON.parse(r.body as string) })); }
  setTemplate({ id, kind, name, body }: Template) { this.#db.prepare('INSERT INTO templates VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, body = excluded.body').run(id, kind, name, JSON.stringify(body)); }
  removeTemplate(id: string) { this.#db.prepare('DELETE FROM templates WHERE id = ?').run(id); }

  scripts(): Script[] { return this.#db.prepare('SELECT item FROM scripts ORDER BY rowid').all().map(r => JSON.parse(r.item as string)); }
  setScript(s: Script) { this.#db.prepare('INSERT INTO scripts VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET item = excluded.item').run(s.id, JSON.stringify(s)); }
  removeScript(id: string) { this.#db.prepare('DELETE FROM scripts WHERE id = ?').run(id); }

  alerts(): Alert[] { return this.#db.prepare('SELECT item FROM alerts ORDER BY rowid').all().map(r => JSON.parse(r.item as string)); }
  setAlert(a: Alert) { this.#db.prepare('INSERT INTO alerts VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET item = excluded.item').run(a.id, JSON.stringify(a)); }
  removeAlert(id: string) { this.#db.prepare('DELETE FROM alerts WHERE id = ?').run(id); }
  /** 最新的在前 */
  events(): AlertEvent[] { return this.#db.prepare('SELECT id, item FROM alert_events ORDER BY id DESC').all().map(r => ({ ...JSON.parse(r.item as string), id: r.id })); }
  addEvent(e: Omit<AlertEvent, 'id'>): AlertEvent {
    const id = Number(this.#db.prepare('INSERT INTO alert_events (item) VALUES (?)').run(JSON.stringify(e)).lastInsertRowid);
    this.#db.prepare('DELETE FROM alert_events WHERE id <= ?').run(id - MAX_EVENTS);
    return { ...e, id };
  }
  clearEvents() { this.#db.exec('DELETE FROM alert_events'); }

  /** 经济数据公布前提不提醒 */
  remind(): EconRemind { try { const v: unknown = JSON.parse(this.#get(REMIND) ?? 'null'); return isEconRemind(v) ? v : USUAL_REMIND; } catch { return USUAL_REMIND; } }
  setRemind({ on, minutes, impact, us, away, earn }: EconRemind) { this.#set(REMIND, JSON.stringify({ on, minutes, impact, us, away, ...(earn && { earn }) })); }
  /** 哪几家的哪一次财报已经提醒过 */
  reportsTold(): string[] { try { const v: unknown = JSON.parse(this.#get('reportsTold') ?? '[]'); return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []; } catch { return []; } }
  tellReports(all: string[]) { this.#set('reportsTold', JSON.stringify(all.slice(-400))); }
  /** 提醒声音多大，0 到 100 */
  volume() { return Number(this.#get(VOLUME) ?? 100); }
  setVolume(v: number) { this.#set(VOLUME, String(v)); }
  setPage(v: PageSettings) { this.#set(PAGE, JSON.stringify(v)); this.#set(PAGE_REV, String(Math.max(Date.now(), this.page().rev + 1))); }
  page(): SavedPage { const page = this.#get(PAGE); return { page: page === undefined ? null : JSON.parse(page), rev: Number(this.#get(PAGE_REV) ?? 0) }; }
  patchPage({ set, drop }: PagePatch): SavedPage { const next = { ...this.page().page, ...set }; for (const k of drop) if (!(k in set)) delete next[k]; if (!isPageSettings(next)) throw Object.assign(new Error('页面设置太多，存不下了'), { statusCode: 413 }); const now = this.page(), old = now.page; if (old && Object.keys(old).length === Object.keys(next).length && Object.entries(next).every(([k, v]) => old[k] === v)) return now; this.setPage(next); return this.page(); }
  dump(): Dump {
    const all = <T>(sql: string) => this.#db.prepare(sql).all().map(r => ({ ...r })) as T[], page = this.#get(PAGE);
    return { watchlists: all('SELECT id, name, items FROM watchlists ORDER BY rowid'), drawings: all('SELECT symbol, items FROM drawings ORDER BY symbol'), scripts: all('SELECT id, item FROM scripts ORDER BY rowid'), alerts: all('SELECT id, item FROM alerts ORDER BY rowid'), events: all('SELECT id, item FROM alert_events ORDER BY id'), templates: all('SELECT id, kind, name, body FROM templates ORDER BY rowid'),
      marks: MARKS.flatMap(key => { const value = this.#get(key); return value === undefined ? [] : [{ key, value }]; }), page: page === undefined ? null : JSON.parse(page), journal: [...this.journal()].map(([key, body]) => ({ key, body })) };
  }
  /** 整个换成备份里的。有一处不对就全部不换 */
  restore(d: Dump) {
    try { this.#tx(() => {
      const fill = (table: string, keys: string[], rows: object[]) => { this.#db.exec(`DELETE FROM ${table}`); const put = this.#db.prepare(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`); for (const r of rows) put.run(...keys.map(k => (r as Record<string, string | number>)[k]!)); };
      fill('watchlists', ['id', 'name', 'items'], d.watchlists); fill('drawings', ['symbol', 'items'], d.drawings); fill('scripts', ['id', 'item'], d.scripts); fill('alerts', ['id', 'item'], d.alerts); fill('alert_events', ['id', 'item'], d.events); fill('templates', ['id', 'kind', 'name', 'body'], d.templates);
      const drop = this.#db.prepare('DELETE FROM cache WHERE key = ?'); for (const k of MARKS) /* 以前的备份里没有名字和头像，就留着现在的 */ if (k !== ME || d.marks.some(m => m.key === ME)) drop.run(k); for (const { key, value } of d.marks) if (MARKS.includes(key)) this.#set(key, value); if (d.page) this.setPage(d.page); this.#addJournal(d.journal ?? []);
    }); } catch (e) { /* 没换成的话，记着的也不能算 */ this.#journal = undefined; throw e; }
  }

  instruments(provider: string): Instrument[] { return JSON.parse(this.#get(`instruments:${provider}`) ?? '[]'); }
  setInstruments(provider: string, list: Instrument[]) { this.#set(`instruments:${provider}`, JSON.stringify(list)); }
}
