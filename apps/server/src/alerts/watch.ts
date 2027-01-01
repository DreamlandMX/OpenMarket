import { houseOf, alertText, isUsStock, priceText, isOrders, compute, crossed, drawnKey, edgesAt, intervalMs, isFlat, isMixed, isZone, LOW_LINE, MAX_LIST_ALERTS, MAX_LIST_WATCHED, placer, TOP_LINE, type AlertRule, type Drawing, indicatorOf, inHours, isEvent, meets, isPair, MAX_ALERTS, MAX_SCRIPT_ALERTS, needsScript, nextTime, outside, pieceOf, PRICE_LINE, providersOf, rulesOf, seriesOf, SOURCE_LINE, type Alert, type AlertEvent, type AlertInput, type Candle, type Instrument, type Interval, type Piece, type SymbolId, type Tone } from '@om/shared';
import type { Store } from '../db/store.ts';
import type { Market } from '../market/market.ts';
import type { Notify } from './notify.ts';
import type { Speaker } from './sound.ts';
import type { Away } from './outside.ts';
import type { Outcome, Runner } from './script.ts';

/** 收盘后等一会儿，让最后几笔成交到齐 */
const SETTLE = 2000, RETRY = 10_000, KEEP = 4000, /** 隔这么久没动静，是电脑睡过去了 */ NAP = 30_000, /** 补查指标时最多往回看几根 */ BACK = 300, /** 一次补报超过几条就合成一条通知 */ MANY = 3;
const clockText = (t: number) => { const d = new Date(t), two = (n: number) => String(n).padStart(2, '0'); return `${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`; };
const need = (a: Alert, every = a.interval) => Math.max(3, ...rulesOf(a).filter(r => (r.every ?? a.interval) === every).map(r => (pieceOf(r)?.orders ? KEEP : pieceOf(r) ? 2000 : r.kind === 'drawing' ? reach(a, r) : r.kind === 'price' ? 3 : 1000) + (r.kind === 'script' || r.kind === 'drawing' ? 0 : r.bars ?? 0)));
/** 除了提醒自己的周期，还要看哪几个周期 */
const othersOf = (a: Pick<Alert, 'interval' | 'rule' | 'also'>) => [...new Set(rulesOf(a).flatMap(r => r.every && r.every !== a.interval ? [r.every] : []))];
type Drawn = Extract<AlertRule, { kind: 'drawing' }>;
/** 斜线要从画的地方数起，才知道现在在哪个高度。太早的只往回数 3000 根，再往前按时间估算 */
const reach = (a: Alert, r: Drawn) => isFlat(r.tool) ? 3 : Math.min(3000, Math.max(3, Math.ceil((Date.now() - Math.min(...r.points.map(p => p.time))) / intervalMs(a.interval)) + 5));
/** 只有一个价格或一条画线、看有没有穿过的，每次更新都连同中间的高低点一起看 */
const simple = (a: Alert) => !a.rule.every && (a.rule.kind === 'price' || a.rule.kind === 'drawing' && !isZone(a.rule.tool)) && !a.also?.length && (a.rule.cross === 'any' || a.rule.cross === 'up' || a.rule.cross === 'down');

const hasEvent = (a: Alert) => rulesOf(a).some(r => r.kind !== 'script' && isEvent(r.cross));

/** 一个品种一个周期的 K 线，供它的所有提醒共用 */
interface Track { symbol: SymbolId; interval: Interval; bars: Candle[]; size: number; ready: boolean; pending: Candle[]; stop: () => void; retry?: NodeJS.Timeout; load: number; closed: number; dirty: boolean; gone: boolean; /** 最后一次确定行情正常的时间 */ seen: number; /** 中断过，从这时起没在看，取到以后要补查 */ miss?: { from: number } | undefined }
/** 中断期间到过价的一条 */
interface Late { t: Track; a: Alert; bar: Candle; price: number; from: number; to: number }
/** 最近一次中断。left 是没法补查的条数 */
export interface AlertGap { from: number; to: number; hits: number; left: number }
/** 每条提醒的临时状态。from 之前收盘的不管；price 是上次的价格，line 是那时要穿过的高度；seen 之后才开始看指标 */
interface Memo { from?: number; price?: number; line?: number; seen?: boolean; /** 刚建好时已经满足的那根，不算 */ skip?: number; /** 几个周期一起看的，开始时的情况看过了 */ based?: boolean; /** 收盘时别的周期还没取到，要补看的那根 */ late?: number }

const keyOf = (a: { symbol: string; interval: string }) => `${a.symbol} ${a.interval}`;
/** 这条提醒要跑的脚本，同一份只列一次 */
const scriptsOf = (a: Pick<Alert, 'symbol' | 'interval' | 'rule' | 'also'>) => { const out = new Map<string, Piece>(); for (const r of rulesOf(a)) { const p = pieceOf(r); if (!p) continue; const key = pieceKey(a, p), had = out.get(key); out.set(key, had ? { ...had, lines: [...had.lines, ...p.lines] } : p); } return out; };
/** 盯整张表的提醒，每个品种各当一条来算，编号是“提醒 品种” */
const parentOf = (id: string) => id.split(' ', 1)[0]!, isMember = (id: string) => id.includes(' ');
const pieceKey = (a: { symbol: string; interval: string }, p: Piece) => JSON.stringify([a.symbol, a.interval, p.source, p.inputs, ...(p.orders ? ['orders'] : [])]);

