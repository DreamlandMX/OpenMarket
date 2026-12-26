import { scriptName, type Drawn, type Feed, type PlotLook, type Script } from '@om/shared';
import { feedOf, pineOf, type Added, type FromPine } from '../chart/indicators.ts';
import type { Color, Drawings, Layer, Plot, Result } from './result.ts';

export type Looks = NonNullable<Script['looks']>;
/** 把用户改过的颜色、粗细和开关套上去，算好的数值不动 */
export function styled(raw: Result, looks: Looks | undefined, /** 给了才能单独改某一个图形 */ where?: Where): Result {
  const r = where ? marked(raw, where, Object.keys(looks ?? {})) : raw; if (!looks || !Object.keys(looks).length) return r;
  return { ...r, drawings: { main: redrawn(r.drawings.main, looks), sub: redrawn(r.drawings.sub, looks) }, layers: r.layers.flatMap((l): Layer[] => {
    const v = Object.hasOwn(looks, l.key) ? looks[l.key] : undefined; if (!v) return [l];
    // 关掉的线，填充还要用它的数值，所以只藏不删
    if (l.kind !== 'plot') return v.off ? [] : [l];
    // 本来就不画的那几根还是不画
    return [{ ...l, ...(v.off && { hidden: true }), ...(v.width && { width: v.width }), ...(v.dash && { dash: v.dash }), ...(v.color && { colors: l.colors.map(c => c === null ? null : v.color!) }) }];
  }) };
}
/** 脚本画的方框、文字这些一次可能有几百个，每次重算都换一批，所以按种类一起改 */
export const ARTS = { lines: '线段', bands: '线段之间的填充', boxes: '方框', labels: '文字标签', polys: '多边形', tables: '表格' } as const;
export type Art = keyof typeof ARTS;
export const artKey = (a: Art) => `~${a}`;
/** 换颜色，原来多透明还是多透明。本来不画的还是不画 */
const tint = <C extends Color>(old: C, color: string | undefined) => !color || old === null ? old : color + (/^#[0-9a-f]{6}([0-9a-f]{2})$/i.exec(old)?.[1] ?? '');
function redrawn(d: Drawings, looks: Looks): Drawings {
  const change = <K extends Art>(k: K, f: (o: Drawings[K][number], v: PlotLook) => Drawings[K][number]): Drawings[K] => { const kind = looks[artKey(k)], all = d[k] as Drawings[K][number][]; return (kind?.off ? [] : all.flatMap(o => { const one = o.mark && Object.hasOwn(looks, o.mark) ? looks[o.mark] : undefined, v = one ? { ...kind, ...one } : kind; return !v ? [o] : v.off ? [] : [f(o, v)]; })) as Drawings[K]; };
  const line = (v: PlotLook) => ({ ...(v.width && { width: v.width }), ...(v.dash && { dash: v.dash }) }), words = (o: { ink: Color; size: string | number }, v: PlotLook) => ({ ink: o.ink === null ? null : v.ink ?? o.ink, size: v.size ?? o.size });
  return {
    // 带箭头的线段，箭头和虚实写在一起，换虚实会丢掉箭头
    lines: change('lines', (o, v) => ({ ...o, color: tint(o.color, v.color), width: v.width ?? o.width, style: /arrow/.test(o.style) ? o.style : v.dash ?? o.style })),
    bands: change('bands', (o, v) => ({ ...o, color: tint(o.color, v.color) })),
    boxes: change('boxes', (o, v) => ({ ...o, ...line(v), ...words(o, v), border: tint(o.border, v.color), fill: tint(o.fill, v.color) })),
    labels: change('labels', (o, v) => ({ ...o, ...words(o, v), color: tint(o.color, v.color) })),
    polys: change('polys', (o, v) => ({ ...o, ...line(v), line: tint(o.line, v.color), fill: tint(o.fill, v.color) })),
    tables: change('tables', (o, v) => ({ ...o, fill: v.color ?? o.fill, rows: o.rows.map(r => r.map(c => c && { ...c, ...words(c, v), fill: tint(c.fill, v.color) })) })),
  };
}
/** 画了哪些种类的图形，各有几个，现在是什么颜色。text 是里面有文字 */
export interface ArtPart { art: Art; name: string; count: number; color: string | null; text: boolean; ink: string | null; line: Pick<Plot, 'width' | 'dash' | 'style'> | null }
export function artsOf(r: Result): ArtPart[] {
  const all = [r.drawings.main, r.drawings.sub], take = <K extends Art>(k: K) => all.flatMap(d => d[k] as Drawings[K][number][]), hex = (cs: Color[]) => { const c = cs.find(x => x) ?? (cs.includes('') ? '' : null); return c === '' ? '--accent' : c?.slice(0, 7) ?? null; };
  const part = (art: Art, colors: Color[], line: [number, string] | null, words: { text: string; ink: Color }[] = []): ArtPart => { const said = words.filter(w => w.text && w.ink !== null); return { art, name: ARTS[art], count: take(art).length, color: hex(colors), line: line && { width: line[0], dash: line[1], style: 'line' }, text: said.length > 0, ink: said.length ? said.find(w => w.ink)?.ink?.slice(0, 7) ?? '--ink' : null }; };
  const lines = take('lines'), boxes = take('boxes'), labels = take('labels'), polys = take('polys'), tables = take('tables'), cells = tables.flatMap(t => t.rows.flat()).filter(c => c !== null), edged = boxes.find(b => b.border !== null && b.width), traced = polys.find(p => p.line !== null);
  return [part('boxes', boxes.flatMap(b => [b.border, b.fill]), edged ? [edged.width, edged.dash] : null, boxes), part('labels', labels.filter(l => !/^(none|text_outline)$/.test(l.style)).map(l => l.color), null, labels), part('lines', lines.map(l => l.color), lines[0] ? [lines[0].width, lines[0].style] : null), part('bands', take('bands').map(b => b.color), null), part('polys', polys.flatMap(p => [p.line, p.fill]), traced ? [traced.width, traced.dash] : null), { ...part('tables', [...cells.map(c => c.fill), ...tables.map(t => t.fill)], null, cells), ...(tables.length && !cells.some(c => c.fill) && !tables.some(t => t.fill) && { color: '--raise' }) }].filter(p => p.count > 0);
}
/** 某一个图形现在的样子。不在图上时没有 */
export function partOfOne(r: Result, mark: string): ArtPart | undefined {
  const none = (): Drawings => ({ lines: [], bands: [], boxes: [], labels: [], polys: [], tables: [] });
  for (const d of [r.drawings.main, r.drawings.sub]) for (const art of Object.keys(ARTS) as Art[]) { const o = (d[art] as { mark?: string }[]).find(x => x.mark === mark); if (o) return artsOf({ ...r, drawings: { main: { ...none(), [art]: [o] }, sub: none() } })[0]; }
  return undefined;
}

/** 脚本的第几根对应什么时间。place 是品种和周期，last 是脚本的最后一根 */
export interface Where { place: string; last: number; time: (i: number) => number | undefined; index: (time: number) => number }
/** 单独改过的最多记多少个 */
export const MAX_ONES = 100;
const ONE = /^~(\w+)@(?:(.+) )?([ms]):([^#]+)#(\d+)(?:<(-?\d+))?$/, END = 'end';
/** 键里写的是哪一个。start 是开始的时间，表格是放在哪个角 */
export interface One { key: string; art: Art; place: string | undefined; start: string; back: number | undefined }
export const onesOf = (looks: Looks | undefined): One[] => Object.keys(looks ?? {}).flatMap(key => { const m = ONE.exec(key); return m && Object.hasOwn(ARTS, m[1]!) ? [{ key, art: m[1] as Art, place: m[2], start: m[4]!, back: m[6] === undefined ? undefined : +m[6] }] : []; });
export const dropLook = (looks: Looks | undefined, key: string): Looks | undefined => { const { [key]: _, ...rest } = looks ?? {}; return Object.keys(rest).length ? rest : undefined; };
/** 从哪根到哪根 */
const reach = (k: Art, o: unknown): { time: boolean; xs: number[] } => {
  if (k === 'boxes') { const b = o as Drawings['boxes'][number]; return { time: b.time, xs: [b.left, b.right] }; } if (k === 'labels') { const l = o as Drawings['labels'][number]; return { time: l.time, xs: [l.x] }; }
  if (k === 'polys') { const p = o as Drawings['polys'][number]; return { time: p.time, xs: p.points.map(q => q[0]) }; } const l = k === 'bands' ? (o as Drawings['bands'][number]).a : o as Drawings['lines'][number]; return { time: l.time, xs: [l.x1, l.x2] };
};
/**
 * 给每个图形写上记号。每次重算图形都换一批，所以按种类、开始的时间和同一时间的第几个来认。
 * 一直画到最新一根的，另外记下起点离最新一根多远：有新的 K 线后按时间找不到了，说明它是跟着走的，就按这个距离找。keys 是已经记下的
 */
export function marked(r: Result, w: Where, keys: readonly string[]): Result {
  if (![r.drawings.main, r.drawings.sub].some(d => Object.values(d).some(l => l.length))) return r;
  const known = new Map(keys.flatMap(key => { const m = ONE.exec(key); return m && (m[2] === undefined || m[2] === w.place) ? [[key.replace(/<-?\d+$/, ''), { key, back: m[6] === undefined ? undefined : +m[6], own: `~${m[1]}@${m[3]}#${m[5]}` }] as const] : []; }));
  const side = (d: Drawings, at: 'm' | 's'): Drawings => Object.fromEntries((Object.keys(ARTS) as Art[]).map(art => {
    const seen = new Map<string, number>(), found = new Set<string>(), list = (d[art] as Drawings[Art][number][]).map(o => {
      let start: string, back: number | undefined;
      if (art === 'tables') start = (o as Drawings['tables'][number]).place;
      else {
        const { time, xs } = reach(art, o), is = xs.map(x => Math.round(time ? w.index(x) : x)), from = Math.min(...is), t = time ? Math.min(...xs) : w.time(from); if (!Number.isFinite(from)) return { o };
        back = Math.max(...is) >= w.last ? w.last - from : undefined; if (t === undefined && back === undefined) return { o }; start = t === undefined || from > w.last ? END : String(Math.round(t));
      }
      const same = start === END ? `${END}${back}` : start, n = seen.get(same) ?? 0; seen.set(same, n + 1); const base = `~${art}@${art === 'tables' ? '' : `${w.place} `}${at}:${start}#${n}`, hit = start === END ? undefined : known.get(base); if (hit) found.add(hit.key);
      return { o, back, own: `~${art}@${at}#${n}`, key: hit?.key ?? (back === undefined ? base : `${base}<${back}`), hit: !!hit };
    });
    for (const k of known.values()) if (k.back !== undefined && !found.has(k.key)) { const x = list.find(x => !x.hit && x.back === k.back && x.own === k.own); if (x) { x.key = k.key; x.hit = true; } }
    return [art, list.map(x => x.key ? { ...x.o, mark: x.key } : x.o)];
  })) as unknown as Drawings;
  return { ...r, drawings: { main: side(r.drawings.main, 'm'), sub: side(r.drawings.sub, 's') } };
}
/** 改一条线。全都是默认时整个不存 */
export function withLook(looks: Looks | undefined, key: string, v: Partial<Record<keyof PlotLook, unknown>>): Looks | undefined {
  const { [key]: old, ...rest } = looks ?? {}, next = Object.fromEntries(Object.entries({ ...old, ...v }).filter(([, x]) => x !== undefined && x !== false && x !== null)) as PlotLook, all = Object.keys(next).length ? { ...rest, [key]: next } : rest;
  return Object.keys(all).length ? all : undefined;
}
const KINDS: Record<Layer['kind'], string> = { plot: '线', bars: 'K 线', fill: '填充', background: '背景色', candle: 'K 线颜色', marks: '标记' };
/** 脚本画了哪些东西，没起名的按种类编号。脚本自己藏起来的不列 */
export function partsOf(r: Result): { layer: Layer; name: string }[] {
  const seen = new Map<string, number>(), all = r.layers.filter(l => l.kind !== 'plot' || !l.hidden), many = new Map<string, number>(); for (const l of all) many.set(KINDS[l.kind], (many.get(KINDS[l.kind]) ?? 0) + 1);
  return all.map(layer => { const kind = KINDS[layer.kind], n = (seen.get(kind) ?? 0) + 1; seen.set(kind, n); return { layer, name: layer.title || (many.get(kind)! > 1 ? `${kind} ${n}` : kind) }; });
}
/** 线原来的颜色。一根一个颜色时用最后一根的，空的是默认颜色 */
export const inkOfPlot = (p: Plot) => p.colors.findLast(c => c !== null) || (p.style === 'hline' ? '--mute' : '--accent');

interface Run { raw?: Result | undefined }
export interface PineLines { id: string; name: string; lines: FromPine[] }
/** 图上的脚本有哪些线能当来源。水平线每根都一样，不能用 */
export function linesOf(scripts: readonly Script[], runs: Readonly<Record<string, Run>>): PineLines[] {
  return scripts.filter(s => s.on).flatMap(s => {
    const raw = runs[s.id]?.raw; if (!raw) return []; const name = raw.short || scriptName(s.source);
    const lines = partsOf(raw).flatMap(({ layer: l, name: line }): FromPine[] => l.kind === 'plot' && l.style !== 'hline' && l.values.some(Number.isFinite) ? [{ pine: s.id, line: l.key, main: raw.main || l.main, name: line === name ? name : `${name} ${line}` }] : []);
    return lines.length ? [{ id: s.id, name, lines }] : [];
  });
}
/** 脚本那条线，连同现在的代码和参数。脚本已经不在时没有 */
const drawnOf = (f: FromPine, scripts: readonly Script[]): Drawn | undefined => { const s = scripts.find(x => x.id === f.pine); return s && { source: s.source, inputs: s.inputs, plot: f.line, name: f.name, main: f.main }; };
/** 提醒里存的来源。套在脚本上的，脚本还在图上才行 */
export const alertFeed = (a: Added, { indicators, scripts }: { indicators: readonly Added[]; scripts: readonly Script[] }): Feed | undefined => feedOf(a, indicators, f => drawnOf(f, scripts)!);
/** 来源的脚本已经不在图上，不能给它建提醒 */
export const lostPine = (a: Added, items: readonly Added[], { scripts }: { scripts: readonly Script[] }) => { const f = pineOf(a, items); return !!f && !scripts.some(s => s.id === f.pine && s.on); };
/** 套在脚本上的指标现在为什么没有数值，有的话返回空 */
export function pineWait(f: FromPine, { scripts, runs, paused }: { scripts: readonly Script[]; runs: Readonly<Record<string, Run & { error?: unknown }>>; paused: boolean }): string | undefined {
  if (!scripts.some(s => s.id === f.pine && s.on)) return '来源的脚本不在图上'; if (paused) return '这种图形上不算'; const run = runs[f.pine];
  return run?.raw ? run.raw.layers.some(l => l.kind === 'plot' && l.key === f.line) ? undefined : '脚本里没有这条线了' : run?.error ? '来源的脚本出错了' : '等脚本算完';
}
