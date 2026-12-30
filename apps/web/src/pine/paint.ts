import { columnAt, columnFrom, ratioOf } from '../chart/columns.ts';
import { fillsOf } from './backtest.ts';
import { compact, fixed } from '../lib/labels.ts';
import type { Art } from './looks.ts';
import type { Cell, Color, Drawings, Layer, Line, Plot, Result, Table } from './result.ts';

export interface Theme { accent: string; ink: string; mute: string; panel: string; raise: string; line: string; up: string; down: string; /** 是自带的脚本：红和绿跟着涨跌颜色走，标签挤在一起时只留最近的 */ kit?: boolean }
export interface Bar { timestamp: number; open: number; high: number; low: number; close: number }
export interface Frame {
  g: CanvasRenderingContext2D; width: number; height: number; bars: Bar[]; from: number; to: number; /** 一根 K 线占的宽度 */ space: number;
  /** 脚本的第 0 根对应图上的第几根 */ shift: number; x: (index: number) => number; y: (value: number) => number; theme: Theme; /** 画策略的买卖箭头 */ deals?: boolean; /** 价格轴上下翻转了 */ flip?: boolean; /** 画了哪些图形、各在哪里，右键时用 */ hits?: Hit[];
}
type XY = { x: number; y: number };
/** size 是占多大地方，几个叠在一起时挑小的 */
export interface Hit { art: Art; mark: string; size: number; on: (x: number, y: number) => boolean }
const boxed = (x: number, y: number, w: number, h: number): Pick<Hit, 'size' | 'on'> => { const l = Math.min(x, x + w) - 3, t = Math.min(y, y + h) - 3, r = Math.max(x, x + w) + 3, b = Math.max(y, y + h) + 3; return { size: (r - l) * (b - t), on: (u, v) => u >= l && u <= r && v >= t && v <= b }; };
/** 点到这一段的距离 */
const gap = (p: XY, a: XY, b: XY) => { const dx = b.x - a.x, dy = b.y - a.y, d = dx * dx + dy * dy, k = d ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / d)) : 0; return Math.hypot(p.x - a.x - k * dx, p.y - a.y - k * dy); };
const near = (ps: XY[], closed = false): Pick<Hit, 'size' | 'on'> => ({ size: 0, on: (x, y) => ps.some((p, i) => { const q = ps[i + 1] ?? (closed ? ps[0]! : undefined); return !!q && gap({ x, y }, p, q) <= 5; }) });
const filled = (ps: XY[]): Pick<Hit, 'size' | 'on'> => { const xs = ps.map(p => p.x), ys = ps.map(p => p.y); return { size: (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys)), on: (x, y) => { let into = false; ps.forEach((a, i) => { const b = ps[(i + 1) % ps.length]!; if (a.y > y !== b.y > y && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) into = !into; }); return into || near(ps, true).on(x, y); } }; };
const SIZES: Record<string, number> = { tiny: 10, small: 11, normal: 12, auto: 12, large: 16, huge: 22 };
export const sizeOf = (s: string | number | undefined) => typeof s === 'number' ? Math.min(40, Math.max(8, s || 12)) : SIZES[String(s ?? '').replace('size_', '')] ?? 12;
const font = (px: number, weight = '') => `${weight} ${px}px "Segoe UI","Microsoft YaHei UI",sans-serif`;
const has = Number.isFinite;

