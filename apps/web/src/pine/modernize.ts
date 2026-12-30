/** 把 v3、v4 的常见写法换成 v5。只换名字和写法，不改算法。换不了的留着，运行时会说是哪一行 */
const TA = 'sma ema rma wma vwma hma alma swma rsi macd stoch cci atr tr crossover crossunder cross highest lowest highestbars lowestbars change mom roc stdev variance dev bb bbw kc kcw dmi sar pivothigh pivotlow valuewhen barssince cum rising falling linreg correlation percentrank percentile_linear_interpolation percentile_nearest_rank cog cmo tsi wpr mfi supertrend vwap obv accdist iii nvi pvi pvt wad wvad median mode range'.split(' ');
const MATH = 'abs max min round floor ceil sqrt pow exp log log10 sign sum avg sin cos tan asin acos atan random todegrees toradians'.split(' ');
const COLORS = 'aqua black blue fuchsia gray green lime maroon navy olive orange purple red silver teal white yellow'.split(' ');
const PLAIN = new Set(['tr', 'vwap', 'obv', 'accdist', 'iii', 'nvi', 'pvi', 'pvt', 'wad', 'wvad']);
const CALLS = new Map<string, string>([...TA.map(n => [n, `ta.${n}`] as const), ...MATH.map(n => [n, `math.${n}`] as const), ['study', 'indicator'], ['security', 'request.security'], ['financial', 'request.financial'], ['quandl', 'request.quandl'], ['dividends', 'request.dividends'], ['splits', 'request.splits'], ['earnings', 'request.earnings'], ['tostring', 'str.tostring'], ['tonumber', 'str.tonumber'], ['heikinashi', 'ticker.heikinashi'], ['renko', 'ticker.renko'], ['kagi', 'ticker.kagi'], ['linebreak', 'ticker.linebreak'], ['pointfigure', 'ticker.pointfigure'], ['tickerid', 'ticker.new']]);
const INPUTS: Record<string, string> = { integer: 'int', float: 'float', bool: 'bool', string: 'string', symbol: 'symbol', resolution: 'timeframe', session: 'session', source: 'source', color: 'color', time: 'time', price: 'price' };

