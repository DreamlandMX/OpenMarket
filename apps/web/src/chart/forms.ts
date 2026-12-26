import { registerIndicator, type Chart, type IndicatorDrawParams } from 'klinecharts';
import { moveOf, type FootShow } from './look.ts';
import { cellOf, niceStep } from '@om/shared';
import type { ChartType } from './styles.ts';
import { thickness } from './steps.ts';
import { grouped, totals, type Flow } from './flow.ts';
import { letterOf, tpo, type Tpo, type TpoLook } from './tpo.ts';
import { compact } from '../lib/labels.ts';

/** 图表库没有的图形，自己画。只看收盘价的，价格轴也只按收盘价留地方 */
export const CLOSES = ['line', 'markers', 'stairs', 'baseline', 'columns'] as const, RANGES = ['hlc', 'highlow', 'volume', 'kagi', 'points', 'footprint', 'tpo'] as const;
export type Form = typeof CLOSES[number] | typeof RANGES[number];
export const isClose = (t: ChartType) => (CLOSES as readonly string[]).includes(t);
export const isForm = (t: ChartType): t is Form => isClose(t) || (RANGES as readonly string[]).includes(t);
export interface Paint { form: Form; byPrev: boolean; up: string; down: string; line: string; mute: string; body: boolean; borderUp: string; borderDown: string; wickUp: string; wickDown: string; ink: string; panel: string; /** 每根多长时间，TPO 分段用 */ ms: number; /** 标不标画面里的最高价和最低价 */ marks: boolean; foot: { row: number; show: FootShow; peak: boolean; sum: boolean }; tpo: TpoLook }

/** 点数图一格多高 */
export const boxes = new WeakMap<Chart, number>();
/** 足迹图每个价位的买卖从这里拿 */
export const flows = new WeakMap<Chart, Flow>();
/** 只重画，不重算刻度。图表库没有公开，升级 klinecharts 时要检查 */
export const repaint = (k: Chart) => (k as unknown as { updatePane(level: number, pane: string): void }).updatePane(0, PANE);
const tpos = new WeakMap<object, { key: string; tpo: Tpo }>();
function tpoOf(k: Chart, ms: number, o: TpoLook): Tpo {
  const list = k.getDataList(), z = list.at(-1)!, s = k.getSymbol(), key = `${ms} ${o.span} ${o.minutes} ${o.rows} ${o.share} ${list.length} ${list[0]!.timestamp} ${z.timestamp} ${z.high} ${z.low} ${s?.ticker}`, was = tpos.get(k); if (was?.key === key) return was.tpo;
  const made = tpo(list, ms, 10 ** -(s?.pricePrecision ?? 2), o); tpos.set(k, { key, tpo: made }); return made;
}
const FONT = '"Segoe UI","Microsoft YaHei UI",sans-serif';
/** 格子里的数字要短 */
const short = (v: number) => v >= 1e4 ? compact(v) : v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1).replace(/\.0$/, '') : v ? Number(v.toPrecision(2)).toString() : '0';
/** 图表库会整份复制传进去的内容，所以颜色从这里拿 */
const paints = new WeakMap<Chart, Paint>(), NAME = 'form_main', ID = 'form-main', PANE = 'candle_pane';
export function setForm(k: Chart, paint: Paint | null) {
  if (paint) paints.set(k, paint); else paints.delete(k); const has = k.getIndicators({ id: ID }).length > 0;
  // 精度给得很大，价格轴才照品种自己的小数位来
  if (paint && !has) k.createIndicator({ name: NAME, id: ID, paneId: PANE, zLevel: -1, precision: 20 }, true); else if (!paint && has) k.removeIndicator({ id: ID });
}
registerIndicator({ name: NAME, shortName: '', figures: [], zLevel: -1, precision: 20, calc: list => list.map(() => ({})), draw: p => { const paint = paints.get(p.chart); if (paint) draw(p, paint); return true; } });