/** 时间对应第几根，不在图上时按 K 线间隔推算 */
export function indexAt(bars: readonly Pick<Bar, 'timestamp'>[], time: number): number {
  const n = bars.length; if (!n) return 0;
  const first = bars[0]!.timestamp, last = bars[n - 1]!.timestamp, step = n > 1 ? last - bars[n - 2]!.timestamp : 1;
  if (time >= last) return n - 1 + (time - last) / step;
  if (time <= first) return (time - first) / step;
  let a = 0, b = n - 1;
  while (a < b) { const m = (a + b + 1) >> 1; if (bars[m]!.timestamp <= time) a = m; else b = m - 1; }
  return a;
}
/** 渐变或带透明度的线要逐段画，颜色相同的段连在一起 */
export function runsOf(p: Pick<Plot, 'values' | 'colors' | 'broken'>, from: number, to: number): { color: string; at: number[] }[] {
  const out: { color: string; at: number[] }[] = [];
  let prev = -1;
  // 左边界外的第一个有值的点也要连过来
  for (let i = from - 1; i >= Math.max(0, from - 500); i--) if (has(p.values[i]!)) { prev = i; break; } else if (p.broken) break;
  for (let i = Math.max(0, from); i < to; i++) {
    if (!has(p.values[i]!)) { if (p.broken) prev = -1; continue; }
    const c = p.colors[i], run = out.at(-1);
    if (prev >= 0 && c !== null && c !== undefined) { if (run?.color === c && run.at.at(-1) === prev) run.at.push(i); else out.push({ color: c, at: [prev, i] }); }
    prev = i;
  }
  return out;
}