export const versionOf = (source: string) => { const m = /^\s*\/\/\s*@version\s*=\s*(\d+)/m.exec(source); return m ? Number(m[1]) : undefined; };
/** 是不是 v4 或者更早的 */
export const isOld = (source: string) => { const v = versionOf(source); return v !== undefined ? v < 5 : /(^|[^\w.])study\s*\(/m.test(source.replace(/\/\/.*$/gm, '')); };
/** 完全不像 Pine 脚本：没有一句声明，也没有常见的函数 */
export const isAlien = (source: string) => versionOf(source) === undefined && !/\b(indicator|strategy|study|library|plot\w*|input)\s*[(.]/.test(source);

/** 分成代码、文字和注释，只有代码要换 */
const PIECES = /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\/\/[^\n]*)/;
/** 从左括号的位置找到配对的右括号，跳过文字 */
function closeOf(s: string, open: number): number { let depth = 0, quote = ''; for (let i = open; i < s.length; i++) { const c = s[i]!; if (quote) { if (c === '\\') i++; else if (c === quote) quote = ''; continue; } if (c === '"' || c === "'") quote = c; else if ('([{'.includes(c)) depth++; else if (')]}'.includes(c) && !--depth) return i; } return -1; }
/** 按最外层的逗号分开 */
function argsOf(s: string): string[] { const out: string[] = []; let depth = 0, quote = '', from = 0; for (let i = 0; i < s.length; i++) { const c = s[i]!; if (quote) { if (c === '\\') i++; else if (c === quote) quote = ''; continue; } if (c === '"' || c === "'") quote = c; else if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth--; else if (c === ',' && !depth) { out.push(s.slice(from, i)); from = i + 1; } } out.push(s.slice(from)); return out; }
/** 从后往前改每一次对 name 的调用 */
function calls(s: string, name: string, change: (args: string[]) => string | undefined): string {
  const at = [...s.matchAll(new RegExp(`(?<![\\w.])${name}\\s*\\(`, 'g'))].map(m => m.index).reverse();
  for (const i of at) { const line = s.slice(s.lastIndexOf('\n', i) + 1, i); if (/\/\//.test(line)) continue; const open = s.indexOf('(', i), end = closeOf(s, open); if (end < 0) continue; const next = change(argsOf(s.slice(open + 1, end))); if (next !== undefined) s = s.slice(0, i) + next + s.slice(end + 1); }
  return s;
}
export function modernize(source: string): string {
  let s = source.replace(/\r\n?/g, '\n'); const own = new Set([...s.matchAll(/^[ \t]*(?:var\s+|varip\s+)?(?:(?:int|float|bool|string|color|line|label|table|box)\s+)?([A-Za-z_]\w*)\s*(?:=(?!=)|:=|\([^()\n]*\)\s*=>)/gm)].map(m => m[1]!)), fns = new Set([...s.matchAll(/^[ \t]*([A-Za-z_]\w*)\s*\([^()\n]*\)\s*=>/gm)].map(m => m[1]!));
  s = calls(s, 'iff', a => a.length === 3 ? `((${a[0]!.trim()}) ? (${a[1]!.trim()}) : (${a[2]!.trim()}))` : undefined);
  s = calls(s, 'input', a => {
    const kind = a.map(x => /^\s*type\s*=\s*(?:input\.)?(\w+)\s*$/.exec(x)?.[1]).find(Boolean), rest = a.filter(x => !/^\s*type\s*=/.test(x)), first = (rest.find(x => /^\s*defval\s*=/.test(x)) ?? rest[0] ?? '').replace(/^\s*defval\s*=/, '').trim();
    const to = kind ? INPUTS[kind] : /^(true|false)$/.test(first) ? 'bool' : /^(open|high|low|close|hl2|hlc3|ohlc4|volume)$/.test(first) ? 'source' : /^-?\d+$/.test(first) ? 'int' : /^-?\d*\.\d+$/.test(first) ? 'float' : /^["']/.test(first) ? 'string' : /^(#|color\.)/.test(first) ? 'color' : undefined;
    return `${to ? `input.${to}` : 'input'}(${rest.join(',').trim()})`;
  });
  // 透明度以前单独写，现在写在颜色里
  for (const f of ['plot', 'plotshape', 'plotchar', 'plotarrow', 'plotcandle', 'plotbar', 'fill', 'bgcolor', 'hline', 'barcolor']) s = calls(s, f, a => {
    const t = a.findIndex(x => /^\s*transp\s*=/.test(x)); if (t < 0) return undefined; const v = a[t]!.replace(/^\s*transp\s*=/, '').trim(), rest = a.filter((_, i) => i !== t), c = rest.findIndex(x => /^\s*color\s*=/.test(x)), spot = c >= 0 ? c : f === 'bgcolor' || f === 'barcolor' ? 0 : -1;
    if (spot >= 0) { const [, head = '', body = ''] = /^(\s*(?:color\s*=)?)([\s\S]*)$/.exec(rest[spot]!)!; rest[spot] = `${head}color.new(${body.trim()}, ${v})`; } return `${f}(${rest.join(',')})`;
  });
  s = s.split(PIECES).map((p, i) => i % 2 ? p : p
    .replace(/(?<![\w.])([A-Za-z_]\w*)(\s*\()/g, (all, n: string, b: string) => !fns.has(n) && CALLS.has(n) ? CALLS.get(n)! + b : all)
    .replace(/(?<![\w.])([a-z]+)\b(?!\s*[(=.\w])/g, (all, n: string) => PLAIN.has(n) && !own.has(n) ? `ta.${n}` : COLORS.includes(n) && !own.has(n) ? `color.${n}` : n === 'tickerid' && !own.has(n) ? 'syminfo.tickerid' : n === 'interval' && !own.has(n) ? 'timeframe.multiplier' : n === 'period' && !own.has(n) ? 'timeframe.period' : n === 'n' && !own.has(n) ? 'bar_index' : all)
    .replace(/(?<![\w.])(isintraday|isdaily|isweekly|ismonthly|isdwm|isminutes)\b/g, 'timeframe.$1')
    .replace(/(?<![\w.])color\s*\(/g, 'color.new(').replace(/\bresolution(\s*=)/g, 'timeframe$1')).join('');
  s = /^\s*\/\/\s*@version\s*=\s*\d+/m.test(s) ? s.replace(/^(\s*\/\/\s*@version\s*=\s*)\d+/m, (_, a: string) => `${a}5`) : `//@version=5\n${s}`;
  return s;
}
