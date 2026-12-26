import type { Bars, Color, Drawings, Fill, Input, Label, Layer, Line, Mark, PlotStyle, Result, Table } from './result.ts';

/* PineTS 的输出没有完整的类型，这里把用得到的部分整理成固定的格式 */
type Any = Record<string, any>;
const ALIAS: Record<string, PlotStyle> = { line: 'line', linebr: 'line', stepline: 'step', stepline_diamond: 'step', steplinebr: 'step', area: 'area', areabr: 'area', columns: 'columns', histogram: 'histogram', circles: 'circles', cross: 'cross', hline: 'hline' };
const strip = (v: unknown, prefix: string) => String(v ?? '').replace(prefix, '');
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : NaN;
const text = (v: unknown) => v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v)) ? '' : String(v);
const color = (v: unknown, fallback: Color = ''): Color => v === null ? null : typeof v === 'string' ? v : v === undefined ? fallback : null;
/** 每根自己的颜色优先，没有写就用整条线的 */
const colorAt = (d: Any | undefined, all: Any, fallback: Color = ''): Color => d?.options && 'color' in d.options ? color(d.options.color, fallback) : color(all.color, fallback);

export function layersOf(plots: Any, overlay: boolean): Layer[] {
  const out: Layer[] = [];
  for (const [key, p] of Object.entries<Any>(plots)) {
    if (/^__\w+__$/.test(key)) continue;
    const o: Any = p.options ?? {}, data: Any[] = p.data ?? [], style = strip(o.style, 'style_'), item = { key, title: text(p.title), main: /* 策略里的线，PineTS 一律标成 false，不能信 */ overlay || o.overlay === true, offset: Math.round(num(o.offset)) || 0 };
    // 只隐藏图形，不隐藏数据窗口里的内容，这里没有数据窗口，一律不画
    const hidden = o.display === 'none' || (typeof o.display === 'string' && !/all|pane/.test(o.display));
    if (style === 'fill') out.push({ ...item, kind: 'fill', a: text(p.plot1 ?? o.plot1), b: text(p.plot2 ?? o.plot2), colors: data.map(d => {
      const g = d?.options;
      return g && 'top_color' in g ? { top: num(g.top_value), bottom: num(g.bottom_value), from: color(g.top_color), to: color(g.bottom_color) } : hidden ? null : colorAt(d, o);
    }) });
    else if (style === 'background' || style === 'barcolor') out.push({ ...item, main: style === 'barcolor' || item.main, kind: style === 'background' ? 'background' : 'candle', colors: data.map(d => d?.value && !hidden ? colorAt(d, o, null) : null) });
    else if (style === 'candle' || style === 'bar') out.push({ ...item, kind: 'bars', values: data.map(d => Array.isArray(d?.value) && d.value.every(Number.isFinite) && !hidden ? d.value : null), colors: data.map(d => colorAt(d, o)) });
    else if (style === 'shape' || style === 'char') {
      const marks: Mark[] = [];
      if (!hidden) data.forEach((d, i) => {
        const v = d?.value; if (v === null || v === undefined || v === false || Number.isNaN(v) || (v === 0 && !/absolute/i.test(text(o.location)))) return;
        const m: Any = { ...o, ...d.options };
        marks.push({ i, value: Number(v), shape: style === 'char' ? '' : strip(m.shape ?? 'xcross', 'shape_').replaceAll('_', '').toLowerCase(), char: style === 'char' ? text(m.char) || '★' : '', place: text(m.location || 'AboveBar').toLowerCase(), color: color(m.color), text: text(m.text), ink: color(m.textcolor), size: strip(m.size, 'size_') });
      });
      out.push({ ...item, kind: 'marks', marks });
    } else out.push({ ...item, kind: 'plot', style: ALIAS[style] ?? 'line', broken: /br$/.test(style), width: Math.min(20, Math.max(1, num(o.linewidth) || 1)), base: num(o.histbase) || 0, dash: strip(o.linestyle, 'style_'), hidden, values: data.map(d => num(d?.value)),
      // 普通线在颜色是 na 的那几根不带颜色，整条线上写的只是最后一根的
      colors: data.map(d => style !== 'hline' && 'color' in o && !d?.options?.color ? null : colorAt(d, o)) });
  }
  // 填充跟着它的第一条线走
  for (const f of out) if (f.kind === 'fill') f.main = out.find(p => p.key === f.a)?.main ?? f.main;
  return out;
}

