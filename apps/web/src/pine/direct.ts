/*
 * 提速。PineTS 把 Pine 翻译成 JS 后，每读写一个变量都要经过好几层通用函数，还要反复拼接字符串当名字。
 * 这里把翻译结果里最常见的几种调用换成等价的直达写法，算法不变。遇到不常见的情况都交回 PineTS 原来的函数。
 * 依赖 PineTS 0.13.2 的内部结构，升级时要重新核对（direct.test.ts 里有逐值比较）。
 */
import { skipped } from './request.ts';
interface Series { data: unknown[]; offset: number; beforeStart: unknown }
interface Local { id?: string; let: Record<string, unknown>; var: Record<string, unknown>; [READY]?: true; [SLOTS]?: { epoch: number; series: Series }[] }
type Any = (...a: never[]) => unknown;
type Two = (a: unknown, b: unknown) => unknown;
interface PineArray { array: unknown[]; type: string }
interface PineMatrix { matrix: unknown[][]; context: object }
interface Context extends Local {
  params: Record<string, unknown[]>; data: { close: Series }; lctx: Map<string, Local>; _pathStack: string[]; _callStack: string[];
  pine: { math: Record<`__${'gt' | 'lt' | 'ge' | 'le' | 'eq' | 'neq'}`, Two> & { param: (v: unknown, index: undefined, name: string) => unknown }; array: { new_float: (n: number) => PineArray }; matrix: { new: (rows: number, cols: number) => PineMatrix } };
  get(s: unknown, i: number): unknown; init(t: unknown, v: unknown): unknown; set(t: unknown, v: unknown): void; precision(v: unknown): unknown; peekCtx(): Local; param(v: unknown, index: undefined, name: string): unknown;
}
const SLOTS = Symbol('slots'), READY = Symbol('ready'), LIMIT = 2 ** 53, SCALE = 1e10, NEAR = 1e-10;
/** 和 PineTS 的 precision 一样，保留 10 位小数 */
const round = (v: number) => Math.abs(v) * SCALE < LIMIT ? Math.round(v * SCALE) / SCALE : v;

