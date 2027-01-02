import { isJournalPart, mergeJournal, inviteText, readInvite, readPair, pairText, relayHost, relayUrl, SYNC_OFF, type SyncState, type SyncStop } from '@om/shared';
import type { Images } from '../images.ts';
import type { SyncRow } from '../db/store.ts';
import { isLine, Lineage, type Lines } from './lineage.ts';
import { Box, newSecret, toBytes, toText, type Sealed } from './box.ts';
import { addTabs, apply, collect, extraTabs, foreign, meet, mergeList, partOf, rename, type Change, type Home, type Told } from './parts.ts';
import { isPaperKey, paperRank } from '../paper/port.ts';

/** 存在本机数据库里，不进备份。cursor 是收到中转的第几条了，fresh 是还没有对过第一次 */
interface Saved { host: string; secret: string; cursor: number; fresh: boolean; last?: number; /** 上次用的版本认识到哪一代的内容 */ knows?: number; /** 新建时才有，建好就去掉 */ code?: string; make?: boolean; /** 自己的中转的开通码，请朋友时用 */ invite?: string; /** 今天送了几批、连了几次，重开软件也接着算 */ day?: Day; /** 最近写的日记的来历 */ lines?: Lines }
/** 同步的内容多了新的种类就加一。旧版收到不认识的会丢掉，升级后要从头再取一遍 */
const KNOWS = 4;
interface Day { day: number; puts: number; connects: number; /** 其中有几批带着模拟交易 */ paper?: number }
type Heard = { t: 'hi'; now: number } | { t: 'new'; items: Sealed[]; seq?: number; done: boolean } | { t: 'ok'; n: number; seq: number } | { t: 'who'; n: number } | { t: 'no'; why: SyncStop };

const BATCH = 700_000, /** 加密以后一条最多这么长 */ ITEM = 800_000, /** 图片一段有多大 */ PIECE = 500_000, SOON = 700, /** 图片没人用了，过这么久才从中转上删 */ UNUSED = 7 * 864e5, EVERY = 15_000, BEAT = 45_000, WAITS = [1000, 2000, 5000, 15_000, 60_000], /** 页面在这么久以内写回旧的，是它还没来得及取新的 */ ECHO = 4000, /** 改得很勤时，隔这么久才送一次 */ GAP = 3000, /** 日记停笔这么久才送；一直在写的，最多等这么久 */ CALM = { idle: 20_000, most: 120_000 }, HOUR = 3_600_000, /** 防止出错时停不下来：一分钟和一天最多送几批、连几次 */ LIMITS = { minute: 40, day: 3000, connects: 1500, /** 模拟交易自己的，用完只停它，不影响别的 */ paper: 1000, /** 另外留给指令和回执的 */ urgent: 300 };
export interface Tools { images?: Images | undefined; /** 接上之前先存一份备份 */ backup?: () => string; Socket?: typeof WebSocket; clock?: () => number; /** 改完等多久再送 */ soon?: number; /** 次数用完后隔多久再看 */ rest?: number; calm?: typeof CALM; limits?: Omit<typeof LIMITS, 'paper' | 'urgent'> & Partial<typeof LIMITS> }

/** 和别的设备同步。自己这边随时能用，断线时先记着，连上再补 */
export class Sync {
  on: (t: Told | { what: 'sync' }) => void = () => {};
  readonly #home: Home; readonly #tools: Tools; readonly #rows: Map<string, SyncRow>;
  #saved: Saved | null; #box?: Box; #ws?: WebSocket; #phase: SyncState['phase'] = 'off'; #why?: SyncStop | undefined; #devices = 0; #ahead = 0; #tries = 0; #said = '';
  #retry?: ReturnType<typeof setTimeout> | undefined; #soon?: ReturnType<typeof setTimeout> | undefined; #each?: ReturnType<typeof setInterval> | undefined; #beat?: ReturnType<typeof setInterval> | undefined; #heard = 0;
  #day: Day = { day: 0, puts: 0, connects: 0 }; #minute: number[] = []; #later?: ReturnType<typeof setTimeout> | undefined;
  /** 收到的一条一条按顺序处理 */ #turn: Promise<void> = Promise.resolve(); #got: Change[] = []; #gotAt = new Map<string, number>(); #sent: { n: number; at: Map<string, number> } | null = null; #n = 0; #live = false;
  readonly #echo = new Map<string, { was: string | null; now: string; until: number }>(); readonly #big = new Set<string>();
  /** 日记第一次改、还没送出去是什么时候 */ readonly #writing = new Map<string, number>(); #hurry = false; /** 送出去以前，两边一样时的样子 */ readonly #bases = new Map<string, string | null>(); #lineage = new Lineage(); readonly #gotLine = new Map<string, string[]>();

