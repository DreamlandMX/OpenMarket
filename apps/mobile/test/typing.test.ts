import { expect, it } from 'vitest';
import { inWords, PIECES, plain } from '../src/typing.ts';
it('弯引号总是换成直的', () => { expect(plain('indicator(', '“')).toBe('"'); expect(plain('indicator("我的', '”')).toBe('"'); expect(plain('x = ', '‘')).toBe("'"); });
it('全角标点只在代码里换，字符串和注释里是正文', () => { expect(plain('plot', '（')).toBe('('); expect(plain('a = "你好', '，')).toBe('，'); expect(plain('// 说明', '：')).toBe('：'); expect(plain('a = "x"', '，')).toBe(','); });
it('粘贴的长代码不动', () => { expect(plain('', '“abc”')).toBe('“abc”'); });
it('认得出字符串和注释', () => { expect(inWords('a = "b\\"c')).toBe(true); expect(inWords('a = "b" + ')).toBe(false); expect(inWords("a = 'it")).toBe(true); expect(inWords('a / b')).toBe(false); });
it('每段代码都有停光标的地方，最多选中一处', () => { for (const [name, code] of PIECES) expect([1, 2], name).toContain(code.split('|').length - 1); });