// 字符串要整段跳过，里面的内容不能改
const TOKENS = /, undefined, (?:(\$\$)\.id \+ )?'p(\d+)'\)|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`|const p(\d+) = (\$|math)\.param\(|const p(\d+) = request\.param\((?=(?:await )?\$\.call\()|(?<![\w$.])\$\.(get|init|set|call|peekCtx|precision)\(|(?<![\w$.])\$\.pine\.math\.__(gt|lt|ge|le|eq|neq)\(/g;
/** 取别的周期时，第三个参数是要在那边算的表达式 */
const REQUEST = /request\.security(_lower_tf)?\(p(\d+), p(\d+), p(\d+)/g;
const HEAD = /^(?:async )?\(?\$\)? => \{/;
export function rewrite(code: string): string | undefined {
  const head = HEAD.exec(code)?.[0]; if (!head) return;
  // 开头和结尾都认出来的 param 才换
  const starts = new Set<string>(), ends = new Set<string>(), owners = new Map<string, string>(), asked = new Map([...code.matchAll(REQUEST)].map(m => [m[4]!, `${m[4]}, ${m[2]}, ${m[3]}, ${!!m[1]}`]));
  for (const [, own, end, start] of code.matchAll(TOKENS)) { if (start) starts.add(start); if (end) { ends.add(end); owners.set(end, own ? `${own}.id` : "''"); } }
  const out = code.replace(TOKENS, (all: string, own?: string, end?: string, start?: string, from?: string, request?: string, name?: string, op?: string) =>
    end ? starts.has(end) ? `, ${own ?? '$'}, ${end})` : all
      : start ? ends.has(start) ? `const p${start} = ${from === '$' ? '$param' : '$mathParam'}(` : all
        : request ? asked.has(request) && owners.has(request) ? `${all}$skip(${owners.get(request)}, ${asked.get(request)}) ? NaN : ` : all
        : name || op ? `$${name ?? op}(` : all);
  return `${head}\n  const {$get, $init, $set, $call, $peekCtx, $precision, $param, $mathParam, $gt, $lt, $ge, $le, $eq, $neq, $skip} = $direct($, $flat);${out.slice(head.length)}`;
}

/**
 * 哪些变量和参数从头到尾只读当前值。PineTS 给每个名字都存全部历史，脚本长一点就要 1 GB 以上，大半时间花在搬这些没人读的数上。
 * 只看写法，有一处看不懂就当作要用历史。
 */
export interface Flat { /** 全局变量 */ top: [kind: 'let' | 'var', name: string][]; /** 函数里的变量 */ inner: [kind: 'let' | 'var', name: string][]; params: Set<number> }
export function flatOf(code: string): Flat {
  const names = new Map<string, boolean>(), params = new Map<number, boolean>(), safe = new Set<number>();
  for (const m of code.matchAll(/(\$\$?)\.(let|var)\.([\w$]+)/g)) {
    const key = `${m[1]} ${m[2]} ${m[3]}`, before = code.slice(Math.max(0, m.index - 10), m.index), after = code.slice(m.index + m[0].length, m.index + m[0].length + 12);
    const ok = /\$\.get\($/.test(before) ? after.startsWith(', 0)') : /\$\.(?:init|initVar|set)\($/.test(before) ? after.startsWith(', ') : /^\s*$/.test(before.slice(before.lastIndexOf('\n') + 1)) && /^ = \$\.init(?:Var)?\(/.test(after);
    names.set(key, ok && names.get(key) !== false);
  }
  // 这些函数只读参数的当前值。math.sum 要读历史，不在里面
  for (const [, list] of code.matchAll(/(?<![\w$.])(?:math\.(?:max|min|abs|round|floor|ceil|sqrt|pow|log|log10|exp|sign|avg)|int|float)\((p\d+(?:, p\d+)*)\)/g)) for (const p of list!.split(', ')) safe.add(Number(p.slice(1)));
  for (const [, n] of code.matchAll(/(?<![\w$.'"]|const )p(\d+)(?![\w$'"])/g)) params.set(Number(n), !params.has(Number(n)) && safe.has(Number(n)));
  const list = (scope: string) => [...names].filter(([k, ok]) => ok && k.startsWith(`${scope} `)).map(([k]) => k.split(' ').slice(1) as ['let' | 'var', string]);
  return { top: list('$'), inner: list('$$'), params: new Set([...params].filter(([, ok]) => ok).map(([n]) => n)) };
}
const trimmed = new WeakSet<object>();
const hidden = new WeakMap<object, readonly string[]>();
/** 这个对象里有哪些藏起来的名字。存档时要一起记，不然退回去重算会多算一遍 */
export const hiddenIn = (o: object): readonly string[] | undefined => hidden.get(o);
/** 这个环境每次都从头算，可以不存没人读的历史 */
export const trim = (context: object) => { trimmed.add(context); };

function helpers($: Context, flat: Flat | undefined) {
  const S = $.data.close.constructor as new (data: unknown[], offset: number) => Series, { math } = $.pine, stack = $._pathStack, calls = $._callStack, { lctx } = $, paths = new Map<string, Map<string, string>>();
  const nameOf = (o: Local, n: number) => o === $ ? `p${n}` : `${o.id}p${n}`;
  /** 同一处参数每次都写进同一个序列，不再重新拼名字、建对象 */
  const slot = (v: number, o: Local, n: number) => {
    const list = o[SLOTS] ??= []; let x = list[n];
    if (!x && flat?.params.has(n)) x = list[n] = { epoch: Infinity, series: new S([v], 0) };
    if (!x || (x.epoch !== own.epoch && x.epoch !== Infinity)) { const data = $.params[nameOf(o, n)] ??= []; if (!data.length) data.push(v); x = list[n] = { epoch: own.epoch, series: new S(data, 0) }; }
    const { data } = x.series; data[data.length - 1] = v; return x.series;
  };
  // PineTS 只搬列得出来的属性，藏起来的就只留当前值
  const hide = (o: Local, list: Flat['top']) => { o[READY] = true; for (const [kind, name] of list) if (o[kind] && !(name in o[kind])) { Object.defineProperty(o[kind], name, { value: undefined, writable: true, configurable: true, enumerable: false }); hidden.set(o[kind], [...hidden.get(o[kind]) ?? [], name]); } };
  if (flat) hide($, flat.top);
  const compare = (name: 'gt' | 'lt' | 'ge' | 'le' | 'eq' | 'neq'): Two => math[`__${name}`];
  const [gt, lt, ge, le, eq, neq] = (['gt', 'lt', 'ge', 'le', 'eq', 'neq'] as const).map(compare) as [Two, Two, Two, Two, Two, Two];
  const own = {
    epoch: 0,
    $skip: (owner: string, n: number, a: number, b: number, lower: boolean) => skipped($, owner, n, a, b, lower),
    $get: (s: unknown, i: number) => {
      if (i === 0) {
        if (s instanceof S) { if (s.offset === 0) { const { data } = s, n = data.length; return n === 0 ? s.beforeStart : data[n - 1]; } }
        else if (typeof s === 'number') return s;
      }
      return $.get(s, i);
    },
    $init: (t: unknown, v: unknown) => { if (t instanceof S && typeof v === 'number') { t.data[t.data.length - 1] = v; return t; } return $.init(t, v); },
    $set: (t: unknown, v: unknown) => { if (t instanceof S && t.offset === 0 && typeof v === 'number') { const { data } = t; if (data.length) data[data.length - 1] = round(v); return; } $.set(t, v); },
    $precision: (v: unknown) => typeof v === 'number' ? round(v) : $.precision(v),
    $peekCtx: () => { const id = stack[stack.length - 1]; if (!id) return $; const o = lctx.get(id) ?? $.peekCtx(); if (flat && !o[READY]) hide(o, flat.inner); return o; },
    $call: (fn: Any, id: string, ...args: never[]) => {
      const parent = stack.length ? stack[stack.length - 1]! : ''; let known = paths.get(parent); if (!known) paths.set(parent, known = new Map());
      let path = known.get(id); if (path === undefined) known.set(id, path = parent ? `${parent}|${id}` : id);
      calls.push(id); stack.push(path);
      try { const r = fn(...args); return r === undefined ? NaN : r; } finally { calls.pop(); stack.pop(); }
    },
    $param: (v: unknown, o: Local, n: number) => typeof v === 'number' ? slot(v, o, n) : v instanceof S ? v : $.param(v, undefined, nameOf(o, n)),
    $mathParam: (v: unknown, o: Local, n: number) => typeof v === 'number' ? slot(v, o, n) : v instanceof S ? v : math.param(v, undefined, nameOf(o, n)),
    // Pine 的比较：有空值时结果也是空值，相差不到 1e-10 算相等
    $gt: ((a, b) => typeof a === 'number' && typeof b === 'number' ? a !== a || b !== b ? NaN : Math.abs(a - b) < NEAR ? false : a > b : gt(a, b)) as Two,
    $lt: ((a, b) => typeof a === 'number' && typeof b === 'number' ? a !== a || b !== b ? NaN : Math.abs(a - b) < NEAR ? false : a < b : lt(a, b)) as Two,
    $ge: ((a, b) => typeof a === 'number' && typeof b === 'number' ? a !== a || b !== b ? NaN : Math.abs(a - b) < NEAR ? true : a > b : ge(a, b)) as Two,
    $le: ((a, b) => typeof a === 'number' && typeof b === 'number' ? a !== a || b !== b ? NaN : Math.abs(a - b) < NEAR ? true : a < b : le(a, b)) as Two,
    $eq: ((a, b) => typeof a === 'number' && typeof b === 'number' ? a !== a || b !== b ? NaN : Math.abs(a - b) < NEAR : eq(a, b)) as Two,
    $neq: ((a, b) => typeof a === 'number' && typeof b === 'number' ? a !== a || b !== b ? NaN : Math.abs(a - b) >= NEAR : neq(a, b)) as Two,
  };
  return own;
}
const made = new WeakMap<object, ReturnType<typeof helpers>>();
function direct(context: object, flat: Flat) {
  let own = made.get(context);
  if (!own) { own = helpers(context as Context, trimmed.has(context) ? flat : undefined); made.set(context, own); quicken(context as Context); }
  return own;
}
/** 状态还原后，记住的序列可能已经不在了，下次用到时重新找 */
export const forget = (context: object) => { const own = made.get(context); if (own) own.epoch++; };

/** 数组和矩阵最常用的几个方法。类没有导出，只能从实例上找到再换，整个线程只换一次 */
let done = false;
function quicken($: Context) {
  if (done) return; done = true;
  type Method = (this: PineArray & PineMatrix, ...a: unknown[]) => unknown;
  const array = Object.getPrototypeOf($.pine.array.new_float(0)) as Record<string, Method>, matrix = Object.getPrototypeOf($.pine.matrix.new(0, 0)) as Record<string, Method>;
  const inside = (i: unknown, n: number): i is number => Number.isInteger(i) && (i as number) >= 0 && (i as number) < n;
  const { get, set, size } = array as { get: Method; set: Method; size: Method }, { get: cell, row } = matrix as { get: Method; row: Method };
  array.get = function (...a) { const [i] = a; return a.length === 1 && inside(i, this.array.length) ? this.array[i] : get.apply(this, a); };
  array.set = function (...a) { const [i, v] = a; if (a.length === 2 && typeof v === 'number' && this.type === 'float' && inside(i, this.array.length)) { this.array[i] = round(v); return; } return set.apply(this, a); };
  array.size = function (...a) { return a.length ? size.apply(this, a) : this.array.length; };
  matrix.get = function (...a) { const [r, c] = a; if (a.length !== 2 || !inside(r, this.matrix.length) || !inside(c, this.matrix[0]!.length)) return cell.apply(this, a); const v = this.matrix[r]![c]; return v === undefined ? NaN : v; };
  // 新建一个数组要绑 50 个方法。取一行时借用同类数组的方法，只换内容
  const models = new WeakMap<object, Map<boolean, object>>();
  matrix.row = function (...a) {
    const [r] = a, values = a.length === 1 && inside(r, this.matrix.length) ? this.matrix[r] : undefined;
    if (!values || typeof values[0] !== 'number' || !this.context) return row.apply(this, a);
    let known = models.get(this.context); if (!known) models.set(this.context, known = new Map());
    const whole = Number.isInteger(values[0]), model = known.get(whole);
    if (!model) { known.set(whole, row.apply(this, a) as object); return row.apply(this, a); }
    const one = Object.create(model) as PineArray; one.array = [...values]; return one;
  };
}

const once = new WeakMap<object, unknown>();
/** var x = 自己写的函数()：Pine 只在第一根算一次，PineTS 每根都调用一遍再扔掉结果。函数里建表格、画线时，会多出一堆空的盖在上面 */
export function lazyVars(fn: unknown): unknown {
  if (typeof fn !== 'function') return fn;
  let out = once.get(fn);
  if (!out) {
    out = fn;
    try { const from = fn.toString(), code = from.replace(/(\$\.initVar\(\$\$?\.var\.[\w$]+, )(?=[^\n]*\$\.call\()(?!\(\) =>)/g, '$1() => '); if (code !== from) out = Object.assign(new Function(`return ${code}`)() as object, fn); } catch { /* 换不了就用原来的 */ }
    once.set(fn, out);
  }
  return out;
}

const ready = new WeakMap<object, unknown>();
/** 换不了就原样返回 */
export function quick(fn: unknown): unknown {
  if (typeof fn !== 'function') return fn;
  let out = ready.get(fn);
  if (!out) {
    try { const from = fn.toString(), code = rewrite(from); out = code ? Object.assign(new Function('$direct', '$flat', `return ${code}`)(direct, flatOf(from)) as object, fn) : fn; } catch { out = fn; }
    ready.set(fn, out);
  }
  return out;
}
