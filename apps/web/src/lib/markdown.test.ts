import { expect, it } from 'vitest';
import { blocks, flipTodo, inline, nextLine, prefix, wrap } from './markdown.ts';

it('标题、列表、粗体、打勾和引用', () => {
  expect(blocks('### 计划\n- **看法：**站上才做\n- [x] 做完\n1. 一\n2. 二\n\n> 引用\n正文')).toEqual([{ t: 'h', n: 3, in: [{ t: 'text', s: '计划' }] }, { t: 'ul', from: 1, items: [{ deep: 0, in: [{ t: 'b', in: [{ t: 'text', s: '看法：' }] }, { t: 'text', s: '站上才做' }] }, { deep: 0, todo: { on: true, line: 2 }, in: [{ t: 'text', s: '做完' }] }] }, { t: 'ol', from: 1, items: [{ deep: 0, in: [{ t: 'text', s: '一' }] }, { deep: 0, in: [{ t: 'text', s: '二' }] }] }, { t: 'quote', in: [[{ t: 'text', s: '引用' }]] }, { t: 'p', in: [[{ t: 'text', s: '正文' }]] }]);
});
it('不认 HTML，危险的链接当成普通字，外面的图不自动取', () => {
  expect(inline('<img src=x onerror=alert(1)>')).toEqual([{ t: 'text', s: '<img src=x onerror=alert(1)>' }]); expect(inline('[点我](javascript:alert(1))')[0]!.t).toBe('text'); expect(JSON.stringify(inline('[点我](data:text/html,x)'))).not.toContain('"link"');
  expect(inline('![图](https://a.b/c.png)')).toEqual([{ t: 'out', href: 'https://a.b/c.png', alt: '图' }]); expect(inline('![图](om:abc-1)')).toEqual([{ t: 'img', id: 'abc-1', alt: '图' }]); expect(inline('看 https://a.b/c。好')[1]).toEqual({ t: 'link', href: 'https://a.b/c', in: [{ t: 'text', s: 'https://a.b/c' }] });
});
it('再怪的字也能显示完，不会卡住', () => { for (const s of ['*'.repeat(5000), '['.repeat(5000), '- '.repeat(3000), '**a'.repeat(2000), '```\n没有收尾', '>', '#', '-', '\n\n\n', 'a\n***\nb', '####### 七个']) { const at = Date.now(); expect(Array.isArray(blocks(s))).toBe(true); expect(Date.now() - at).toBeLessThan(1500); } });
it('按钮加记号，再按一次去掉', () => {
  const a = wrap('abc', 1, 2, '**'); expect(a).toEqual({ text: 'a**b**c', from: 3, to: 4 }); expect(wrap(a.text, a.from, a.to, '**')).toEqual({ text: 'abc', from: 1, to: 2 });
  const l = prefix('一\n二', 0, 3, i => `${i + 1}. `, /^\d+\.\s/); expect(l.text).toBe('1. 一\n2. 二'); expect(prefix(l.text, 0, l.text.length, i => `${i + 1}. `, /^\d+\.\s/).text).toBe('一\n二'); expect(prefix('- 一', 3, 3, () => '### ', /^###\s/).text).toBe('### 一');
  expect(nextLine('- 一', 3)).toEqual({ text: '- 一\n- ', from: 6, to: 6 }); expect(nextLine('- 一\n- ', 6)).toEqual({ text: '- 一\n', from: 4, to: 4 }); expect(nextLine('9. 九', 4)!.text).toBe('9. 九\n10. '); expect(nextLine('正文', 2)).toBeUndefined(); expect(flipTodo('a\n- [ ] b', 1)).toBe('a\n- [x] b');
});