const lineOf = (o: Any): Line => ({ time: o.xloc === 'bt' || o.xloc === 'bar_time', x1: num(o.x1), y1: num(o.y1), x2: num(o.x2), y2: num(o.y2), extend: text(o.extend)[0] ?? 'n', color: color(o.color), style: strip(o.style, 'style_'), width: num(o.width) || 1 });
export function drawingsOf(plots: Any, overlay: boolean): { main: Drawings; sub: Drawings } {
  const make = (): Drawings => ({ lines: [], bands: [], boxes: [], labels: [], polys: [], tables: [] }), out = { main: make(), sub: make() };
  const each = (name: string, f: (o: Any, to: Drawings) => void) => {
    for (const [key, forced] of [[`__${name}__`, false], [`__${name}_overlay__`, true]] as const)
      for (const o of (plots[key]?.data?.at(-1)?.value ?? []) as Any[]) if (o && !o._deleted) f(o, overlay || forced || o.force_overlay ? out.main : out.sub);
  };
  const timed = (o: Any) => o.xloc === 'bt' || o.xloc === 'bar_time';
  each('lines', (o, to) => to.lines.push(lineOf(o)));
  each('linefills', (o, to) => { if (o.line1 && o.line2 && !o.line1._deleted && !o.line2._deleted) to.bands.push({ a: lineOf(o.line1), b: lineOf(o.line2), color: color(o.color) }); });
  each('boxes', (o, to) => to.boxes.push({ time: timed(o), left: num(o.left), top: num(o.top), right: num(o.right), bottom: num(o.bottom), extend: text(o.extend)[0] ?? 'n', border: color(o.border_color), dash: strip(o.border_style, 'style_'), width: num(o.border_width) || 0, fill: color(o.bgcolor), text: text(o.text), ink: color(o.text_color), size: o.text_size, h: text(o.text_halign), v: text(o.text_valign) }));
  each('labels', (o, to) => to.labels.push({ time: timed(o), x: num(o.x), y: num(o.y), place: text(o.yloc).slice(0, 2), text: text(o.text), color: color(o.color), ink: color(o.textcolor), style: strip(o.style, 'style_'), size: o.size } satisfies Label));
  each('polylines', (o, to) => { const t = timed(o); to.polys.push({ time: t, points: (o.points ?? []).map((p: Any) => [num(t ? p.time : p.index), num(p.price)]), curved: !!o.curved, closed: !!o.closed, line: color(o.line_color), fill: color(o.fill_color, null) || null, dash: strip(o.line_style, 'style_'), width: num(o.line_width) || 1 }); });
  each('tables', (o, to) => {
    const spans = new Map<string, [number, number]>();
    ((o.cells ?? []) as Any[][]).forEach((r, y) => r?.forEach((c, x) => { if (!c?._merged || !c._merge_parent) return; const [px, py] = c._merge_parent, k = `${px},${py}`, s = spans.get(k) ?? [1, 1]; spans.set(k, [Math.max(s[0], x - px + 1), Math.max(s[1], y - py + 1)]); }));
    to.tables.push({ place: text(o.position), fill: color(o.bgcolor) || null, border: color(o.border_color), width: num(o.border_width) || 0, frame: color(o.frame_color), frameWidth: num(o.frame_width) || 0,
    rows: ((o.cells ?? []) as Any[][]).map((r, y) => Array.from({ length: o.columns }, (_, i) => { const c = r?.[i], s = spans.get(`${i},${y}`); return !c || c._merged ? null : { text: text(c.text), ink: color(c.text_color), fill: color(c.bgcolor) || null, size: c.text_size, align: text(c.text_halign) || 'center', ...(c.width > 0 && { w: num(c.width) }), ...(c.height > 0 && { h: num(c.height) }), ...(s && { cols: s[0], rows: s[1] }) }; })) } satisfies Table);
  });
  return out;
}

