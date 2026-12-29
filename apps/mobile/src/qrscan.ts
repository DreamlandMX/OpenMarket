/* 从一张画面里认出我们自己的配对码。只认电脑那边 lib/qr.ts 画的那种：按字节存，M 档纠错，1 到 10 号 */
export interface Pic { width: number; height: number; /** 一格四个数：红绿蓝和透明度 */ data: ArrayLike<number> }
type Dot = readonly [x: number, y: number];
const SIZES: readonly (readonly [ec: number, blocks: readonly number[]])[] = [[10, [16]], [16, [28]], [26, [44]], [18, [32, 32]], [24, [43, 43]], [16, [27, 27, 27, 27]], [18, [31, 31, 31, 31]], [22, [38, 38, 39, 39]], [22, [36, 36, 36, 37, 37]], [26, [43, 43, 43, 43, 44]]];
const ALIGN: readonly (readonly number[])[] = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
const MASKS: readonly ((x: number, y: number) => boolean)[] = [(x, y) => (x + y) % 2 === 0, (_, y) => y % 2 === 0, x => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => ((y >> 1) + Math.floor(x / 3)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0, (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0];
const EXP: number[] = [], LOG: number[] = []; for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
const mul = (a: number, b: number) => a && b ? EXP[(LOG[a]! + LOG[b]!) % 255]! : 0, over = (a: number, b: number) => a ? EXP[(LOG[a]! + 255 - LOG[b]!) % 255]! : 0;

/** 有错的地方按纠错码改回来，错得太多返回 null */
export function mend(got: readonly number[], n: number): number[] | null {
  const odd = (c: readonly number[]) => Array.from({ length: n }, (_, i) => c.reduce((s, v) => mul(s, EXP[i]!) ^ v, 0)), s = odd(got); if (s.every(v => !v)) return [...got];
  let l: number[] = [1], was: number[] = [1], many = 0, gap = 1, last = 1;
  for (let k = 0; k < n; k++) {
    let d = s[k]!; for (let i = 1; i <= many; i++) d ^= mul(l[i] ?? 0, s[k - i]!); if (!d) { gap++; continue; }
    const keep = l, f = over(d, last); l = Array.from({ length: Math.max(l.length, was.length + gap) }, (_, i) => (l[i] ?? 0) ^ mul(f, was[i - gap] ?? 0)); if (2 * many <= k) { many = k + 1 - many; was = keep; last = d; gap = 1; } else gap++;
  }
  if (many * 2 > n) return null; const out = [...got], at = (p: readonly number[], x: number) => p.reduceRight((t, v) => mul(t, x) ^ v, 0);
  const value = Array.from({ length: n }, (_, i) => l.reduce((t, v, k) => k <= i ? t ^ mul(v, s[i - k]!) : t, 0)), slope = l.map((_, i) => i % 2 ? 0 : l[i + 1] ?? 0); let found = 0;
  for (let p = 0; p < got.length; p++) { const x = EXP[p]!, back = over(1, x); if (at(l, back)) continue; const under = at(slope, back); if (!under) return null; out[got.length - 1 - p]! ^= mul(x, over(at(value, back), under)); found++; }
  return found === many && odd(out).every(v => !v) ? out : null;
}

/** 每一点是不是黑的。和周围比，屏幕反光、一边亮一边暗也分得开 */
function blacks({ width: w, height: h, data }: Pic): Uint8Array {
  const grey = new Uint8Array(w * h), sum = new Uint32Array((w + 1) * (h + 1)), r = Math.max(8, Math.min(w, h) >> 3), out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0, line = 0; x < w; x++) { const i = y * w + x, v = (data[i * 4]! * 3 + data[i * 4 + 1]! * 6 + data[i * 4 + 2]!) / 10; grey[i] = v; line += grey[i]!; sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1]! + line; }
  for (let y = 0; y < h; y++) { const t = Math.max(0, y - r), b = Math.min(h, y + r + 1); for (let x = 0; x < w; x++) { const a = Math.max(0, x - r), c = Math.min(w, x + r + 1), all = sum[b * (w + 1) + c]! - sum[t * (w + 1) + c]! - sum[b * (w + 1) + a]! + sum[t * (w + 1) + a]!; if (grey[y * w + x]! * (b - t) * (c - a) < all * 0.93) out[y * w + x] = 1; } }
  return out;
}
/** 五段是不是 1:1:3:1:1，三个角上的大方块就是这样 */
const fits = (r: readonly number[]) => { const u = (r[0]! + r[1]! + r[2]! + r[3]! + r[4]!) / 7; return u >= 1 && Math.abs(r[2]! - 3 * u) < 1.5 * u && [0, 1, 3, 4].every(i => Math.abs(r[i]! - u) < 0.7 * u); };