export function paint(f: Frame, r: Result, main: boolean) {
  const { g, width: W, height: H, theme: T, x: X, y: Y, bars, shift, space } = f, layers = r.layers.filter(l => l.main === main), art = main ? r.drawings.main : r.drawings.sub;
  const solid = (c: Color | undefined, own = T.accent) => c === null ? null : adapt(c, T) || own;
  const dash = (s: string) => g.setLineDash(/dash/.test(s) ? [6, 4] : /dot/.test(s) ? [2, 3] : []);
  /** 图层里第几个值对应图上的第几根 */
  const span = (l: Layer): [from: number, to: number] => [Math.max(0, f.from - 1 - shift - l.offset), f.to + 1 - shift - l.offset];
  const xOf = (l: Layer, i: number) => X(i + shift + l.offset), at = (time: boolean, v: number) => X(time ? indexAt(bars, v) : v + shift);
  const path = (ps: XY[]) => { g.beginPath(); ps.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); };
  const hit = (art: Art, o: { mark?: string }, at: Pick<Hit, 'size' | 'on'>) => { if (o.mark) f.hits?.push({ art, mark: o.mark, ...at }); };
  g.save(); g.beginPath(); g.rect(0, 0, W, H); g.clip(); g.lineJoin = 'round'; g.setLineDash([]);

  for (const l of layers) if (l.kind === 'background') { const [a, b] = span(l); for (let i = a; i < Math.min(b, l.colors.length); i++) { const c = l.colors[i]; if (c) { g.fillStyle = c; g.fillRect(xOf(l, i) - space / 2, 0, space + 0.5, H); } } }

  const plots = new Map(r.layers.flatMap(l => l.kind === 'plot' ? [[l.key, l] as const] : []));
  for (const l of layers) if (l.kind === 'fill') {
    const a = plots.get(l.a), b = plots.get(l.b); if (!a || !b) continue;
    const [s, e] = span(a), end = Math.min(e, a.values.length), ok = (i: number) => has(a.values[i]!) && has(b.values[i]!);
    for (let i = Math.max(1, s); i < end; i++) {
      // 颜色相同的一段画成一整块，逐根画时半透明的接缝会叠成竖纹
      const same = l.colors[i];
      if (typeof same === 'string' && same && ok(i - 1) && ok(i)) {
        const start = i - 1; while (i + 1 < end && l.colors[i + 1] === same && ok(i + 1)) i++;
        const at = Array.from({ length: i - start + 1 }, (_, n) => start + n);
        g.fillStyle = same; path([...at.map(n => ({ x: xOf(a, n), y: Y(a.values[n]!) })), ...at.reverse().map(n => ({ x: xOf(a, n), y: Y(b.values[n]!) }))]); g.fill(); continue;
      }
      if (!same || typeof same === 'string' || !ok(i - 1) || !ok(i) || !has(same.top) || !has(same.bottom) || same.top === same.bottom) continue;
      const alike = (c: Color | typeof same | undefined) => !!c && typeof c !== 'string' && c.top === same.top && c.bottom === same.bottom && c.from === same.from && c.to === same.to;
      const start = i - 1; while (i + 1 < end && alike(l.colors[i + 1]) && ok(i + 1)) i++;
      const at = Array.from({ length: i - start + 1 }, (_, n) => start + n);
      const grad = g.createLinearGradient(0, Y(same.top), 0, Y(same.bottom)); grad.addColorStop(0, same.from || 'transparent'); grad.addColorStop(1, same.to || 'transparent'); g.fillStyle = grad;
      path([...at.map(n => ({ x: xOf(a, n), y: Y(a.values[n]!) })), ...at.reverse().map(n => ({ x: xOf(a, n), y: Y(b.values[n]!) }))]); g.fill();
    }
  }

  const text = (s: string, x: number, y: number, px: number, color: string, align: CanvasTextAlign = 'center', weight = '') => { g.font = font(px, weight); g.fillStyle = color; g.textAlign = align; g.textBaseline = 'middle'; const rows = s.split('\n'); rows.forEach((t, i) => g.fillText(t, x, y + (i - (rows.length - 1) / 2) * (px + 4))); };
  for (const o of art.boxes) {
    let x1 = at(o.time, o.left), x2 = at(o.time, o.right); const y1 = Y(o.top), y2 = Y(o.bottom);
    if (o.extend === 'r' || o.extend === 'b') x2 = W + 5; if (o.extend === 'l' || o.extend === 'b') x1 = -5;
    if (x2 < 0 || x1 > W || ![x1, x2, y1, y2].every(has)) continue;
    const fill = solid(o.fill), border = solid(o.border); hit('boxes', o, boxed(x1, y1, x2 - x1, y2 - y1));
    if (fill) { g.fillStyle = fill; g.fillRect(x1, y1, x2 - x1, y2 - y1); }
    if (border && o.width) { g.strokeStyle = border; g.lineWidth = o.width; dash(o.dash); g.strokeRect(x1, y1, x2 - x1, y2 - y1); g.setLineDash([]); }
    if (o.text && o.ink !== null) { const px = sizeOf(o.size), n = o.text.split('\n').length * (px + 4) / 2; text(o.text, o.h === 'left' ? x1 + 4 : o.h === 'right' ? x2 - 4 : (x1 + x2) / 2, o.v === 'top' ? y1 + n + 2 : o.v === 'bottom' ? y2 - n - 2 : (y1 + y2) / 2, px, readable(o.ink, T), o.h === 'left' ? 'left' : o.h === 'right' ? 'right' : 'center'); }
  }

  const ends = (o: Line): [XY, XY] => {
    const a = { x: at(o.time, o.x1), y: Y(o.y1) }, b = { x: at(o.time, o.x2), y: Y(o.y2) };
    const far = (p: XY, q: XY): XY => { const dx = q.x - p.x, dy = q.y - p.y; if (Math.abs(dx) < 1e-6) return { x: q.x, y: dy < 0 ? -10 : H + 10 }; const k = ((dx > 0 ? W + 10 : -10) - p.x) / dx; return k > 1 ? { x: p.x + dx * k, y: p.y + dy * k } : q; };
    return [o.extend === 'l' || o.extend === 'b' ? far(b, a) : a, o.extend === 'r' || o.extend === 'b' ? far(a, b) : b];
  };
  for (const o of art.bands) { if (!o.color) continue; const [a, b] = ends(o.a), [c, d] = ends(o.b); if (![a, b, c, d].every(p => has(p.x) && has(p.y))) continue; g.fillStyle = o.color; path([a, b, d, c]); g.fill(); hit('bands', o, filled([a, b, d, c])); }

  const candle = (x: number, v: number[], color: string) => { const [o, h, l, c] = v as [number, number, number, number], top = Math.min(Y(o), Y(c)), low = Math.max(Y(o), Y(c)), w = Math.max(1, space * 0.7); g.fillStyle = color; g.fillRect(x - 0.5, Y(h), 1, Y(l) - Y(h)); g.fillRect(x - w / 2, top, w, Math.max(1, low - top)); };
  for (const l of layers) if (l.kind === 'candle') { const [a, b] = span(l); for (let i = a; i < Math.min(b, l.colors.length); i++) { const c = l.colors[i], d = bars[i + shift + l.offset]; if (c && d) candle(xOf(l, i), [d.open, d.high, d.low, d.close], c); } }

  for (const l of layers) {
    const [a, end] = span(l);
    if (l.kind === 'bars') { for (let i = a; i < Math.min(end, l.values.length); i++) { const c = solid(l.colors[i]), v = l.values[i]; if (v && c) candle(xOf(l, i), v, c); } continue; }
    if (l.kind !== 'plot' || l.hidden) continue;
    const b = Math.min(end, l.values.length);
    if (l.style === 'hline') {
      const v = l.values.find(has), c = solid(l.colors.at(-1), T.mute); if (v === undefined || !c) continue;
      g.strokeStyle = c; g.lineWidth = l.width; dash(l.dash); path([{ x: 0, y: Y(v) }, { x: W, y: Y(v) }]); g.stroke(); g.setLineDash([]); continue;
    }
    if (l.style === 'columns' || l.style === 'histogram') {
      const base = Y(l.base), ratio = ratioOf(g);
      for (let i = a; i < b; i++) { const c = solid(l.colors[i]); if (!c || !has(l.values[i]!)) continue; const tall = columnFrom(base, Y(l.values[i]!), ratio), at = columnAt(xOf(l, i - 1), xOf(l, i), xOf(l, i + 1), ratio); g.fillStyle = c; g.fillRect(at.x, tall.y, at.width, tall.height); }
      continue;
    }
    if (l.style === 'circles' || l.style === 'cross') {
      for (let i = a; i < b; i++) { const c = solid(l.colors[i]); if (c && has(l.values[i]!)) symbol(g, l.style === 'circles' ? 'circle' : 'cross', xOf(l, i), Y(l.values[i]!), 1 + l.width, c); }
      continue;
    }
    g.lineWidth = l.width;
    for (const run of runsOf(l, a, b)) {
      const c = solid(run.color)!, ps = run.at.flatMap((i, n): XY[] => { const p = { x: xOf(l, i), y: Y(l.values[i]!) }; return n && l.style === 'step' ? [{ x: p.x, y: Y(l.values[run.at[n - 1]!]!) }, p] : [p]; });
      if (l.style === 'area') { const base = Math.min(H, Math.max(0, Y(l.base))); g.fillStyle = c; g.globalAlpha = 0.3; path([{ x: ps[0]!.x, y: base }, ...ps, { x: ps.at(-1)!.x, y: base }]); g.fill(); g.globalAlpha = 1; }
      g.strokeStyle = c; dash(l.dash); path(ps); g.stroke(); g.setLineDash([]);
    }
  }

  for (const o of art.lines) {
    const c = solid(o.color), [a, b] = ends(o); if (!c || ![a.x, a.y, b.x, b.y].every(has) || Math.max(a.x, b.x) < 0 || Math.min(a.x, b.x) > W) continue;
    g.strokeStyle = c; g.lineWidth = o.width; dash(o.style); hit('lines', o, near([a, b])); path([a, b]); g.stroke(); g.setLineDash([]);
    const head = (p: XY, q: XY) => { const t = Math.atan2(q.y - p.y, q.x - p.x); path([-0.45, 0, 0.45].map(k => k ? { x: q.x - 9 * Math.cos(t + k), y: q.y - 9 * Math.sin(t + k) } : q)); g.stroke(); };
    if (/arrow_(right|both)/.test(o.style)) head(a, b); if (/arrow_(left|both)/.test(o.style)) head(b, a);
  }
  for (const o of art.polys) {
    const ps = o.points.map(([x, y]) => ({ x: at(o.time, x), y: Y(y) })).filter(p => has(p.x) && has(p.y)); if (ps.length < 2) continue; hit('polys', o, o.fill ? filled(ps) : near(ps, o.closed));
    g.beginPath(); g.moveTo(ps[0]!.x, ps[0]!.y);
    ps.slice(1).forEach((p, i) => { const next = ps[i + 2]; if (o.curved && next) g.quadraticCurveTo(p.x, p.y, (p.x + next.x) / 2, (p.y + next.y) / 2); else g.lineTo(p.x, p.y); });
    if (o.closed) g.closePath(); if (o.fill) { g.fillStyle = o.fill; g.fill(); }
    const c = solid(o.line); if (c) { g.strokeStyle = c; g.lineWidth = o.width; dash(o.dash); g.stroke(); g.setLineDash([]); }
  }

  /** 坐标上下翻转时，K 线上方变成画面下方，箭头也要掉头 */
  const s = f.flip ? -1 : 1, turn = (name: string) => s > 0 ? name : name.replace(/up|down/, w => w === 'up' ? 'down' : 'up');
  /** 带尖角的标签，dir 是尖角的朝向 */
  const tag = (x: number, y: number, dir: string, s: string, fill: string | null, ink: string, px: number) => {
    g.font = font(px, '600');
    const rows = s.split('\n'), w = Math.max(10, ...rows.map(t => g.measureText(t).width)) + 10, h = rows.length * (px + 4) + 6;
    const ox = dir === 'left' ? 6 : dir === 'right' ? -w - 6 : -w / 2, oy = dir === 'up' ? 6 : dir === 'down' ? -h - 6 : -h / 2;
    if (fill) {
      const tip = { up: [[-5, 7], [5, 7]], down: [[-5, -7], [5, -7]], left: [[7, -5], [7, 5]], right: [[-7, -5], [-7, 5]] }[dir];
      g.fillStyle = fill; g.beginPath(); if (tip) { g.moveTo(x, y); for (const [a, b] of tip) g.lineTo(x + a!, y + b!); g.closePath(); }
      g.roundRect(x + ox, y + oy, w, h, 3); g.fill();
    }
    text(s, x + ox + w / 2, y + oy + h / 2, px, ink, 'center', '600'); return boxed(x + ox, y + oy, w, h);
  };
  for (const l of layers) if (l.kind === 'marks') for (const m of l.marks) {
    const n = m.i + shift + l.offset, b = bars[n]; if (n < f.from - 1 || n > f.to + 1 || !b) continue;
    const c = solid(m.color), ink = solid(m.ink, T.panel), below = (s > 0 ? /below|bottom/ : /above|bottom/).test(m.place), z = { tiny: 3.5, small: 5, large: 9, huge: 12 }[m.size] ?? 6, x = X(n);
    const y = /above/.test(m.place) ? Y(b.high) - s * (z + 6) : /below/.test(m.place) ? Y(b.low) + s * (z + 6) : /top/.test(m.place) ? 14 : /bottom/.test(m.place) ? H - 14 : Y(m.value);
    if (/^label/.test(m.shape)) { if (c) tag(x, /absolute/.test(m.place) ? y : /below|bottom/.test(m.place) ? Y(b.low) + s * 3 : Y(b.high) - s * 3, /up/.test(m.shape) === s > 0 ? 'up' : 'down', m.text, c, ink ?? 'transparent', m.size === 'tiny' ? 10 : 11); continue; }
    if (c) { if (m.char) text(m.char, x, y, z * 2 + 4, c); else symbol(g, turn(m.shape), x, y, z, c); }
    if (m.text && m.ink !== null) text(m.text, x, y + (below ? 1 : -1) * (z + 3 + m.text.split('\n').length * 7.5), 11, m.ink || c || T.ink);
  }
  if (main && f.deals && r.backtest) {
    let last = NaN, named = NaN; const used = { up: 0, down: 0 }, right = { up: -Infinity, down: -Infinity }, z = space < 4 ? 3 : 5;
    for (const o of fillsOf(r.backtest)) {
      const n = o.at + shift, b = bars[n]; if (n < f.from - 1 || n > f.to + 1 || !b) continue;
      if (n !== last) { last = n; used.up = used.down = 0; }
      const side = o.buy ? 'up' : 'down', c = o.buy ? T.up : T.down, dir = (o.buy ? 1 : -1) * s, x = X(n), edge = Y(o.buy ? b.low : b.high), y = edge + dir * (used[side] + 4 + z * 1.3);
      symbol(g, turn(o.buy ? 'arrowup' : 'arrowdown'), x, y, z, c); used[side] += z * 2.6 + 4;
      if (space >= 6) { g.fillStyle = c; g.fillRect(x - space / 2, Y(o.price) - 1, space, 2); }
      const rows = [o.name, `${o.buy ? '+' : '−'}${amount(o.size)}`, ...(o.profit === undefined ? [] : [money(o.profit)])].filter(Boolean);
      g.font = font(11); const half = Math.max(...rows.map(t => g.measureText(t).width)) / 2;
      // 字会挤在一起时只留箭头，放大后就能看到
      if (space < 4 || (x - half < right[side] + 4 && named !== n)) continue;
      named = n; g.lineWidth = 3; g.strokeStyle = T.panel; g.textAlign = 'center'; g.textBaseline = 'middle';
      right[side] = Math.max(right[side], x + half); const h = rows.length * 14, top = edge + dir * (used[side] + 2 + h / 2) - (rows.length - 1) * 7;
      // 描一圈底色，压在 K 线上也看得清
      rows.forEach((t, i) => g.strokeText(t, x, top + i * 14));
      rows.forEach((t, i) => text(t, x, top + i * 14, 11, i === 2 ? (o.profit! > 0 ? T.up : o.profit! < 0 ? T.down : T.mute) : T.ink)); used[side] += h + 2;
    }
  }
  /** 自带脚本的标签：挤在一起时留最近的，别的缩成一个点；靠右边的往里收，不切掉字 */
  const taken: [number, number, number, number][] = [], kitTag = (x: number, y: number, dir: string, s: string, c: string | null, ink: string, px: number) => {
    g.font = font(px, '600'); const rows = s.split('\n'), w = Math.max(10, ...rows.map(t => g.measureText(t).width)) + 10, h = rows.length * (px + 4) + 6, bare = !!c && /^#[0-9a-f]{6}00$/i.test(c), l = dir === 'left' ? x + 6 : dir === 'right' ? x - w - 6 : x - w / 2, t = dir === 'up' ? y + 6 : dir === 'down' ? y - h - 6 : y - h / 2, over = Math.max(0, l + w + 4 - W);
    if (bare) { if (taken.some(([a, b, d, e]) => l - over < d && l - over + w > a && t < e && t + h > b)) return boxed(x - 2, y - 2, 4, 4); taken.push([l - over, t, l - over + w, t + h]); return tag(x - over, y, dir, s, T.panel, ink, px); }
    if (taken.some(([a, b, d, e]) => l < d && l + w > a && t < e && t + h > b)) { if (c) { g.fillStyle = c; g.beginPath(); g.arc(x, y + (dir === 'up' ? 5 : dir === 'down' ? -5 : 0), 3, 0, Math.PI * 2); g.fill(); } return boxed(x - 4, y - 8, 8, 16); }
    taken.push([l, t, l + w, t + h]); return tag(x, y, dir, s, c, ink, px);
  };
  for (const o of T.kit ? art.labels.toReversed() : art.labels) {
    const n = o.time ? indexAt(bars, o.x) : o.x + shift, x = X(n), b = bars[Math.min(bars.length - 1, Math.max(0, Math.round(n)))]; if (!(x > -300 && x < W + 300) || !b) continue;
    const y = o.place === 'ab' ? Y(b.high) - s * 4 : o.place === 'be' ? Y(b.low) + s * 4 : Y(o.y), c = solid(o.color), px = sizeOf(o.size), dir = /^label_(?:(?:upper|lower)_)?(\w+)$/.exec(o.style)?.[1]; if (!has(y)) continue;
    if (/^label_/.test(o.style)) hit('labels', o, (T.kit ? kitTag : tag)(x, y, turn(/upper/.test(o.style) ? 'up' : /lower/.test(o.style) ? 'down' : dir!), o.text, c, solid(o.ink, T.panel) ?? 'transparent', px));
    else {
      const plain = /^(none|text_outline)$/.test(o.style), rows = o.text.split('\n'), high = o.text && o.ink !== null ? rows.length * (px + 4) : 0; g.font = font(px); const half = Math.max(8, high ? Math.max(...rows.map(t => g.measureText(t).width)) / 2 : 0); hit('labels', o, plain ? boxed(x - half, y - high / 2, half * 2, high) : boxed(x - half, y - 8, half * 2, 16 + high));
      if (!plain && c) symbol(g, o.style.replaceAll('_', ''), x, y, 6, c);
      if (o.text && o.ink !== null) text(o.text, x, plain ? y : y + 8 + o.text.split('\n').length * (px + 4) / 2, px, readable(o.ink, T));
    }
  }
  tables(f, art, main, hit); g.restore();
}
export const amount = (v: number) => v >= 1e5 ? compact(v) : Number(v.toPrecision(5)).toLocaleString('en-US', { maximumFractionDigits: 8 });
export const money = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v) >= 1e5 ? compact(Math.abs(v)) : fixed(Math.abs(v), 2)}`;
/** 脚本没指定文字颜色时库给的是纯黑，深色背景上看不清 */
const readable = (c: Color, t: Theme) => !c || /^#0{6}(ff)?$/i.test(c) ? t.ink : adapt(c, t);
/** chart.fg_color 是图表的文字颜色，库里固定成浅灰，浅色主题下看不清，换成当前主题的 */
export const adapt = <C extends Color | undefined>(c: C, t: Pick<Theme, 'ink'> & Partial<Pick<Theme, 'up' | 'down' | 'kit'>>) => c && t.kit && t.up && t.down && /^#(089981|f23645)/i.test(c) ? (/^#0/.test(c) ? t.up : t.down) + c.slice(7) : c && /^#d1d4dc([0-9a-f]{2})?$/i.test(c) && /^#[0-9a-f]{6}$/i.test(t.ink) ? t.ink + c.slice(7) : c;

const sum = (v: number[], from: number, count = 1) => v.slice(from, from + count).reduce((a, b) => a + b, 0);
/** 每列多宽、每行多高。合并的格子不撑大单独一列，不够宽时才平摊到它占的几列 */
export function tableSize(o: Pick<Table, 'rows'>, W: number, H: number, measure: (c: Cell) => number): { w: number[]; h: number[] } {
  const w = Array<number>(Math.max(0, ...o.rows.map(r => r.length))).fill(0), h = o.rows.map(() => 0), wide: [number, number, number][] = [];
  o.rows.forEach((r, i) => r.forEach((c, j) => {
    if (!c) return;
    const shown = !!(c.text || c.fill), need = c.text ? Math.ceil(measure(c)) + 14 : shown && !c.w ? 14 : 0;
    if (c.w) w[j] = Math.max(w[j]!, Math.round(W * c.w / 100));
    if ((c.cols ?? 1) > 1) wide.push([j, c.cols!, need]); else w[j] = Math.max(w[j]!, need);
    // 指定了宽度的空格子是用来留白的，也占一行高
    if ((c.rows ?? 1) === 1) h[i] = Math.max(h[i]!, c.h && !c.text ? Math.max(2, Math.round(H * c.h / 100)) : shown || c.w ? Math.max(c.text.split('\n').length * (sizeOf(c.size) + 4) + 6, c.h ? Math.round(H * c.h / 100) : 0) : 0);
  }));
  for (const [j, n, need] of wide) { const lack = need - sum(w, j, n); if (lack > 0) for (let k = 0; k < n; k++) w[j + k] = (w[j + k] ?? 0) + Math.floor(lack / n) + (k < lack % n ? 1 : 0); }
  return { w, h };
}
function tables({ g, width: W, height: H, theme: T }: Frame, art: Drawings, main: boolean, hit: (art: Art, o: { mark?: string }, at: Pick<Hit, 'size' | 'on'>) => void) {
  for (const o of art.tables) {
    const lines = (s: string) => s.split('\n'), { w, h } = tableSize(o, W, H, c => { g.font = font(sizeOf(c.size)); return Math.max(...lines(c.text).map(t => g.measureText(t).width)); });
    const fw = w.reduce((a, b) => a + b, 0), fh = h.reduce((a, b) => a + b, 0); if (!fw || !fh) continue;
    /** 太大时缩小一点，不切掉也不盖住半张图 */
    const floor = main && !/right/.test(o.place) && /top/.test(o.place) ? 84 : 16, k = Math.max(0.6, Math.min(1, (H - floor) / fh, W * 0.7 / fw)), tw = fw * k, th = fh * k;
    const x0 = /right/.test(o.place) ? Math.round(W - tw - 8) : /center/.test(o.place) ? Math.round((W - tw) / 2) : 8, y0 = /top/.test(o.place) ? (/right/.test(o.place) ? /* 左上角那行行情写到这里时，往下让一行 */ main && x0 < 560 ? 36 : 8 : main ? 76 : 26) : /middle/.test(o.place) ? Math.round((H - th) / 2) : Math.round(H - th - 8);
    hit('tables', o, boxed(x0, y0, tw, th)); g.save(); g.translate(x0, y0); g.scale(k, k); g.fillStyle = o.fill ?? T.raise; g.fillRect(0, 0, fw, fh);
    let y = 0;
    o.rows.forEach((r, i) => {
      let x = 0;
      r.forEach((c, j) => {
        const cw = c ? sum(w, j, c.cols) : 0, ch = c ? sum(h, i, c.rows) : 0;
        if (c && cw && ch) {
          if (c.fill) { g.fillStyle = c.fill; g.fillRect(x, y, cw, ch); }
          if (o.width && o.border !== null) { g.strokeStyle = o.border || T.line; g.lineWidth = o.width; g.strokeRect(x, y, cw, ch); }
          if (c.ink !== null) {
            const px = sizeOf(c.size), t = lines(c.text); g.font = font(px); g.fillStyle = c.fill && c.ink ? c.ink : readable(c.ink, T); g.textBaseline = 'middle'; g.textAlign = c.align === 'left' || c.align === 'right' ? c.align : 'center';
            t.forEach((s, n) => g.fillText(s, c.align === 'left' ? x + 7 : c.align === 'right' ? x + cw - 7 : x + cw / 2, y + ch / 2 + (n - (t.length - 1) / 2) * (px + 4)));
          }
        }
        x += w[j]!;
      });
      y += h[i]!;
    });
    if (o.frame && o.frameWidth) { g.strokeStyle = o.frame; g.lineWidth = o.frameWidth; g.strokeRect(0, 0, fw, fh); }
    g.restore();
  }
}

const SHAPES: Record<string, [number, number][]> = {
  square: [[-1, -1], [1, -1], [1, 1], [-1, 1]], diamond: [[0, -1.2], [1.2, 0], [0, 1.2], [-1.2, 0]], triangleup: [[0, -1], [1, 1], [-1, 1]], triangledown: [[0, 1], [1, -1], [-1, -1]],
  arrowup: [[0, -1.3], [1, 0], [0.35, 0], [0.35, 1.3], [-0.35, 1.3], [-0.35, 0], [-1, 0]], arrowdown: [[0, 1.3], [1, 0], [0.35, 0], [0.35, -1.3], [-0.35, -1.3], [-0.35, 0], [-1, 0]], flag: [[-0.6, -1.3], [1, -0.7], [-0.4, -0.1], [-0.4, 1.3], [-0.6, 1.3]],
};
function symbol(g: CanvasRenderingContext2D, name: string, x: number, y: number, z: number, color: string) {
  g.fillStyle = g.strokeStyle = color; g.beginPath();
  const shape = SHAPES[name];
  if (name === 'circle') g.arc(x, y, z, 0, 7);
  else if (shape) { shape.forEach(([u, v], i) => i ? g.lineTo(x + u * z, y + v * z) : g.moveTo(x + u * z, y + v * z)); g.closePath(); }
  if (name === 'circle' || shape) { g.fill(); return; }
  g.lineWidth = 2;
  if (name === 'cross') { g.moveTo(x - z, y); g.lineTo(x + z, y); g.moveTo(x, y - z); g.lineTo(x, y + z); } else { g.moveTo(x - z, y - z); g.lineTo(x + z, y + z); g.moveTo(x + z, y - z); g.lineTo(x - z, y + z); }
  g.stroke();
}
