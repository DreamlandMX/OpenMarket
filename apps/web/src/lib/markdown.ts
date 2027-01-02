/* 日记里的字：认标题、粗体、斜体、列表、引用、链接和图片。不认 HTML；外面的图不自动取 */

export type Inline = { t: 'text' | 'code'; s: string } | { t: 'b' | 'i' | 'del'; in: Inline[] } | { t: 'link'; href: string; in: Inline[] } | { t: 'img'; id: string; alt: string } | { t: 'out'; href: string; alt: string };
export type Block = { t: 'h'; n: number; in: Inline[] } | { t: 'p'; in: Inline[][] } | { t: 'ul' | 'ol'; from: number; items: { /** 打勾的那种，写着在第几行 */ todo?: { on: boolean; line: number }; in: Inline[]; deep: number }[] } | { t: 'quote'; in: Inline[][] } | { t: 'code'; s: string } | { t: 'hr' };

const safe = (href: string) => /^https?:\/\/[^\s]+$/i.test(href), IMAGE = /^om:([\w-]{1,80})$/;
const RULES: [RegExp, (m: RegExpExecArray) => Inline | undefined][] = [
  [/`([^`\n]+)`/, m => ({ t: 'code', s: m[1]! })],
  [/!\[([^\]\n]*)\]\(([^()\s]+)\)/, m => { const id = IMAGE.exec(m[2]!)?.[1]; return id ? { t: 'img', id, alt: m[1]! } : safe(m[2]!) ? { t: 'out', href: m[2]!, alt: m[1]! } : undefined; }],
  [/\[([^\]\n]+)\]\(([^()\s]+)\)/, m => safe(m[2]!) ? { t: 'link', href: m[2]!, in: inline(m[1]!) } : undefined],
  [/\*\*([^\n]+?)\*\*/, m => ({ t: 'b', in: inline(m[1]!) })], [/~~([^\n]+?)~~/, m => ({ t: 'del', in: inline(m[1]!) })], [/(?<![\w*])\*([^*\n]+?)\*(?![\w*])/, m => ({ t: 'i', in: inline(m[1]!) })],
  [/https?:\/\/[^\s<>()"'，。；）]+/, m => ({ t: 'link', href: m[0], in: [{ t: 'text', s: m[0] }] })],
];
export function inline(s: string, depth = 0): Inline[] {
  if (!s) return []; if (depth > 200) return [{ t: 'text', s }]; let first: RegExpExecArray | undefined, made: Inline | undefined;
  for (const [re, f] of RULES) { const m = re.exec(s); if (!m || first && m.index >= first.index) continue; const v = f(m); if (v) { first = m; made = v; } }
  if (!first || !made) return [{ t: 'text', s }]; const before = s.slice(0, first.index); return [...(before ? [{ t: 'text' as const, s: before }] : []), made, ...inline(s.slice(first.index + first[0].length), depth + 1)];
}
export function blocks(text: string): Block[] {
  const lines = text.replaceAll('\r', '').split('\n'), out: Block[] = []; let i = 0; const item = /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/;
  while (i < lines.length) {
    const l = lines[i]!; if (!l.trim()) { i++; continue; }
    if (/^\s*```/.test(l)) { const code: string[] = []; i++; while (i < lines.length && !/^\s*```/.test(lines[i]!)) code.push(lines[i++]!); i++; out.push({ t: 'code', s: code.join('\n') }); continue; }
    const h = /^(#{1,4})\s+(.*)$/.exec(l); if (h) { out.push({ t: 'h', n: h[1]!.length, in: inline(h[2]!) }); i++; continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { out.push({ t: 'hr' }); i++; continue; }
    if (/^\s*>/.test(l)) { const q: Inline[][] = []; while (i < lines.length && /^\s*>/.test(lines[i]!)) q.push(inline(lines[i++]!.replace(/^\s*>\s?/, ''))); out.push({ t: 'quote', in: q }); continue; }
    const first = item.exec(l); if (first) {
      const t = /\d/.test(first[2]!) ? 'ol' : 'ul', items: (Block & { t: 'ul' })['items'] = []; for (let m: RegExpExecArray | null; i < lines.length && (m = item.exec(lines[i]!)) && (/\d/.test(m[2]!) ? 'ol' : 'ul') === t; i++) { const todo = /^\[([ xX])\]\s+(.*)$/.exec(m[3]!); items.push({ deep: Math.min(4, Math.floor(m[1]!.replaceAll('\t', '  ').length / 2)), in: inline(todo ? todo[2]! : m[3]!), ...(todo && { todo: { on: todo[1] !== ' ', line: i } }) }); }
      out.push({ t, from: t === 'ol' ? parseInt(first[2]!, 10) : 1, items }); continue;
    }
    const p: Inline[][] = []; while (i < lines.length && lines[i]!.trim() && !/^(#{1,4}\s|\s*>|\s*```)/.test(lines[i]!) && !item.test(lines[i]!)) p.push(inline(lines[i++]!)); if (!p.length) p.push(inline(lines[i++]!)); out.push({ t: 'p', in: p });
  }
  return out;
}
/** 勾上或去掉第几行的勾 */
export const flipTodo = (text: string, line: number) => text.split('\n').map((l, i) => i === line ? l.replace(/\[([ xX])\]/, (_, x: string) => x === ' ' ? '[x]' : '[ ]') : l).join('\n');

export interface Edited { text: string; from: number; to: number }
/** 选中的字前后加上记号，已经有了就去掉 */
export function wrap(text: string, from: number, to: number, mark: string): Edited { const s = text.slice(from, to), n = mark.length; if (text.slice(from - n, from) === mark && text.slice(to, to + n) === mark) return { text: text.slice(0, from - n) + s + text.slice(to + n), from: from - n, to: to - n }; return { text: text.slice(0, from) + mark + s + mark + text.slice(to), from: from + n, to: to + n }; }
/** 选中的每一行前面加上记号，全都有了就去掉 */
export function prefix(text: string, from: number, to: number, mark: (i: number) => string, had: RegExp): Edited {
  const start = text.lastIndexOf('\n', from - 1) + 1, next = text.indexOf('\n', to), end = next < 0 ? text.length : next, lines = text.slice(start, end).split('\n'), off = lines.every(l => had.test(l)), bare = (l: string) => l.replace(/^\s*(#{1,4}\s+|[-*+]\s+(\[[ xX]\]\s+)?|\d{1,3}[.)]\s+|>\s?)/, ''), made = lines.map((l, i) => off ? l.replace(had, '') : mark(i) + bare(l)).join('\n');
  return { text: text.slice(0, start) + made + text.slice(end), from: lines.length > 1 ? start : start + made.length, to: start + made.length };
}
/** 在列表里按回车，下一行接着列；空的一行按回车就结束 */
export function nextLine(text: string, at: number): Edited | undefined {
  const start = text.lastIndexOf('\n', at - 1) + 1, m = /^(\s*)([-*+]|(\d{1,3})([.)]))\s+(\[[ xX]\]\s+)?/.exec(text.slice(start, at)); if (!m) return undefined; const end = text.indexOf('\n', at); if (text.slice(start, end < 0 ? text.length : end).trim() === m[0].trim()) return { text: text.slice(0, start) + text.slice(end < 0 ? text.length : end), from: start, to: start };
  const add = `\n${m[1]}${m[3] ? `${+m[3] + 1}${m[4]}` : m[2]} ${m[5] ? '[ ] ' : ''}`; return { text: text.slice(0, at) + add + text.slice(at), from: at + add.length, to: at + add.length };
}
