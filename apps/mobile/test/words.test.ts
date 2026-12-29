import { globSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { hasHan } from '../../../packages/shared/src/words.ts';
import shared from '../../../packages/shared/src/en.json' with { type: 'json' };
import { CUTS, change, PHRASES, phoneWords, SIZES } from '../src/phrases.ts';
import own from '../src/en.json' with { type: 'json' };
// @ts-expect-error 只是个小脚本，没有写类型
import { check } from '../words.mjs';
it('手机外壳里每句话都有英文，没有多余的', () => { const { lost, old } = check(); expect(lost).toEqual([]); expect(old).toEqual([]); for (const v of Object.values(own)) expect(hasHan(v)).toBe(false); }, 30_000);
it('换成手机说法的句子，电脑版里都还在', () => {
  const all = globSync('../web/src/{panels/*.{ts,tsx},App.tsx}', { cwd: new URL('..', import.meta.url) }).map(f => readFileSync(new URL(`../${f.replaceAll('\\', '/')}`, import.meta.url), 'utf8')).join('\n');
  for (const [from] of PHRASES) expect(all).toContain(from); for (const c of CUTS) expect(all).toContain(c); for (const [from] of SIZES) expect(all).toContain(from);
  expect(change(all)).not.toMatch(/这台电脑的数据|这台电脑上，不会|鼠标移到图/); const en = phoneWords(shared); for (const [k, v] of Object.entries(en)) { expect(hasHan(v)).toBe(false); expect(v, k).not.toMatch(/computer|desktop|right-click|hover/i); }
});
