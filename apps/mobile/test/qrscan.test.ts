import { expect, it } from 'vitest';
import { qr } from '../../web/src/lib/qr.ts';
import { mend, readCode, readGrid } from '../src/qrscan.ts';

const TEXT = `OMSYNC1.openmarket-relay.somebody.workers.dev.${'Ab3_-xYz9'.repeat(5).slice(0, 43)}`;
let seed = 7; const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
/** 像用手机拍屏幕：转个角度、斜着、一边暗、有噪点、有点糊 */
function shoot(text: string, { size = 640, side = 420, turn = 0, tilt = 0, shade = 0, noise = 0, blur = 0 }) {
  const g = qr(text)!, n = g.length + 8, c = Math.cos(turn), s = Math.sin(turn), grey = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let sum = 0; for (const [a, b] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]] as const) { const px = x + a - size / 2, py = y + b - size / 2, w = 1 + tilt * px / size, u = (c * px + s * py) / w / side + 0.5, v = (-s * px + c * py) / w / side + 0.5, i = Math.floor(u * n) - 4, j = Math.floor(v * n) - 4; sum += u < 0 || v < 0 || u >= 1 || v >= 1 ? 40 : g[j]?.[i] ? 25 : 235; }
    grey[y * size + x] = sum / 4 * (1 - shade * x / size) + (rand() - 0.5) * noise;
  }
  const at = (x: number, y: number) => grey[Math.min(size - 1, Math.max(0, y)) * size + Math.min(size - 1, Math.max(0, x))]!, data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { let t = 0, k = 0; for (let j = -blur; j <= blur; j++) for (let i = -blur; i <= blur; i++) { t += at(x + i, y + j); k++; } data.fill(t / k, (y * size + x) * 4, (y * size + x) * 4 + 3); data[(y * size + x) * 4 + 3] = 255; }
  return { width: size, height: size, data };
}
it('每一号大小都读得回来', () => { for (const n of [5, 20, 40, 60, 80, 100, 120, 150, 175, 210]) { const text = 'a7-Z'.repeat(60).slice(0, n), g = qr(text)!; expect(readGrid((x, y) => g[y]![x]!, (g.length - 17) / 4)).toBe(text); } });
it('坏掉的几个字能补回来，坏太多就认输', () => { const g = qr(TEXT)!, v = (g.length - 17) / 4; expect(readGrid((x, y) => x > 12 && x < 17 && y > 12 && y < 17 ? false : g[y]![x]!, v)).toBe(TEXT); expect(readGrid((x, y) => x > 9 && y > 9 ? false : g[y]![x]!, v)).toBeNull(); expect(mend([1, 2, 3, 4, 5, 6], 2)).toBeNull(); });
it.each([['正对着', {}], ['小一点', { side: 230 }], ['歪 20 度', { turn: 0.35 }], ['横着', { turn: Math.PI / 2 }], ['倒过来', { turn: 3 }], ['斜 45 度', { turn: 0.785 }], ['侧着拍', { tilt: 0.3 }], ['侧着又歪', { tilt: -0.25, turn: 0.4 }], ['一边暗', { shade: 0.7 }], ['有噪点又糊', { noise: 60, blur: 1 }], ['全都有', { turn: -0.3, tilt: 0.2, shade: 0.5, noise: 40, blur: 1 }]] as const)('拍到的码：%s', (_, how) => { expect(readCode(shoot(TEXT, how))).toBe(TEXT); });
it('没有码的画面不会认错', () => { const size = 320, data = new Uint8ClampedArray(size * size * 4).map(() => rand() * 255); expect(readCode({ width: size, height: size, data })).toBeNull(); });
