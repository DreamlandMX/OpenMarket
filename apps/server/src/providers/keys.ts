import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { KEY_HOUSES, type KeyId, type KeyState } from '@om/shared';
import type { FetchOpts } from './http.ts';

const MIN = 60_000, DAY = 864e5;
/** 换到别家以后先稳定用这么久，不来回跳 */
const HOLD = 2 * MIN;
/** 密钥不对；没有这个品种；这一分钟用满；今天用满；连不上 */
export type Fault = 'key' | 'none' | 'minute' | 'day' | 'down';
/** 这一家现在用不了，可以换下一家 */
export class Away extends Error { readonly fault: Fault; constructor(fault: Fault, text: string) { super(text); this.fault = fault; } }

interface Kept { key: string; secret?: string; minute?: number; daily?: number; /** 密钥要放在网址里才认 */ inUrl?: true; /** 什么时候填的。同步时靠它看有没有换过 */ rev?: number; used?: { day: number; n: number } }
interface House {
  url: string; minute: number; daily?: number; rule: RegExp; head(k: Kept): Record<string, string>; /** 只能把密钥放在网址里的 */ query?(k: Kept): Record<string, string> | undefined;
  judge(status: number, body: any): Fault | undefined; /** 填密钥时问一次这个 */ test: string; /** 从回答里看套餐 */ plan?(body: any): Partial<Kept>;
}
const byStatus = (s: number): Fault | undefined => s === 401 ? 'key' : s === 403 || s === 402 || s === 404 || s === 422 || s === 400 ? 'none' : s === 429 ? 'minute' : s >= 300 ? 'down' : undefined;
/** 各家怎么问、怎么看回答。只用它们的免费额度 */
const HOUSES: Record<KeyId, House> = {
  alpaca: { url: 'https://data.alpaca.markets', minute: 200, rule: /^[A-Za-z0-9]{16,64}$/, head: k => ({ 'APCA-API-KEY-ID': k.key, 'APCA-API-SECRET-KEY': k.secret ?? '' }), judge: byStatus, test: '/v2/stocks/snapshots?symbols=AAPL&feed=iex' },
  twelve: {
    url: 'https://api.twelvedata.com', minute: 8, daily: 800, rule: /^[A-Za-z0-9]{16,64}$/, head: k => ({ authorization: `apikey ${k.key}` }), test: '/api_usage',
    judge: (s, b) => { const code = b?.code ?? s; return code === 429 ? /day/i.test(b?.message ?? '') ? 'day' : 'minute' : /no data|not found/i.test(b?.message ?? '') && code !== 401 ? 'none' : byStatus(code); },
    plan: u => { const daily = u.plan_daily_limit ?? (!u.plan_category || u.plan_category === 'basic' ? 800 : 0); return { minute: u.plan_limit > 0 ? u.plan_limit : 8, daily, used: { day: 0, n: u.daily_usage ?? 0 } }; },
  },
  massive: { url: 'https://api.massive.com', minute: 5, rule: /^[A-Za-z0-9_]{16,64}$/, head: k => ({ authorization: `Bearer ${k.key}` }), judge: byStatus, test: '/v2/aggs/ticker/AAPL/prev' },
  fmp: { url: 'https://financialmodelingprep.com', minute: 30, daily: 250, rule: /^[A-Za-z0-9]{16,64}$/, head: (k): Record<string, string> => k.inUrl ? {} : { apikey: k.key }, query: k => k.inUrl ? { apikey: k.key } : undefined, judge: (s, b) => s === 429 || /limit reach/i.test(b?.['Error Message'] ?? '') ? 'day' : byStatus(s), test: '/stable/quote?symbol=AAPL' },
  alpha: {
    url: 'https://www.alphavantage.co', minute: 5, daily: 25, rule: /^[A-Za-z0-9]{8,64}$/, head: () => ({}), query: k => ({ apikey: k.key }), test: '/query?function=TIME_SERIES_DAILY&symbol=AAPL',
    judge: (s, b) => { const said = String(b?.Information ?? b?.Note ?? ''); return b?.['Error Message'] ? /apikey/i.test(b['Error Message']) ? 'key' : 'none' : said ? /per second|per minute/i.test(said) ? 'minute' : 'day' : byStatus(s); },
  },
  oanda: { url: 'https://api-fxpractice.oanda.com', minute: 1200, rule: /^[A-Za-z0-9-]{20,100}$/, head: k => ({ authorization: `Bearer ${k.key}`, 'accept-datetime-format': 'UNIX' }), judge: byStatus, test: '/v3/accounts' },
};
const nameOf = (id: KeyId) => KEY_HOUSES.find(h => h.id === id)!.name;

