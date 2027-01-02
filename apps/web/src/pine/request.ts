import { PineTS } from 'pinets';
import { capture } from './capture.ts';
import { forget, lazyVars, quick, trim } from './direct.ts';
import { prune, reach } from './prune.ts';

/*
 * 脚本取别的周期或品种。PineTS 会把脚本在那个周期上再跑一遍，这里接手“再跑一遍”这一步：
 * 用提速写法跑，报告进度，用不到的表达式不算。还补上 PineTS 没做的一种：小周期的那一遍里再取大周期，它会直接拿小周期的数据顶替。
 * 依赖 PineTS 0.13.2 的内部结构，升级时要重新核对（request.test.ts）。
 */
interface Bar { openTime: number; closeTime: number }
interface Series { data: unknown[] }
export interface Context {
  tickerId: string; timeframe: string; source: object; isSecondaryContext: boolean; cache: Record<string, { context: Context; pineTS?: Side; dataVersion?: number }>; params: Record<string, unknown[]>; data: Record<string, Series>; inputs: Record<string, unknown>; marketData: Bar[]; sDate?: number;
  get(s: unknown, i: number): unknown; dataVersion: number; idx: number; secondaryContextCount?: number; transpiledFn: unknown; _ltfTruncatedBodies?: Record<string, unknown>; _requestParamSources?: Record<string, unknown>;
  pine: { request: Record<'security' | 'security_lower_tf', Request> & { param: (source: unknown, index: unknown, name: string) => unknown }; array: { new_float: (n: number) => object } };
}
type Request = (...raw: unknown[]) => Promise<unknown>;
interface Inside { markAsSecondary(c: Context): void; runPretranspiled(fn: unknown, inputs: unknown): Promise<Context>; _initializeContext(...a: unknown[]): Context; _executeIterations(c: Context, fn: unknown, from: number, to: number): Promise<void>; _restoreVarState(c: Context, s: unknown): void; updateTail(c: Context): Promise<boolean> }
const Base = PineTS as unknown as new (source: object, ticker: string, timeframe: string, count?: number, from?: number, to?: number) => Inside;

export interface Hooks { /** 换成提速写法 */ quick: boolean; /** 跳过用不到的表达式 */ lazy: boolean; /** 不存没人读的历史 */ trim: boolean; /** 脚本写明要多少根就算多少根。算不完时关掉，只多取平常那么多 */ full: boolean; /** 每算一小段调用一次，用来报告进度和停下算不完的脚本 */ beat: () => void; /** 小周期的数据从什么时候开始有 */ since: (time: number) => void; /** 缺了什么数据 */ lack: (what: string) => void; /** 这次用到了只能从头算的取法 */ whole: () => void }
/** 别的周期变了，前面的 K 线也跟着变，只更新最后一根不够 */
export class Redo extends Error { constructor() { super('REDO'); } }
const DAY = 86_400_000, MOST = 40, CHUNK = 20;
/** 大周期往前多取这么多根，长均线在图的最左边才算得出来 */
const AHEAD = 500;
/** 很小的周期最多往前多取这么多根，几十个品种一起要时才不会算太久 */
const WARM = 3000;
const length = (t: string) => { const m = /^(\d*)([SDWM]?)$/.exec(t); return m ? (Number(m[1]) || 1) * ({ S: 1000, D: DAY, W: 7 * DAY, M: 31 * DAY }[m[2]!] ?? 60_000) : 0; };
const clean = (t: string) => t.replace(/^1(?=[DWM]$)/, '');
const bare = (t: string) => t.slice(t.indexOf(':') + 1);

/** 每个环境怎么处理它的请求。own 是这一遍为哪处请求跑的，deep 表示这是小周期的那一遍，里面的请求要真的去取 */
interface Role { hooks: Hooks; deep: boolean; own: string; /** own 在哪根算过了 */ at?: number }
const roles = new WeakMap<object, Role>();
/** 要不要在别的周期上再跑一遍。不用的话交给 PineTS 原来的函数 */
function target(c: Context, ticker: unknown, timeframe: unknown, lower: boolean) {
  if (typeof ticker !== 'string' || typeof timeframe !== 'string' || /[;=]/.test(ticker) || (c.isSecondaryContext && (lower || !roles.get(c)?.deep)) || !c.marketData.length) return;
  const symbol = bare(ticker || c.tickerId), frame = timeframe || c.timeframe, long = length(frame);
  if (!long || (symbol === bare(c.tickerId) && clean(frame) === clean(c.timeframe)) || (lower && long > length(c.timeframe))) return;
  return { symbol, frame, long };
}
/** 这处请求的表达式在这里是不是不用算。a 和 b 是品种和周期，在表达式之前已经算好 */
export function skipped(context: object, prefix: string, n: number, a: number, b: number, lower: boolean): boolean {
  const c = context as Context, role = roles.get(c); if (!role) return false;
  // 循环里取好几个品种时会反复走到这里，每根只算一次。算多次的话均线也会跟着错
  if (`${prefix}p${n}` === role.own) return role.at === c.idx;
  if (!role.hooks.lazy) return false;
  // 排在后面的请求不会影响这一遍要的结果
  const own = /^(.*)p(\d+)$/.exec(role.own); if (own && !role.deep && prefix === own[1] && n > Number(own[2])) return true;
  return !!target(c, c.params[`${prefix}p${a}`]?.at(-1), c.params[`${prefix}p${b}`]?.at(-1), lower);
}

