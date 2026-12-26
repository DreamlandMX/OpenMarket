import { expect, it } from 'vitest';
import { buildOf } from './fresh.ts';
it('从网页里认出是哪一版', () => { expect(buildOf('<head><script type="module" crossorigin src="/assets/index-Ab1.js"></script></head>')).toBe('/assets/index-Ab1.js'); expect(buildOf('<p>没有</p>')).toBe(undefined); });
