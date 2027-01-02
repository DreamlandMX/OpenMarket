import type { Chart } from 'klinecharts';
import { useEffect } from 'react';
import { type Candle, type Instrument, type Interval, type Outer, type Script, nextTime, outside, scriptName } from '@om/shared';
import { kitOf } from './library.ts';
import { BARS, isStrategy } from './backtest.ts';
import { heikin } from '../chart/heikin.ts';
import { MAX_PANES, resizePanes, slotCount, subPanes, type FromPine } from '../chart/indicators.ts';
import { clearPart, dropPart, paneId, scriptReadings, shiftOf, showPart, viewOf } from './layer.ts';
import { aligned, keyOf } from './keep.ts';
import { marked, partOfOne, styled, type ArtPart, type Where } from './looks.ts';
import { infoOf, pack, toTimeframe, type Moment } from './market.ts';
import { explain } from './messages.ts';
import { EN, say, word } from '../lib/words.ts';
import { indexAt, type Bar, type Theme } from './paint.ts';
import type { Cut, FromWorker, Input, Result, ToWorker } from './result.ts';
import type { TrialJob } from './trial.ts';
import type { Member, ScriptShelf } from './shelf.ts';
import { still } from './still.ts';

/** 参数的名字是后台线程里按中文写的，有英文的就换过来 */
const said = (e: ReturnType<typeof explain>) => EN ? { ...e, text: say(e.text) } : e;
const inEnglish = (i: Input): Input => ({ ...i, title: / 颜色$/.test(i.title) ? say(i.title) : word(i.title), group: word(i.group), tooltip: word(i.tooltip), ...(i.names && { names: i.names.map(word) }) });
export interface RunState { busy: boolean; /** 先显示上次的图，正在更新 */ old?: boolean; /** 算到几成，0 到 1。跟着行情重算时不报 */ done?: number; error?: { text: string; line?: number }; /** 套上了用户改的样子 */ result?: Result; /** 脚本原来的样子 */ raw?: Result; /** 每次算出新的数值就加一 */ rev?: number; first: number; ms?: number; bars?: number; /** 出错时也能改参数 */ inputs: Input[]; /** 下方有自己的格子 */ pane: boolean }
export interface EngineState { scripts: Script[]; ready: boolean; error: string; runs: Readonly<Record<string, RunState>>; /** 图上画买卖箭头 */ deals: boolean; /** 砖形图上不算脚本 */ paused: boolean }
export interface Port { postMessage: (m: ToWorker, transfer?: Transferable[]) => void; terminate: () => void; onmessage: ((e: MessageEvent<FromWorker>) => void) | null; onerror: ((e: ErrorEvent) => void) | null }
interface Run { worker?: Port; request: number; busy: boolean; again: 'no' | 'live' | 'now'; next?: ReturnType<typeof setTimeout>; limit?: ReturnType<typeof setTimeout>; waiting: number; started: number; ended: number; ms: number; first: number; last: number; /** 这次算的是哪份代码和参数 */ for: Script | undefined; count: number; /** 只算了最近一段 */ trimmed: boolean; /** 上次用的最后一根长什么样 */ seen: string; /** 跟着行情重算，不显示进度 */ quiet: boolean; /** 上次存图的时间 */ kept: number; /** 因为太慢停下后又试了几次 */ tries: number; /** 预热历史已经用上，或者确定没有更早的了 */ settled: boolean; /** 排着队，还没轮到 */ queued: boolean; /** 线程从什么时候开着、从什么时候没人看 */ born: number; still: number; /** 线程里还留着状态，下次只算最后一根 */ warm: boolean; /** 只算了最近一段时，是从哪根开始的 */ cut: (Cut & { for: Script | undefined; key: string }) | undefined }