/** 找三个角的中心 */
function corners(b: Uint8Array, w: number, h: number) {
  const all: { x: number; y: number; n: number; u: number }[] = [], is = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h ? b[y * w + x]! : 2;
  /** 从中间往两边量五段，返回中点和总长 */
  const across = (x: number, y: number, dx: number, dy: number): [mid: number, long: number] | null => {
    const side = (d: number) => { const n = [0, 0, 0]; let k = d > 0 ? 0 : 1, at = 0; for (;; k++) { const v = is(x + dx * k * d, y + dy * k * d); if (v === 2 && at < 2) return null; if (v !== (at === 1 ? 0 : 1)) { if (++at > 2) return n; k--; continue; } n[at]!++; } }, f = side(1), g = side(-1); if (!f || !g) return null;
    const r = [g[2]!, g[1]!, g[0]! + f[0]!, f[1]!, f[2]!]; return fits(r) ? [(dx ? x : y) + (f[0]! - g[0]!) / 2, r.reduce((s, v) => s + v, 0)] : null;
  };
  for (let y = 0; y < h; y += 2) {
    const r = [0, 0, 0, 0, 0]; let on = 0; for (let x = 0; x <= w; x++) {
      const v = x < w ? b[y * w + x]! : 1 - on; if (v === on) { r[4]!++; continue; }
      if (on && fits(r)) { const cx = Math.floor(x - r[4]! - r[3]! - r[2]! / 2), down = across(cx, y, 0, 1), flat = down && across(cx, Math.floor(down[0]), 1, 0); if (flat) { const near = all.find(c => Math.hypot(c.x - flat[0], c.y - down[0]) < c.u * 2.5); if (near) { near.x += (flat[0] - near.x) / ++near.n; near.y += (down[0] - near.y) / near.n; } else all.push({ x: flat[0], y: down[0], n: 1, u: (flat[1] + down[1]) / 14 }); } }
      r.shift(); r.push(1); on = v;
    }
  }
  return all.filter(c => c.n > 1).sort((p, q) => q.n - p.n).slice(0, 9);
}

