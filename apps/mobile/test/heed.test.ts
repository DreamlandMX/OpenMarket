import { expect, test } from 'vitest';
import { lackOf } from '../src/lack.ts';

test('建好提醒后说清楚还差什么：先是通知权限，再是后台盯盘', () => {
  expect([lackOf('default', false), lackOf('denied', true), lackOf('granted', false), lackOf('granted', true)]).toEqual(['notice', 'notice', 'watch', '']);
});
