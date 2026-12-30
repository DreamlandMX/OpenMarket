/** 中文换成别的语言。词表的键是中文原句，{0}、{1} 是句子里会变的部分。这个文件不经过 apps/web/words 的替换 */
export type Dict = Readonly<Record<string, string>>;
export type Lang = 'zh' | 'en';
/** 设置存在哪一项里，网页和后台都读它 */
export const LANG_KEY = 'om.lang';
const HAN = /[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]/;
export const hasHan = (s: string) => HAN.test(s);

const small = (s: string) => /^[A-Z][a-z]/.test(s) ? s[0]!.toLowerCase() + s.slice(1) : s;
const fill = (text: string, args: readonly unknown[]) => text.replace(/\{(\d+)(_?)\}/g, (_, n: string, low: string) => { const v = String(args[+n]); return low ? small(v) : v; });
/** “3 chart(s)” 按前面的数字写成单数或复数 */
const plural = (s: string) => s.replace(/(^|[^\d.,])(\d[\d,.]*)((?: [\w-]+)+?)\(s\)/g, (_, a: string, n: string, w: string) => `${a}${n}${w}${n === '1' ? '' : 's'}`).replaceAll('(s)', 's');
/** Pine 示例这种整段代码，只换引号里的字和说明 */
export const codeParts = (code: string) => code.includes('\n') && code.includes('"') ? [...code.matchAll(/"([^"\n]*)"|(\/\/[^\n]*)/g)].map(m => m[1] ?? m[2]!).filter(hasHan) : null;
const inCode = (code: string, d: Dict) => code.replace(/"([^"\n]*)"|(\/\/[^\n]*)/g, (all, s?: string, note?: string) => s === undefined ? d[note!] ?? all : hasHan(s) ? `"${d[s] ?? s}"` : all);

export function translate(d: Dict, key: string, args: readonly unknown[] = []): string {
  const to = d[key] ?? (codeParts(key) ? inCode(key, d) : key), text = fill(to, args); return to.includes('(s)') ? plural(text) : text;
}
/** 一句话里夹着标签：拆成几段，变的部分原样放回去 */
export function pieces(d: Dict, key: string, args: readonly unknown[]): unknown[] {
  let before: unknown; return (d[key] ?? key).split(/(\{\d+_?\})/).flatMap(s => {
    const n = /^\{(\d+)(_?)\}$/.exec(s); if (n) { before = args[+n[1]!]; return [n[2] && typeof before === 'string' ? small(before) : before]; }
    const w = /^((?: [\w-]+)+?)\(s\)/.exec(s); return s ? [(w ? w[1]! + (String(before) === '1' ? '' : 's') + s.slice(w[0].length) : s).replaceAll('(s)', 's')] : [];
  });
}

const compiled = new WeakMap<Dict, { re: RegExp; to: string; weight: number }[]>();
const rules = (d: Dict) => { let r = compiled.get(d); if (!r) { compiled.set(d, r = Object.entries(d).filter(([k]) => /\{\d+\}/.test(k) && !k.includes('\n')).map(([k, to]) => ({ k, to, weight: k.replace(/\{\d+\}/g, '').length })).sort((a, b) => b.weight - a.weight).map(({ k, to, weight }) => ({ weight, re: new RegExp(`^${k.split(/\{\d+\}/).map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('([\\s\\S]*?)')}$`), to }))); } return r; };
/** 后台写好的整句话，不知道原来的句式，照词表里的句式一个个对 */
export function say(d: Dict, text: string, depth = 0): string {
  if (!hasHan(text)) return text; const same = d[text]; if (same !== undefined) return same; if (depth > 6 || text.length > 600) return text;
  // 提醒的句子是一段一段拼的：代码、周期、看哪条线、怎样算满足。先把开头认得的拿下来
  const at = text.indexOf(' '), head = text.slice(0, at), rest = () => say(d, text.slice(at + 1), depth + 0.1); if (at > 0 && (/^[A-Z][\w/.*-]*$|^\d+[mhdwM]$/.test(head) || Object.hasOwn(d, head) && hasHan(head))) { const whole = /^(\S+ )?\d+[mhdwM] /.test(text) ? '' : matched(d, text, depth, hasHan(head) ? 9 : 4); return whole || `${d[head] ?? head} ${rest()}`; }
  const tail = /^(.+)(（算在 .*）)$/.exec(text); if (tail) return say(d, tail[1]!, depth + 1) + say(d, tail[2]!, depth + 1);
  const found = matched(d, text, depth, 1); if (found) return found;
  const named = /^([^“”]+)“(.+)”(.*)$/.exec(text); if (named) return `${say(d, named[1]!, depth + 1)} “${say(d, named[2]!, depth + 1)}”${say(d, named[3]!, depth + 1)}`;
  if (text.includes('、')) return text.split('、').map(x => say(d, x, depth + 1)).join(', ');
  return at > 0 ? `${say(d, head, depth + 1)} ${rest()}` : text;
}
/** 照句式找。least 是句式里至少有几个固定的字 */
function matched(d: Dict, text: string, depth: number, least: number): string {
  for (const { re, to, weight } of rules(d)) { if (weight < least) break; const m = re.exec(text); if (!m || m.slice(1).some(x => x === text)) continue; const s = fill(to, m.slice(1).map(x => say(d, x, depth + 1))); return to.includes('(s)') ? plural(s) : s; }
  return '';
}
const SPANS: Record<string, string> = { m: '分', h: '时', d: '日', w: '周', M: '个月' };
/** 提醒的句子里周期写的是 15m、1d，中文界面写成 15分、日线，和顶栏一样 */
export const spanWords = (text: string) => text.replace(/(^|[ ，])(\d{1,4})([mhdwM])(?= )/gm, (_, a: string, n: string, u: string) => a + (n === '1' && !'mh'.includes(u) ? `${u === 'M' ? '月' : SPANS[u]}线` : n + SPANS[u]!));
/** 几行的，或者几个条件连着的 */
const AND = '，并且 ';
export const sayLines = (d: Dict, text: string) => text.split('\n').map(line => line.split(AND).map(x => say(d, x)).join(d[AND] ?? AND)).join('\n');
/** 英文的报错原文换成人话。认不出的英文前面加一句，后面留着原文好查 */
export function plainError(text: string): string {
  if (hasHan(text)) return text;
  if (/fetch failed|ECONN|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|network|socket hang up|terminated/i.test(text)) return '没有连上交易所，可能是网络不稳定，会自动再试';
  if (/rate.?limit|too many|429/i.test(text)) return '交易所说问得太频繁了，等一会儿会自动再试';
  if (/malformed|not a database|disk image|SQLITE_CORRUPT|disk I\/O/i.test(text)) return '本机的数据文件坏了。重新打开软件会自动用备份恢复';
  if (/SQLITE_FULL|ENOSPC|disk is full/i.test(text)) return '硬盘满了，存不下。清理一些空间再试';
  if (/SQLITE_BUSY|database is locked/i.test(text)) return '数据正在被另一个窗口使用，等几秒再试';
  if (/timeout|timed out|aborted/i.test(text)) return '等了太久没有回应，会自动再试';
  return text ? `出了点问题（${text}）` : text;
}