/** 一家的密钥、次数和现在能不能用 */
export class Meter {
  readonly id: KeyId; readonly name: string; readonly #house: House; readonly #keys: Keys; #minute = { at: 0, n: 0 }; /** 到什么时候才能再用 */ cool = 0; fault: Fault | undefined; /** 连着几次不行 */ #bad = 0; #trying = false;
  /** solo：没有别家可以换，缓一会儿就再试 */ readonly #solo: boolean;
  constructor(id: KeyId, keys: Keys, solo = !KEY_HOUSES.find(h => h.id === id)!.stock) { this.#solo = solo; this.id = id; this.name = nameOf(id); this.#house = HOUSES[id]; this.#keys = keys; }
  get #kept() { return this.#keys.kept(this.id); }
  get on() { return !!this.#kept; }
  /** 现在能不能用 */
  get free() { return this.on && this.fault !== 'key' && this.#keys.now() >= this.cool; }
  /** 还在用不了的时候，是为什么 */
  get stuck(): Fault | undefined { return this.fault === 'key' || this.#keys.now() < this.cool ? this.fault : undefined; }
  /** 该恢复了，但还没试过是不是真的好了。有别家可用时先不换回来 */
  get doubt() { return this.free && this.fault !== undefined; }
  /** 悄悄试一次，好了才换回来 */
  async probe() { if (this.#trying || !this.doubt) return; this.#trying = true; try { await this.ask(this.#house.test, { keep: .1 }); } catch (e) { if (e instanceof Away && e.fault === 'none') this.#well(); } finally { this.#trying = false; } }
  #well() { this.#bad = 0; if (!this.fault) return; this.fault = undefined; this.cool = 0; this.#keys.tell(); }
  get #today() { return Math.floor(this.#keys.now() / DAY); }
  get daily() { return this.#kept?.daily ?? this.#house.daily ?? 0; }
  get used() { const u = this.#kept?.used; return u?.day === this.#today ? u.n : 0; }
  get left() { return this.daily ? Math.max(0, this.daily - this.used) : Infinity; }
  get most() { return this.#kept?.minute ?? this.#house.minute; }
  /** 这一分钟还能问几次 */
  get room() { const at = Math.floor(this.#keys.now() / MIN); if (this.#minute.at !== at) this.#minute = { at, n: 0 }; return this.most - this.#minute.n; }
  state(): KeyState { const stuck = this.stuck; return { id: this.id, on: this.on, used: this.used, minute: this.most, ...(this.daily && { daily: this.daily }), resets: (this.#today + 1) * DAY, ...(stuck && { stuck, ...(stuck !== 'key' && { until: this.cool }) }) }; }
  reset() { this.#bad = 0; this.cool = 0; this.fault = undefined; this.#minute = { at: 0, n: 0 }; }
  /** 记下用不了，别的地方就会换下一家 */
  #rest(fault: Fault) {
    const now = this.#keys.now(), hold = this.#solo || this.#keys.states().filter(k => k.on && KEY_HOUSES.find(h => h.id === k.id)!.stock).length < 2 ? MIN / 4 : Math.min(30 * MIN, HOLD * 2 ** this.#bad++); this.fault = fault; this.cool = fault === 'key' ? Infinity : fault === 'day' ? this.id === 'twelve' ? (this.#today + 1) * DAY : now + 6 * 36e5 : fault === 'minute' ? Math.max((Math.floor(now / MIN) + 1) * MIN, now + hold) : now + hold;
    if (fault === 'day' && this.daily) this.#spend(Infinity); this.#keys.tell();
  }
  #spend(n: number) { const k = this.#kept; if (!k || !this.daily) return; k.used = { day: this.#today, n: Math.min(this.daily, this.used + n) }; this.#keys.soon(); }
  why(fault: Fault): string { return fault === 'key' ? `${this.name} 不认这个密钥，请到设置的“数据密钥”里重新填` : fault === 'none' ? `${this.name} 没有这个品种或周期` : fault === 'minute' ? `${this.name} 这一分钟用满了` : fault === 'day' ? `${this.name} 今天用满了` : `连不上 ${this.name}`; }
  /** 问一次。keep 是后台的事要给打开图留的比例。用满或连不上时记下来，抛出 Away */
  async ask(path: string, { keep = 0, signal, background, quiet }: FetchOpts & { keep?: number } = {}): Promise<any> {
    const spare = background ? .5 : quiet ? .3125 : keep, mine = !spare, floor = mine ? 0 : Math.min(2, Math.floor(this.most / 4));
    for (;;) {
      signal?.throwIfAborted(); if (!this.on) throw new Away('key', `还没有填 ${this.name} 的密钥`); if (!this.free) throw new Away(this.fault ?? 'down', this.why(this.fault ?? 'down'));
      if (this.left <= (this.daily && spare * this.daily)) { if (mine) { this.#rest('day'); throw new Away('day', this.why('day')); } throw new Error(`${this.name} 今天剩的次数不多，留给打开图用`); }
      if (this.room > floor) break; const wait = (this.#minute.at + 1) * MIN - this.#keys.now() + 200;
      if (mine && wait > 8000) { this.#rest('minute'); throw new Away('minute', this.why('minute')); } await new Promise(r => setTimeout(r, Math.min(wait, 1000)));
    }
    this.#minute.n++; this.#spend(1); let got: { fault: Fault | undefined; body: any };
    try { got = await this.#get(path, this.#kept!, signal); } catch (e) { if (signal?.aborted) throw e; got = { fault: 'down', body: null }; }
    if (!got.fault) { this.#well(); return got.body; }
    if (got.fault !== 'none') this.#rest(got.fault); throw new Away(got.fault, this.why(got.fault));
  }
  async #get(path: string, k: Kept, signal?: AbortSignal): Promise<{ fault: Fault | undefined; body: any }> {
    // 能放在请求头里的都放请求头，网址和日志里没有密钥
    const more = this.#house.query?.(k), url = this.#keys.urlOf(this.id, this.#house.url) + path + (more ? `${path.includes('?') ? '&' : '?'}${new URLSearchParams(more)}` : ''), stop = AbortSignal.timeout(20_000);
    const r = await this.#keys.fetch(url, { redirect: 'error', headers: { ...this.#house.head(k), ...(!this.#keys.web && { 'user-agent': 'OpenMarket/1.0' }) }, signal: signal ? AbortSignal.any([signal, stop]) : stop }), body = await r.json().catch(() => null); return { body, fault: this.#house.judge(r.status, body) ?? (body ? undefined : 'down') };
  }
  /** 先拿去问一次，对的才存下。返回哪里不对，空的是好了 */
  async fill(key: string, secret = ''): Promise<string> {
    const k: Kept = { key: key.trim(), ...(KEY_HOUSES.find(h => h.id === this.id)!.two && { secret: secret.trim() }) }; if (!this.#house.rule.test(k.key)) return `密钥不对，要从 ${this.name} 完整复制，只有字母和数字`; if (k.secret !== undefined && !/^[A-Za-z0-9/+=]{20,100}$/.test(k.secret)) return '第二串 Secret 不对，要完整复制';
    let got: Awaited<ReturnType<Meter['ask']>>; try { got = await this.#get(this.#house.test, k); if (got.fault === 'key' && this.id === 'fmp') { k.inUrl = true; got = await this.#get(this.#house.test, k); } } catch { return `连不上 ${this.name}，密钥没有存，过一会儿再试`; }
    // 403 也是不认。今天的次数用完了说明密钥是对的
    if (got.fault === 'key' || got.fault === 'none') return `${this.name} 不认这个密钥，检查有没有复制完整`; if (got.fault === 'down') return `连不上 ${this.name}，密钥没有存，过一会儿再试`;
    const had = this.#kept, plan = got.fault ? {} : this.#house.plan?.(got.body) ?? {}, n = Math.max(had?.key === k.key ? this.used : 0, plan.used?.n ?? 1); Object.assign(k, plan); if (this.daily || k.daily) k.used = { day: this.#today, n }; this.reset(); this.#keys.keep(this.id, k); if (got.fault) this.#rest(got.fault); return '';
  }
}

/** 同步时传的名字：各家的编号，first 是先用哪家 */
const FIRST = 'first';
interface Saved { keys: Partial<Record<KeyId, Kept>>; /** 先用哪一家 */ first?: KeyId; /** 加密同步到手机 */ share?: true; picked: { c: string; n: string }[] }
/** 各家的密钥，都在本机单独的一个文件里，不进备份，也不再发给页面。打开“同步到手机”以后才加密送到自己的手机 */
export class Keys {
  readonly now: () => number; readonly fetch: typeof fetch; readonly #file: string | undefined; readonly #base: string | undefined; readonly #heard = new Set<() => void>(); #saved: Saved = { keys: {}, picked: [] }; #later: NodeJS.Timeout | undefined; readonly #all = new Map<KeyId, Meter>();
  /** 手机网页里用：浏览器不让改 user-agent，FMP 也只认放在网址里的 */ readonly web: boolean;
  /** base 只在测试时用：各家都换成本机的 base/名字 */
  constructor(file?: string, { now = Date.now, get = fetch, base, web = false }: { now?: () => number; get?: typeof fetch; base?: string | undefined; web?: boolean } = {}) {
    this.web = web; this.#file = file; this.now = now; /* 浏览器不让把 fetch 挂在别的东西上叫 */ this.fetch = (...a) => get(...a); this.#base = base; for (const { id } of KEY_HOUSES) this.#all.set(id, new Meter(id, this));
    if (file) try {
      const v = JSON.parse(readFileSync(file, 'utf8')) as Saved & Kept, list = Array.isArray(v.picked) ? v.picked.filter(p => typeof p?.c === 'string' && typeof p.n === 'string') : [];
      // 0.2.7 只有 Twelve Data 一家
      const keys = v.keys && typeof v.keys === 'object' ? v.keys : typeof v.key === 'string' ? { twelve: { key: v.key, ...(v.minute && { minute: v.minute }), daily: v.daily ?? 0, ...(v.used && { used: v.used }) } } : {};
      this.#saved = { keys: Object.fromEntries(Object.entries(keys).filter(([id, k]) => this.#all.has(id as KeyId) && typeof k?.key === 'string')), ...(this.#all.has(v.first as KeyId) && { first: v.first! }), ...(v.share === true && { share: true as const }), picked: list };
    } catch { /* 第一次用，还没有 */ }
  }
  meter(id: KeyId) { return this.#all.get(id)!; }
  kept(id: KeyId) { return this.#saved.keys[id]; }
  urlOf(id: KeyId, url: string) { return this.#base ? `${this.#base}/${id}` : url; }
  get first() { return this.#saved.first; }
  get picked() { return this.#saved.picked; }
  pick(p: { c: string; n: string }) { this.#saved.picked = [...this.#saved.picked, p]; this.write(); }
  prefer(id: KeyId | undefined) { if (id) this.#saved.first = id; else delete this.#saved.first; this.write(); this.tell(); }
  keep(id: KeyId, k: Kept) { this.#saved.keys[id] = { ...k, rev: this.now() }; this.write(); this.tell(); }
  drop(id: KeyId) { delete this.#saved.keys[id]; if (this.#saved.first === id) delete this.#saved.first; this.meter(id).reset(); this.write(); this.tell(); }
  // ---- 同步到手机 ----
  get share() { return !!this.#saved.share; }
  setShare(on: boolean) { if (on === this.share) return; if (on) this.#saved.share = true; else delete this.#saved.share; this.write(); }
  /** 要同步的有哪些。这里只给出改动的时间，密钥本身等到加密时才拿 */
  marks(): [string, string][] { if (!this.share) return []; const { keys, first } = this.#saved; return [...Object.entries(keys).map(([id, k]): [string, string] => [id, String(k.rev ?? 1)]), ...(first ? [[FIRST, JSON.stringify(first)] as [string, string]] : [])]; }
  /** 真正送出去的内容。用了多少次是每台设备自己的，不送 */
  wire(name: string): string | null { if (!this.share) return null; if (name === FIRST) return this.first ? JSON.stringify(this.first) : null; const k = this.kept(name as KeyId); if (!k) return null; const { used: _, rev: __, ...rest } = k; return JSON.stringify(rest); }
  /** 手机收到电脑送来的。返回有没有变 */
  take(name: string, value: string | null): boolean {
    if (name === FIRST) { const id = value === null ? undefined : JSON.parse(value) as KeyId; if (id === this.first || id && !this.#all.has(id)) return false; this.prefer(id); return true; }
    const id = name as KeyId; if (!this.#all.has(id)) return false; if (value === null) { if (!this.kept(id)) return false; this.drop(id); return true; }
    const v = JSON.parse(value) as Partial<Kept> | null; if (typeof v?.key !== 'string' || !HOUSES[id].rule.test(v.key)) return false; const num = (n: unknown) => typeof n === 'number' && n >= 0 && Number.isFinite(n), had = this.kept(id);
    const next: Kept = { key: v.key, ...(typeof v.secret === 'string' && { secret: v.secret }), ...(num(v.minute) && { minute: v.minute! }), ...(num(v.daily) && { daily: v.daily! }), ...((v.inUrl === true || this.web && id === 'fmp') && { inUrl: true as const }), ...(had?.key === v.key && had.used && { used: had.used }) };
    this.meter(id).reset(); this.keep(id, next); return true;
  }
  /** 看过的股票两边都要有，不然自选里的那几只另一边认不出来 */
  known(c: string, n: string): boolean { if (!/^[A-Z]{1,5}(\.[A-Z])?$/.test(c) || !n || n.length > 200 || this.#saved.picked.length >= 2000 || this.picked.some(p => p.c === c)) return false; this.pick({ c, n }); return true; }
  states() { return [...this.#all.values()].map(m => m.state()); }
  /** 哪一家能不能用变了 */
  onChange(f: () => void) { this.#heard.add(f); }
  tell() { this.#heard.forEach(f => f()); }
  write() { clearTimeout(this.#later); this.#later = undefined; if (!this.#file) return; mkdirSync(dirname(this.#file), { recursive: true }); writeFileSync(`${this.#file}.new`, JSON.stringify(this.#saved)); renameSync(`${this.#file}.new`, this.#file); }
  soon() { this.#later ??= setTimeout(() => { try { this.write(); } catch (e) { console.warn('数据密钥的次数没有存下', (e as Error).message); } }, 3000).unref(); }
  stop() { if (this.#later) try { this.write(); } catch { /* 正在退出 */ } }
}
