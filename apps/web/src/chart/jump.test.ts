import { expect, it } from 'vitest';
import { landing } from './jump.ts';
import { arrangeBoxes, fileName } from './snapshot.ts';

it('跳到包含那个时间的一根；空档用后面的，两头之外停在头尾并说明', () => {
  const bars = [10, 20, 30, 60].map(timestamp => ({ timestamp })), go = (t: number) => { const { at, off } = landing(bars, t, x => x + 10); return [at, off]; };
  expect([10, 25, 45, 60, 69].map(go)).toEqual([[0, ''], [1, ''], [3, ''], [3, ''], [3, '']]); expect(go(5)).toEqual([0, 'early']); expect(go(70)).toEqual([3, 'late']);
});
it('文件名写明品种、周期和时间，不含不能用的符号', () => {
  const t = new Date(2026, 11, 23, 9, 5).getTime(); expect(fileName(['BTC/USDT'], '1h', t)).toBe('BTC-USDT 1h 2026-12-23 09-05.png'); expect(fileName(['NVDA', 'BTC'], '1h', t)).toBe('NVDA 等 2 张图 2026-12-23 09-05.png');
});
it('多图拼接：保持屏幕上的相对位置和间隔', () => {
  expect(arrangeBoxes([{ x: 50, y: 40, w: 100, h: 80 }, { x: 154, y: 40, w: 60, h: 80 }, { x: 50, y: 160, w: 164, h: 50 }])).toEqual({ width: 164, height: 170, at: [{ x: 0, y: 0, w: 100, h: 80 }, { x: 104, y: 0, w: 60, h: 80 }, { x: 0, y: 120, w: 164, h: 50 }] });
});
