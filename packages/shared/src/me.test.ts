import { expect, it } from 'vitest';
import { faceOk, isMePatch, MAX_PHOTO, nameOk, tidyName } from './me.ts';

it('名字和头像只收认得的', () => {
  expect(nameOk('')).toBe(true); expect(nameOk('字'.repeat(20))).toBe(true); expect(nameOk('字'.repeat(21))).toBe(false); expect(nameOk(' a')).toBe(false); expect(nameOk('a\nb')).toBe(false);
  expect(tidyName('  小\n明  ')).toBe('小 明'); expect(nameOk(tidyName(`${'字'.repeat(19)} 多出来的`))).toBe(true);
  expect(faceOk(null)).toBe(true); expect(faceOk({ pic: 'cat', ink: 'red' })).toBe(true); expect(faceOk({ pic: 'dog', ink: 'red' })).toBe(false); expect(faceOk({ pic: 'cat', ink: 'toString' })).toBe(false);
  expect(faceOk({ photo: 'data:image/jpeg;base64,/9j/4AA=' })).toBe(true); expect(faceOk({ photo: 'data:image/svg+xml;base64,AAAA' })).toBe(false); expect(faceOk({ photo: 'https://a.com/x.jpg' })).toBe(false); expect(faceOk({ photo: `data:image/jpeg;base64,${'A'.repeat(MAX_PHOTO)}` })).toBe(false);
  expect(isMePatch({})).toBe(false); expect(isMePatch({ name: 'a' })).toBe(true); expect(isMePatch({ face: null })).toBe(true); expect(isMePatch({ name: 'a', id: 1 })).toBe(false); expect(isMePatch([])).toBe(false);
});