  /** 连上以前不知道钟准不准，这时改的先记着，量准了再改时间 */ #early: Map<string, number> | null = new Map();
  /** 最近送出去的，断线重连时会原样发回来 */ readonly #echoed = new Map<string, number>(); /** 中转满了：图片先不送，别的照送 */ #noPics = false;

  constructor(home: Home, tools: Tools = {}) { this.#home = home; this.#tools = tools; this.#saved = home.store.syncSaved<Saved>(); if (this.#saved && this.#saved.knows !== KNOWS) { this.#saved.cursor = 0; this.#saved.knows = KNOWS; this.#save(); } if (this.#saved?.day) this.#day = this.#saved.day; this.#lineage = new Lineage(this.#saved?.lines); this.#rows = new Map(home.store.syncRows().map(r => [r.key, r])); }
  #clock() { return (this.#tools.clock ?? Date.now)() + this.#ahead; }

  get state(): SyncState {
    const s = this.#saved; if (!s) return SYNC_OFF; let left = 0, held = this.#big.size; for (const r of this.#rows.values()) { if (r.dirty && !this.#big.has(r.key) && this.#room(r.key)) left++; if (r.wait !== null && !r.dirty && partOf(r.key)[0] !== 'img') held++; }
    return { on: true, phase: this.#phase, host: s.host, ...(this.#why && { why: this.#why }), ...(s.last && { last: s.last }), left, held, devices: this.#devices, ...(s.invite && !s.make && { invite: true }) };
  }
  /** 给别的设备扫的 */
  get pair(): string | null { const s = this.#saved; return s && !s.make ? pairText(s.host, s.secret) : null; }
  /** 给朋友的邀请码。朋友用它另开一组，看不到这里的内容 */
  get invite(): string | null { const s = this.#saved; return s?.invite && !s.make ? inviteText(s.host, s.invite) : null; }
  /** 组里有手机。这台还没开过图时，手机的那份先等着，也算 */
  get phone(): boolean { for (const r of this.#rows.values()) if ((r.wait ?? r.value) !== null && r.key.startsWith('lay:phone|')) return true; return false; }
  #tell() { const now = JSON.stringify({ ...this.state, last: 0 }); if (now === this.#said) return; this.#said = now; this.on({ what: 'sync' }); }

  start() { if (this.#saved) { for (const r of this.#rows.values()) /* 自己写的也给：上次送出去的比现在的账新，说明账本被换成了旧的 */ if (isPaperKey(r.key) && r.value !== null) this.#home.paper?.take(r.key, r.value); this.#each ??= setInterval(() => this.#scanSoon(0), EVERY); void this.#connect(); } }
  /** 关软件前用，设置都留着 */
  close() { this.#drop(); clearTimeout(this.#soon); clearInterval(this.#each); this.#each = undefined; if (this.#saved && !this.#saved.fresh) this.#scan(); }
  /** 记一次。用完了是 false */
  #spend(what: 'puts' | 'connects'): boolean {
    const most = this.#tools.limits ?? LIMITS, day = Math.floor(Date.now() / (24 * HOUR)); if (this.#day.day !== day) this.#day = { day, puts: 0, connects: 0 };
    if (this.#day[what] >= (what === 'puts' ? most.day : most.connects)) return false; this.#day[what]++; if (this.#saved) { this.#saved.day = this.#day; this.#save(); } return true;
  }
  /** 今天的次数用完了：断开，过一小时再看 */
  #rest() { this.#drop(); this.#phase = 'waiting'; this.#why = 'busy'; clearTimeout(this.#retry); this.#retry = setTimeout(() => void this.#connect(), this.#tools.rest ?? HOUR); this.#tell(); }
  /** 从后台回来，马上连 */
  wake() { if (!this.#saved || this.#phase === 'stopped' || this.#why === 'busy') return; if (!this.#live || Date.now() - this.#heard > BEAT) { this.#tries = 0; void this.#connect(); } }
  /** 这台设备上有东西改了 */
  touch() { if (this.#saved) this.#scanSoon(this.#tools.soon ?? SOON); }

  /** 离开日记那一页：写了一半的也马上送 */
  hurry() { if (!this.#saved) return; this.#hurry = true; this.#scanSoon(0); }
  /** 日记还在写，先不送。不然一个字送一次，一天的次数很快就用完 */
  #calm(r: SyncRow): boolean { if (this.#hurry || !isJournalPart(r.key)) return false; const now = Date.now(), { idle, most } = this.#tools.calm ?? CALM; let first = this.#writing.get(r.key); if (first === undefined) this.#writing.set(r.key, first = now); return this.#clock() - r.at < idle && now - first < most; }

  /** 第一台设备：新建一组 */
  create(address: string, code: string): string { const host = relayHost(address); if (!host) return '中转地址不对，应该像 openmarket-relay.名字.workers.dev'; return this.#begin({ host, secret: newSecret(), cursor: 0, fresh: true, make: true, code: code.trim(), invite: code.trim() }); }
  /** 用朋友的中转，自己新建一组 */
  accept(text: string): string { const p = readInvite(text); return p ? this.#begin({ host: p.host, secret: newSecret(), cursor: 0, fresh: true, make: true, code: p.code }) : '邀请码不对，请重新完整复制'; }
  /** 后面的设备：用二维码里的内容加进去 */
  join(text: string): string { if (readInvite(text)) return '这是朋友给的邀请码，请选“用朋友的中转”，填在那里'; const p = readPair(text); return p ? this.#begin({ ...p, cursor: 0, fresh: true }) : '配对码不对，请重新扫一次或完整复制'; }
  #begin(s: Saved): string {
    if (this.#saved && this.#phase !== 'stopped') return '已经开着同步，请先断开'; const error = this.#tools.backup?.(); if (error) return `备份没有存成，所以没有开始同步：${error}`;
    this.#forget(); this.#saved = { ...s, knows: KNOWS }; this.#save(); this.start(); this.#tell(); return '';
  }
  #forget() { /* 换一组以后要自己再打开，免得密钥送到没想到的地方 */ this.#home.keys?.setShare(false); this.#drop(); clearTimeout(this.#soon); clearInterval(this.#each); this.#each = undefined; this.#saved = null; this.#rows.clear(); this.#echo.clear(); this.#big.clear(); this.#lineage.clear(); this.#bases.clear(); this.#writing.clear(); this.#echoed.clear(); this.#noPics = false; this.#why = undefined; this.#phase = 'off'; this.#tries = 0; this.#home.store.clearSync(); this.#home.paper?.clear?.(); }
  /** 只断开这台，内容都留着 */
  leave() { this.#forget(); this.#tell(); }
  /** 全部断开，中转上的内容也删掉。每台设备自己的内容都留着 */
  async end(): Promise<string> {
    const ws = this.#ws; if (!this.#live || !ws) return '现在没有连上中转，删不了上面的内容。连上以后再试，或者只断开这台设备';
    const gone = new Promise<boolean>(done => { const t = setTimeout(() => done(false), 8000); ws.addEventListener('close', () => { clearTimeout(t); done(true); }, { once: true }); }); ws.send(JSON.stringify({ t: 'end' }));
    if (!await gone) return '中转没有回应，请再试一次'; this.leave(); return '';
  }

  #save() { if (this.#saved) this.#saved.lines = this.#lineage.saved(); if (this.#saved) this.#home.store.saveSync(this.#saved); }
  #keep(rows: SyncRow[]) { for (const r of rows) this.#rows.set(r.key, r); this.#home.store.putSyncRows(rows); }
  #drop() { clearTimeout(this.#retry); clearTimeout(this.#later); clearInterval(this.#beat); const ws = this.#ws; this.#ws = undefined as never; this.#live = false; this.#devices = 0; this.#sent = null; this.#got = []; this.#gotAt.clear(); this.#gotLine.clear(); if (ws) try { ws.close(); } catch { /* 还没连上 */ } }
  #again() { this.#drop(); if (!this.#saved || this.#phase === 'stopped') return; this.#phase = 'waiting'; this.#retry = setTimeout(() => void this.#connect(), WAITS[Math.min(this.#tries++, WAITS.length - 1)]); this.#tell(); }

  async #connect() {
    const s = this.#saved; if (!s) return; this.#drop(); if (!this.#spend('connects')) return this.#rest(); this.#phase = 'connecting'; this.#why = undefined; this.#tell();
    let ws: WebSocket; try { this.#box = await Box.open(s.secret); if (this.#saved !== s || this.#ws) return; ws = new (this.#tools.Socket ?? WebSocket)(relayUrl(s.host, this.#box.room)); } catch { return this.#again(); }
    const opened = Date.now(); this.#ws = ws; this.#heard = opened;
    ws.onopen = () => { this.#heard = Date.now(); ws.send(JSON.stringify({ t: 'hi', token: this.#box!.token, since: s.cursor, ...(s.make && { make: true, code: s.code }) })); };
    ws.onclose = () => { if (this.#ws === ws) this.#turn = this.#turn.then(() => { if (this.#ws === ws) this.#again(); }); }; ws.onerror = () => { /* 后面一定有 close */ };
    ws.onmessage = e => { this.#heard = Date.now(); if (e.data === 'pong') return; this.#turn = this.#turn.then(async () => { if (this.#ws === ws) await this.#hear(JSON.parse(String(e.data)) as Heard); }).catch(err => { console.warn('同步出错', (err as Error).message); if (this.#ws === ws) this.#again(); }); };
    // 手机换了网络时，连接可能已经断了却没有通知
    this.#beat = setInterval(() => { /* 稳稳连了一阵才算好了，免得一连上就断时一秒重连一次 */ if (this.#live && Date.now() - opened > BEAT) this.#tries = 0; if (Date.now() - this.#heard > BEAT * 1.6) this.#again(); else if (ws.readyState === 1) ws.send('ping'); }, BEAT);
  }

  async #hear(m: Heard) {
    const s = this.#saved!, ws = this.#ws, /** 等的时候断过线：这一批不算收到，重连后会重新给 */ cut = () => this.#saved !== s || this.#ws !== ws;
    if (m.t === 'hi') { this.#ahead = m.now - (this.#tools.clock ?? Date.now)(); if (Math.abs(this.#ahead) < 1500) this.#ahead = 0; this.#retime(m.now); if (s.make) { delete s.make; delete s.code; this.#save(); } return; }
    if (m.t === 'who') { this.#devices = m.n; this.#tell(); return; }
    if (m.t === 'no' && m.why === 'full' && !this.#noPics && [...this.#rows.values()].some(r => r.dirty && r.value !== null && partOf(r.key)[0] === 'img')) { this.#noPics = true; console.warn('中转存满了，图片先不同步'); return this.#again(); }
    if (m.t === 'no') { if (m.why === 'clock') return this.#again(); if (m.why === 'busy') return this.#rest(); this.#drop(); this.#why = m.why; this.#phase = 'stopped'; this.#tell(); return; }
    if (m.t === 'ok') {
      if (this.#sent?.n === m.n) { const done: SyncRow[] = []; for (const [key, at] of this.#sent.at) { const r = this.#rows.get(key); if (r?.dirty && r.at === at) { done.push({ ...r, dirty: false, wait: null }); if (isJournalPart(key)) { this.#writing.delete(key); this.#bases.set(key, r.wait); } if (isPaperKey(key)) this.#home.paper?.sent?.(key); } } this.#keep(done); this.#sent = null; }
      if (m.seq > s.cursor) s.cursor = m.seq; s.last = Date.now(); this.#save(); this.#phase = 'ready'; await this.#push(); this.#tell(); return;
    }
    // 有一条解不开就跳过它，别的照样用
    for (const i of m.items) try { const c = await this.#box!.unseal(i); if (cut()) return; this.#got.push(c); this.#gotAt.set(c.key, c.at); if (isLine(c.line)) this.#gotLine.set(c.key, c.line); else this.#gotLine.delete(c.key); } catch { console.warn('有一条同步内容打不开，跳过了'); }
    if (cut()) return;
    if (!m.done && s.fresh) return this.#ws!.send(JSON.stringify({ t: 'more', since: m.seq }));
    await this.#pictures(); if (cut()) return; this.#take(); if (m.seq !== undefined && m.seq > s.cursor) s.cursor = m.seq; if (!m.done) { this.#save(); return this.#ws!.send(JSON.stringify({ t: 'more', since: m.seq })); }
    this.#live = true; s.last = Date.now(); this.#save(); this.#phase = 'ready'; this.#home.ready?.(); this.#scan(); await this.#push(); this.#tell();
  }

  /** 量准以后，把以前记的时间改对：钟快的不能写成以后，钟慢的补上差的那一段 */
  #retime(now: number) {
    const moved: SyncRow[] = []; for (const r of this.#rows.values()) if (r.dirty) { const at = this.#early?.get(r.key) === r.at && this.#ahead > 0 ? Math.min(now, r.at + this.#ahead) : Math.min(now, r.at); if (at !== r.at) moved.push({ ...r, at }); } this.#early = null; if (moved.length) this.#keep(moved);
  }

  /** 收到的图片一段一段拼好，存进这台设备 */
  async #pictures() {
    const pics = this.#got.filter(c => partOf(c.key)[0] === 'img'); if (!pics.length) return; this.#got = this.#got.filter(c => partOf(c.key)[0] !== 'img');
    this.#keep(pics.map(c => ({ key: c.key, value: c.value === null ? null : 'x', at: this.#gotAt.get(c.key)!, dirty: false, wait: c.value })));
    for (const id of new Set(pics.map(c => partOf(c.key)[1].split('|')[0]!))) {
      const parts = [...this.#rows.values()].filter(r => r.key.startsWith(`img:${id}|`)).sort((a, b) => Number(a.key.split('|')[1]) - Number(b.key.split('|')[1])), most = Number(parts[0]?.key.split('|')[2]); if (parts.length !== most || parts.some(p => p.wait === null)) continue;
      const all = parts.map(p => toBytes(p.wait!)); try { if (await this.#tools.images?.put(Buffer.concat(all)) !== id) throw new Error('图片内容不对'); } catch (e) { console.warn('有一张图片没有同步过来', (e as Error).message); } this.#keep(parts.map(p => ({ ...p, wait: null })));
    }
  }

  /** 把收到的放进来。这里刚改过、比收到的还新的，以这里的为准 */
  #take() {
    const s = this.#saved!, { store } = this.#home, got = new Map(this.#got.map(c => [c.key, c.value])), at = new Map(this.#gotAt), lines = new Map(this.#gotLine); this.#got = []; this.#gotAt.clear(); this.#gotLine.clear();
    // 先看自己写的账是不是比别处的旧，再送自己的，不能先拿旧的盖掉新的
    for (const [key, value] of got) if (isPaperKey(key) && !foreign(key, this.#home)) this.#home.paper?.take(key, value); if (!s.fresh) this.#scan();
    // 这里更晚的一份已经送出去、或者正在路上：中转会用它盖掉收到的这份。所以合完一定要再送一次，时间比它还晚
    const again = new Map<string, number>(), passed = (row: SyncRow, t: number) => { const out = Math.max(this.#sent?.at.get(row.key) ?? 0, row.dirty ? 0 : row.at); if (out >= t) again.set(row.key, Math.max(out, row.at)); };
    const mine = collect(this.#home), changes: Change[] = [], theirs = new Map<string, string | null>();
    for (const [key, value] of got) {
      const row = this.#rows.get(key), t = at.get(key)!;
      if (s.fresh) { const have = mine.get(key); if (value === null) { this.#rows.set(key, { key, value: null, at: t, dirty: false, wait: null }); continue; } changes.push({ key, value: have === undefined || have === value ? value : meet(key, have, value) }); theirs.set(key, value); continue; }
      // 是这台自己送出去的那版，回音丢了又发回来：记成两边一样时的样子，这以后在这里改的还算数
      if (row?.dirty && this.#echoed.get(key) === t && !isJournalPart(key) && !isPaperKey(key)) { if (partOf(key)[0] === 'list') this.#keep([{ ...row, wait: value }]); continue; }
      // 两边断网时都改过同一张自选表，一个一个品种合起来，哪边的都不丢
      if (row?.dirty && value !== null && row.value !== null && row.value !== value && partOf(key)[0] === 'list') { changes.push({ key, value: mergeList(row.wait, row.value, value, row.at > t) }); theirs.set(key, value); passed(row, t); continue; }
      // 日记看来历：对方照着这边这份改的就用对方的；对方那份这边早就合进来了就留这边的；各写各的就合起来
      const line = lines.get(key), met = isJournalPart(key) && row && value !== null && row.value !== null && row.value !== value ? this.#lineage.meet(key, row.value, value, line) : null; if (isJournalPart(key) && value !== null) this.#lineage.add(key, value, line);
      if (met?.kind === 'mine' && !row!.dirty && row!.at > t) continue;
      if (met && met.kind !== 'theirs') { const mineNow = met.kind === 'mine' ? row!.value! : met.value; changes.push({ key, value: mineNow }); theirs.set(key, value); if (mineNow !== value) again.set(key, Math.max(t, row!.at, this.#sent?.at.get(key) ?? 0)); continue; }
      if (met) { changes.push({ key, value }); theirs.set(key, value); passed(row!, t); continue; }
      // 看不出来历的（旧版送来的），写的字也都留着。这边已经送完、收到的却比这边早，说明是两台同时写的，也要合；比这边晚的是看过这边以后改的，照它的
      if (isJournalPart(key) && row && value !== null && row.value !== null && row.value !== value && (row.dirty || t <= row.at)) { changes.push({ key, value: mergeJournal(key, row.dirty ? row.wait : this.#bases.get(key) ?? null, row.value, value) }); theirs.set(key, value); passed(row, t); continue; }
      // 从头重取时，处理过的不用再放一次；以前的版本不认识、丢掉的才放
      if (row && (row.at > t || row.at === t && (row.value !== null || row.wait !== null || value === null))) continue; changes.push({ key, value }); theirs.set(key, value);
    }
    // 这台设备原来自己布置过的图组，另存成一组，不会不见
    const own = s.fresh ? extraTabs(store, theirs) : [];
    if (changes.length) this.#put(changes, theirs, at, mine, again); if (own.length && addTabs(store, own)) this.on({ what: 'page' });
    if (s.fresh) { store.putSyncRows([...this.#rows.values()]); s.fresh = false; this.#save(); }
  }
  #put(changes: Change[], theirs: ReadonlyMap<string, string | null>, at: ReadonlyMap<string, number>, was: ReadonlyMap<string, string>, again?: ReadonlyMap<string, number>) {
    const { held, told } = apply(this.#home, changes, this.#saved?.fresh), now = collect(this.#home), rows: SyncRow[] = [];
    for (const { key, value } of changes) {
      const have = now.get(key) ?? null, merged = value !== theirs.get(key), until = Date.now() + ECHO;
      // 合在一起的和别处的不一样，记成别处的，等一下就会当成改动送出去
      rows.push({ key, value: /* 模拟交易各写各的，记成别处的样子，和自己的不一样时会再送一次 */ isPaperKey(key) ? value : /* 密钥本身不写进数据库，只记着收到过 */ partOf(key)[0] === 'key' ? this.#home.kind === 'phone' ? value === null ? null : 'x' : merged ? 'x' : have : held.has(key) ? have : merged ? theirs.get(key)! : foreign(key, this.#home) ? value : have, at: at.get(key)!, dirty: false, wait: held.has(key) ? value : null });
      if (have !== null && have !== was.get(key) && ['tab', 'lay', 'tabs', 'page'].includes(partOf(key)[0])) this.#echo.set(key, { was: was.get(key) ?? null, now: have, until });
    }
    for (const r of rows) { const late = again?.get(r.key); if (late !== undefined && !held.has(r.key)) Object.assign(r, { value: now.get(r.key) ?? null, at: Math.max(this.#clock(), late + 1), dirty: true, wait: theirs.get(r.key) ?? null }); }
    this.#keep(rows); for (const what of rename(this.#home.store)) told.push({ what }); for (const t of told) this.on(t);
  }

  #scanSoon(ms: number) { clearTimeout(this.#soon); this.#soon = setTimeout(() => { if (!this.#saved || this.#saved.fresh) return; this.#turn = this.#turn.then(async () => { if (!this.#saved) return; this.#wait(); this.#scan(); await this.#push(); this.#tell(); }).catch(e => console.warn('同步出错', (e as Error).message)); }, ms); }
  /** 以前没放进去的再试一次，比如品种列表那时还没取到 */
  #wait() { const rows = [...this.#rows.values()].filter(r => r.wait !== null && !r.dirty && partOf(r.key)[0] !== 'img'); if (!rows.length) return; this.#scan(); const left = rows.filter(r => !this.#rows.get(r.key)!.dirty); if (left.length) this.#put(left.map(r => ({ key: r.key, value: r.wait })), new Map(left.map(r => [r.key, r.wait])), new Map(left.map(r => [r.key, r.at])), collect(this.#home)); }
  /** 找出这台设备上改了什么，记上时间 */
  #scan() {
    let mine = collect(this.#home); const now = Date.now(), back: Change[] = [];
    for (const [key, e] of this.#echo) { if (now > e.until) { this.#echo.delete(key); continue; } const have = mine.get(key) ?? null; if (have === e.was && have !== e.now) back.push({ key, value: e.now }); }
    if (back.length) { const { told } = apply(this.#home, back); for (const t of told) this.on(t); mine = collect(this.#home); }
    const rows: SyncRow[] = [], change = (key: string, value: string | null) => { const r = this.#rows.get(key); rows.push({ key, value, at: Math.max(this.#clock(), (r?.at ?? 0) + 1), dirty: true, /* 自选表和日记记着上次两边一样时的样子，合并时要用 */ wait: r && (partOf(key)[0] === 'list' || isJournalPart(key)) ? r.dirty ? r.wait : r.value : null }); };
    for (const [key, value] of mine) if (this.#rows.get(key)?.value !== value) change(key, value); for (const [key, r] of this.#rows) if (r.value !== null && !mine.has(key) && !foreign(key, this.#home)) change(key, null);
    for (const r of rows) this.#early?.set(r.key, r.at); this.#unused(mine);
    for (const r of rows) if (isJournalPart(r.key) && !this.#lineage.of(r.key).length) this.#lineage.add(r.key, r.wait); if (rows.length) this.#keep(rows);
  }

  /** 已经没有画线在用的图片，过一阵从中转上删掉，不然迟早会满。这台设备上的原图还在，撤销时会再送 */
  #unused(mine: ReadonlyMap<string, string>) {
    const old = [...this.#rows.values()].filter(r => r.value !== null && !r.dirty && partOf(r.key)[0] === 'img' && this.#clock() - r.at > UNUSED); if (!old.length) return; const used = new Set<string>(), see = (v: string | null) => { for (const [, id] of (v ?? '').matchAll(/"image":"([^"]+)"/g)) used.add(id!); };
    for (const [k, v] of mine) if (partOf(k)[0] === 'draw') see(v); for (const r of this.#rows.values()) if (partOf(r.key)[0] === 'draw') { see(r.value); see(r.wait); }
    const gone = old.filter(r => !used.has(partOf(r.key)[1].split('|')[0]!)).map(r => ({ ...r, value: null, wait: null, at: this.#clock(), dirty: true })); if (gone.length) this.#keep(gone);
  }

  /** 模拟交易今天还能不能送。指令和回执多留一些 */
  #room(key: string) { if (!isPaperKey(key)) return true; const most = { ...LIMITS, ...this.#tools.limits }, used = this.#day.day === Math.floor(Date.now() / (24 * HOUR)) ? this.#day.paper ?? 0 : 0; return used < most.paper + (paperRank(key) === 0 ? most.urgent : 0); }
  /** 一批一批送，上一批有了回音再送下一批 */
  async #push() {
    const ws = this.#ws; if (!this.#live || this.#sent || !ws || ws.readyState !== 1) return; await this.#cut();
    const dirty = [...this.#rows.values()].filter(r => r.dirty && !this.#big.has(r.key) && this.#room(r.key) && !this.#calm(r) && !(this.#noPics && r.value !== null && partOf(r.key)[0] === 'img')).sort((a, b) => /* 指令和回执最先，不能被图片挡住 */ Number(isPaperKey(b.key) && !paperRank(b.key)) - Number(isPaperKey(a.key) && !paperRank(a.key)) || Number(partOf(b.key)[0] === 'img') - Number(partOf(a.key)[0] === 'img') || a.at - b.at), items: Sealed[] = [], at = new Map<string, number>(); let size = 0;
    for (const r of dirty) {
      const i = await this.#box!.seal(r.key, partOf(r.key)[0] === 'img' && r.value !== null ? await this.#piece(r.key) : partOf(r.key)[0] === 'key' && r.value !== null ? this.#home.keys?.wire(partOf(r.key)[1]) ?? null : r.value, r.at, isJournalPart(r.key) ? this.#lineage.of(r.key) : undefined); if (i.v.length > ITEM) { this.#big.add(r.key); continue; }
      if (items.length && (size + i.v.length > BATCH || items.length >= 1000)) break; items.push(i); at.set(r.key, r.at); if (isJournalPart(r.key) && r.value !== null) this.#lineage.add(r.key, r.value); size += i.v.length;
    }
    if (!items.length) { this.#hurry = false; return; } if (this.#ws !== ws || !this.#live) return;
    const now = Date.now(); this.#minute = this.#minute.filter(t => now - t < 60_000); const most = (this.#tools.limits ?? LIMITS).minute, last = this.#minute.at(-1) ?? 0, wait = this.#minute.length >= most ? 60_000 - (now - this.#minute[0]!) : this.#minute.length >= most / 2 ? GAP - (now - last) : 0;
    if (wait > 0) { clearTimeout(this.#later); this.#later = setTimeout(() => this.#scanSoon(0), wait); return; }
    if (!this.#spend('puts')) return this.#rest(); if ([...at.keys()].some(isPaperKey)) this.#day.paper = (this.#day.paper ?? 0) + 1; this.#minute.push(now); for (const [k, t] of at) this.#echoed.set(k, t); this.#sent = { n: ++this.#n, at }; ws.send(JSON.stringify({ t: 'put', n: this.#n, items }));
  }
  /** 要送的画线里有图片，图片也切成几段一起送 */
  async #cut() {
    for (const r of [...this.#rows.values()]) {
      if (!r.dirty || !r.value || partOf(r.key)[0] !== 'draw') continue; const { image } = JSON.parse(r.value) as { image?: string }; if (!image || [...this.#rows.values()].some(x => x.value !== null && x.key.startsWith(`img:${image}|`))) continue;
      const got = await this.#tools.images?.get(image); if (!got) continue; const n = Math.ceil(got.body.length / PIECE); this.#keep(Array.from({ length: n }, (_, i) => ({ key: `img:${image}|${i}|${n}`, value: 'x', at: this.#clock(), dirty: true, wait: null })));
    }
  }
  async #piece(key: string) { const [id, i] = partOf(key)[1].split('|'), got = await this.#tools.images?.get(id!); return got ? toText(got.body.subarray(Number(i) * PIECE, (Number(i) + 1) * PIECE)) : null; }
}
