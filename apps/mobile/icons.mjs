/* 画 PWA 图标，图形和电脑版一样：node icons.mjs */
import { writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
const RECTS = [[4.75, 3, .5, 10, 0xe9ebe8], [10.75, 3, .5, 10, 0xe9ebe8], [3.5, 5, 3, 5, 0x35b58a], [9.5, 6, 3, 5, 0xe5605c]];
const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4); return out; };
for (const n of [180, 192, 512]) {
  const raw = Buffer.alloc(n * (n * 3 + 1));
  // 四周留空，安卓把图标切成圆形时不会切到
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = ((x + .5) / n - .5) * 16 * 1.15 + 8, v = ((y + .5) / n - .5) * 16 * 1.15 + 8, c = RECTS.findLast(([a, b, w, h]) => u >= a && u < a + w && v >= b && v < b + h)?.[4] ?? 0x15181a; raw.writeUIntBE(c, y * (n * 3 + 1) + 1 + x * 3, 3); }
  const head = Buffer.alloc(13); head.writeUInt32BE(n); head.writeUInt32BE(n, 4); head.set([8, 2, 0, 0, 0], 8);
  writeFileSync(new URL(`public/icon-${n}.png`, import.meta.url), Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]));
}
