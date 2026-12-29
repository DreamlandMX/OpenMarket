import { expect, it } from 'vitest';
import { qr } from './qr.ts';
it('二维码的大小、三个角和装不下时', () => {
  const g = qr('OMSYNC1.openmarket-relay.someone.workers.dev.' + 'a'.repeat(43))!; expect(g).toHaveLength(41); expect(g.every(r => r.length === 41)).toBe(true);
  for (const [x, y] of [[0, 0], [34, 0], [0, 34]] as const) expect(Array.from({ length: 7 }, (_, i) => g[y]![x + i]).every(Boolean)).toBe(true); expect(qr('x'.repeat(213))).toHaveLength(57); expect(qr('x'.repeat(214))).toBe(null); expect(qr('')).toHaveLength(21);
});