/** 后台盯着行情，满足条件就通知。网页关掉也照常运行 */
export class Alerts {
  readonly #store: Store; readonly #market: Market; readonly #notify: Notify; readonly #play: Speaker; readonly #runner: Runner; readonly #now: () => number;
  readonly #all = new Map<string, Alert>(); readonly #memo = new Map<string, Memo>(); readonly #errors = new Map<string, string>(); readonly #tracks = new Map<string, Track>(); /** 正在用的脚本进程 */ readonly #used = new Set<string>();
  /** 开着的提醒按品种和周期分好，有变化就重排 */ #index?: Map<string, Alert[]>; /** 别的周期的条件要用到这份 K 线的 */ #near = new Map<string, Alert[]>(); /** 画线删掉了的 */ readonly #lost = new Set<string>(); #later?: NodeJS.Timeout;
  #late: Late[] = []; #flush?: NodeJS.Timeout | undefined; #gap?: AlertGap; #beat = 0;
  readonly #listeners = new Set<(e: AlertEvent | undefined) => void>(); #timer?: NodeJS.Timeout; #started = false; #toast = '';

  constructor(store: Store, market: Market, notify: Notify, runner: Runner, now: () => number = Date.now, play: Speaker = Object.assign(async () => '', { stop() {} })) {
    this.#store = store; this.#market = market; this.#notify = notify; this.#runner = runner; this.#now = now; this.#play = play;
    this.#load();
  }
  #load() { for (const a of this.#store.alerts()) this.#all.set(a.id, a); for (const s of new Set([...this.#all.values()].filter(a => a.rule.kind === 'drawing' || a.also?.some(r => r.kind === 'drawing')).map(a => a.symbol))) this.drawn(s, this.#store.drawings(s)); }
  /** 数据库里的内容整个换过以后，从头再来 */
  reset() { for (const k of [...this.#tracks.keys()]) this.#close(k); for (const m of [this.#all, this.#memo, this.#errors, this.#lost]) m.clear(); this.#index = undefined; this.#load(); this.#sync(); this.#tell(); }

  async start() {
    this.#market.onResync(p => { for (const t of this.#tracks.values()) if (providersOf(t.symbol).includes(p)) { this.#lose(t); this.#reload(t); } });
    this.#beat = Date.now(); this.#timer = setInterval(() => { const now = Date.now(), was = this.#beat; this.#beat = now; if (now - was > NAP) this.slept(now - was); this.tick(); }, 1000);
    await this.#market.instruments();
    this.#started = true; this.#sync();
  }
  /** 电脑睡了这么久刚醒。连接可能还以为自己是好的，所以全部重新取 */
  slept(ms: number) { console.info(`电脑停了 ${Math.round(ms / 1000)} 秒，提醒重新核对`); for (const t of this.#tracks.values()) { this.#lose(t, this.#now() - ms); this.#reload(t); } }
  #lose(t: Track, from = t.seen) { if (t.ready) t.miss ??= { from: Math.min(from, t.seen) }; }
  stop() { clearInterval(this.#timer); clearTimeout(this.#later); clearTimeout(this.#flush); this.#flush = undefined; this.#late = []; this.#started = false; for (const k of [...this.#tracks.keys()]) this.#close(k); this.#runner.stop(); }

  /** 触发时也发到外面，forced 是这条提醒自己勾了 */
  away: ((n: Away, forced: boolean) => void) | undefined;
  /** 不是由价格触发的通知，比如经济数据快公布了 */
  announce(title: string, text: string) { return this.#notify({ title, text, sound: this.#store.volume() > 0 }).then(e => { if (e !== this.#toast) { this.#toast = e; this.#tell(); } }); }
  /** 有变化时调用，触发时带上那条记录 */
  onChange(f: (e: AlertEvent | undefined) => void) { this.#listeners.add(f); return () => { this.#listeners.delete(f); }; }
  #tell(e?: AlertEvent) { this.#listeners.forEach(f => f(e)); }

  #trouble(a: Alert): string | undefined {
    if (this.#lost.has(a.id)) return '画线已经删掉了，撤销删除或者改一下条件'; if (!a.list) return this.#errors.get(a.id);
    const items = this.#items(a.list); if (!items) return '这张自选表已经删掉了'; if (!items.length) return '这张自选表是空的';
    const bad = this.#expand(a).flatMap(m => { const e = this.#errors.get(m.id); return e ? [`${this.#market.instrument(m.symbol)?.code ?? m.symbol} ${e}`] : []; }); return bad.length ? bad.length > 1 ? `${bad.length} 个品种有问题。${bad[0]}` : bad[0] : undefined;
  }
  state() { return { alerts: [...this.#all.values()].map(a => { const error = a.on ? this.#trouble(a) : undefined; return error ? { ...a, error } : a; }), events: this.#store.events(), toast: this.#toast, volume: this.#store.volume(), ...(this.#gap && { gap: this.#gap }) }; }
  setVolume(v: number) { this.#store.setVolume(v); this.#tell(); }

  /** 出错时返回原因 */
  put(v: AlertInput): string {
    const old = this.#all.get(v.id), others = [...this.#all.values()].filter(a => a.id !== v.id);
    if (!old && others.length >= MAX_ALERTS) return `最多 ${MAX_ALERTS} 条提醒，请先删除一些`;
    const own = v.on ? scriptsOf(v).size : 0; if (own && others.reduce((n, a) => n + (a.on ? scriptsOf(a).size : 0), own) > MAX_SCRIPT_ALERTS) return `同时最多开 ${MAX_SCRIPT_ALERTS} 条脚本提醒，请先停用一些`;
    if (v.on && v.list && others.filter(a => a.on && a.list).length >= MAX_LIST_ALERTS) return `同时最多开 ${MAX_LIST_ALERTS} 条盯整张表的提醒，请先停用一些`;
    if (v.list && !this.#items(v.list)) return '没有这张自选表';
    if (v.on && v.until !== undefined && v.until <= this.#now()) return '到期时间已经过了，请改到以后';
    const { id, symbol, list, interval, rule, also, name, when, until, note, sound, tone, seconds, desktop, popup, away, hours, on } = v;
    // 脚本只在收盘后算，盘中的信号可能会消失
    const a: Alert = { id, symbol, ...(list && { list }), interval, rule, ...(also?.length && { also }), ...(name && { name }), when: needsScript(v) && (when === 'bar' || when === 'minute') ? 'close' : when, ...(until !== undefined && { until }), note, sound, ...(tone && { tone, seconds: seconds ?? 3 }), ...(desktop === false && { desktop }), ...(popup === false && { popup }), ...(away === true && { away }), ...(hours && { hours }), on, created: old?.created ?? this.#now(), ...(old?.hit !== undefined && { hit: old.hit }) };
    this.#save(a); this.#forget(id); if (rulesOf(a).some(r => r.kind === 'drawing')) this.drawn(symbol, this.#store.drawings(symbol), false);
    this.#sync(); this.#tell(); return '';
  }
  remove(id: string) { this.#all.delete(id); this.#store.removeAlert(id); this.#index = undefined; this.#forget(id); this.#sync(); this.#tell(); }
  #forget(id: string) { this.#lost.delete(id); for (const m of [this.#memo, this.#errors]) for (const k of [...m.keys()]) if (parentOf(k) === id) m.delete(k); }
  /** 自选表改了以后，盯着它的提醒跟着加减品种 */
  listed() { if ([...this.#all.values()].some(a => a.list)) { this.#index = undefined; this.#sync(); this.#tell(); } }
  /** 画线改了以后，提醒跟着走，从现在的位置重新开始看，移动时扫过价格不算 */
  drawn(symbol: SymbolId, items: readonly Drawing[], tell = true) {
    let changed = false; const at = new Map(items.map(d => [d.id, d]));
    for (const a of [...this.#all.values()]) if (a.symbol === symbol && rulesOf(a).some(r => r.kind === 'drawing')) {
      let gone = false, moved = false;
      const all = rulesOf(a).map(r => {
        if (r.kind !== 'drawing') return r; const d = at.get(r.drawing); if (!d || d.tool !== r.tool) { gone = true; return r; }
        const name = d.name ?? r.name; if (name === r.name && d.extend === r.extend && JSON.stringify(d.points) === JSON.stringify(r.points)) return r;
        moved = true; const { extend: _, ...rest } = r; return { ...rest, name, points: d.points, ...(d.extend && { extend: d.extend }) };
      });
      if (moved) { this.#save({ ...a, rule: all[0]!, ...(a.also && { also: all.slice(1) }) }); this.#memo.delete(a.id); changed = true; }
      if (gone !== this.#lost.has(a.id)) { if (gone) this.#lost.add(a.id); else this.#lost.delete(a.id); this.#memo.delete(a.id); this.#index = undefined; changed = true; }
    }
    if (changed && tell) { this.#sync(); this.#tell(); }
  }
  #items(list: string) { return this.#store.watchlists().find(l => l.id === list)?.items.filter(s => !s.startsWith('#')); }
  /** 盯整张表的，拆成一个品种一条。只提醒一次的，提醒过的品种不再看 */
  #expand(a: Alert): Alert[] {
    const { list, marks = {}, ...own } = a; if (!list) return [a];
    return (this.#items(list) ?? []).slice(0, MAX_LIST_WATCHED).flatMap(symbol => { const { hit: _, bar: __, held: ___, ...rest } = own, [hit, bar, held] = marks[symbol] ?? []; return a.when === 'once' && hit ? [] : [{ ...rest, id: `${a.id} ${symbol}`, symbol, ...(hit && { hit }), ...(bar !== undefined && { bar }), ...(held && { held: true as const }) }]; });
  }
  clearEvents() { this.#store.clearEvents(); this.#tell(); }
  async test() { this.#toast = await this.#notify({ title: 'OpenMarket 通知测试', text: '能看到这条，提醒触发时就会这样通知你。', sound: true }); this.#tell(); return this.#toast; }

  /** 停掉正在放的声音 */
  hush() { this.#play.stop(); }
  /** 试听，出错时返回原因 */
  tryTone(tone: Tone, seconds: number, volume?: number) { return this.#play(tone, seconds, undefined, volume); }

  #save(a: Alert) {
    this.#index = undefined; if (!isMember(a.id)) { this.#all.set(a.id, a); this.#store.setAlert(a); return; }
    const p = this.#all.get(parentOf(a.id)); if (!p) return;
    const next: Alert = { ...p, marks: { ...p.marks, [a.symbol]: [a.hit ?? 0, a.bar ?? 0, ...(a.held ? [1 as const] : []) as [1?]] }, ...(a.hit !== undefined && { hit: Math.max(a.hit, p.hit ?? 0) }) };
    this.#save(next.when === 'once' && !this.#expand(next).length ? { ...next, on: false } : next);
  }
  #error(id: string, text: string) { if ((this.#errors.get(id) ?? '') === text) return; if (text) this.#errors.set(id, text); else this.#errors.delete(id); if (!isMember(id)) return this.#tell();
    // 几十个品种一起出错或恢复时，只通知一次页面
    this.#later ??= setTimeout(() => { this.#later = undefined; this.#tell(); }, 300); }
  #on(t: Track): readonly Alert[] {
    if (!this.#index) { this.#index = new Map(); this.#near = new Map(); const put = (to: Map<string, Alert[]>, k: string, m: Alert) => { const had = to.get(k); if (had) had.push(m); else to.set(k, [m]); }; for (const a of this.#all.values()) if (a.on && !this.#lost.has(a.id)) for (const m of this.#expand(a)) { put(this.#index, keyOf(m), m); for (const interval of othersOf(m)) put(this.#near, keyOf({ symbol: m.symbol, interval }), m); } }
    return this.#index.get(keyOf(t)) ?? [];
  }
  /** 用得到这份 K 线的全部提醒 */
  #users(t: Track): readonly Alert[] { const own = this.#on(t), near = this.#near.get(keyOf(t)); return near ? [...own, ...near] : own; }
  /** 要看的几个周期是不是都取到了 */
  #whole(a: Alert) { return othersOf(a).every(interval => this.#tracks.get(keyOf({ symbol: a.symbol, interval }))?.ready); }

  // —— 行情 ——

  #sync() {
    if (!this.#started) return;
    const want = new Map<string, { symbol: SymbolId; interval: Interval; size: number }>(), scripts = new Set<string>();
    for (const p of this.#all.values()) if (p.on && !this.#lost.has(p.id)) for (const a of this.#expand(p)) {
      if (!this.#market.has(a.symbol)) { this.#error(a.id, '这个品种已下架或暂时不可用'); continue; }
      for (const interval of [a.interval, ...othersOf(a)]) { const k = keyOf({ symbol: a.symbol, interval }), had = want.get(k), size = need(a, interval); if (!had) want.set(k, { symbol: a.symbol, interval, size }); else if (had.size < size) had.size = size; } for (const s of scriptsOf(a).keys()) scripts.add(s);
    }
    for (const k of [...this.#tracks.keys()]) if (!want.has(k)) this.#close(k);
    for (const k of this.#used) if (!scripts.has(k)) { this.#used.delete(k); this.#runner.drop(k); }
    for (const [k, w] of want) {
      const { size } = w, t = this.#tracks.get(k);
      if (!t) this.#open(k, w, size); else if (t.size < size) { t.size = size; this.#reload(t); } else if (t.ready) this.#begin(t);
    }
  }
  #open(k: string, a: { symbol: SymbolId; interval: Interval }, size: number) {
    const t: Track = { symbol: a.symbol, interval: a.interval, bars: [], size, ready: false, pending: [], stop: () => {}, load: 0, closed: 0, dirty: false, gone: false, seen: this.#now() };
    // 比值和价差的小数位要先问好，触发时才能写对价格
    if (isPair(t.symbol)) void this.#market.ratio(t.symbol);
    this.#tracks.set(k, t); t.stop = this.#market.subscribeCandle(a.symbol, a.interval, c => this.#candle(t, c)); this.#reload(t);
  }
  #close(k: string) { const t = this.#tracks.get(k); if (!t) return; t.gone = true; t.stop(); clearTimeout(t.retry); this.#tracks.delete(k); }
  /** 刚开始或重连后重新取。中断期间到过价的另外补报，写明是事后发现的，平常的判断从现在开始 */
  #reload(t: Track) {
    clearTimeout(t.retry); t.ready = false; const mine = ++t.load, last = t.bars.at(-1), size = t.miss && last ? Math.min(KEEP, t.size + Math.ceil((this.#now() - last.time) / intervalMs(t.interval)) + 2) : t.size;
    // 整张表一起取时，让正在看的图先取
    this.#market.page(t.symbol, t.interval, undefined, size, { quiet: this.#users(t).every(a => isMember(a.id)) }).then(({ candles, via, halted }) => {
      if (t.gone || t.load !== mine) return;
      // 昨天的价格不能拿来触发
      if (halted || houseOf(via)?.pace === 'close') throw new Error('现在只有收盘后的数据，等实时的恢复了再接着看');
      if (!candles.length) throw new Error('没有 K 线');
      t.bars = candles; t.ready = true;
      for (const c of t.pending.splice(0)) this.#merge(t, c);
      const miss = t.miss, was = t.closed, before = miss && last ? this.#on(t).flatMap(a => { const m = this.#memo.get(a.id); return m?.from === undefined ? [] : [{ a, m: { ...m } }]; }) : [];
      t.closed = this.#closedTime(t); t.seen = this.#now();
      for (const a of this.#on(t)) { this.#memo.delete(a.id); if (!needsScript(a)) this.#error(a.id, ''); }
      for (const a of this.#users(t)) if (isMixed(a) && this.#whole(a)) this.#error(a.id, '');
      this.#begin(t); if (miss && last) void this.#missed(t, before, last, was, miss).catch(e => console.warn('中断期间的提醒没有补查成', t.symbol, t.interval, e));
    }).catch(e => {
      if (t.gone || t.load !== mine) return;
      for (const a of this.#users(t)) this.#error(a.id, `行情没有取到，正在重试：${(e as Error).message}`);
      t.retry = setTimeout(() => this.#reload(t), RETRY);
    });
  }
  /** 用重新取到的 K 线，把中断的那段再走一遍，看有没有到过价 */
  async #missed(t: Track, list: { a: Alert; m: Memo }[], last: Candle, closed: number, miss: { from: number }) {
    const bars = t.bars.slice(), to = this.#now(), interval = t.interval, place = placer(bars, intervalMs(interval)), start = bars.findIndex(b => b.time >= last.time), short = !bars.length || bars[0]!.time > last.time, first = Math.max(0, start), done = t.closed; let hits = 0, left = 0;
    for (const { a, m } of list) {
      const end = a.until ?? Infinity; let hit: { bar: Candle; price: number } | undefined;
      // 脚本和几个周期一起看的，要当时的整套数据才算得准，不硬算
      if (needsScript(a) || isMixed(a)) { left++; continue; }
      if (simple(a) && a.when !== 'close' && a.rule.kind !== 'script') {
        const r = a.rule, cross = r.cross; let was = m.price, line = m.line, prev = last;
        for (let i = first; i < bars.length && !hit; i++) {
          const c = bars[i]!; if (c.time >= end) break; const same = c.time === prev.time, high = !same || c.high > prev.high ? c.high : c.close, low = !same || c.low < prev.low ? c.low : c.close, value = r.kind === 'price' ? r.value as number : r.kind === 'drawing' ? edgesAt(r, i, place)?.top : undefined;
          if (was !== undefined && line !== undefined && value !== undefined && a.bar !== c.time && ((cross !== 'down' && crossed('up', was, line, high, value)) || (cross !== 'up' && crossed('down', was, line, low, value)))) hit = { bar: c, price: value };
          was = c.close; line = value; prev = c;
        }
      } else {
        const all = bars.flatMap((b, i) => b.time > closed && b.time <= done && b.time < end ? [i] : []), some = all.slice(-BACK); if (some.length < all.length) left++;
        for (const [n, i] of some.entries()) { if (a.bar !== bars[i]!.time && this.#holds(a, bars.slice(Math.max(0, i + 1 - Math.max(t.size, 3)), i + 1))) { hit = { bar: bars[i]!, price: bars[i]!.close }; break; } if (n % 20 === 19) await new Promise(r => setTimeout(r)); }
      }
      if (hit) { hits++; this.#late.push({ t, a, ...hit, from: miss.from, to }); } else if (short) left++;
    }
    if (t.miss === miss) t.miss = undefined;
    if (hits) this.#flush ??= setTimeout(() => this.#tellLate(), 1500);
    if (!list.length || !hits && to - miss.from < NAP) return;
    // 几个品种一起断的，算同一次
    const g = this.#gap, same = g && miss.from <= g.to && to - g.to < 60_000; this.#gap = same ? { from: Math.min(g.from, miss.from), to, hits: g.hits + hits, left: g.left + left } : { from: miss.from, to, hits, left };
    console.info(`提醒中断过：${t.symbol} ${interval}，${clockText(miss.from)} 到 ${clockText(to)}，到过价 ${hits} 条，没法补查 ${left} 条`); this.#later ??= setTimeout(() => { this.#later = undefined; this.#tell(); }, 300);
  }
  /** 补报。这期间已经正常响过、停用或改过的就不报了 */
  #tellLate() {
    this.#flush = undefined; const list = this.#late.splice(0).flatMap(l => { const a = l.t.gone ? undefined : this.#on(l.t).find(x => x.id === l.a.id); return a && a.hit === l.a.hit && a.rule === l.a.rule && a.also === l.a.also ? [{ ...l, a }] : []; }), many = list.length > MANY;
    for (const { a, bar, price, from, to } of list) this.#fire(a, bar, price, to - from < 90_000 ? `事后发现：行情断了 ${Math.max(1, Math.round((to - from) / 1000))} 秒，这期间到过` : `事后发现：${clockText(Math.max(bar.time, from))} 左右到过。${clockText(from)} 到 ${clockText(to)} 行情中断，没有在看`, many ? 'silent' : 'late', Math.max(bar.time, from));
    if (!many || !list.some(l => inHours(l.a.hours, this.#now()))) return;
    const title = `中断期间有 ${list.length} 条提醒到过价`, text = '在提醒的记录里能看到是哪几条'; void this.announce(title, text); this.away?.({ title, text, time: this.#now() }, list.some(l => l.a.away === true));
  }
  /** 还有没补查完的，先别当过期停掉 */
  #waiting(id: string) { return this.#late.some(l => parentOf(l.a.id) === id) || [...this.#tracks.values()].some(t => t.miss && this.#on(t).some(a => parentOf(a.id) === id)); }
  /** 新加的提醒从现在开始看。脚本先算一遍，有错马上能看到 */
  #begin(t: Track) {
    const fresh = this.#on(t).filter(a => this.#memo.get(a.id)?.from === undefined);
    for (const a of fresh) this.#memo.set(a.id, { from: t.closed, price: t.bars.at(-1)!.close, line: this.#level(t, a) });
    const scripts = fresh.filter(needsScript);
    if (scripts.length) void this.#scripts(t, scripts, t.bars.filter(b => b.time <= t.closed), true);
  }
  /** 只看穿过的提醒，现在要穿过的高度 */
  #level(t: Track, a: Alert): number | undefined { const r = a.rule; return r.kind === 'price' ? r.value : r.kind === 'drawing' ? edgesAt(r, t.bars.length - 1, placer(t.bars, intervalMs(t.interval)))?.top : undefined; }
  #merge(t: Track, c: Candle): boolean {
    const last = t.bars.at(-1);
    if (last && c.time < last.time) return false;
    if (last?.time === c.time) t.bars[t.bars.length - 1] = c; else { t.bars.push(c); if (t.bars.length > KEEP) t.bars = t.bars.slice(-Math.max(3, t.size)); }
    return true;
  }
  #candle(t: Track, c: Candle) {
    // 刚睡醒时，行情可能比每秒的检查先到。先当成中断过，不然睡着时到的价会写成现在到的
    if (this.#beat) { const now = Date.now(), ms = now - this.#beat; if (ms > NAP) { this.#beat = now; this.slept(ms); } }
    t.seen = this.#now();
    if (!t.ready) { t.pending.push(c); return; }
    const last = t.bars.at(-1), same = last?.time === c.time; if (!this.#merge(t, c)) return;
    t.dirty = true;
    // 两次更新之间可能冲高又回落，新高和新低也算到过
    const high = !same || c.high > last!.high ? c.high : c.close, low = !same || c.low < last!.low ? c.low : c.close;
    for (const a of this.#on(t)) {
      if (a.rule.kind === 'script' || !simple(a)) continue;
      const m = this.#memo.get(a.id), { cross } = a.rule; if (!m || m.price === undefined) continue;
      const was = m.price, from = m.line, value = this.#level(t, a); m.price = c.close; m.line = value; if (from === undefined || value === undefined) continue;
      if (a.when !== 'close' && this.#due(a, c.time) && ((cross !== 'down' && crossed('up', was, from, high, value)) || (cross !== 'up' && crossed('down', was, from, low, value)))) this.#fire(a, c, c.close);
    }
  }
  /** 最近一根已经走完的 K 线 */
  #closedTime(t: Track): number { const now = this.#now(); for (let i = t.bars.length - 1; i >= 0; i--) if (nextTime(t.interval, t.bars[i]!.time) + SETTLE <= now) return t.bars[i]!.time; return 0; }

  // —— 判断 ——

  /** 每秒一次 */
  tick() {
    const now = this.#now();
    for (const a of [...this.#all.values()]) if (a.on && a.until !== undefined && a.until <= now && !this.#waiting(a.id)) { this.#save({ ...a, on: false }); this.#forget(a.id); this.#sync(); this.#tell(); }
    for (const t of [...this.#tracks.values()]) {
      if (!t.ready) continue;
      if (providersOf(t.symbol).every(p => this.#market.provider(p)?.status() === 'live')) t.seen = now;
      // 几个周期一起看的，开始时就已经穿过的不算，从现在开始看
      for (const a of this.#on(t)) if (isMixed(a) && !needsScript(a)) { const m = this.#memo.get(a.id); if (!m || m.based || !this.#whole(a)) continue; m.based = true; if (!a.held && hasEvent(a) && this.#holds(a, t.bars.filter(b => b.time <= t.closed))) this.#save({ ...a, held: true }); }
      if (t.dirty) { t.dirty = false; for (const a of this.#on(t)) if (!needsScript(a) && !simple(a) && a.when !== 'close') this.#live(t, a); }
      for (const a of this.#on(t)) { const m = this.#memo.get(a.id); if (m?.late === undefined || !this.#whole(a)) continue; const at = m.late; m.late = undefined; if (at === t.closed) this.#close1(t, a, t.bars.filter(b => b.time <= at)); }
      const time = this.#closedTime(t); if (time <= t.closed) continue;
      t.closed = time;
      const bars = t.bars.filter(b => b.time <= time), list = this.#on(t).filter(a => (this.#memo.get(a.id)?.from ?? Infinity) < time);
      for (const a of list) if (a.when === 'close' && !needsScript(a)) this.#close1(t, a, bars);
      const scripts = list.filter(needsScript); if (scripts.length) void this.#scripts(t, scripts, bars);
    }
  }
  /** 收盘后看一条提醒。别的周期还没取到的先记下，取到了再补看 */
  #close1(t: Track, a: Alert, bars: Candle[]) { if (!this.#whole(a)) { const m = this.#memo.get(a.id); if (m) m.late = t.closed; return; } if (this.#fresh(a, this.#holds(a, bars))) this.#fire(a, bars.at(-1)!, bars.at(-1)!.close); }
  /** 几个周期一起看的，日线上的一个信号会满足一整天，所以只在从不满足变成满足时通知 */
  #fresh(a: Alert, yes: boolean) { if (!isMixed(a)) return yes; if (!yes && a.held) { const { held: _, ...rest } = a; this.#save(rest); } return yes && !a.held; }
  /** 到最后一根为止，几个条件是不是都满足。ran 是脚本算好的线。live 是没收完的 K 线也算，不然别的周期只看这时已经收完的 */
  #holds(a: Alert, own: Candle[], ran?: ReadonlyMap<string, Outcome>, live = false): boolean {
    if (own.length < 2) return false; const until = nextTime(a.interval, own.at(-1)!.time), others = new Map(othersOf(a).map(interval => { const bars = this.#tracks.get(keyOf({ symbol: a.symbol, interval }))?.bars ?? []; return [interval, live ? bars : bars.filter(b => nextTime(interval, b.time) <= until)] as const; }));
    return rulesOf(a).length > 0 && [a.interval, ...others.keys()].every(every => { const rules = rulesOf(a).filter(r => (r.every ?? a.interval) === every); return !rules.length || this.#holdsOn(a, rules, others.get(every) ?? own, ran); });
  }
  #holdsOn(a: Alert, rules: AlertRule[], bars: Candle[], ran?: ReadonlyMap<string, Outcome>): boolean {
    const n = bars.length, done = new Map<string, ReturnType<typeof compute>>(); if (n < 2) return false;
    const timed = bars.map(({ time: timestamp, ...b }) => ({ ...b, timestamp }));
    const lineOf = (p: Piece, k: string) => ran?.get(pieceKey(a, p))?.lines[k];
    // 套在脚本线上的指标从 outside 里取数，用完就拿走
    const lent: string[] = []; for (const r of rules) if (r.kind === 'indicator') { const p = pieceOf(r); if (!p) continue; const key = drawnKey({ ...p, plot: p.lines[0]! }), v = lineOf(p, p.lines[0]!); outside.set(key, () => v ? Array.from(v) : Array<number>(n).fill(NaN)); lent.push(key); }
    try { return rules.every(r => {
      if (r.kind === 'script') return false;
      if (r.kind === 'drawing') { const place = placer(bars, intervalMs(a.interval)); return meets(r, (k, back) => { if (k === PRICE_LINE) return bars[n - 1 - back]?.close ?? NaN; const e = edgesAt(r, n - 1 - back, place); return (k === TOP_LINE ? e?.top : k === LOW_LINE ? e?.low : undefined) ?? NaN; }); }
      let rows: ReturnType<typeof compute> = [], from: number[] = [];
      // 同一个指标用在几个条件里只算一次
      if (r.kind === 'indicator') { const k = JSON.stringify([r.code, r.params, r.feed]); rows = done.get(k) ?? compute(indicatorOf(r.code)!, timed, r.params, r.feed, this.#american(a.symbol)); done.set(k, rows); if (r.feed && [r.line, r.value, r.low].includes(SOURCE_LINE)) from = seriesOf(timed, r.feed); }
      return meets(r, (k, back) => typeof k === 'number' ? k : k === PRICE_LINE ? bars[n - 1 - back]?.close ?? NaN : r.kind === 'plot' ? lineOf(pieceOf(r)!, k)?.[n - 1 - back] ?? NaN : k === SOURCE_LINE ? from[n - 1 - back] ?? NaN : rows[n - 1 - back]?.[k] ?? NaN);
    }); } finally { for (const k of lent) outside.delete(k); }
  }
  #american(id: SymbolId) { const i = this.#market.instrument(id); return !!i && isUsStock(i); }
  /** 离上次够久了，可以再触发 */
  #due(a: Alert, bar: number) { return a.when === 'minute' ? a.hit === undefined || this.#now() - a.hit >= 60_000 : a.bar !== bar; }
  #live(t: Track, a: Alert) {
    const m = this.#memo.get(a.id), last = t.bars.at(-1)!; if (!m || !this.#whole(a)) return; const mixed = isMixed(a), due = m.skip !== last.time && this.#due(a, last.time); if (!due && !(mixed && a.held)) return;
    const yes = this.#fresh(a, this.#holds(a, t.bars, undefined, true)) && due, first = !m.seen; m.seen = true;
    if (!yes) return;
    // 刚建好时这根已经穿过了，不算。大于、在通道内这类只看现在的，满足就提醒
    if (first && hasEvent(a)) { m.skip = last.time; this.#save({ ...a, bar: last.time, ...(mixed && { held: true as const }) }); } else this.#fire(a, last, last.close);
  }
  /** 同一份脚本只算一次，结果分给各条提醒 */
  async #scripts(t: Track, list: Alert[], bars: Candle[], dry = false) {
    const instrument = this.#market.instrument(t.symbol); if (!bars.length || !instrument) return;
    const jobs = new Map<string, Piece>(); for (const a of list) for (const [key, p] of scriptsOf(a)) { const had = jobs.get(key); jobs.set(key, { ...p, lines: [...new Set([...had?.lines ?? [], ...p.lines])] }); }
    const runs = new Map([...jobs].map(([key, { source, inputs, lines, orders }]) => { this.#used.add(key); return [key, this.#runner.run(key, { source, inputs, lines, ...(orders && { orders }), bars, instrument, interval: t.interval })] as const; }));
    await Promise.all(list.map(async was => {
      // 算的时候可能停用了，或者改成了别的条件
      const now = () => { const a = this.#all.get(was.id); return a?.on && keyOf(a) === keyOf(was) && a.rule === was.rule && a.also === was.also ? a : undefined; };
      try {
        const ran = new Map<string, Outcome>(), wants = scriptsOf(was); await Promise.all([...wants.keys()].map(async key => { ran.set(key, await runs.get(key)!); }));
        const a = now(); if (!a) return;
        for (const [key, p] of wants) if (p.lines.some(k => !ran.get(key)!.lines[k])) throw new Error('脚本里没有这条线了');
        this.#error(a.id, ''); const mixed = isMixed(a); if (mixed && !this.#whole(a)) return; if (dry) { if (mixed && !a.held && hasEvent(a) && this.#holds(a, bars, ran)) this.#save({ ...a, held: true }); return; }
        const last = bars.at(-1)!, { rule } = a;
        if (rule.kind !== 'script') { if (this.#fresh(a, this.#holds(a, bars, ran))) this.#fire(a, last, last.close); return; }
        const hits = [...ran.values()][0]!.signals.filter(s => s.time === last.time && (isOrders(rule.signal) ? s.kind === 'order' && (rule.signal === '@any' || `@${s.title}` === rule.signal) : rule.signal ? s.kind === 'alertcondition' && s.title === rule.signal : s.kind === 'alert'));
        if (hits.length) this.#fire(a, last, last.close, [...new Set(hits.map(s => this.#fill(s.message, instrument, t.interval, last)))].filter(Boolean).join('\n'));
      } catch (e) { if (now()) this.#error(was.id, (e as Error).message); }
    }));
  }
  /** Pine 提醒文字里的占位符 */
  #fill(text: string, i: Instrument, interval: Interval, b: Candle) {
    const v: Record<string, string | number> = { ticker: i.code, exchange: i.id.slice(0, i.id.indexOf(':')).toUpperCase(), interval, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume, time: new Date(b.time).toISOString(), timenow: new Date(this.#now()).toISOString() };
    return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (all, k: string) => Object.hasOwn(v, k) ? String(v[k]) : all);
  }

  /** late 是事后补报的，silent 是补报的太多，另外合成一条通知 */
  #fire(a: Alert, bar: Candle, price: number, text = '', how?: 'late' | 'silent', /** 事后才发现的，记到过价的时间，不记发现的时间 */ at = this.#now()) {
    const i = this.#market.instrument(a.symbol), loud = inHours(a.hours, this.#now()), title = `${i?.code ?? a.symbol} ${a.interval} ${a.name || alertText(a)}`.slice(0, 200), note = i ? this.#fill(a.note, i, a.interval, bar) : a.note;
    const e = this.#store.addEvent({ alert: parentOf(a.id), symbol: a.symbol, interval: a.interval, time: at, price, title, text: [note || (a.name ? alertText(a) : ''), text].filter(Boolean).join('\n').slice(0, 2000), ...((!loud || a.popup === false || how === 'silent') && { quiet: true as const }) });
    this.#save({ ...a, hit: e.time, bar: bar.time, ...(isMixed(a) && { held: true as const }), ...(a.when === 'once' && { on: false }) });
    if (a.when === 'once') { this.#memo.delete(a.id); this.#sync(); }
    this.#tell(e);
    if (!loud || how === 'silent') return;
    this.away?.({ title, text: e.text, symbol: a.symbol, code: i?.code ?? a.symbol, interval: a.interval, price: price.toFixed(i?.pricePrecision ?? 2), time: e.time, event: e.id }, a.away === true);
    void Promise.all([a.desktop === false ? '' : this.#notify({ title, text: [how ? `到过 ${priceText(price, i?.pricePrecision ?? 2)}` : `现价 ${priceText(price, i?.pricePrecision ?? 2)}`, e.text].filter(Boolean).join('\n'), sound: a.sound && !a.tone && this.#store.volume() > 0 }), a.sound && a.tone ? this.#play(a.tone, a.seconds ?? 3) : '']).then(all => { const err = all.filter(Boolean).join('。'); if (err !== this.#toast) { this.#toast = err; this.#tell(); } });
  }
}
