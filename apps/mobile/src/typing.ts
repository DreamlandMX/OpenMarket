/* 手机键盘会自己打出弯引号和全角标点，Pine 不认，打字时换回来 */
const QUOTES: Record<string, string> = { '“': '"', '”': '"', '„': '"', '‘': "'", '’': "'" };
/** 全角标点和半角的编号正好差这么多，书名号那几个例外 */
const other: Record<number, string> = { 0x3010: '[', 0x3011: ']', 0x300a: '<', 0x300b: '>', 0x2014: '--', 0x2013: '-', 0x2026: '...', 0xa0: ' ' };
const narrow = (c: string) => { const n = c.codePointAt(0)!; return other[n] ?? (n > 0xff00 && n < 0xff5f ? String.fromCharCode(n - 0xfee0) : c); };
/** 光标是不是在字符串或注释里。只看这一行就够，Pine 的字符串不跨行 */
export function inWords(line: string): boolean {
  let q = ''; for (let i = 0; i < line.length; i++) { const c = line[i]!; if (q) { if (c === '\\') i++; else if (c === q) q = ''; } else if (c === '"' || c === "'") q = c; else if (c === '/' && line[i + 1] === '/') return true; } return q !== '';
}
/** 只管一个一个打出来的，粘贴的原样留着。引号总是换；别的标点在字符串和注释里是正文，不动 */
export function plain(line: string, typed: string): string {
  if (typed.length > 2) return typed; const keep = inWords(line); return [...typed].map(c => QUOTES[c] ?? (keep ? c : narrow(c))).join('');
}
/** 点一下就放进去的代码。竖线是放好以后光标停的地方，两条竖线中间的会选中，接着打字就换掉 */
export const PIECES: readonly (readonly [string, string])[] = [
  ['新指标', '//@version=6\nindicator("我的指标", overlay=true)\nlen = input.int(20, "周期", minval=1)\nplot(ta.sma(close, len), "均线", color=color.orange, linewidth=2)\n|'],
  ['新策略', '//@version=6\nstrategy("我的策略", overlay=true)\nfast = ta.ema(close, 9)\nslow = ta.ema(close, 21)\nif ta.crossover(fast, slow)\n    strategy.entry("多", strategy.long)\nif ta.crossunder(fast, slow)\n    strategy.close("多")\nplot(fast, "快线", color=color.teal)\nplot(slow, "慢线", color=color.red)\n|'],
  ['plot', 'plot(|)'], ['input.int', 'input.int(|14|, "周期", minval=1)'], ['ta.sma', 'ta.sma(close, |20|)'], ['ta.ema', 'ta.ema(close, |20|)'], ['ta.rsi', 'ta.rsi(close, |14|)'], ['ta.atr', 'ta.atr(|14|)'], ['ta.crossover', 'ta.crossover(|, )'], ['ta.crossunder', 'ta.crossunder(|, )'], ['ta.highest', 'ta.highest(high, |20|)'], ['ta.lowest', 'ta.lowest(low, |20|)'],
  ['plotshape', 'plotshape(|, "买", shape.triangleup, location.belowbar, color.teal)'], ['hline', 'hline(|70|)'], ['color', 'color.new(color.blue, |50|)'], ['if', 'if |'], ['alertcondition', 'alertcondition(|, "提醒")'],
];
export const SIGNS = ['(', ')', '"', ',', '.', '=', ':=', '=>', '[', ']', '_', '+', '-', '*', '/', '<', '>', '!=', '?', ':', '//'] as const;