/** 四个点对四个点的透视变换 */
function lens(from: readonly Dot[], to: readonly Dot[]): ((x: number, y: number) => Dot) | null {
  const m = from.flatMap(([x, y], i) => { const [u, v] = to[i]!; return [[x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]]; });
  for (let i = 0; i < 8; i++) { let p = i; for (let k = i; k < 8; k++) if (Math.abs(m[k]![i]!) > Math.abs(m[p]![i]!)) p = k; [m[i], m[p]] = [m[p]!, m[i]!]; const d = m[i]![i]!; if (Math.abs(d) < 1e-9) return null; for (let c = i; c < 9; c++) m[i]![c]! /= d; for (let k = 0; k < 8; k++) if (k !== i) { const f = m[k]![i]!; if (f) for (let c = i; c < 9; c++) m[k]![c]! -= f * m[i]![c]!; } }
  const a = m.map(r => r[8]!); return (x, y) => { const d = a[6]! * x + a[7]! * y + 1; return [(a[0]! * x + a[1]! * y + a[2]!) / d, (a[3]! * x + a[4]! * y + a[5]!) / d]; };
}
/** 固定的花纹，不是内容 */
function fixed(version: number): (x: number, y: number) => boolean {
  const n = 17 + version * 4, spots = ALIGN[version - 1]!, own = spots.flatMap(y => spots.filter(x => !(x === 6 && y === 6 || x === 6 && y === n - 7 || x === n - 7 && y === 6)).map((x): Dot => [x, y]));
  return (x, y) => x < 9 && y < 9 || x >= n - 8 && y < 9 || x < 9 && y >= n - 8 || x === 6 || y === 6 || own.some(([a, b]) => Math.abs(a - x) < 3 && Math.abs(b - y) < 3) || version > 6 && (x >= n - 11 && y < 6 || y >= n - 11 && x < 6);
}
const FORMATS = MASKS.map((_, mask) => { let r = mask << 10; for (let i = 14; i >= 10; i--) if (r >> i & 1) r ^= 0x537 << (i - 10); return (mask << 10 | r) ^ 0x5412; });

/** 一格一格的黑白变回文字 */
export function readGrid(on: (x: number, y: number) => boolean, version: number): string | null {
  const n = 17 + version * 4, spots: readonly (readonly [Dot, Dot])[] = Array.from({ length: 15 }, (_, i) => [i < 6 ? [8, i] : i === 6 ? [8, 7] : i === 7 ? [8, 8] : i === 8 ? [7, 8] : [14 - i, 8], i < 8 ? [n - 1 - i, 8] : [8, n - 15 + i]]);
  const miss = FORMATS.map(f => Math.min(...[0, 1].map(k => spots.reduce((s, p, i) => s + Number(on(...p[k]!) !== !!(f >> i & 1)), 0)))), least = Math.min(...miss); if (least > 3) return null; const mask = MASKS[miss.indexOf(least)]!;
  const [ec, blocks] = SIZES[version - 1]!, count = blocks.reduce((s, b) => s + b + ec, 0), code = Array<number>(count).fill(0), kept = fixed(version); let k = 0;
  for (let right = n - 1; right >= 1; right -= 2) { if (right === 6) right = 5; for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { const x = right - j, y = (right + 1 & 2) === 0 ? n - 1 - i : i; if (kept(x, y)) continue; if (k < count * 8 && on(x, y) !== mask(x, y)) code[k >> 3]! |= 128 >> (k & 7); k++; } }
  const parts = blocks.map((): number[] => []); let at = 0; for (let i = 0; i < Math.max(...blocks); i++) blocks.forEach((b, p) => { if (i < b) parts[p]!.push(code[at++]!); }); for (let i = 0; i < ec; i++) for (const p of parts) p.push(code[at++]!);
  const all: number[] = []; for (const p of parts) { const good = mend(p, ec); if (!good) return null; all.push(...good.slice(0, -ec)); }
  let bit = 0; const take = (c: number) => { let v = 0; while (c--) { v = v << 1 | (all[bit >> 3] ?? 0) >> (7 - (bit & 7)) & 1; bit++; } return v; }; if (take(4) !== 4) return null; const long = take(version < 10 ? 8 : 16); if (long > all.length) return null;
  try { return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from({ length: long }, () => take(8))); } catch { return null; }
}