/** time 和 time_close 是对象，读的是当时那根的时间。PineTS 有几处忘了取值就存下来，结果全变成最后一根的时间 */
const still = (v: unknown) => typeof v === 'object' && v !== null && '__value' in v ? v.__value : v;

class Side extends Base {
  readonly #role: Role;
  constructor(parent: Context, ticker: string, timeframe: string, from: number, role: Role) { super(parent.source, ticker, timeframe, undefined, from, parent.marketData.at(-1)!.closeTime); this.#role = role; this.markAsSecondary(parent); }
  override _initializeContext(...a: unknown[]) { const c = super._initializeContext(...a); attach(c, this.#role); if (this.#role.hooks.trim) trim(c); return c; }
  _snapshotVarState(c: Context & { _varSnapshot?: unknown; result?: unknown }) { if (this.#role.deep) return null; c._varSnapshot = undefined; return capture(c, [this, ...Object.values(this), c.data, ...Object.values(c.data), ...Object.values(c.data).map(s => s?.data), c.result, c.marketData, c.source]); }
  override _restoreVarState(c: Context & { _varSnapshot?: unknown }, undo: unknown) { (undo as () => void)(); forget(c); delete this.#role.at; c._varSnapshot = undo; }
  override async _executeIterations(c: Context, fn: unknown, from: number, to: number) {
    const { quick: fast, beat } = this.#role.hooks; fn = lazyVars(fn); if (fast) fn = quick(fn);
    for (let i = from; i < to; i += CHUNK) { await super._executeIterations(c, fn, i, Math.min(to, i + CHUNK)); beat(); }
  }
}

const short = new WeakMap<object, Map<string, unknown>>();
/** 让这处请求每根都算到，再去掉和它无关的语句。去不了就留着 */
function shorten(body: unknown, name: string, lazy: boolean): unknown {
  if (typeof body !== 'function') return body;
  let known = short.get(body); if (!known) short.set(body, known = new Map());
  const place = /p\d+$/.exec(name)?.[0] ?? name, id = `${name} ${lazy}`; let out = known.get(id);
  if (!out) { try { const old = body.toString(), whole = reach(old, name), code = (lazy && prune(whole, place)) || whole; out = code !== old ? Object.assign(new Function(`return ${code}`)() as object, body) : body; } catch { out = body; } known.set(id, out); }
  return out;
}

/** calc_bars_count 写成名字还是写在最后都认。没写是 0 */
function countOf(raw: unknown[], lower: boolean): number {
  const named = raw.find((a): a is { calc_bars_count: unknown } => typeof a === 'object' && a !== null && 'calc_bars_count' in a), last = named ? named.calc_bars_count : raw[lower ? 6 : 7];
  const v = Array.isArray(last) ? last[0] as unknown : last, n = Number((v as { get?: (i: number) => unknown } | null | undefined)?.get?.(0) ?? v ?? 0); return n > 0 ? Math.floor(n) : 0;
}
/** 有没有写 lookahead_on。看不准的都当有 */
const ahead = (raw: unknown[]) => { const on = (v: unknown): boolean => v === true || v === 'lookahead_on' || Array.isArray(v) && typeof v[1] === 'string' && on(v[0]) || typeof v === 'object' && v !== null && 'lookahead' in v && v.lookahead !== 'lookahead_off'; return raw.slice(3).some(on); };
const words = (v: unknown): string => JSON.stringify(v, (_, x: unknown) => typeof x === 'number' && !Number.isFinite(x) ? String(x) : x) ?? '';
/** 图上只更新最后一根时，那边也只更新尾巴。那边变了的那根如果还管着图上前面的 K 线，就要整段重算 */
async function refresh(c: Context, key: string, name: string, wide: boolean) {
  const hit = c.cache[key]; if (!hit?.pineTS || !hit.context || c.dataVersion <= (hit.dataVersion ?? 0)) return;
  const list = () => hit.context.params[name] ?? [], at = list().length - 1, was = words(list()[at]), open = hit.context.marketData[at]?.openTime ?? 0;
  await hit.pineTS.updateTail(hit.context); hit.dataVersion = c.dataVersion;
  if ((wide || list().length - 1 > at) && open < c.marketData.at(-1)!.openTime && words(list()[at]) !== was) throw new Redo();
}
/** 换掉这个环境里的两个取数函数 */
export function attach(c: Context, role: Role) {
  const { request } = c.pine, { hooks } = role; roles.set(c, role);
  const get = c.get.bind(c); c.get = (s, i) => { const v = still(s); return get(v !== s && typeof v === 'object' ? v : s, i); };
  const { param } = request; request.param = (source, index, name) => {
    if (name === role.own && role.at === c.idx) return [c.params[name]!.at(-1), name];
    if (name === role.own && c.isSecondaryContext) role.at = c.idx;
    return param(Array.isArray(source) ? source.map(still) : still(source), index, name);
  };
  // 我们的品种都用美元或美元稳定币计价，互相换算是 1。别的货币没有汇率数据，给空值
  const money = (v: unknown) => { const x = Array.isArray(v) ? v[0] as unknown : v, t = x === undefined || x === null || Number.isNaN(x) || x === '' ? 'USD' : String(x).toUpperCase(); return /^USD[TC]?$/.test(t) ? 'USD' : t; };
  (request as unknown as { currency_rate: (a: unknown, b: unknown) => number }).currency_rate = (a, b) => { const from = money(a); return from === money(b) ? 1 : (hooks.lack(`没有 ${from} 和 ${money(b)} 之间的汇率，相关内容是空的`), NaN); };
  const wrap = (kind: 'security' | 'security_lower_tf') => {
    const original = request[kind], lower = kind === 'security_lower_tf';
    request[kind] = async (...raw) => {
      const [ticker, timeframe, expression] = [0, 1, 2].map(i => { const v = raw[i]; return Array.isArray(v) && v.length === 2 && typeof v[1] === 'string' ? v as [unknown, string] : undefined; }), name = expression?.[1];
      const to = name && name !== role.own ? target(c, ticker?.[0], timeframe?.[0], lower) : undefined;
      if (!name || !to || raw.length > (lower ? 7 : 8)) return original(...raw);
      if (lower) hooks.whole();
      // 小周期只要开高低收这些现成的数据时，PineTS 不用再跑一遍
      const source = c._requestParamSources?.[name], builtins = Object.values(c.data);
      if (lower && (Array.isArray(source) ? source : [source]).every(s => typeof s === 'object' && s !== null && (builtins.includes(s as Series) || '_udt' in s || (s as Series).data?.some(v => typeof v === 'object' && v !== null && '_udt' in v)))) return original(...raw);
      const key = `${to.symbol}_${to.frame}_${name}${lower ? '_lower' : ''}`; if (lower || role.deep) hooks.whole(); else await refresh(c, key, name, ahead(raw) || clean(to.frame) === clean(c.timeframe));
      if (!c.cache[key] && (c.secondaryContextCount ?? 0) < MOST) {
        c.secondaryContextCount = (c.secondaryContextCount ?? 0) + 1;
        const start = c.sDate || c.marketData[0]!.openTime, from = lower ? start : start - Math.max(Math.min(30 * DAY, WARM * to.long), AHEAD * to.long);
        // 写了 calc_bars_count 就算最近这么多根，不多也不少
        const most = countOf(raw, lower), exact = c.marketData.at(-1)!.closeTime + 1 - most * to.long, since = !most ? from : hooks.full && !lower ? exact : Math.max(from, exact);
        const side = new Side(c, to.symbol, to.frame, since, { hooks, deep: lower, own: name });
        const place = /p\d+$/.exec(name)?.[0] ?? name, body = c._ltfTruncatedBodies?.[place] ?? c.transpiledFn, context = await side.runPretranspiled(shorten(body, name, hooks.lazy), c.inputs).catch((e: unknown) => { if (e instanceof Error && e.message === 'TOO_MUCH' || !raw[5]) throw e; return undefined; });
        // 写了 ignore_invalid_symbol 的，没有这个品种时给空值
        if (!context) { c.cache[key] = { failed: true } as unknown as { context: Context }; return NaN; }
        if (lower) hooks.since(context.marketData[0]?.openTime ?? Infinity);
        c.cache[key] = Object.assign({ pineTS: side, dataVersion: c.dataVersion }, { context });
      }
      const cached = c.cache[key]?.context;
      // 周期一样、品种不同：按时间找。那边这根还没有成交时沿用上一根，PineTS 会给空值
      if (cached && !lower && clean(to.frame) === clean(c.timeframe) && !raw[3]) {
        const times = cached.data.openTime!.data as number[], now = c.data.openTime!.data.at(-1) as number; let a = 0, b = times.length;
        while (a < b) { const m = (a + b) >> 1; if (times[m]! <= now) a = m + 1; else b = m; }
        const v = a ? cached.params[name]?.[a - 1] : NaN; return Array.isArray(v) ? [v] : v === undefined ? NaN : v;
      }
      // 那边一根也没有，或者始终没走到，按空值算
      if (cached && !cached.params[name]) return lower ? c.pine.array.new_float(0) : NaN;
      const inside = c.isSecondaryContext; let out: unknown;
      try { c.isSecondaryContext = false; out = await original(...raw); } finally { c.isSecondaryContext = inside; }
      // 这根 K 线里一根小周期都没有时，PineTS 只给一个空数组，要几个就补几个
      const size = lower && !Array.isArray(out) ? c.cache[key]?.context.params[name]?.find(Array.isArray)?.length : 0;
      return size ? [Array.from({ length: size }, () => c.pine.array.new_float(0))] : out;
    };
  };
  wrap('security'); wrap('security_lower_tf');
}
