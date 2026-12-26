/** 找出代码里要翻译的中文，换成 t("…")。源码照常写中文，打包时才换，所以平时不用管翻译 */
export interface Edit { from: number; to: number; text: string }
type Node = { type: string; start: number; end: number; [k: string]: any };
const HAN = /[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]/, isText = (n: Node | null): n is Node => n?.type === 'Literal' && typeof n.value === 'string';
const isTag = (n: Node | null): boolean => n?.type === 'CallExpression' && /^_?jsxs?(DEV)?$|^_jsx/.test(n.callee.name ?? '');
const hasTag = (n: Node | null): boolean => !!n && (isTag(n) || n.type === 'LogicalExpression' && hasTag(n.right) || n.type === 'ConditionalExpression' && (hasTag(n.consequent) || hasTag(n.alternate)) || n.type === 'ParenthesizedExpression' && hasTag(n.expression));
/** 花括号里的数字留给变量 */
const q = JSON.stringify;

export function scan(ast: Node): { edits: Edit[]; keys: string[] } {
  const edits: Edit[] = [], keys = new Set<string>(), put = (from: number, to: number, text: string) => { edits.push({ from, to, text }); };
  const walk = (n: Node | null, parent?: Node, slot?: string): void => {
    if (!n || typeof n.type !== 'string') return;
    if (/^(Import|ExportAll)/.test(n.type) && n.type !== 'ImportExpression') return;
    if (isText(n)) {
      if (!HAN.test(n.value)) return; keys.add(n.value);
      const key = slot === 'key' && (parent!.type === 'Property' || parent!.type === 'PropertyDefinition' || parent!.type === 'MethodDefinition') && !parent!.computed;
      return put(n.start, n.end, key ? `[__t(${q(n.value)})]` : `__t(${q(n.value)})`);
    }
    if (n.type === 'Property' && !n.computed && n.key.type === 'Identifier' && HAN.test(n.key.name)) { keys.add(n.key.name); put(n.key.start, n.key.end, n.shorthand ? `[__t(${q(n.key.name)})]: ${n.key.name}` : `[__t(${q(n.key.name)})]`); if (!n.shorthand) walk(n.value, n, 'value'); return; }
    if (n.type === 'MemberExpression' && !n.computed && HAN.test(n.property.name ?? '')) { walk(n.object, n, 'object'); keys.add(n.property.name); return put(n.object.end, n.end, `[__t(${q(n.property.name)})]`); }
    if (n.type === 'TemplateLiteral' && parent?.type !== 'TaggedTemplateExpression' && n.quasis.some((x: Node) => HAN.test(x.value.cooked))) {
      const key = n.quasis.map((x: Node, i: number) => x.value.cooked + (i < n.expressions.length ? `{${i}}` : '')).join(''); keys.add(key);
      if (!n.expressions.length) return put(n.start, n.end, `__t(${q(key)})`);
      n.expressions.forEach((e: Node, i: number) => { put(i ? n.expressions[i - 1].end : n.start, e.start, i ? '), (' : `__t(${q(key)}, [(`); walk(e, n); }); return put(n.expressions.at(-1).end, n.end, ')])');
    }
    // 一句话里夹着数字或标签，整句一起翻译，英文的语序才对得上
    if (n.type === 'ArrayExpression' && slot === 'value' && parent?.key?.name === 'children') {
      const all = n.elements as (Node | null)[], han = all.flatMap((x, i) => isText(x) && HAN.test(x.value) ? [i] : []);
      if (han.length) {
        let a = han[0]!; const b = han.at(-1)!; while (a > 0 && isText(all[a - 1]!)) a--; if (a > 0 && all[a - 1]!.type !== 'SpreadElement' && !hasTag(all[a - 1]!)) a--;
        const run = all.slice(a, b + 1) as Node[];
        if (run.length > 1 && !run.some(x => !x || x.type === 'SpreadElement')) {
          const rest = run.filter(x => !isText(x)); let i = 0; const key = run.map(x => isText(x) ? x.value : `{${i++}}`).join(''); keys.add(key);
          all.slice(0, a).forEach(x => walk(x, n)); let at = run[0]!.start; rest.forEach((e, k) => { put(at, e.start, k ? '), (' : `...__tx(${q(key)}, [(`); walk(e, n); at = e.end; });
          put(at, run.at(-1)!.end, rest.length ? ')])' : `...__tx(${q(key)})`); all.slice(b + 1).forEach(x => walk(x, n)); return;
        }
      }
    }
    for (const [k, v] of Object.entries(n)) { if (k === 'type' || k === 'start' || k === 'end' || k === 'loc' || k === 'range' || k === 'regex') continue; if (Array.isArray(v)) v.forEach(x => walk(x, n, k)); else if (v && typeof v === 'object') walk(v, n, k); }
  };
  walk(ast); return { edits, keys: [...keys] };
}
/** 零长度的替换也按原来的先后放 */
export const apply = (code: string, edits: readonly Edit[]) => { let out = '', at = 0; for (const e of edits.toSorted((a, b) => a.from - b.from || a.to - b.to)) { if (e.from < at) throw new Error('替换重叠了'); out += code.slice(at, e.from) + e.text; at = e.to; } return out + code.slice(at); };