export const MAX_ON = 10, TIMEOUT = 8000;
/** 8 秒没有进展就停。等行情的时间不算，但总共不超过 1 分钟，策略是 2 分钟 */
/** 太慢停下后，隔多久再试 */
const RETRY = [20_000, 120_000];
const TOTAL = 60_000, PATIENT = 120_000, MAX_BARS = 11_000, REST = 1000, /** 同一拍里的结果等这么久，凑在一起画 */ GATHER = 40;
/** 几个脚本都在整秒的那一拍一起算，图上一秒只多画一次。定时器总会晚一点点，所以放宽十分之一秒 */
const beat = (at: number) => Math.ceil((Math.max(at, Date.now()) - 100) / REST) * REST;
/** 算得比这快就不用存。实时更新时每分钟最多存一次 */
const WORTH = 300, EVERY = 60_000;
/** 在图最左边之前多算这么多根。会学习的脚本开头约 750 根还没稳定，和 TradingView 对不上，所以只算不画 */
export const WARM = 1000;
/** 用到 1000 根以上的长均线时，预热要取到后台一次最多给的 2000 根，不然线画不出来。更长的取了也不够 */
const LONG = 2000, REACH = 3000;
const warmFor = (scripts: Script[]) => scripts.some(s => s.on && !isStrategy(s.source) && [...[...s.source.matchAll(/\binput\.int\(\s*(?:defval\s*=\s*)?(\d+)|\bta\.\w+\([^()\n]*?,\s*(\d+)\s*\)/g)].map(m => Number(m[1] ?? m[2])), ...Object.values(s.inputs)].some(n => typeof n === 'number' && n > WARM && n <= REACH)) ? LONG : WARM;
/** 还没取到时 bars 是 undefined，没有更早的历史时是空的 */
interface Warm { bars: Candle[] | undefined; size: number }
/** 回测用的历史，整段取一次。拖动图表时不变，所以结果也不变 */
interface Deep { ready: boolean; bars: Candle[] }
/** 收盘后最后一笔可能晚一点到，多等一会儿再算这根 */
const LATE = 10_000;
/** 没人看的脚本，过这么久把它的线程关掉，图留着，回来再接着算 */
export const NAP = 120_000;
/** 开了这么久的线程，闲下来时换一个新的。整天开着也不会越占越多 */
export const LIFE = 3_600_000;
/** 离下次计算还有这么久，又没有留着状态，线程就不用一直开着 */
const GAP = 5000, SWEEP = 20_000;
const IDLE: RunState = { busy: false, first: 0, inputs: [], pane: false };

/** 脚本看不看成交量。always 是 K 线没变结果也会变的：看现在几点、取别的行情、每次报价都记一笔 */
const volumes = /volume|vwap|vwma|\b(?:obv|mfi|pvt|nvi|pvi|iii|wvad|wad|accdist)\b/i, moving = /\brequest\s*\.|\btimenow\b|\bvarip\b|\bimport\b|\bmath\.random\b/;
export const restless = (source: string, always = false) => (always ? moving : volumes).test(source);

/** 这格开着哪些脚本，值是藏没藏 */
export type Uses = Readonly<Record<string, boolean>>;

let engines = 0, revs = 0;
/** 一格图一个。每个脚本一个独立线程。这里负责启动、限时、跟着行情重算，以及把结果交给图表 */
export class ScriptEngine {
  readonly #shelf: ScriptShelf; readonly #css: (name: string) => string; readonly #spawn: () => Port;
  /** null 是还没记过，用后台里存的开关 */
  #uses: Uses | null = null;
  readonly #member: Member = {
    changed: (id, old) => {
      const s = this.#shelf.scripts.find(x => x.id === id);
      if (!s) { if (this.#uses && id in this.#uses) { const { [id]: _, ...rest } = this.#uses; this.#uses = rest; } this.#stop(id); }
      this.#view(); if (!s || !this.#script(id)?.on) return; if (!old) return this.#start(id, 'restart');
      if (old.looks !== s.looks) this.#restyle(id);
      if (old.source !== s.source) this.#start(id, 'restart'); else if (old.inputs !== s.inputs) this.#start(id, 'now');
    },
    tell: () => { const { error, deals } = this.#shelf, redraw = deals !== this.#state.deals; this.#set({ error, deals }); if (redraw) this.redraw(); },
    running: () => this.#chart ? this.#state.scripts.filter(x => x.on).length : 0,
  };
  readonly #runs = new Map<string, Run>(); readonly #listeners = new Set<() => void>();
  readonly #tag = ++engines;
  #state: EngineState = { scripts: [], ready: false, error: '', runs: {}, deals: true, paused: false };
  #chart: Chart | null = null; #instruments: Instrument[] = []; #active: Instrument | null = null; #interval: Interval = '1d'; #key = ''; #first = 0; #ids = 0; #warm: Warm = { bars: undefined, size: WARM }; #deep: Deep | undefined;
  /** 平均 K 线图上的真实 K 线。指标跟着图算，策略用真实的，不然成交价是假的 */
  #real: (() => Candle[]) | undefined;
  /** 在这个周期不显示的 */
  #quiet: ReadonlySet<string> = new Set();
  /** 并进 K 线图的格子 */
  #homes: ReadonlyMap<string, string> = new Map();
  /** 表格放到下方面板的，图上就不画表格 */
  #docked: ReadonlySet<string> = new Set();
  /** 隐藏着但有别处在用的：回测面板、代码和参数窗口、套在它上面的指标 */
  readonly #held = new Map<string, number>();
  /** 隐藏时错过了更新的，再要用时补算 */
  readonly #late = new Set<string>();
  /** 正在回放，图上最后一根以后的都不能给脚本看 */
  #past = false;

  constructor(shelf: ScriptShelf, css: (name: string) => string, spawn: () => Port, group?: unknown) { this.#member.group = group; this.#shelf = shelf; this.#css = css; this.#spawn = spawn; this.#state = { ...this.#state, deals: shelf.deals }; shelf.join(this.#member); if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.#back); }

  state = () => this.#state;
  subscribe = (f: () => void) => { this.#listeners.add(f); return () => { this.#listeners.delete(f); }; };
  #set(v: Partial<EngineState>, late = false) { this.#state = { ...this.#state, ...v }; if (late) { this.#told ??= setTimeout(() => this.#say(), GATHER); return; } this.#say(); }
  /** 跟着行情算出来的结果，同一拍的几个脚本一起通知，页面只重画一次 */ #told: ReturnType<typeof setTimeout> | undefined;
  #say() { clearTimeout(this.#told); this.#told = undefined; this.#listeners.forEach(f => f()); }
  #mark(id: string, v: Partial<RunState>, late = false) { this.#set({ runs: { ...this.#state.runs, [id]: { ...(this.#state.runs[id] ?? IDLE), ...v } } }, late); }
  #script = (id: string) => this.#state.scripts.find(s => s.id === id);

  /** 图上看不到，也没有别处在用：先不算，免得白白占处理器 */
  #rests(id: string) { return still.on() || this.#idle(id); }
  #idle(id: string) { return !this.#held.has(id) && (this.#away && !this.#past || !!(this.#script(id)?.hidden || this.#quiet.has(id)) && !this.#docked.has(id)); }
  /** 这个标签页没在看。回放着的除外，它自己会走 */
  #away = false;
  away(on: boolean) { if (on === this.#away) return; this.#away = on; if (!on) this.#catchUp(); }
  readonly #catchUp = () => { if (!still.on()) for (const id of [...this.#late]) this.#wake(id); };
  readonly #deaf = still.hear(this.#catchUp);
  #timer: ReturnType<typeof setInterval> | undefined;
  /** 隔一会儿看一遍：没人看的、用不着的、开得太久的线程，关掉把内存还回去。结果都在页面里，图不会变 */
  readonly #sweep = () => {
    const now = Date.now(), hidden = typeof document !== 'undefined' && document.hidden; let open = 0;
    for (const [id, r] of this.#runs) {
      if (!r.worker) continue; if (r.busy) { r.still = 0; open++; continue; }
      const unseen = !this.#past && !this.#held.has(id) && (hidden || this.#rests(id)); r.still = unseen ? r.still || now : 0;
      if (unseen && now - r.still >= NAP || !this.#past && now - r.born >= LIFE || !this.#held.has(id) && !r.warm && !r.next && isStrategy(r.for?.source ?? '')) this.#close(r); else open++;
    }
    if (!open) { clearInterval(this.#timer); this.#timer = undefined; }
  };
  #close(r: Run) { r.worker?.terminate(); r.worker = undefined; r.warm = false; r.still = 0; }
  /** 又看得到或又有人用了，把错过的补上 */
  #wake(id: string) {
    const s = this.#script(id), r = this.#runs.get(id); if (!this.#late.has(id) || !s?.on || this.#rests(id)) return;
    // 窗口还藏着就先记着。不然算得慢的脚本刚算完，期间又来了行情，会一遍接一遍停不下来
    if (typeof document !== 'undefined' && document.hidden) return;
    // 代码和参数没变的策略，有新的 K 线收盘才用重算
    const same = isStrategy(s.source) && !!this.#state.runs[id]?.result && r?.for?.source === s.source && r.for.inputs === s.inputs;
    this.#start(id, same ? 'live' : 'now');
  }
  /** 有别处要用这个脚本的结果，隐藏了也要算。用完调返回的函数 */
  hold(id: string): () => void {
    this.#held.set(id, (this.#held.get(id) ?? 0) + 1); this.#wake(id); let done = false;
    return () => { if (done) return; done = true; const n = this.#held.get(id)! - 1; if (n) this.#held.set(id, n); else this.#held.delete(id); };
  }

  /** 把共用的代码和这格自己的开关合在一起 */
  #view() {
    const uses = this.#uses ?? {}, was = new Map(this.#state.scripts.map(s => [s.id, s]));
    this.#set({ ready: this.#shelf.ready, error: this.#shelf.error, scripts: this.#shelf.scripts.map(s => {
      const on = s.id in uses, hidden = uses[s.id] ?? false, old = was.get(s.id);
      return old && old.source === s.source && old.inputs === s.inputs && old.looks === s.looks && old.on === on && old.hidden === hidden ? old : { ...s, on, hidden };
    }) });
  }
  /** 这格开着哪些，存起来下次用 */
  uses = () => this.#uses;
  /** 换成上次存的开关。null 是以前只有一格时的设置，存在后台 */
  restore(uses: Uses | null) {
    this.#uses = uses; if (!this.#state.ready) return;
    for (const id of [...this.#runs.keys()]) this.#stop(id); this.#view(); this.#fit(); this.#all();
  }
  /** 别的窗口换了开关。只动变了的那几个，其余的不重算 */
  adopt(uses: Uses) {
    const was = this.#uses ?? {}; this.#uses = uses; if (!this.#state.ready) return; const on = this.#state.scripts.filter(s => s.on); this.#view(); this.#fit(); const left = this.#uses;
    for (const s of on) if (!(s.id in left)) this.#stop(s.id);
    for (const s of this.#state.scripts) if (s.on) { if (!on.some(x => x.id === s.id)) this.#start(s.id, 'restart'); else if (was[s.id] !== s.hidden) this.#show(s.id); }
  }
  async load() {
    if (this.#state.ready) return;
    await this.#shelf.load(); if (this.#state.ready) return;
    if (!this.#shelf.ready) { this.#set({ error: this.#shelf.error }); return; }
    const own = this.#uses ?? Object.fromEntries(this.#shelf.scripts.filter(s => s.on).map(s => [s.id, s.hidden]));
    this.#uses = Object.fromEntries(Object.entries(own).filter(([id]) => this.#shelf.scripts.some(s => s.id === id)));
    this.#view(); this.#fit(); this.#all();
  }
  /** 几格加起来太多时，这格后开的先关掉 */
  #fit() {
    let over = this.#chart ? this.#shelf.running(this.#member.group) - MAX_ON : 0; if (over <= 0) return;
    this.#uses = Object.fromEntries(Object.entries(this.#uses ?? {}).filter((_, i, all) => i < all.length - over)); this.#view();
    this.#set({ error: `几张图加起来最多同时用 ${MAX_ON} 个脚本，这格多出来的先关掉了` });
  }

  /** 标签页关了，以后不用再通知 */
  quit() { this.#deaf(); clearTimeout(this.#told); for (const id of [...this.#runs.keys()]) this.#stop(id); clearInterval(this.#timer); this.#cancel(); this.#shelf.leave(this.#member); if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.#back); }

  // —— 修改脚本 ——

  /** 新的加在最后。改了代码、参数或开关时重算 */
  put(s: Script): string {
    const old = this.#script(s.id);
    if (s.on && !old?.on && this.#shelf.running(this.#member.group) >= MAX_ON) return `图上最多同时用 ${MAX_ON} 个脚本（几张图合计），请先移除一些`;
    const { [s.id]: _, ...rest } = this.#uses ?? {}; this.#uses = !s.on ? rest : old?.on ? { ...this.#uses, [s.id]: s.hidden } : { ...rest, [s.id]: s.hidden };
    const raw = this.#shelf.scripts.find(x => x.id === s.id);
    if (!raw || raw.source !== s.source || raw.inputs !== s.inputs || raw.looks !== s.looks || raw.on !== s.on || raw.hidden !== s.hidden) this.#shelf.put(s, this.#member);
    this.#view();
    if (s.on && old?.on && old.looks !== s.looks) this.#restyle(s.id);
    if (!s.on) this.#stop(s.id);
    else if (!old?.on || old.source !== s.source) this.#start(s.id, 'restart');
    else if (old.inputs !== s.inputs) this.#start(s.id, 'now');
    else if (old.hidden !== s.hidden) this.#show(s.id);
    return '';
  }
  quiet(ids: ReadonlySet<string>) { const was = this.#quiet; this.#quiet = ids; for (const s of this.#state.scripts) if (s.on && was.has(s.id) !== ids.has(s.id)) this.#show(s.id); }
  merge(homes: ReadonlyMap<string, string>) { const was = this.#homes; this.#homes = homes; for (const s of this.#state.scripts) if (s.on && was.get(paneId(s.id)) !== homes.get(paneId(s.id))) this.#show(s.id); }
  dock(ids: ReadonlySet<string>) { const was = this.#docked; this.#docked = ids; for (const s of this.#state.scripts) if (s.on && was.has(s.id) !== ids.has(s.id)) this.#show(s.id); }
  rerun(id: string) { this.#start(id, 'restart'); }
  deals(on: boolean) { this.#shelf.showDeals(on); }
  /** 脚本占了几个格子 */
  panes = () => Object.values(this.#state.runs).filter(r => r.pane).length;
  remove(id: string) { this.#shelf.remove(id); }

  // —— 图表 ——

  market(instruments: Instrument[]) { this.#instruments = instruments; }
  attach(k: Chart) { this.#chart = k; this.#key = ''; if (this.#state.ready) this.#fit(); return () => { for (const id of [...this.#runs.keys()]) this.#stop(id); this.#cancel(); this.#key = ''; this.#deep = undefined; this.#chart = null; }; }
  /** 换品种或周期，旧结果不能留在新的 K 线上 */
  clear() {
    this.#cancel();
    this.#key = ''; this.#deep = undefined;
    for (const [id, r] of this.#runs) { this.#kill(r); if (this.#rests(id)) this.#close(r); this.#mark(id, { busy: false, old: undefined, done: undefined, result: undefined, raw: undefined }); this.#hide(id); }
  }
  /** 脚本是按正常 K 线写的，砖块上算出来的会误导人，所以停着 */
  pause() { if (this.#key || !this.#state.paused) this.clear(); if (!this.#state.paused) this.#set({ paused: true }); }
  /** K 线有变化时调用：刚加载、往前补历史、实时更新 */
  feed(active: Instrument, interval: Interval, real?: () => Candle[], past = false) {
    const bars = this.#chart?.getDataList() ?? [], key = `${active.id} ${interval}${real ? ' 平均' : ''}${past ? ' 回放' : ''}`; this.#real = real; this.#past = past; if (this.#state.paused) this.#set({ paused: false }); if (!bars.length) return;
    this.#active = active; this.#interval = interval;
    const fresh = key !== this.#key, older = bars[0]!.timestamp !== this.#first;
    this.#key = key; this.#first = bars[0]!.timestamp;
    if (fresh) { this.#deep = undefined; this.#cancel(); }
    // 一个要算的都没有时，不用多取这一段历史。以后要算时再取
    if (fresh || older) { if (this.#state.scripts.some(s => s.on && !this.#rests(s.id))) this.#preheat(active.id, interval); else this.#warm = { bars: undefined, size: 0 }; }
    for (const s of this.#state.scripts) if (s.on) {
      if (older && !fresh && isStrategy(s.source)) continue;
      // 往前补了历史：等新的预热历史到了再算，旧图先留着
      if (older && !fresh && !this.#runs.get(s.id)?.trimmed && this.#state.runs[s.id]?.result) continue;
      this.#start(s.id, fresh ? 'restart' : older && !this.#runs.get(s.id)?.trimmed ? 'now' : 'live');
    }
  }
  #gone = new AbortController();
  /** 换了图，上一张图还没取完的历史不要了 */
  #cancel() { this.#gone.abort(); this.#gone = new AbortController(); }
  /** 取图最左边之前的历史。先用已有的 K 线出图，取到后再算准确的 */
  #preheat(symbol: string, interval: Interval) {
    const first = this.#first, size = warmFor(this.#state.scripts), warm: Warm = { bars: undefined, size }; this.#warm = warm;
    void this.#shelf.api.page(symbol, interval, first, this.#gone.signal, size).then(p => { const list = p.candles.filter(c => c.time < first); return this.#real ? heikin(list) : list; }, () => []).then(bars => {
      if (this.#warm !== warm || !this.#key) return;
      warm.bars = bars;
      for (const s of this.#state.scripts) {
        const r = this.#runs.get(s.id), run = this.#state.runs[s.id]; if (!s.on || !r || r.trimmed || isStrategy(s.source)) continue;
        // 没有更早的历史，而且算的就是现在这些 K 线：不用重算
        if (!bars.length && r.first === first && (r.busy || run?.result && !run.old)) r.settled = true;
        else if (!run?.error) this.#start(s.id, 'now');
      }
    });
  }
  /** 取回测要用的全部历史，取完再算 */
  async #dig(symbol: string, interval: Interval) {
    const deep: Deep = this.#deep = { ready: false, bars: [] }, strategies = () => this.#state.scripts.filter(s => s.on && isStrategy(s.source));
    try {
      for (let end = this.#past ? this.#first : undefined; ;) {
        const page = await this.#shelf.api.page(symbol, interval, end, this.#gone.signal, 2000, true); if (this.#deep !== deep) return;
        const older = page.candles.filter(c => end === undefined || c.time < end); deep.bars = [...older, ...deep.bars]; end = older[0]?.time;
        if (!page.hasMore || end === undefined || deep.bars.length > BARS) break;
      }
    } catch {
      if (this.#deep !== deep) return;
      this.#deep = undefined;
      for (const s of strategies()) { const r = this.#runs.get(s.id); if (r) this.#fail(s.id, r, 'NO_HISTORY', false); }
      return;
    }
    deep.ready = true; for (const s of strategies()) this.#start(s.id, 'now');
  }
  /** 策略只用已经收盘的 K 线，信号不会闪来闪去 */
  #closed(chart: ReturnType<Chart['getDataList']>) {
    const bar = ({ time: timestamp, ...b }: Candle) => ({ ...b, timestamp }), shown = this.#real?.().map(bar) ?? chart;
    const first = shown[0]!.timestamp, all = [...this.#deep!.bars.filter(c => c.time < first).map(bar), ...shown];
    if (nextTime(this.#interval, all.at(-1)!.timestamp) + LATE > Date.now()) all.pop();
    return all.slice(-BARS);
  }
  redraw() { for (const s of this.#state.scripts) if (s.on) this.#show(s.id); }
  /** 每个开着的脚本最后一根上的数值，标在价格轴上 */
  marks(price: number) { return this.#state.paused ? [] : this.#state.scripts.filter(s => s.on && !s.hidden && !this.#quiet.has(s.id)).flatMap(s => this.readings(s.id, -1, price).map(v => ({ ...v, title: scriptName(s.source), pane: v.main ? 'candle_pane' : paneId(s.id) }))); }
  /** 脚本的每一根是什么时间。图左边之外预热的那些也要知道，用到时才算 */
  #where(raw: Result, first: number, count: number): Where {
    let made: { bars: { timestamp: number }[]; at: number } | undefined; const skip = raw.skip ?? 0;
    const get = () => { if (made) return made; const chart = this.#chart?.getDataList() ?? [], left = chart[0]?.timestamp ?? 0, [a, b] = [this.#deep?.bars ?? [], this.#warm.bars ?? []], bars = [...(a.length > b.length ? a : b).filter(c => c.time < left).map(c => ({ timestamp: c.time })), ...chart]; return made = { bars, at: Math.round(indexAt(bars, first)) - skip }; };
    return { place: `${this.#active?.id ?? ''} ${this.#interval}`, last: skip + count - 1, time: i => { const { bars, at } = get(); return bars[i + at]?.timestamp; }, index: t => { const { bars, at } = get(); return indexAt(bars, t) - at; } };
  }
  #dress(id: string, raw: Result, first: number, count: number) { if (EN) { raw.warnings = raw.warnings.map(say); raw.inputs = raw.inputs.map(inEnglish); } return { raw, result: styled(raw, this.#script(id)?.looks, this.#where(raw, first, count)), rev: ++revs }; }
  /** 单独改样子的那一个图形，原来是什么样。现在不在图上时没有 */
  art(id: string, mark: string): ArtPart | undefined { const run = this.#state.runs[id]; return run?.raw && partOfOne(marked(run.raw, this.#where(run.raw, run.first, run.bars ?? 0), [...Object.keys(this.#script(id)?.looks ?? {}), mark]), mark); }
  /** 只改样子，数值不用重算 */
  #restyle(id: string) { const run = this.#state.runs[id], raw = run?.raw; if (raw) { this.#mark(id, { result: styled(raw, this.#script(id)?.looks, this.#where(raw, run.first, run.bars ?? 0)) }); this.#show(id); } }
  /** 脚本的一条线，给算在它上面的指标用。还没算出来时没有 */
  line = ({ pine, line }: Pick<FromPine, 'pine' | 'line'>): Outer | undefined => {
    const run = this.#state.runs[pine]; if (!run?.raw) return undefined; const outer = `${this.#tag} ${pine} ${line}`;
    if (!outside.has(outer)) outside.set(outer, bars => {
      const now = this.#state.runs[pine], l = now?.raw?.layers.find(x => x.kind === 'plot' && x.key === line); if (!now?.raw || l?.kind !== 'plot' || !bars.length) return bars.map(() => NaN);
      // 往前往后移只是画的位置，数值还是那一根的
      const shift = shiftOf(bars, now.first, now.raw); return bars.map((_, i) => l.values[i - shift] ?? NaN);
    });
    return { outer, rev: run.rev ?? 0 };
  };
  readings(id: string, at: number, price: number, most?: number) { const s = this.#state.runs[id]; return this.#chart && s?.result ? scriptReadings(this.#chart, s.result, s.first, at, price, most) : []; }

  // —— 运行 ——

  /** 窗口收起来或被挡住时，跟着行情的重算先停，回来马上补上。脚本提醒在后台另外算，不受影响 */
  readonly #back = () => { if (!document.hidden) for (const id of [...this.#late]) this.#wake(id); };
  #all() { if (this.#key) for (const s of this.#state.scripts) if (s.on) this.#start(s.id, 'restart'); }
  #kill(r: Run) { clearTimeout(r.next); clearTimeout(r.limit); r.next = undefined; r.request = 0; r.again = 'no'; this.#shelf.lanes.leave(r); if (r.busy && !r.queued) this.#close(r); r.busy = r.queued = false; }
  #stop(id: string) {
    const r = this.#runs.get(id); if (!r) return;
    this.#kill(r); this.#close(r); this.#runs.delete(id); this.#late.delete(id); this.#drop(id);
    for (const key of outside.keys()) if (key.startsWith(`${this.#tag} ${id} `)) outside.delete(key);
    const { [id]: _, ...runs } = this.#state.runs; this.#set({ runs });
  }
  #start(id: string, how: 'restart' | 'now' | 'live') {
    if (!this.#key || !this.#chart) return;
    if (how === 'live' && typeof document !== 'undefined' && document.hidden) return void this.#late.add(id);
    if (this.#rests(id)) { if (!this.#idle(id)) still.missed(); this.#late.add(id); /* 代码或品种换了，旧图不能留着 */ if (how === 'restart' && this.#state.runs[id]?.result) { this.#mark(id, { result: undefined, raw: undefined, old: undefined }); this.#hide(id); } return; }
    this.#late.delete(id); let r = this.#runs.get(id);
    if (!r) this.#runs.set(id, r = { request: 0, busy: false, again: 'no', waiting: 0, started: 0, ended: 0, ms: 0, first: 0, last: 0, for: undefined, count: 0, trimmed: false, seen: '', quiet: false, kept: 0, tries: 0, settled: false, queued: false, born: 0, still: 0, warm: false, cut: undefined });
    if (how === 'restart') { this.#kill(r); r.tries = 0; }
    // 后来才加的脚本用到更长的均线，已有的历史不够，重新取。取到后会再算一次
    if (how !== 'live' && this.#active && this.#warm.size < warmFor(this.#state.scripts)) this.#preheat(this.#active.id, this.#interval);
    // 出错的脚本不跟着每次报价重试
    if (how === 'live' && (this.#state.runs[id]?.error || (!this.#warm.bars && this.#state.runs[id]?.result))) return;
    // 还在排队，轮到时用的就是最新的
    if (r.queued) { if (how !== 'live' && r.quiet) this.#run(id, r); return; }
    if (r.busy) { if (r.again !== 'now') r.again = how === 'live' ? 'live' : 'now'; return; }
    if (how === 'live') {
      // 算得越慢歇得越久，不让脚本占满处理器
      if (!r.next) r.next = setTimeout(() => { r.next = undefined; if (this.#rests(id)) this.#late.add(id); else if (this.#warm.bars) this.#run(id, r, true); }, Math.max(0, beat(Math.max(r.started + REST, r.ended + r.ms * 4)) - Date.now()));
      return;
    }
    clearTimeout(r.next); r.next = undefined; this.#run(id, r); void this.#recall(id, r);
  }
  /** 等新结果的时候，先把上次的图放上去 */
  #mode() { return this.#real ? `${this.#interval} 平均` : this.#interval; }
  async #recall(id: string, r: Run) {
    const s = this.#script(id), active = this.#active, { request } = r; if (!this.#shelf.keeper || this.#past || !s || !active || this.#state.runs[id]?.result) return;
    const v = await this.#shelf.keeper.get(keyOf(id, active.id, this.#mode())), bars = this.#chart?.getDataList() as Bar[] | undefined;
    // 读的时候可能已经算完、换了品种或改了代码
    if (!v || !bars || !request || r.request !== request || !r.busy || this.#state.runs[id]?.result) return;
    if (v.version !== this.#shelf.version || v.source !== s.source || v.inputs !== JSON.stringify(s.inputs) || !aligned(v, bars, t => indexAt(bars, t))) return;
    if (!v.result.main && !this.#state.runs[id]?.pane && slotCount(this.#chart!) >= MAX_PANES) return;
    this.#mark(id, { old: true, ...this.#dress(id, v.result, v.first, v.count), inputs: EN ? v.result.inputs.map(inEnglish) : v.result.inputs, first: v.first, bars: v.count, pane: !v.result.main }); this.#show(id);
    // 存的是准确的图，不能换成没预热过的，直接等预热后的
    if (!r.settled) { this.#kill(r); if (this.#warm.bars) this.#run(id, r); }
  }
  #keep(id: string, r: Run, result: Result, last: number, ms: number) {
    const s = this.#script(id), now = Date.now(); if (!this.#shelf.keeper || this.#past || !s || !this.#active) return;
    // 更新一次很快，不代表从头算也快
    if (!r.settled || (r.quiet ? !r.kept || now - r.kept < EVERY : ms < WORTH)) return;
    r.kept = now; const keeper = this.#shelf.keeper, key = keyOf(id, this.#active.id, this.#mode());
    void keeper.put(key, { version: this.#shelf.version, source: s.source, inputs: JSON.stringify(s.inputs), result, first: result.first ?? r.first, last, count: result.count ?? r.count, ms, at: now });
  }
  #run(id: string, r: Run, quiet = false, turn = false) {
    const s = this.#script(id), active = this.#active; if (!s?.on || !this.#chart || !active || !this.#key) return;
    const shown = this.#chart.getDataList(), test = isStrategy(s.source); if (!shown.length) return;
    if (test && !this.#deep?.ready) { this.#mark(id, { busy: true, done: undefined, error: undefined }); if (!this.#deep) void this.#dig(active.id, this.#interval); return; }
    const before = this.#warm.bars ?? [], bars = test ? this.#closed(shown) : [...before.map(({ time: timestamp, ...b }) => ({ ...b, timestamp })), ...shown].slice(-MAX_BARS), warm = test ? bars.findIndex(b => b.timestamp >= shown[0]!.timestamp) : Math.max(0, bars.length - shown.length);
    if (test && (!bars.length || warm < 0)) { this.#fail(id, r, 'FEW_BARS', false); return; }
    // 没有新的 K 线收盘，结果不会变
    if (test && quiet && this.#state.runs[id]?.result && r.last === bars.at(-1)!.timestamp) { r.started = r.ended = Date.now(); return; }
    // 价格没动、只多了一点成交量，而脚本又不看成交量：算出来还是一样
    const end = bars.at(-1)!, seen = `${bars.length} ${bars[0]!.timestamp} ${end.timestamp} ${end.open} ${end.high} ${end.low} ${end.close} ${restless(s.source) ? end.volume : ''}`;
    if (quiet && seen === r.seen && !restless(s.source, true) && this.#state.runs[id]?.result && !this.#state.runs[id]?.old) { r.started = r.ended = Date.now(); return; }
    // 先占着编号排队，等的时候可以先放上次的图。真正开始时再取一遍 K 线
    if (!turn) {
      Object.assign(r, { request: ++this.#ids, busy: true, queued: true, quiet, again: 'no', settled: test || this.#warm.bars !== undefined });
      if (!this.#state.runs[id]?.result) this.#mark(id, { busy: true, done: undefined, error: undefined });
      this.#shelf.lanes.enter(r, () => { r.queued = r.busy = false; this.#run(id, r, quiet, true); if (!r.busy) this.#shelf.lanes.leave(r); }, !quiet); return;
    }
    if (!r.worker) {
      const w = r.worker = this.#spawn(); r.born = Date.now(); r.still = 0; r.warm = false; this.#timer ??= setInterval(this.#sweep, SWEEP);
      w.onmessage = e => { if (r.worker === w) this.#hear(id, r, e.data); };
      w.onerror = e => { if (r.worker === w) this.#fail(id, r, e.message || '运行环境没有启动，请刷新页面'); };
    }
    // 新开的线程不知道上次为了算完截到了哪一根。会学习的脚本换个起点结果就不同，所以告诉它
    const cut = !r.warm && r.cut?.for?.source === s.source && r.cut.for.inputs === s.inputs && r.cut.key === this.#key ? { from: r.cut.from, brief: r.cut.brief } : undefined;
    const packed = pack(bars.map(({ timestamp: time, open, high, low, close, volume = 0 }) => ({ time, open, high, low, close, volume })), this.#interval);
    r.seen = seen; r.busy = true; r.quiet = quiet; r.again = 'no'; r.waiting = 0; r.started = Date.now(); r.first = bars[warm]!.timestamp; r.settled = test || this.#warm.bars !== undefined; r.last = bars.at(-1)!.timestamp; r.for = s; r.count = bars.length - warm;
    // 实时重算时不闪“计算中”
    if (!this.#state.runs[id]?.result) this.#mark(id, { busy: true, done: undefined, error: undefined });
    this.#watch(id, r);
    r.worker.postMessage({ type: 'run', id: r.request, source: s.source, inputs: s.inputs, bars: packed, ...(warm && { warm }), ...(cut && { cut }), info: infoOf(active), timeframe: toTimeframe(this.#interval) }, [packed.buffer]);
  }
  /** 自动试参数要用的 K 线，和图上那次回测完全一样。还没取完时没有 */
  trial(id: string): TrialJob | undefined {
    const s = this.#script(id), active = this.#active, shown = this.#chart?.getDataList() ?? [], run = this.#state.runs[id]; if (!s || !active || !this.#key || !this.#deep?.ready || !shown.length || !run?.result?.backtest) return undefined;
    const bars = this.#closed(shown), warm = bars.findIndex(b => b.timestamp >= shown[0]!.timestamp), all = this.#instruments, moment = this.#past && bars.length ? this.#moment(bars.at(-1)!.timestamp) : undefined; if (!bars.length || warm < 0) return undefined;
    return { source: s.source, bars: pack(bars.map(({ timestamp: time, open, high, low, close, volume = 0 }) => ({ time, open, high, low, close, volume })), this.#interval), ...(warm && { warm }), info: infoOf(active), timeframe: toTimeframe(this.#interval), fetch: (ticker, timeframe, from, to) => this.#shelf.market.bars(ticker, timeframe, from, to, all, active, moment) };
  }
  /** 现在算的是哪个品种、哪个周期 */
  place = () => this.#key;
  #watch(id: string, r: Run) {
    clearTimeout(r.limit);
    const left = r.started + (isStrategy(this.#script(id)?.source ?? '') ? PATIENT : TOTAL) - Date.now();
    r.limit = setTimeout(() => this.#fail(id, r, r.waiting ? 'SLOW_DATA' : left <= TIMEOUT ? 'TOO_LONG' : 'TIMEOUT'), Math.max(0, r.waiting ? left : Math.min(TIMEOUT, left)));
  }
  #hear(id: string, r: Run, m: FromWorker) {
    if (m.id !== r.request) return;
    if (m.type === 'step') { this.#watch(id, r); if (!r.quiet) this.#mark(id, { done: m.done }); }
    else if (m.type === 'score') return;
    else if (m.type === 'need') {
      const worker = r.worker!, answer = (a: Omit<Extract<ToWorker, { type: 'bars' }>, 'type' | 'key'>) => {
        if (r.worker !== worker || r.request !== m.id) return;
        if (!--r.waiting) this.#shelf.lanes.back(r); this.#watch(id, r); worker.postMessage({ type: 'bars', key: m.key, ...a });
      };
      if (!r.waiting++) this.#shelf.lanes.leave(r); this.#watch(id, r);
      this.#shelf.market.bars(m.ticker, m.timeframe, m.from, m.to, this.#instruments, this.#active!, this.#past ? this.#moment(r.last) : undefined).then(answer, (e: Error) => answer({ error: e.message }));
    } else if (m.type === 'fail') this.#fail(id, r, m.error, false);
    else {
      // 留着状态的下次只算一根，不用歇那么久
      this.#rest(r, m.kept && !r.quiet ? Math.min(m.ms, REST) : m.ms); r.tries = 0; r.warm = m.kept === true; r.cut = m.cut && { ...m.cut, for: r.for, key: this.#key };
      const { result } = m, count = result.count ?? r.count; r.trimmed = count < r.count;
      const had = this.#state.runs[id]?.pane;
      if (!result.main && !had && this.#chart && slotCount(this.#chart) >= MAX_PANES) { this.#fail(id, r, 'PANES', false); this.#mark(id, { inputs: result.inputs }); return; }
      this.#mark(id, { busy: false, old: undefined, done: undefined, error: undefined, ...this.#dress(id, result, result.first ?? r.first, count), inputs: result.inputs, first: result.first ?? r.first, ms: m.ms, bars: count, pane: !result.main }, r.quiet);
      this.#show(id); if (r.for?.source === this.#script(id)?.source && r.for?.inputs === this.#script(id)?.inputs) this.#keep(id, r, result, r.last, m.ms);
      // 什么都没留着的，下次反正从头算，又要等好一会儿，就先关掉
      if (m.kept === false && r.again !== 'now' && !this.#held.has(id) && m.ms * 4 >= GAP) this.#close(r);
      this.#follow(id, r);
    }
  }
  /** 回放到了哪一刻，和那以前的 K 线。算的时候图上可能又走了几根，不能算进来 */
  #moment(last: number): Moment {
    const shown = this.#real?.() ?? (this.#chart?.getDataList() ?? []).map(({ timestamp: time, open, high, low, close, volume = 0 }) => ({ time, open, high, low, close, volume })), warm = this.#real ? [] : this.#warm.bars ?? [];
    return { until: nextTime(this.#interval, last), bars: [...warm, ...shown].filter(b => b.time <= last) };
  }
  #rest(r: Run, ms: number) { this.#shelf.lanes.leave(r); clearTimeout(r.limit); r.busy = false; r.ms = ms; r.ended = Date.now(); }
  #follow(id: string, r: Run) { const { again } = r; r.again = 'no'; if (again !== 'no') this.#start(id, again); }
  #fail(id: string, r: Run, raw: string, stop = true) {
    this.#rest(r, 0);
    // 卡住的线程只能直接结束，下次运行再开新的
    if (stop) this.#close(r);
    r.request = 0; this.#drop(id);
    this.#mark(id, { busy: false, old: undefined, done: undefined, error: said(explain(raw)), result: undefined, raw: undefined, pane: false });
    if (r.again === 'now') { this.#follow(id, r); return; }
    r.again = 'no';
    // 可能只是刚才电脑太忙，歇一会儿自己再试，不用等人来点
    if (/^(?:STRATEGY_SLOW|TOO_LONG|SLOW_DATA|NO_HISTORY)$/.test(raw) && r.tries < RETRY.length) { clearTimeout(r.next); r.next = setTimeout(() => { r.next = undefined; if (this.#runs.get(id) === r && this.#state.runs[id]?.error) this.#start(id, 'now'); }, RETRY[r.tries++]!); }
  }

  // —— 画到图上 ——

  #theme(): Theme { const c = this.#css; return { accent: c('--accent'), ink: c('--ink'), mute: c('--mute'), panel: c('--panel'), raise: c('--raise'), line: c('--line'), up: c('--up'), down: c('--down') }; }
  #show(id: string) {
    this.#wake(id); const k = this.#chart, s = this.#script(id), run = this.#state.runs[id], full = run?.result, price = this.#active?.pricePrecision ?? 2; if (!k || !s || !run || !full) return;
    const result = this.#docked.has(id) ? { ...full, drawings: { main: { ...full.drawings.main, tables: [] }, sub: { ...full.drawings.sub, tables: [] } } } : full;
    const theme = { ...this.#theme(), kit: !!kitOf(s.source) }, pane = paneId(id), over = `${pane}_main`, visible = !s.hidden && !this.#quiet.has(id), before = subPanes(k).length, count = run.bars ?? 0;
    const d = result.drawings.main, onMain = result.main || !!result.backtest || result.layers.some(l => l.main) || Object.values(d).some(x => x.length);
    if (result.main) dropPart(k, pane); else showPart(k, pane, pane, viewOf(result, false, run.first, count, theme), visible, price, this.#homes);
    if (onMain) showPart(k, over, 'candle_pane', viewOf(result, true, run.first, count, theme, this.#state.deals), visible, price); else dropPart(k, over);
    if (subPanes(k).length !== before) resizePanes(k);
    this.#set({});
  }
  /** 内容清空，格子留着，换品种时图不会上下跳 */
  #hide(id: string) { const k = this.#chart; if (k) for (const part of [paneId(id), `${paneId(id)}_main`]) clearPart(k, part); }
  #drop(id: string) { const k = this.#chart; if (!k) return; const before = subPanes(k).length; dropPart(k, paneId(id)); dropPart(k, `${paneId(id)}_main`); if (subPanes(k).length !== before) resizePanes(k); }
}
export const spawnWorker = (): Port => new Worker(new URL('./pine-worker.ts', import.meta.url), { type: 'module', name: 'pine' }) as unknown as Port;
/** 开着的时候一直要这个脚本的结果，哪怕它在图上是隐藏的 */
export function useHold(engine: ScriptEngine, ids: readonly string[]) { const all = ids.join(' '); useEffect(() => { const ends = all ? all.split(' ').map(id => engine.hold(id)) : []; return () => ends.forEach(f => f()); }, [engine, all]); }