/** 变量名当键：改代码后参数的顺序会变，变量名一般不变 */
const keyOf = (m: Any) => text(m.varId || m.title || m.id);
export const fits = (m: { type: string; options?: unknown[]; minval?: number; maxval?: number }, v: unknown) => {
  if (m.options?.length) return m.options.includes(v);
  if (m.type === 'bool') return typeof v === 'boolean';
  if (['int', 'float', 'price', 'time'].includes(m.type)) return typeof v === 'number' && Number.isFinite(v) && (m.type !== 'int' || Number.isInteger(v)) && v >= (m.minval ?? -Infinity) && v <= (m.maxval ?? Infinity);
  return typeof v === 'string';
};
/** 存下来的参数换成 PineTS 的编号。代码改过后不再合适的，用回默认值 */
export function bindInputs(meta: Any[], saved: Record<string, unknown>) {
  const ids: Record<string, unknown> = {}, inputs: Input[] = [];
  let near = '', row: unknown;
  for (const m of meta) {
    const key = keyOf(m), use = Object.hasOwn(saved, key) && fits(m as { type: string }, saved[key]);
    if (use) ids[m.id] = saved[key];
    // 同一行里的颜色常常只写空格当名字，用前一个参数的名字来说明
    const own = text(m.title).trim(), title = own || (m.type === 'color' && near && m.inline && m.inline === row ? `${near} 颜色` : text(m.varId) || text(m.name));
    if (own) { near = own.replace(/[:：]$/, ''); row = m.inline; }
    inputs.push({ key, type: text(m.type), title, group: text(m.group), tooltip: text(m.tooltip), value: use ? saved[key] : m.defval, defval: m.defval, ...(m.options?.length && { options: m.options }), ...(m.minval !== undefined && { min: m.minval }), ...(m.maxval !== undefined && { max: m.maxval }), ...(m.step !== undefined && { step: m.step }) });
  }
  return { ids, inputs };
}

/** 库不报错、但结果会和 TradingView 不同的写法 */
export function warningsOf(source: string, strategy: boolean, declared: Any): string[] {
  const code = source.replace(/^\s*\/\/.*$/gm, ''), out: string[] = [];
  if (strategy && declared.calc_on_every_tick === true) out.push('脚本要求每次报价都计算，这里只在 K 线收盘后计算');
  if (strategy && declared.use_bar_magnifier === true) out.push('脚本要求用更小周期的 K 线判断成交，这里没有用');
  if (text(declared.timeframe)) out.push(`脚本要求按 ${declared.timeframe} 周期计算，这个设置不支持，现在按图上的周期算`);
  const missing = [...new Set([...code.matchAll(/\brequest\.(financial|earnings|dividends|splits|economic|seed|quandl|footprint)\b/g)].map(m => m[0]))];
  if (missing.length) out.push(`没有 ${missing.join('、')} 的数据，相关内容是空的`);
  if (/\balert(condition)?\s*\(/.test(code)) out.push('脚本里的提醒要在“提醒”面板里添加后才会通知');
  return out;
}
export function resultOf(ctx: Any, type: 'indicator' | 'strategy', inputs: Input[], source: string): Result {
  const d: Any = ctx.indicator ?? ctx.strategy?.config ?? {}, main = d.overlay === true, title = text(d.title) || '脚本', layers = layersOf(ctx.plots, main);
  return { strategy: type === 'strategy', title, short: text(d.shorttitle) || title, main, ...(Number.isInteger(d.precision) && d.precision < 10 && { digits: d.precision }), layers, drawings: drawingsOf(ctx.plots, main), inputs, warnings: warningsOf(source, type === 'strategy', d) };
}
export type { Bars, Fill };
