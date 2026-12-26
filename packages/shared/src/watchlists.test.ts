import { expect, test } from 'vitest';
import { allSymbols, copyName, freeName, isListName } from './watchlists.ts';

test('名字：1 到 20 个字，前后没有空格', () => { for (const ok of ['a', '字'.repeat(20), '😀'.repeat(20)]) expect(isListName(ok)).toBe(true); for (const bad of ['', ' a', 'a ', '字'.repeat(21), 1, null]) expect(isListName(bad)).toBe(false); });
test('自动起名：不重复，也不超长', () => {
  expect(freeName('新自选表', ['新自选表', '新自选表 2'])).toBe('新自选表 3'); expect(copyName('科技', ['科技'])).toBe('科技 副本'); expect(copyName('科技', ['科技', '科技 副本'])).toBe('科技 副本 2');
  const long = '字'.repeat(20), a = copyName(long, [long]), b = copyName(long, [long, a]); expect([a, b].every(isListName) && a !== b && /副本 2$/.test(b)).toBe(true);
});
test('所有表里的品种合起来，不含分组', () => expect(allSymbols([{ id: 'a', name: 'a', items: ['#组', 'x', 'y'] }, { id: 'b', name: 'b', items: ['y', 'z'] }])).toEqual(['x', 'y', 'z']));
