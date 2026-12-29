/** 和内置名字相同的方法，PineTS 按 x.名字() 调用没问题，按 名字(x) 调用会错找到内置的那个。size、fill 等是数组和矩阵自带的方法，不能改 */
const TAKEN = new Set('display shape location format extend xloc yloc font position scale order currency barstate syminfo timeframe session barmerge math str chart request ticker dividends earnings splits alert adjustment dayofweek log time hour minute second month year volume open high low close'.split(' '));
// 字符串和注释要整段跳过
const TOKENS = /\/\/[^\n]*|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|(?<![\w$])([A-Za-z_]\w*)(?=[ \t]*\()/g;

/** 给撞名的方法换个名字，行数不变 */
export function rename(source: string): string {
  const mine = new Set<string>(), words = new Set(source.match(/\w+/g));
  for (const m of source.matchAll(TOKENS)) if (m[1] && TAKEN.has(m[1]) && /(?:^|\n)[ \t]*(?:export[ \t]+)?method[ \t]+$/.test(source.slice(Math.max(0, m.index - 60), m.index))) mine.add(m[1]);
  if (!mine.size) return source;
  const fresh = (name: string) => { let to = `${name}_own`; while (words.has(to)) to += '_'; return to; };
  return source.replace(TOKENS, (all: string, name?: string) => name && mine.has(name) ? fresh(name) : all);
}
