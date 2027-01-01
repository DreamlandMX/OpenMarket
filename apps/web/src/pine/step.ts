import { PineTS } from 'pinets';
import { forget, lazyVars, quick, trim } from './direct.ts';
import { resolver } from './imports.ts';
import { attach, type Context as Asking } from './request.ts';

/* PineTS 的私有方法，版本已锁定，升级时要重新核对（run.test.ts 里有逐值比较） */
interface Context { data: Record<string, { data?: unknown[] }>; strategy?: { equity: number; config?: unknown; pending_orders?: Waiting[] }; result: unknown; marketData: unknown; source: unknown; _varSnapshot?: unknown; pine: { str: Text } }
interface Inside { _initializeContext(...a: unknown[]): Context; setAlertMode(mode: 'realtime' | 'all'): void; setImportResolver(r: unknown): void; run(i: unknown): Promise<Context>; updateTail(c: Context): Promise<boolean>; _executeIterations(c: Context, fn: unknown, from: number, to: number): Promise<void>; _snapshotVarState(c: Context): unknown; _restoreVarState(c: Context, s: unknown): void }
interface Waiting { status: string; limit?: number; stop?: number; profit?: number; loss?: number; trail_price?: number; trail_points?: number; trail_offset?: number }
/** 下一根一开盘就成交的单子，不等价格 */
const atOnce = (c: Context) => (c.strategy?.pending_orders ?? []).some(o => o.status === 'pending' && [o.limit, o.stop, o.profit, o.loss, o.trail_price, o.trail_points, o.trail_offset].every(v => v === undefined || Number.isNaN(v)));
const Base = PineTS as unknown as new (source: object, ticker: string, timeframe: string, count: number) => Inside;

/**
 * 记下从 root 能走到的每个对象、数组、Map 和 Set 的内容，返回一个还原函数。
 * PineTS 自己的存档只记变量指向谁，不记里面的内容，数组和矩阵会在每次报价时重复追加，所以不能用它的。
 */
export function capture(root: object, skip: Iterable<unknown>): () => void {
  const seen = new Set<unknown>(skip), todo: object[] = [root], shapes = new Map<string, Shape>(), objs: object[] = [], notes: Note[] = [], vals: unknown[] = [];
  const visit = (v: unknown) => { if (typeof v === 'object' && v !== null && !seen.has(v)) { seen.add(v); todo.push(v); } };
  seen.add(root);
  for (let o = todo.pop(); o; o = todo.pop()) {
    if (ArrayBuffer.isView(o) || o instanceof Date) continue;
    objs.push(o);
    if (Array.isArray(o)) { const was = o.slice(); was.forEach(visit); notes.push(was); }
    else if (o instanceof Map) { const was = [...o]; for (const [k, v] of was) { visit(k); visit(v); } notes.push(was); }
    else if (o instanceof Set) { const was = [...o]; was.forEach(visit); notes.push(was); }
    else {
      // 现算的属性和只读属性没有状态，不用管
      const it = o as Record<string, unknown>, all = Object.keys(it), fixed = all.filter(k => !Object.getOwnPropertyDescriptor(it, k)!.writable), name = `${all.join('\u0001')}\u0002${fixed.join('\u0001')}`;
      let s = shapes.get(name); if (!s) shapes.set(name, s = { all: new Set(all), keys: fixed.length ? all.filter(k => !fixed.includes(k)) : all });
      notes.push(s); for (const k of s.keys) { const v = it[k]; vals.push(v); visit(v); }
    }
  }
  return undoer(objs, notes, vals);
}
/** 属性名都一样的对象有几十万个，名字只记一份 */
interface Shape { all: ReadonlySet<string>; keys: readonly string[] }
type Note = Shape | unknown[];
/** 单独写在外面，不然上面收集时用的东西会跟着一起留在内存里 */
const undoer = (objs: object[], notes: Note[], vals: unknown[]) => () => {
  let at = 0;
  for (let n = 0; n < objs.length; n++) {
    const o = objs[n]!, was = notes[n]!;
    if (!Array.isArray(was)) {
      const it = o as Record<string, unknown>; for (const k of Object.keys(it)) if (!was.all.has(k)) delete it[k];
      for (const k of was.keys) { const v = vals[at++]; if (!Object.is(it[k], v)) it[k] = v; }
    } else if (Array.isArray(o)) { o.length = was.length; for (let i = 0; i < was.length; i++) if (!Object.is(o[i], was[i])) o[i] = was[i]; }
    else if (o instanceof Map) { o.clear(); for (const [k, v] of was as [unknown, unknown][]) o.set(k, v); }
    else { const set = o as Set<unknown>; set.clear(); for (const v of was) set.add(v); }
  }
};

