import { expect, it } from 'vitest';
import { scriptName } from './scripts.ts';
it('脚本名称取自声明', () => {
  expect(scriptName('//@version=6\n// indicator("注释")\nindicator("均线", overlay=true)')).toBe('均线');
  expect(scriptName("strategy(title = 'A \"b\"', overlay=true)")).toBe('A "b"');
  expect(scriptName('plot(close)')).toBe('未命名脚本');
});
it('每条线的样子：没有也行，乱写的不收', async () => {
  const { isScript } = await import('./scripts.ts'), s = { id: '00000000-0000-4000-8000-000000000001', source: 'x', on: true, hidden: false, inputs: {} };
  expect(isScript(s)).toBe(true); expect(isScript({ ...s, looks: { 'a b': { off: true, color: '#aabbcc', width: 3, dash: 'dotted' }, '~boxes': { ink: '#aabbcc', size: 'tiny' } } })).toBe(true);
  for (const bad of [{ off: false }, { color: 'red' }, { color: '#fff;x' }, { width: 9 }, { dash: 'x' }, { more: 1 }, { ink: 'red' }, { size: 'toString' }, null, 5]) expect(isScript({ ...s, looks: { a: bad } })).toBe(false); expect(isScript({ ...s, looks: [] })).toBe(false);
});
