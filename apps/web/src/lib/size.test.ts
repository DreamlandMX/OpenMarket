import { expect, it } from 'vitest';
import { sizeText } from './size.ts';
it('大小写成好读的', () => { expect([0, 20_000, 520_000, 15_806_000, 2_440_000_000, 12_300_000_000].map(sizeText)).toEqual(['0 MB', '< 0.1 MB', '0.5 MB', '16 MB', '2.4 GB', '12 GB']); });
