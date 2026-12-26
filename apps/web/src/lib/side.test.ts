import { expect, it } from 'vitest';
import { sideOf } from './side.ts';

it('右边栏一次只开一个：旧设置留下最上面的那个', () => {
  expect(sideOf({})).toBe('list'); expect(sideOf({ side: null, showList: true })).toBeNull(); expect(sideOf({ side: 'book' })).toBe('book'); expect(sideOf({ side: '坏的' })).toBe('list');
  expect(sideOf({ showList: true, showDetails: true, showBook: true, showDrawings: true })).toBe('list'); expect(sideOf({ showList: false, showDetails: false, showBook: true, showAlerts: true })).toBe('book');
  expect(sideOf({ showList: false, showDetails: true, showBook: true })).toBe('list'); expect(sideOf({ showList: false, showDetails: false, showDrawings: true })).toBe('objects'); expect(sideOf({ showList: false, showDetails: false, showBook: false, showAlerts: false })).toBeNull();
});
