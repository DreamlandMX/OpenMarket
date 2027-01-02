import { hiddenIn } from './direct.ts';

/**
 * 记下从 root 能走到的每个对象、数组、Map 和 Set 的内容，返回一个还原函数。
 * PineTS 自己的存档只记变量指向谁，不记里面的内容，数组和矩阵会在每次报价时重复追加，所以不能用它的。
 */
export function capture(root: object, skip: Iterable<unknown>): () => void {
  const seen = new Set<unknown>(skip), todo: object[] = [root], shapes = new Map<string, Shape>(), objs: object[] = [], notes: Note[] = [], vals: unknown[] = [];
  const visit = (v: unknown) => { if (typeof v === 'object' && v !== null && !seen.has(v)) { seen.add(v); todo.push(v); } };
  seen.add(root); const grows = growing(root);
  for (let o = todo.pop(); o; o = todo.pop()) {
    if (ArrayBuffer.isView(o) || o instanceof Date) continue;
    // 自定义类型的说明每根 K 线都新建一份，建好以后只读，脚本也碰不到。一个类型有上百个字段时，它们占了要存的一大半
    if ('_definitionKeys' in o && '__name__' in o) continue;
    if ('_definition' in o && '_udt' in o) seen.add(o._definition);
    objs.push(o);
    if (Array.isArray(o)) { if (grows.has(o)) { notes.push(new Tail(o)); for (const v of o) visit(v); continue; } if (numeric(o)) { notes.push(Float64Array.from(o)); continue; } const was = o.slice(); for (const v of was) visit(v); notes.push(was); }
    else if (o instanceof Map) { const was = [...o]; for (const [k, v] of was) { visit(k); visit(v); } notes.push(was); }
    else if (o instanceof Set) { const was = [...o]; was.forEach(visit); notes.push(was); }
    else {
      // 现算的属性和只读属性没有状态，不用管
      const it = o as Record<string, unknown>, more = hiddenIn(o), all = more ? [...Object.keys(it), ...more] : Object.keys(it), fixed = all.filter(k => !Object.getOwnPropertyDescriptor(it, k)!.writable), name = `${all.join('\u0001')}\u0002${fixed.join('\u0001')}`;
      let s = shapes.get(name); if (!s) shapes.set(name, s = { all: new Set(all), keys: fixed.length ? all.filter(k => !fixed.includes(k)) : all });
      notes.push(s); for (const k of s.keys) { const v = it[k]; vals.push(v); visit(v); }
    }
  }
  return undoer(objs, notes, vals);
}
/** 属性名都一样的对象有几十万个，名字只记一份 */
interface Shape { all: ReadonlySet<string>; keys: readonly string[] }
type Note = Shape | unknown[] | Float64Array | Tail;
/** 每根 K 线往后加一格的历史，只有最后一格会改。只记多长和最后几格，前面的不用存也不用比 */
class Tail { readonly size: number; readonly last: unknown[]; constructor(o: unknown[]) { this.size = o.length; this.last = o.slice(-3); } }
/** 脚本的变量和每一步的中间值，PineTS 只写最后一格（见它的 init、set、param，它自己的存档也只记最后一格）。带偏移的是借别人的，不算 */
function growing(root: object): Set<unknown[]> {
  const out = new Set<unknown[]>(), c = root as Record<string, unknown>, all = [c, ...(c.lctx instanceof Map ? c.lctx.values() as Iterable<Record<string, unknown>> : [])];
  for (const one of all) for (const kind of ['const', 'var', 'let', 'params']) { const list = one[kind]; if (typeof list === 'object' && list !== null) for (const v of Object.values(list) as { data?: unknown; offset?: unknown }[]) if (v && Array.isArray(v.data) && v.offset === 0) out.add(v.data); }
  return out;
}
function putTail(o: unknown[], was: Tail) { o.length = was.size; const from = was.size - was.last.length; for (let i = 0; i < was.last.length; i++) if (!same(o[from + i], was.last[i])) o[from + i] = was.last[i]; }
/** 全是数字的长数组，历史里绝大多数是它。存成紧凑的，比起来快得多 */
function numeric(o: unknown[]): o is number[] { if (o.length < 64) return false; for (let i = 0; i < o.length; i++) if (typeof o[i] !== 'number') return false; return true; }
/** 和 Object.is 一样：NaN 等于 NaN，0 不等于 -0。每次报价要比几百万次，所以直接写开 */
const same = (a: unknown, b: unknown) => a === b ? a !== 0 || 1 / a === 1 / (b as number) : a !== a && b !== b;
function putNumbers(o: unknown[], was: Float64Array) { o.length = was.length; for (let i = 0; i < was.length; i++) { const v = was[i]!; if (!same(o[i], v)) o[i] = v; } }
function putItems(o: unknown[], was: unknown[]) { o.length = was.length; for (let i = 0; i < was.length; i++) { const v = was[i]; if (!same(o[i], v)) o[i] = v; } }
/** 单独写在外面，不然上面收集时用的东西会跟着一起留在内存里 */
const undoer = (objs: object[], notes: Note[], vals: unknown[]) => () => {
  let at = 0;
  for (let n = 0; n < objs.length; n++) {
    const o = objs[n]!, was = notes[n]!;
    if (was instanceof Tail) putTail(o as unknown[], was);
    else if (was instanceof Float64Array) putNumbers(o as unknown[], was);
    else if (!Array.isArray(was)) {
      const it = o as Record<string, unknown>; for (const k of Object.keys(it)) if (!was.all.has(k)) delete it[k];
      for (const k of was.keys) { const v = vals[at++]; if (!same(it[k], v)) it[k] = v; }
    } else if (Array.isArray(o)) putItems(o, was);
    else if (o instanceof Map) { o.clear(); for (const [k, v] of was as [unknown, unknown][]) o.set(k, v); }
    else { const set = o as Set<unknown>; set.clear(); for (const v of was) set.add(v); }
  }
};
