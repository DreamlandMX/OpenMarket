/*
 * 脚本在别的周期上再跑一遍时，只要请求里的那个表达式。这里从翻译好的代码里去掉和它无关的整条语句。
 * 判断从严：语句写到的名字都用不到才去掉；调用了不认识的函数时，提到的名字全部算写到。看不懂就整段不动。
 */
const TEXT = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/g, /** 对象里的项名（s.p1 的 p1）不是变量名 */ NAME = /(?<![\w$]|(?<!\$\.(?:let|var|const))\.)[A-Za-z_][\w$]*/g, CALL = /([\w$.]+)\s*\(/g;
/** 只算数、不改动参数的函数 */
const SAFE = /^(?:\$\.(?:get|init|initVar|set|precision|peekCtx|toTuple|call|param|pine\.math\.\w+)|(?:ta|math|na|str|color|timeframe|request|syminfo|barstate|ticker|input|nz|fixnan|Math)\.\w+|\w+\.param|na|nz|int|float|bool|string|if|for|while|switch|function|return|await)$/;
const WRITE = /\$\$?\.(?:let|var|const)\.([\w$]+)\s*=(?!=)|\$\.set\(\$\$?\.(?:let|var|const)\.([\w$]+)|(?:const|let|var|function|class)\s+([\w$]+)/g;
/** 用到这些就不能省：账户状态和图形列表受别的语句影响，随机数要按次序取 */
const LINKED = /\bstrategy\.(?:position_|equity|open|closed|net|gross|win|loss|even|max_|avg|margin|account)|\b(?:line|label|box|polyline|linefill|table)\.all\b|\bmath\.random\b/;

interface Line { code: string; plain: string; names: Set<string>; writes: Set<string>; keep: boolean }
/** 最外层的语句：正好缩进两格的行是一条语句的开头 */
function split(code: string) {
  const lines = code.split('\n'); if (lines.length < 3 || !/=> \{$/.test(lines[0]!) || !/^\}/.test(lines.at(-1)!)) return;
  const parts: string[] = [];
  for (const l of lines.slice(1, -1)) { if (/^  [^\s})\]]/.test(l)) parts.push(l); else if (parts.length) parts[parts.length - 1] += `\n${l}`; else return; }
  return { head: lines[0]!, parts };
}
const namesIn = (p: string) => new Set<string>(p.match(NAME));
/** 全局变量，和直接写在最外层的名字 */
const SHARED = /(?<!\$)\$\.(?:let|var|const)\.([\w$]+)/g, OUTER = /^  (?:async )?(?:const|let|var|function|class)\s+([\w$]+)/;
/** 只问数组多长，不会改到它 */
const SIZE = /array\.size\(\$\.get\(\$\.(?:let|var)\.[\w$]+, 0\)\)/g;
/** 改对象里的一项，例如 $.get($.var.s, 0).x = 1。看不出改的是谁，提到的都算改了 */
const FIELD = /[)\]\w$]\??\.[A-Za-z_][\w$]* (?:[-+*/%]?=)(?!=)/;
/** 一看就是单个值的写法。单个值传给别的函数，不会被改掉 */
const PLAIN = /^(?:-?[\d.]+\)|""\)|(?:true|false)\)|(?:float|int|bool)\(|\$\.pine\.math\.|(?:math|input|timeframe)\.\w+\()/;

/** 请求写在循环或 if 里（一次取好几个品种、好几个周期）时，算完表达式就不用往下走了。rest 是去掉的部分 */
function cut(part: string, target: string): { code: string; rest: string } | undefined {
  if (!/^  (?:for|if) \(/.test(part)) return;
  const lines = part.split('\n'), at = lines.findIndex(l => l.includes(target)); if (at < 1 || !/^\s+const p\d+ = request\.param\(.*\);$/.test(lines[at]!)) return;
  const head = lines.slice(0, at + 1), open = head.map(l => l.replace(TEXT, '""')).join('\n').split('').reduce((n, c) => n + (c === '{' ? 1 : c === '}' ? -1 : 0), 0);
  // 外面还有没有没走完的循环，没有的话不能写 break
  const looped = head.some((l, i) => { const deep = /^ */.exec(l)![0].length; return /^\s*(?:for|while) \(/.test(l) && head.slice(i + 1).every(x => !x.trim() || /^ */.exec(x)![0].length > deep); });
  return { code: `${head.join('\n')}\n  ${looped ? 'break' : ''};\n  ${'}'.repeat(open)}`, rest: lines.slice(at + 1).join('\n') };
}

/**
 * 请求写在 if 里时，在别的周期上重跑的那一遍也要每根都走到它，不然那边条件不成立就没有值，或者前后错位。
 * 外面的条件照样算，只是不管结果。name 是带调用位置的完整名字，例如 _fn0p13
 */
export function reach(code: string, name: string): string {
  const lines = code.split('\n'), place = /p\d+$/.exec(name)?.[0], seen = new Set<number>(); if (!place) return code;
  const indent = (l: string) => /^ */.exec(l)![0].length, force = (i: number, on: boolean) => { lines[i] = lines[i]!.replace(/^(\s*(?:\} else )?if \()(.*)(\) \{)$/, (_, a: string, b: string, c: string) => `${a}(${b}, ${on})${c}`); };
  const open = (at: number) => {
    if (seen.has(at)) return; seen.add(at);
    for (let i = at, depth = indent(lines[at]!); i >= 0 && depth > 0; i--) {
      const l = lines[i]!; if (!l.trim() || indent(l) >= depth || !/\{$/.test(l)) continue;
      depth = indent(l);
      if (/^\s*(?:\} else )?if \(.*\) \{$/.test(l)) force(i, true);
      // 在后面的分支里，前面的分支就都不能进
      if (/^\s*\} else\b/.test(l)) for (let j = i - 1; j >= 0; j--) if (indent(lines[j]!) === depth) { force(j, false); if (/^\s*if \(/.test(lines[j]!)) break; if (!/^\s*\} else if \(/.test(lines[j]!)) break; }
      const f = /^\s*(?:async )?function ([\w$]+)\(/.exec(l)?.[1];
      if (f) lines.forEach((x, k) => { for (const m of x.matchAll(/\$\.call\(([\w$]+), (?:\$\$\.id \+ )?["']([^"']+)["']/g)) if (m[1] === f && name.includes(m[2]!)) open(k); });
    }
  };
  const at = lines.findIndex(l => l.includes(`'${place}'`)); if (at >= 0) open(at);
  return lines.join('\n');
}
/** place 是请求里表达式的编号，例如 p12 */
export function prune(code: string, place: string, short = true): string | undefined {
  const s = split(code), target = `'${place}'`; if (!s || !code.includes(target)) return;
  const at = s.parts.findIndex(p => p.includes(target)), less = short ? cut(s.parts[at]!, target) : undefined; if (less) s.parts[at] = less.code;
  const plain = s.parts.map(p => p.replace(TEXT, '""')), bodies = new Map<string, string>(), known = new Map<string, boolean>();
  for (const p of plain) { const f = /^  (?:async )?function ([\w$]+)/.exec(p); if (f) bodies.set(f[1]!, p); }
  // 函数里再调用的函数也要都是安全的
  const pure = (p: string): boolean => !FIELD.test(p.replace(/\$\$?\.(?:let|var|const)\.[\w$]+ =|\.__pineParamTypes__ =/g, '')) && [...p.matchAll(CALL)].every(([, f]) => SAFE.test(f!) || bodies.has(f!)) && [...p.matchAll(/\$\.call\(([\w$]+)/g)].every(([, f]) => clean(f!));
  const clean = (f: string): boolean => { let v = known.get(f); if (v === undefined) { known.set(f, false); const b = bodies.get(f); known.set(f, v = !!b && pure(b)); } return v; };
  // 语句里面用 const、let 写的名字（循环的 i、临时参数）出不了这条语句；函数里的变量每个调用处各有一份。都连不到别的语句
  const outer = new Set(plain.flatMap(p => [OUTER.exec(p)?.[1] ?? '', ...[...p.matchAll(SHARED)].map(m => m[1]!)]));
  const written = (p: string) => new Set([...p.matchAll(WRITE)].map(m => (m[1] ?? m[2] ?? m[3])!).filter(n => outer.has(n)));
  const declared = new Set(plain.flatMap(p => [...written(p)]));
  const temps = new Map(plain.flatMap(p => { const m = /^  const (temp_\d+) = ([\s\S]*);$/.exec(p); return m ? [[m[1]!, m[2]!] as const] : []; })), kinds = new Map<string, boolean>(), left = new Map<string, number>(), count = (n: string, by: number) => { left.set(n, (left.get(n) ?? 0) + by); };
  for (const p of plain) {
    for (const m of p.matchAll(WRITE)) count((m[1] ?? m[2] ?? m[3])!, 1);
    for (const m of p.matchAll(/(?<!\$)\$\.(?:(?:let|var)\.([\w$]+) = \$\.init(?:Var)?\(\$\.(?:let|var)\.\1|set\(\$\.(?:let|var)\.([\w$]+)), (.*)/g)) { const n = (m[1] ?? m[2])!, right = m[3]!, temp = /^(temp_\d+)\)/.exec(right)?.[1]; count(n, -1); kinds.set(n, kinds.get(n) !== false && PLAIN.test(temp ? temps.get(temp) ?? '' : right)); }
  }
  // 还有别的写法会改到它的，不算单个值。类型定义写好就不变
  const single = new Set([...kinds].filter(([n, ok]) => ok && !left.get(n)).map(([n]) => n)); for (const p of plain) { const n = /^  \$\.const\.([\w$]+) = \$\.init\(\$\.const\.\1, Type\(/.exec(p)?.[1]; if (n) single.add(n); }
  // 当周期名用的一定是文字
  for (const m of code.matchAll(/(?<![\w$.])timeframe\.param\(\$\.(?:let|var)\.([\w$]+), undefined/g)) single.add(m[1]!);
  /** 提到的名字，包括它调用的函数里提到的 */
  const touched = (p: string) => {
    const out = new Set<string>(), todo = [p];
    for (let q = todo.pop(); q !== undefined; q = todo.pop()) for (const n of namesIn(q.replace(SIZE, ''))) if (declared.has(n) && !out.has(n)) { out.add(n); const b = bodies.get(n); if (b) todo.push(b); }
    // 函数本身和单个值改不了，除非这条语句或者它调用的函数直接写它
    const direct = new Set([p, ...[...out].flatMap(n => bodies.get(n) ?? [])].flatMap(q => [...written(q)]));
    for (const n of out) if (bodies.has(n) || ((n === '__maxLoops' || single.has(n)) && !direct.has(n))) out.delete(n);
    return out;
  };
  // 请求写在函数里时，一路调用到它的语句都要留
  const roots = new Set<string>(); s.parts.forEach((p, i) => { const f = /^  (?:async )?function ([\w$]+)/.exec(plain[i]!); if (f && p.includes(target)) roots.add(f[1]!); });
  for (let size = -1; size !== roots.size;) { size = roots.size; for (const [f, b] of bodies) if ([...namesIn(b)].some(n => roots.has(n))) roots.add(f); }
  const list = s.parts.map((code, i): Line => {
    const p = plain[i]!, names = namesIn(p), body = /^  (?:async )?function ([\w$]+)/.exec(p), writes = body ? new Set([body[1]!]) : pure(p) ? written(p) : touched(p);
    return { code, plain: p, names, writes, keep: code.includes(target) || [...names].some(n => roots.has(n)) || /\b(?:strategy|indicator|library)\.any\(|^  (?:const|let|var) \{|^  return\b/.test(p) };
  });
  /*
   * 排在请求后面的语句，这一根里已经影响不到它，只可能留到下一根。每根都重新生成的变量留不到下一根，提到也没关系：
   * fixed 是参数和固定值，改不了内容；fresh 是只由这类变量算出来、又没和 var 变量放在一起过的。
   */
  const functions = new Set(bodies.keys()), first = plain.slice(0, at + 1).filter(p => !/^  (?:async )?function /.test(p)), tail = less ? first.pop()!.split('\n') : [];
  // 循环里先走到的几行，和算表达式的那一行，分开看
  if (less) { const i = tail.length - 3; first.push(tail.slice(0, i).join('\n'), tail[i]!); }
  const spans = first.map(p => { let text = p; const names = new Set<string>(), queue = [p]; for (let q = queue.pop(); q !== undefined; q = queue.pop()) for (const n of namesIn(q)) if (declared.has(n) && !names.has(n)) { names.add(n); const b = bodies.get(n); if (b) { text += b; queue.push(b); } } return { names, lasting: /\.var\./.test(text), writes: written(p), plain: p }; });
  const fresh = new Set(spans.flatMap(x => [...x.writes])), fixed = new Set<string>();
  for (const x of spans) if (/^  const \w+ = input\.(?:int|float|bool|string|color|timeframe|symbol|session|source|price|time|text_area|enum)\(/.test(x.plain) || [...x.writes].every(n => new RegExp(`^  \\$\\.let\\.${n.replaceAll('$', '\\$')} = \\$\\.init\\(\\$\\.let\\.[\\w$]+, (?:-?[\\d.]+|""|true|false|temp_\\d+)\\);$`).test(x.plain) && [...x.names].every(m => m === n || fixed.has(m)))) for (const n of x.writes) fixed.add(n);
  const top = new Set(plain.flatMap(p => /^  (?:async )?function /.test(p) ? [] : [...written(p)]));
  for (const m of code.matchAll(/\$\.get\(\$\.let\.([\w$]+), (?!0\))|param\(\$\.let\.([\w$]+), (?!undefined|0,)/g)) fresh.delete((m[1] ?? m[2])!);
  for (let size = -1; size !== fresh.size;) { size = fresh.size; for (const x of spans) if (x.lasting || [...x.names].some(n => top.has(n) && !functions.has(n) && !fresh.has(n) && !fixed.has(n))) for (const n of x.names) fresh.delete(n); }
  /** 后面的语句能留到下一根的改动 */
  const lasts = (p: string) => { const own = written(p); return new Set(pure(p) ? own : [...own, ...[...touched(p)].filter(n => !fresh.has(n) && !fixed.has(n))]); };
  list.forEach((l, i) => { if (i > at && !functions.has([...l.writes][0] ?? '')) l.writes = lasts(l.plain); });
  const needed = new Set<string>(), todo = list.filter(l => l.keep);
  for (let l = todo.pop(); l; l = todo.pop()) {
    if (LINKED.test(l.plain)) return;
    for (const n of l.names) needed.add(n);
    for (const x of list) if (!x.keep && [...x.writes].some(n => needed.has(n))) { x.keep = true; todo.push(x); }
  }
  // 去掉的部分要是改动了前面用到的东西，就不能去
  if (less) { const rest = less.rest.replace(TEXT, '""'), own = new Set([...less.code.matchAll(/(?:const|let) ([\w$]+)/g)].map(m => m[1]!)); if ([...lasts(rest)].some(n => needed.has(n) && !own.has(n))) return prune(code, place, false); }
  return `${s.head}\n${list.filter(l => l.keep).map(l => l.code).join('\n')}\n}`;
}