interface Text { tostring(v: unknown, format?: unknown): string }
const dotted = new WeakSet<object>();
/** "#.2" 这种点后面不是 # 或 0 的格式，PineTS 会把小数点丢掉，30 印成 302。Java 的数字格式会留着点，印成 30.2 */
function keepDot(str: Text) {
  const own = Object.getPrototypeOf(str) as Text; if (dotted.has(own)) return; dotted.add(own); const was = own.tostring;
  own.tostring = function (this: Text, v, f) {
    // "+#.00;-#.00" 分号前面给正数用，后面给负数用，PineTS 会原样印出来
    if (typeof f === 'string' && f.includes(';') && !f.includes("'")) { const n = Number((v as { get?: (i: number) => unknown } | null)?.get?.(0) ?? v), [plus, minus] = f.split(';') as [string, string]; if (n < 0 && minus) { v = -n; f = minus; } else f = plus; }
    return was.call(this, v, typeof f === 'string' && !f.includes("'") ? f.replace(/^([^#0,.]*[#0,]*[#0])\.(?![#0,.])/, "$1'.'") : f);
  };
}
/** 照现在的速度算不完，keep 是大约能算完的根数 */
export class TooMuch extends Error { readonly keep: number; constructor(keep: number) { super('TOO_MUCH'); this.keep = keep; } }
export interface Limits { /** 全部 K 线最多算多久 */ budget: number; /** 超过这么久才存档，以后只更新最后一根 */ slow: number; step: (done: number) => void; /** 换成直达写法来提速。测试里关掉，用来核对结果 */ quick: boolean; /** 不算用不到的跨周期表达式 */ lazy?: boolean; /** 脚本写明别的周期要多少根时照办 */ full?: boolean; /** 不存没人读的历史。main 是图上这一遍，side 是别的周期 */ trim?: { main: boolean; side: boolean }; /** 记下每根 K 线触发的提醒 */ alerts?: boolean; /** 找出策略在最后一根 K 线上的买卖信号 */ orders?: boolean }
const MIN = 50, SETTLE = 2000, /** 策略算不完就什么都没有，看久一点再下结论 */ SURE = 15_000;

/** 一根一根地算：报告进度，估计算不完就提前停下 */
export class Stepper extends Base {
  readonly #limits: Limits; readonly #count: number; readonly #start = performance.now(); #said = 0; #keep: boolean | undefined;
  /** 策略在每根 K 线收盘时的资金 */ readonly equity: number[] = []; /** 每根收盘时有没有等着下一根开盘成交的单子 */ readonly waiting: boolean[] = [];
  constructor(source: object, ticker: string, timeframe: string, count: number, limits: Limits) { super(source, ticker, timeframe, count); this.#limits = limits; this.#count = count; this.setImportResolver(resolver); if (limits.alerts) this.setAlertMode('all'); }
  /** 小周期的数据从什么时候开始有 */ since = -Infinity; /** 缺了什么数据 */ readonly lacks = new Set<string>();
  override _initializeContext(...a: unknown[]) {
    const c = super._initializeContext(...a), { budget, quick: fast, lazy = true, trim: short, full = true } = this.#limits;
    keepDot(c.pine.str);
    // 别的周期算的时候也要报告进度，不然会被当成卡住
    const beat = () => {
      const now = performance.now(); if (now - this.#said >= 250) { this.#said = now; this.#limits.step(0); }
      if (now - this.#start > budget && this.#count > MIN) throw new TooMuch(Math.max(MIN, Math.floor(this.#count / 2)));
    };
    attach(c as unknown as Asking, { deep: false, own: '', hooks: { quick: fast, lazy: fast && lazy, trim: !!short?.side, full, beat, since: t => { this.since = Math.max(this.since, t); }, lack: s => { this.lacks.add(s); } } }); if (short?.main) trim(c);
    // 画图时 PineTS 只看 indicator() 的声明，策略写的标签、线和方框上限不起作用，一律按 50 个
    let declared: unknown; Object.defineProperty(c, 'indicator', { get: () => declared ?? c.strategy?.config, set: v => { declared = v; }, enumerable: true, configurable: true });
    return c;
  }
  /** 能不能只更新最后一根 */
  get kept() { return this.#keep === true; }
  override async _executeIterations(c: Context, fn: unknown, from: number, to: number) {
    fn = lazyVars(fn); if (this.#limits.quick) fn = quick(fn);
    // 最后一根是单独跑的
    if (to - from < 2) { await super._executeIterations(c, fn, from, to); this.#note(c); return; }
    let mark = 0, at = 0, begun = 0, late = 0;
    for (let i = from; i < to; i++) {
      await super._executeIterations(c, fn, i, i + 1);
      this.#note(c);
      const now = performance.now(), spent = now - this.#start;
      // 第一根可能在等别的行情，不拿来估速度
      if (i === from) { mark = begun = now; at = i; continue; }
      if (now - this.#said >= 250) { this.#said = now; this.#limits.step((i + 1) / this.#count); }
      if (now - mark < 500) continue;
      // 电脑忙一下，那半秒会显得特别慢。连着三次都估出来算不完，平均速度也算不完，才是真的算不完
      const each = Math.min((now - mark) / (i - at), (now - begun) / (i - from)); mark = now; at = i;
      late = spent + (to - i - 1) * each > this.#limits.budget ? late + 1 : 0;
      if ((late > 2 || spent > this.#limits.budget) && spent > Math.min(c.strategy ? SURE : SETTLE, this.#limits.budget / 2) && late && this.#count > MIN) throw new TooMuch(Math.max(MIN, Math.min(Math.floor(this.#limits.budget * 0.8 / each), Math.floor(this.#count * 0.8))));
    }
  }
  #note(c: Context) { if (c.strategy) { this.equity.push(c.strategy.equity); this.waiting.push(atOnce(c)); } }
  override _snapshotVarState(c: Context) {
    this.#keep ??= performance.now() - this.#start >= this.#limits.slow;
    // 策略每次都从头算
    if (!this.#keep || c.strategy) return null;
    // 上一份存档不能再存进这一份里，不然一份套一份，每根新 K 线都多占一截内存
    c._varSnapshot = undefined;
    // 行情由 PineTS 自己增减，不能一起还原
    return capture(c, [this, ...Object.values(this), c.data, ...Object.values(c.data), ...Object.values(c.data).map(s => s?.data), c.result, c.marketData, c.source, c._varSnapshot]);
  }
  override _restoreVarState(c: Context, undo: unknown) {
    (undo as () => void)(); forget(c);
    // 存档是在它自己记完之后才挂上去的，会被一起清掉，下次还要用
    c._varSnapshot = undo;
  }
}