/** 图表库把这一层垫在最下面，所以先画的盖住后画的 */
function draw({ ctx, chart, bounding: { width, height }, xAxis, yAxis }: IndicatorDrawParams<object, unknown, unknown>, c: Paint) {
  const list = chart.getDataList(), r = chart.getVisibleRange(), from = Math.max(0, r.from - 1), to = Math.min(list.length, r.to + 1), space = chart.getBarSpace(); if (to <= from) return; ctx.setLineDash([]);
  const X = (i: number) => xAxis.convertToPixel(i), Y = (v: number) => yAxis.convertToPixel(v), all = Array.from({ length: to - from }, (_, n) => ({ i: from + n, b: list[from + n]!, x: X(from + n) }));
  const path = (v: (b: typeof all[number]['b']) => number, stairs = false) => { const p = new Path2D(); all.forEach(({ b, x }, n) => { const y = Y(v(b)); if (!n) p.moveTo(x, y); else { if (stairs) { const mid = (all[n - 1]!.x + x) / 2; p.lineTo(mid, Y(v(all[n - 1]!.b))); p.lineTo(mid, y); } p.lineTo(x, y); } }); return p; };
  const stroke = (p: Path2D, color: string, w = 2) => { ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineJoin = 'round'; ctx.stroke(p); };
  const bar = Math.max(1, space.gapBar), half = Math.floor(bar / 2);
  if (c.form === 'line' || c.form === 'stairs' || c.form === 'markers') {
    if (c.form === 'markers' && space.bar >= 5) { ctx.fillStyle = c.line; for (const { b, x } of all) { ctx.beginPath(); ctx.arc(x, Y(b.close), Math.min(4, space.bar / 3), 0, Math.PI * 2); ctx.fill(); } }
    return stroke(path(b => b.close, c.form === 'stairs'), c.line);
  }
  if (c.form === 'columns') {
    const base = yAxis.reverse ? 0 : height;
    for (const { i, b, x } of all) { const y = Y(b.close); ctx.fillStyle = b.close >= (list[i - 1]?.close ?? b.open) ? c.up : c.down; ctx.globalAlpha = 0.75; ctx.fillRect(x - half, Math.min(y, base), bar, Math.max(1, Math.abs(base - y))); }
    return;
  }
  if (c.form === 'highlow') {
    ctx.font = '12px "Segoe UI",sans-serif'; ctx.textAlign = 'center'; const digits = chart.getSymbol()?.pricePrecision ?? 2, wide = ctx.measureText(list[to - 1]!.high.toFixed(digits)).width + 6 < space.bar;
    for (const { b, x } of all) {
      const top = Math.min(Y(b.high), Y(b.low)), size = Math.max(1, Math.abs(Y(b.high) - Y(b.low))), flip = yAxis.reverse;
      if (wide) { ctx.globalAlpha = 1; ctx.fillStyle = c.mute; ctx.textBaseline = 'bottom'; ctx.fillText((flip ? b.low : b.high).toFixed(digits), x, top - 3); ctx.textBaseline = 'top'; ctx.fillText((flip ? b.high : b.low).toFixed(digits), x, top + size + 3); }
      ctx.globalAlpha = 0.75; ctx.fillStyle = c.line; ctx.fillRect(x - half, top, bar, size);
    }
    return;
  }
  if (c.form === 'volume') {
    // 宽度按画面里最大的成交量算。合成的图没有成交量，都画一样宽
    const most = Math.max(...all.map(a => a.b.volume ?? 0));
    for (const { i, b, x } of all) {
      const up = moveOf(b, list[i - 1], c.byPrev) >= 0, w = Math.max(1, Math.round(space.bar * 0.95 * (most ? (b.volume ?? 0) / most : 0.7))), left = Math.round(x - w / 2), open = Y(b.open), close = Y(b.close), top = Math.min(open, close), size = Math.max(1, Math.abs(open - close));
      if (w > 2) { ctx.strokeStyle = up ? c.borderUp : c.borderDown; ctx.lineWidth = 1; ctx.strokeRect(left + 0.5, Math.round(top) + 0.5, w - 1, Math.max(0, size - 1)); }
      if (c.body || w <= 2) { ctx.fillStyle = up ? c.up : c.down; ctx.fillRect(left, top, w, size); }
      const high = Math.min(Y(b.high), Y(b.low)), low = Math.max(Y(b.high), Y(b.low)); ctx.fillStyle = up ? c.wickUp : c.wickDown; ctx.fillRect(Math.round(x), high, 1, top - high); ctx.fillRect(Math.round(x), top + size, 1, low - top - size);
    }
    return;
  }
  if (c.form === 'tpo') {
    const { step, sessions } = tpoOf(chart, c.ms, c.tpo), high = Math.abs(Y(list.at(-1)!.close) - Y(list.at(-1)!.close + step)); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    // 看得见的几段用一样宽的格子，不会有的写字母、有的画方块
    const seen = sessions.filter(s => s.to >= from && s.from < to), w = Math.max(1, Math.min(12, ...seen.map(s => (s.to - s.from + 1 < 3 ? Infinity : (s.to - s.from + 1) * space.bar / Math.max(...s.rows.map(r => r.length)))))), letters = high >= 9 && w >= 8;
    for (const s of seen) {
      const left = Math.round(X(s.from) - space.bar / 2), room = (s.to - s.from + 1) * space.bar; ctx.font = `${Math.min(11, Math.floor(high))}px ${FONT}`;
      if (s.from) { ctx.globalAlpha = 0.35; ctx.fillStyle = c.mute; ctx.fillRect(left, 0, 1, height); }
      s.rows.forEach((row, r) => {
        const a = Y((s.low + r) * step), b = Y((s.low + r + 1) * step), top = Math.min(a, b), h = Math.abs(a - b); if (top > height || top + h < 0) return; const inside = r >= s.area[0] && r <= s.area[1], peak = r === s.peak, gap = h > 4 ? 1 : 0;
        if (peak) { ctx.globalAlpha = 0.18; ctx.fillStyle = c.line; ctx.fillRect(left, top, room, Math.max(1, h)); }
        if (letters) { ctx.globalAlpha = inside ? 1 : 0.75; ctx.fillStyle = peak ? c.ink : inside ? c.line : c.mute; row.forEach((n, i) => ctx.fillText(letterOf(n), left + 1 + (i + 0.5) * w, top + h / 2 + 0.5)); return; }
        ctx.globalAlpha = peak ? 1 : inside ? 0.7 : 0.4; ctx.fillStyle = inside ? c.line : c.mute; if (w >= 4) row.forEach((_, i) => ctx.fillRect(left + 1 + i * w, top, w - 1, Math.max(1, h - gap))); else ctx.fillRect(left + 1, top, row.length * w, Math.max(1, h - gap));
      });
    }
    ctx.globalAlpha = 1; return;
  }
  if (c.form === 'footprint') {
    const flow = flows.get(chart), last = list[to - 1]!; flow?.need(all[Math.min(all.length - 1, 1)]!.b.timestamp, last.close); const step = flow?.step ?? 0, slot = space.bar, /* 图表库给的坐标是整数，隔远一点量才准 */ unit = step ? Math.abs(Y(last.close) - Y(last.close + step * 200)) / 200 : 0;
    // 自动时一格至少这么高才写得下数字，画面缩放以后几格并成一格。自己选过的按现价算，缩放了也不变
    let by = 1; if (c.foot.row && step) by = Math.max(1, cellOf(niceStep(list.at(-1)!.close * c.foot.row / 100), step)); else if (unit > 0) for (let n = 0; unit * by < (slot >= 60 ? 14 : 5) && n < 40; n++) by = [1, 2, 5][(n + 1) % 3]! * 10 ** Math.floor((n + 1) / 3);
    const { show } = c.foot, sized = ([buy, sell]: readonly [number, number]) => show === 'delta' ? Math.abs(buy - sell) : show === 'total' ? buy + sell : Math.max(buy, sell);
    const thin = slot < 16 ? bar : Math.max(3, Math.min(7, Math.round(slot * 0.07))), prints = all.map(({ b }) => { const p = slot < 16 ? null : flow?.print(b.timestamp); if (!p) return null; const cells = grouped(p.cells, by); return { cells, real: p.real, ...totals(cells) }; });
    let most = 0; for (const p of prints) if (p) for (const cell of p.cells.values()) most = Math.max(most, sized(cell));
    /** 每根上面和下面写到哪里了，最高价和最低价接着往外写 */
    const edges = all.map(({ b }) => ({ top: Math.min(Y(b.high), Y(b.low)), end: Math.max(Y(b.high), Y(b.low)) })), LINE = 15;
    all.forEach(({ i, b, x }, n) => {
      const p = prints[n], up = moveOf(b, list[i - 1], c.byPrev) >= 0, mid = p ? Math.round(x - slot / 2 + 2 + thin / 2) : Math.round(x), open = Y(b.open), close = Y(b.close), { top, end } = edges[n]!;
      ctx.globalAlpha = 1; ctx.fillStyle = up ? c.wickUp : c.wickDown; ctx.fillRect(mid, top, 1, end - top); ctx.fillStyle = up ? c.up : c.down; ctx.fillRect(mid - Math.floor(thin / 2), Math.min(open, close), thin, Math.max(1, Math.abs(open - close)));
      if (!p) return; const left = mid + Math.ceil(thin / 2) + 3, wide = x + slot / 2 - 3 - left, half = wide / 2; if (wide < 6) return; ctx.font = `11px ${FONT}`; ctx.textBaseline = 'middle'; const signed = (d: number) => `${d > 0 ? '+' : d < 0 ? '−' : ''}${short(Math.abs(d))}`;
      for (const [cell, [buy, sell]] of p.cells) {
        const a = Y(cell * by * step), z = Y((cell + 1) * by * step), y = Math.min(a, z), h = Math.max(1, Math.abs(a - z) - 1), edge = edges[n]!; /* 头尾两格会伸到 K 线外面，字要写在格子外 */ edge.top = Math.min(edge.top, y); edge.end = Math.max(edge.end, y + h); if (y > height || y + h < 0) continue;
        // 颜色越深量越大。分开看时卖在左、买在右
        const paint = (color: string, v: number, at: number, w: number) => { ctx.fillStyle = color; ctx.globalAlpha = 0.1 + 0.6 * (most ? v / most : 0); ctx.fillRect(at, y, w, h); };
        if (show === 'split') { paint(c.down, sell, left, half); paint(c.up, buy, left + half, half); } else if (show === 'delta') paint(buy >= sell ? c.up : c.down, Math.abs(buy - sell), left, wide); else paint(c.line, buy + sell, left, wide);
        if (c.foot.peak && cell === p.peak) { ctx.globalAlpha = 0.9; ctx.strokeStyle = c.ink; ctx.lineWidth = 1; ctx.strokeRect(Math.round(left) + 0.5, Math.round(y) + 0.5, Math.round(wide) - 1, Math.max(1, Math.round(h) - 1)); }
        if (Math.abs(a - z) < 12 || wide < (show === 'split' ? 44 : 30)) continue; ctx.globalAlpha = 1; ctx.fillStyle = c.ink; const write = (text: string, align: CanvasTextAlign, at: number, room: number) => { if (ctx.measureText(text).width < room) { ctx.textAlign = align; ctx.fillText(text, at, y + h / 2 + 0.5); } };
        if (show === 'split') { write(short(sell), 'right', left + half - 3, half - 4); write(short(buy), 'left', left + half + 3, half - 4); } else write(show === 'delta' ? signed(buy - sell) : short(buy + sell), 'center', left + half, wide - 4);
      }
      if (!c.foot.sum || wide < 44) return; const delta = p.buy - p.sell, lines = ([[`${p.real ? '' : '≈ '}${signed(delta)}`, delta >= 0 ? c.up : c.down], [`共 ${short(p.buy + p.sell)}`, c.mute]] as const).filter(([text]) => ctx.measureText(text).width < slot - 2), tall = lines.length * LINE; if (!lines.length) return;
      // 下面写不下就写到上面去，不盖住格子
      const edge = edges[n]!, under = edge.end + 6 + tall <= height || edge.top - 6 - tall < 0, at = under ? edge.end + 6 : edge.top - 6 - tall; ctx.globalAlpha = 1; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; lines.forEach(([text, color], k) => { ctx.fillStyle = color; ctx.fillText(text, left + half, at + k * LINE); });
      if (under) edge.end = at + tall - 3; else edge.top = at;
    });
    // 画面里的最高价和最低价，写在那一根的数字外面
    if (c.marks) {
      const seen = all.map((a, n) => ({ ...a, n })).filter(({ x }) => x >= 0 && x <= width), digits = chart.getSymbol()?.pricePrecision ?? 2; if (!seen.length) return; ctx.globalAlpha = 1; ctx.font = `11px ${FONT}`; ctx.fillStyle = c.mute; ctx.textAlign = 'center';
      const high = seen.reduce((m, a) => a.b.high > m.b.high ? a : m), low = seen.reduce((m, a) => a.b.low < m.b.low ? a : m), mark = (a: typeof high, text: string, above: boolean) => { const w = ctx.measureText(text).width / 2 + 4, x = Math.min(width - w, Math.max(w, a.x)), near = seen.filter(o => Math.abs(o.x - x) < w + slot / 2).map(o => edges[o.n]!), top = Math.min(edges[a.n]!.top, ...near.map(e => e.top)), end = Math.max(edges[a.n]!.end, ...near.map(e => e.end));
        // 那一边没地方就写到另一边
        const up = above ? top >= 18 || end + 20 > height : end + 20 > height && top >= 18; ctx.textBaseline = up ? 'bottom' : 'top'; ctx.fillText(text, x, up ? top - 4 : end + 6); };
      mark(high, `最高 ${high.b.high.toFixed(digits)}`, !yAxis.reverse); mark(low, `最低 ${low.b.low.toFixed(digits)}`, yAxis.reverse);
    }
    ctx.globalAlpha = 1; return;
  }
  if (c.form === 'kagi') {
    const marks = thickness(list);
    for (const { i, b, x } of all) {
      const { thick, turn } = marks[i]!, at = Math.round(x), open = Y(b.open), close = Y(b.close), piece = (thick: boolean, x1: number, y1: number, x2: number, y2: number) => { const p = new Path2D(); p.moveTo(x1, y1); p.lineTo(x2, y2); ctx.lineCap = 'square'; stroke(p, thick ? c.up : c.down, thick ? 3 : 1.5); };
      if (i) piece(thick, Math.round(X(i - 1)), open, at, open);
      if (turn === undefined) piece(thick, at, open, at, close); else { piece(thick, at, open, at, Y(turn)); piece(!thick, at, Y(turn), at, close); }
    }
    ctx.lineCap = 'butt'; return;
  }
  if (c.form === 'points') {
    const size = boxes.get(chart); if (!size) return;
    for (const { b, x } of all) {
      const up = b.close > b.open, n = Math.round((b.high - b.low) / size), tall = Math.abs(Y(b.high) - Y(b.low)) / Math.max(1, n), w = Math.min(bar, 28) / 2; ctx.strokeStyle = ctx.fillStyle = up ? c.up : c.down; ctx.lineWidth = 1.5;
      // 太小看不清叉和圈，画成一条
      if (tall < 5 || w < 2.5) { const y = Math.min(Y(b.high), Y(b.low)) - tall / 2; ctx.fillRect(x - Math.max(0.5, w), y, Math.max(1, w * 2), tall * (n + 1)); continue; }
      const path = new Path2D(), h = Math.min(tall / 2 - 1, 14), r = Math.min(w, h * 1.6);
      for (let j = 0; j <= n; j++) { const y = Y(b.low + j * size); if (y < -tall || y > height + tall) continue; if (up) { path.moveTo(x - r, y - h); path.lineTo(x + r, y + h); path.moveTo(x + r, y - h); path.lineTo(x - r, y + h); } else { path.moveTo(x + r, y); path.ellipse(x, y, r, h, 0, 0, Math.PI * 2); } }
      ctx.stroke(path);
    }
    return;
  }
  /** 两条线中间涂色 */
  const between = (a: (b: typeof all[number]['b']) => number, z: (b: typeof all[number]['b']) => number, color: string) => { ctx.beginPath(); all.forEach(({ b, x }, n) => n ? ctx.lineTo(x, Y(a(b))) : ctx.moveTo(x, Y(a(b)))); for (const { b, x } of [...all].reverse()) ctx.lineTo(x, Y(z(b))); ctx.closePath(); ctx.globalAlpha = 0.18; ctx.fillStyle = color; ctx.fill(); ctx.globalAlpha = 1; };
  if (c.form === 'hlc') { stroke(path(b => b.close), c.line); stroke(path(b => b.high), c.up, 1); stroke(path(b => b.low), c.down, 1); between(b => b.high, b => b.close, c.up); between(b => b.close, b => b.low, c.down); return; }
  // 基线：画面里最高和最低收盘价的正中间
  const seen = all.filter(a => a.i >= r.from && a.i < r.to).map(a => a.b.close), base = (Math.max(...seen) + Math.min(...seen)) / 2, y = Y(base), line = path(b => b.close);
  ctx.save(); ctx.setLineDash([4, 4]); ctx.strokeStyle = c.mute; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, Math.round(y) + 0.5); ctx.lineTo(width, Math.round(y) + 0.5); ctx.stroke(); ctx.restore();
  for (const above of [true, false]) { ctx.save(); ctx.beginPath(); ctx.rect(0, above === !yAxis.reverse ? 0 : y, width, above === !yAxis.reverse ? y : height - y); ctx.clip(); stroke(line, above ? c.up : c.down); between(b => b.close, () => base, above ? c.up : c.down); ctx.restore(); }
}