/** 认出来就返回里面的文字 */
export function readCode(pic: Pic): string | null {
  const { width: w, height: h } = pic, b = blacks(pic), found = corners(b, w, h), is = (x: number, y: number) => { x = Math.floor(x); y = Math.floor(y); return x >= 0 && y >= 0 && x < w && y < h && b[y * w + x] === 1; };
  const far = (p: Dot, q: Dot) => Math.hypot(p[0] - q[0], p[1] - q[1]), sets: { odd: number; tl: Dot; tr: Dot; bl: Dot }[] = [];
  for (let i = 0; i < found.length; i++) for (let j = i + 1; j < found.length; j++) for (let k = j + 1; k < found.length; k++) {
    const three = [found[i]!, found[j]!, found[k]!]; if (Math.max(...three.map(c => c.u)) > 2 * Math.min(...three.map(c => c.u))) continue; const [p, q, r] = three.map((c): Dot => [c.x, c.y]) as [Dot, Dot, Dot];
    // 离得最远的两个是斜对角，剩下的是左上角
    const [tl, one, two] = ([[p, q, r], [q, p, r], [r, p, q]] as const).reduce((m, t) => far(t[1], t[2]) > far(m[1], m[2]) ? t : m), a = far(tl, one), c = far(tl, two), odd = Math.abs(a - c) / Math.max(a, c) + Math.abs(far(one, two) ** 2 / (a * a + c * c) - 1); if (odd > 0.7) continue;
    const turn = (one[0] - tl[0]) * (two[1] - tl[1]) - (one[1] - tl[1]) * (two[0] - tl[0]) > 0; sets.push({ odd, tl, tr: turn ? one : two, bl: turn ? two : one });
  }
  /** 从一个角朝另一个角量，走完三段正好是三格半 */
  const arm = (p: Dot, q: Dot) => { const d = far(p, q), [dx, dy] = [(q[0] - p[0]) / d, (q[1] - p[1]) / d]; let turns = 0, on = true; for (let t = 0; t < d; t += 0.5) if (is(p[0] + dx * t, p[1] + dy * t) !== on) { on = !on; if (++turns === 3) return t / 3.5; } return d; };
  for (const { tl, tr, bl } of sets.sort((x, y) => x.odd - y.odd).slice(0, 6)) {
    const u1 = (arm(tl, tr) + arm(tr, tl)) / 2, u2 = (arm(tl, bl) + arm(bl, tl)) / 2, guess = Math.round(((far(tl, tr) / u1 + far(tl, bl) / u2) / 2 - 10) / 4);
    for (const v of [guess, guess - 1, guess + 1]) {
      if (v < 1 || v > 10) continue; const n = 17 + v * 4, ux: Dot = [(tr[0] - tl[0]) / (n - 7), (tr[1] - tl[1]) / (n - 7)], uy: Dot = [(bl[0] - tl[0]) / (n - 7), (bl[1] - tl[1]) / (n - 7)], put = (x: number, y: number): Dot => [tl[0] + ux[0] * x + uy[0] * y, tl[1] + ux[1] * x + uy[1] * y], ends: (readonly [Dot, number])[] = [];
      // 右下角的小方块，斜着拍时要靠它摆正
      if (v > 1) { let best = 19, sx = 0, sy = 0, many = 0; for (let y = -6; y <= 6; y += 0.25) for (let x = -6; x <= 6; x += 0.25) { let s = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (is(...put(n - 10 + x + i, n - 10 + y + j)) === (Math.max(Math.abs(i), Math.abs(j)) !== 1)) s++; if (s > best) { best = s; sx = sy = many = 0; } if (s === best && s > 19 && (!many || Math.hypot(x - sx / many, y - sy / many) < 1.5)) { sx += x; sy += y; many++; } } if (many) ends.push([put(n - 10 + sx / many, n - 10 + sy / many), n - 6.5]); }
      ends.push([put(n - 7, n - 7), n - 3.5]);
      for (const [end, m] of ends) { const map = lens([[3.5, 3.5], [n - 3.5, 3.5], [3.5, n - 3.5], [m, m]], [tl, tr, bl, end]); if (!map) continue; const text = readGrid((x, y) => { let s = 0; for (const [i, j] of [[0.5, 0.5], [0.3, 0.5], [0.7, 0.5], [0.5, 0.3], [0.5, 0.7]] as const) if (is(...map(x + i, y + j))) s++; return s > 2; }, v); if (text !== null) return text; }
    }
  }
  return null;
}
