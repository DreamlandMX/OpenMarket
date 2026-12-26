/** 组合品种的算式。A 是第一个品种，B 是第二个，依次往后。只有加减乘除、括号和数字，不执行任何代码 */
export interface Formula { run: (v: readonly number[]) => number; /** 用到了几个品种，中间不能跳过 */ used: number; /** 里面有减法，结果可能是零和负数 */ signed: boolean }
export const MAX_FORMULA = 120, MAX_PARTS = 8;
const LETTERS = 'ABCDEFGH', known = new Map<string, Formula | null>();
type Calc = (v: readonly number[]) => number;

function read(text: string): Formula | null {
  if (!text || text.length > MAX_FORMULA) return null; let at = 0; const seen = new Set<number>();
  const fail = (): never => { throw new Error('算式不对'); };
  const one = (): Calc => {
    if (text[at] === '(') { at++; const inner = sum(); if (text[at++] !== ')') fail(); return inner; }
    const n = LETTERS.indexOf(text[at] ?? ' '); if (n >= 0) { at++; seen.add(n); return v => v[n] ?? NaN; }
    const num = /^\d{1,12}(\.\d{1,10})?/.exec(text.slice(at))?.[0]; if (!num) return fail(); at += num.length; const value = +num; return () => value;
  };
  const product = (): Calc => { let a = one(); while (text[at] === '*' || text[at] === '/') { const times = text[at++] === '*', x = a, y = one(); a = times ? v => x(v) * y(v) : v => x(v) / y(v); } return a; };
  const sum = (): Calc => { let a = product(); while (text[at] === '+' || text[at] === '-') { const plus = text[at++] === '+', x = a, y = product(); a = plus ? v => x(v) + y(v) : v => x(v) - y(v); } return a; };
  try { const run = sum(); if (at !== text.length || !seen.size || Math.max(...seen) !== seen.size - 1) return null; return { run, used: seen.size, signed: text.includes('-') }; } catch { return null; }
}
/** 不对的算式是 null */
export function formulaOf(text: string): Formula | null { let f = known.get(text); if (f === undefined) { if (known.size > 500) known.clear(); known.set(text, f = read(text)); } return f; }
/** 把字母换成代码。pretty 是给人看的，用 × ÷ 和空格 */
export const spell = (text: string, names: readonly string[], pretty = false) => (pretty ? text.replace(/[-+*/]/g, s => ({ '-': ' − ', '+': ' + ', '*': ' × ', '/': ' ÷ ' })[s]!) : text).replace(/[A-H]/g, c => names[LETTERS.indexOf(c)] ?? '?');
/** 前后加一层运算。已经加过的就去掉，这样按两次能变回来 */
export function flipped(text: string): string {
  const head = formulaOf(text)?.signed ? '0-(' : '1/(', inner = text.startsWith(head) && text.endsWith(')') ? text.slice(3, -1) : ''; return inner && formulaOf(inner) ? inner : `${head}${text})`;
}
/** 人写的算式，例如 btc/(btc+eth)*100。同一个代码只算一个品种。末尾的 % 是乘 100 */
export function parseFormula(typed: string): { formula: string; sides: string[] } | undefined {
  let text = typed.replace(/\s+/g, ''); if (text.endsWith('%')) text = `(${text.slice(0, -1)})*100`;
  const sides: string[] = [], formula = (text.match(/[-+*/()]|[^-+*/()]+/g) ?? []).map(t => { if (/^[-+*/()]$/.test(t) || /^\d+(\.\d+)?$/.test(t)) return t; let n = sides.indexOf(t); if (n < 0) n = sides.push(t) - 1; return LETTERS[n] ?? '?'; }).join('');
  return sides.length && formulaOf(formula) ? { formula, sides } : undefined;
}
