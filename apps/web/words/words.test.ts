import { describe, expect, it } from 'vitest';
import { parseAst } from 'rolldown/parseAst';
import { transformSync } from 'esbuild';
import { hasHan, pieces, say, sayLines, translate } from '../../../packages/shared/src/words.ts';
import en from '../../../packages/shared/src/en.json' with { type: 'json' };
import { apply, scan } from './scan.ts';
// @ts-expect-error 只是个小脚本，没有写类型
import { check } from './list.mjs';

const slots = (s: string) => [...new Set([...s.matchAll(/\{(\d+)_?\}/g)].map(m => m[1]))].sort().join();
describe('词表', () => {
  it('每句界面文字都有英文，没有多余的', () => { const { lost, old } = check(); expect(lost).toEqual([]); expect(old).toEqual([]); }, 30_000);
  it('英文里没有剩下的中文，会变的部分一个不少', () => { for (const [k, v] of Object.entries(en)) { if (hasHan(v)) expect(v).toBe(''); expect([k, slots(v)]).toEqual([k, slots(k)]); } });
});
describe('换语言', () => {
  const d = { '共 {0} 个': '{0} chart(s)', '没有可以{0}的了': 'Nothing to {0_}', 撤销: 'Undo', '{0}要在 {1} 到 {2} 之间': '{0} must be {1} to {2}', 周期: 'Length', 快线: 'Fast' };
  it('填进数字，按单复数写', () => { expect(translate(d, '共 {0} 个', [1])).toBe('1 chart'); expect(translate(d, '共 {0} 个', ['1,200'])).toBe('1,200 charts'); expect(translate(d, '没有可以{0}的了', ['Undo'])).toBe('Nothing to undo'); expect(translate({}, '共 {0} 个', [3])).toBe('共 3 个'); });
  it('夹着标签时拆成几段', () => { const tag = {}; expect(pieces(d, '共 {0} 个', [2])).toEqual([2, ' charts']); expect(pieces(d, '没有可以{0}的了', ['Undo'])).toEqual(['Nothing to ', 'undo']); expect(pieces(d, '{0}要在 {1} 到 {2} 之间', [tag, 1, 9])).toEqual([tag, ' must be ', 1, ' to ', 9]); });
  it('代码只换引号里的字', () => expect(translate(d, 'a = input.int({0}, "周期")\nplot(a, "快线") // 周期\n', [5])).toBe('a = input.int(5, "Length")\nplot(a, "Fast") // 周期\n'));
  it('后台写好的整句照句式找', () => { expect(say(d, '周期要在 1 到 50 之间')).toBe('Length must be 1 to 50'); expect(say(d, '没见过的话')).toBe('没见过的话'); expect(sayLines(en, 'BTC 1h 价格 上穿 100')).not.toMatch(/[\u4e00-\u9fff]/); });
});
describe('打包时替换', () => {
  const run = (src: string) => { const { code } = transformSync(src, { loader: 'tsx', jsx: 'automatic', charset: 'utf8' }); return apply(code, scan(parseAst(code) as never).edits); };
  it('文字、属性名和模板', () => { const out = run('const a = { 常用: "图", b: `共 ${n + 1} 张` }; const { 常用: c } = a; f(a.常用)'); expect(out).toContain('[__t("常用")]: __t("图")'); expect(out).toContain('__t("共 {0} 张", [(n + 1)])'); expect(() => parseAst(out)).not.toThrow(); });
  it('标签里的整句', () => { const out = run('const x = <p>共 {n} 个，<b>{m}</b> 个新的</p>'); expect(out).toContain('...__tx("共 {0} 个，{1} 个新的"'); expect(() => parseAst(out)).not.toThrow(); });
  it('正则不动', () => expect(run('const r = /[，。]/.test(s)')).toContain('/[，。]/'));
});
