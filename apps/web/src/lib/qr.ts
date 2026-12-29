/* 把一段文字画成二维码，纠错用 M 档。只做用得到的：按字节存，1 到 10 号大小，最多 213 个字节 */
/** 每一号：每块几个纠错码，然后是每一块放几个数据 */
const SIZES: readonly (readonly [ec: number, blocks: readonly number[]])[] = [[10, [16]], [16, [28]], [26, [44]], [18, [32, 32]], [24, [43, 43]], [16, [27, 27, 27, 27]], [18, [31, 31, 31, 31]], [22, [38, 38, 39, 39]], [22, [36, 36, 36, 37, 37]], [26, [43, 43, 43, 43, 44]]];
const ALIGN: readonly (readonly number[])[] = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
const EXP: number[] = [], LOG: number[] = []; for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
const mul = (a: number, b: number) => a && b ? EXP[(LOG[a]! + LOG[b]!) % 255]! : 0;
function check(data: readonly number[], n: number): number[] {
  let gen = [1]; for (let i = 0; i < n; i++) { const next = Array<number>(gen.length + 1).fill(0); gen.forEach((g, k) => { next[k]! ^= g; next[k + 1]! ^= mul(g, EXP[i]!); }); gen = next; }
  const rest = [...data, ...Array<number>(n).fill(0)]; for (let i = 0; i < data.length; i++) { const f = rest[i]!; if (f) gen.forEach((g, k) => { rest[i + k]! ^= mul(g, f); }); } return rest.slice(data.length);
}
const MASKS: readonly ((x: number, y: number) => boolean)[] = [(x, y) => (x + y) % 2 === 0, (_, y) => y % 2 === 0, x => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => ((y >> 1) + Math.floor(x / 3)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0, (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0];
const rest = (v: number, bits: number, by: number) => { let r = v << bits; const top = 31 - Math.clz32(by); while (r && 31 - Math.clz32(r) >= top) r ^= by << (31 - Math.clz32(r) - top); return r; };

/** 每一格是不是黑的，一行一行。太长返回 null */
export function qr(text: string): boolean[][] | null {
  const bytes = [...new TextEncoder().encode(text)], at = SIZES.findIndex(([, b], i) => b.reduce((s, n) => s + n, 0) >= bytes.length + (i < 9 ? 2 : 3)); if (at < 0) return null;
  const version = at + 1, [ec, blocks] = SIZES[at]!, total = blocks.reduce((s, n) => s + n, 0), size = 17 + version * 4, bits: number[] = [], add = (v: number, n: number) => { for (let i = n - 1; i >= 0; i--) bits.push(v >> i & 1); };
  add(4, 4); add(bytes.length, version < 10 ? 8 : 16); for (const b of bytes) add(b, 8); add(0, Math.min(4, total * 8 - bits.length)); while (bits.length % 8) bits.push(0);
  const data: number[] = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2)); for (let i = 0; data.length < total; i++) data.push(i % 2 ? 0x11 : 0xec);
  let from = 0; const parts = blocks.map(n => data.slice(from, from += n)), checks = parts.map(p => check(p, ec)), out: number[] = [];
  for (let i = 0; i < Math.max(...blocks); i++) for (const p of parts) if (i < p.length) out.push(p[i]!); for (let i = 0; i < ec; i++) for (const c of checks) out.push(c[i]!);

  const grid: (boolean | undefined)[][] = Array.from({ length: size }, () => Array<boolean | undefined>(size).fill(undefined)), set = (x: number, y: number, v: boolean) => { if (x >= 0 && y >= 0 && x < size && y < size) grid[y]![x] = v; };
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]] as const) for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const d = Math.max(Math.abs(x), Math.abs(y)); set(cx + x, cy + y, d !== 2 && d !== 4); }
  const spots = ALIGN[at]!; for (const cy of spots) for (const cx of spots) { if (cx === 6 && cy === 6 || cx === 6 && cy === size - 7 || cx === size - 7 && cy === 6) continue; for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(cx + x, cy + y, Math.max(Math.abs(x), Math.abs(y)) !== 1); }
  for (let i = 8; i < size - 8; i++) { set(i, 6, i % 2 === 0); set(6, i, i % 2 === 0); }
  const format = (mask: number) => { const d = mask, v = (d << 10 | rest(d, 10, 0x537)) ^ 0x5412, on = (i: number) => !!(v >> i & 1); for (let i = 0; i < 6; i++) { set(8, i, on(i)); set(14 - i - 9, 8, on(i + 9)); } set(8, 7, on(6)); set(8, 8, on(7)); set(7, 8, on(8)); for (let i = 0; i < 8; i++) set(size - 1 - i, 8, on(i)); for (let i = 8; i < 15; i++) set(8, size - 15 + i, on(i)); set(8, size - 8, true); };
  format(0); if (version > 6) { const v = version << 12 | rest(version, 12, 0x1f25); for (let i = 0; i < 18; i++) { const a = size - 11 + i % 3, b = Math.floor(i / 3), on = !!(v >> i & 1); set(a, b, on); set(b, a, on); } }
  const fixed = grid.map(r => r.map(v => v !== undefined)); let n = 0;
  for (let right = size - 1; right >= 1; right -= 2) { if (right === 6) right = 5; for (let k = 0; k < size; k++) for (let j = 0; j < 2; j++) { const x = right - j, up = (right + 1 & 2) === 0, y = up ? size - 1 - k : k; if (!fixed[y]![x]) { grid[y]![x] = !!((out[n >> 3] ?? 0) >> (7 - (n & 7)) & 1); n++; } } }
  // 八种花纹各试一遍，挑最好认的
  let best: boolean[][] | undefined, low = Infinity;
  for (let m = 0; m < 8; m++) { format(m); const g = grid.map((r, y) => r.map((v, x) => fixed[y]![x] ? !!v : !!v !== MASKS[m]!(x, y))), s = score(g); if (s < low) { low = s; best = g; } } return best!;
}
function score(g: readonly (readonly boolean[])[]): number {
  const n = g.length; let s = 0, dark = 0;
  for (const get of [(a: number, b: number) => g[a]![b]!, (a: number, b: number) => g[b]![a]!]) for (let a = 0; a < n; a++) { let run = 1, line = get(a, 0) ? '1' : '0'; for (let b = 1; b < n; b++) { line += get(a, b) ? '1' : '0'; if (get(a, b) === get(a, b - 1)) { run++; if (run === 5) s += 3; else if (run > 5) s++; } else run = 1; } for (const p of ['10111010000', '00001011101']) for (let i = line.indexOf(p); i >= 0; i = line.indexOf(p, i + 1)) s += 40; }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { if (g[y]![x]) dark++; if (x && y && g[y]![x] === g[y - 1]![x] && g[y]![x] === g[y]![x - 1] && g[y]![x] === g[y - 1]![x - 1]) s += 3; } return s + Math.floor(Math.abs(dark * 20 / (n * n) - 10)) * 10;
}
