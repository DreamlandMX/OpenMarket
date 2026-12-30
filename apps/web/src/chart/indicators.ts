import { columnAt, columnFrom, ratioOf, zeroAt } from './columns.ts';
import { drawShade, easeOf, hueOf, shade, stepOf, weaker } from './shades.ts';
import { ownAxis } from './axis.ts';
import { moveOf, usesPrev } from './look.ts';
import { registerIndicator, type Chart, type IndicatorCreate, type IndicatorFigure } from 'klinecharts';
import { canFeed, compute, DATA_INDICATORS, feedLines, feedName, indicatorOf, INDICATORS, isInterval, isZeroLine, lineName, mainLine, MAX_CHAIN, paramOk, PRICES, type Feed, type IndicatorDef, type Interval, type Line, type PriceKey, type SymbolId } from '@om/shared';
import { compact, fixed, intervalLabel } from '../lib/labels.ts';
import { drawProfile, isProfile, type Tones } from './volumeProfile.ts';

/** 图上的一个指标。同一种可以加多个，各有各的参数 */
export interface Added { id: string; code: string; params: number[]; /** 每条线一个，null 是默认颜色 */ colors: (string | null)[]; width: number; /** 每条线单独的设置，没有就是默认 */ lines?: LineLook[]; hidden: boolean; /** 数值从哪来，没有就是收盘价 */ from?: From; /** 按这个周期算，没有就是图的周期。套在别的指标上的跟着来源走，看 everyOf */ every?: Interval; /** 和哪个品种比，相关性才有 */ with?: { id: SymbolId; code: string }; /** 算的是哪个对比品种。只在画图时带着，不存 */ of?: { id: string; code: string; digits: number } }
/** 一种价格，或者图上另一个指标的一条线 */
export type From = PriceKey | { id: string; line: string } | FromPine
/** 脚本画的一条线。main 是画在 K 线上，name 是当时的名称，脚本还没算完时也说得出来 */
export interface FromPine { pine: string; line: string; main: boolean; name: string }
export interface LineLook { off?: boolean; dash?: boolean; width?: number }
export interface IndicatorSettings { items: Added[]; /** 指标的代号；自带的脚本是 kit:编号，自己的脚本是 pine:编号 */ favorites: string[]; /** K 线上的指标名称是否收起 */ folded: boolean }

/** K 线那一格 */
export const MAIN = 'candle_pane';
export const MAX_ADDED = 20;
/** 下方的格子太多，K 线就没地方画了 */
export const MAX_PANES = 6;
const PREFIX = 'om_', KEY = 'om.indicators';
/** 各条线的默认颜色，-- 开头的随主题变化 */
export const PALETTE = ['--accent', '--line2', '--line3', '--line4', '--line5'];

/** 自己单独占一格。套在别的指标上的均线不占，看 paneOf */
export const isSub = (a: Added) => !indicatorOf(a.code)!.main;
export const defaults = (d: IndicatorDef) => ({ params: d.params.map(p => p.value), colors: d.lines.map(() => null), width: 1 });
export const isOff = (a: Added, i: number) => a.lines?.[i]?.off === true;
export const widthOf = (a: Added, i: number) => a.lines?.[i]?.width ?? a.width;
/** 改一条线。全都是默认时整个不存 */
export function withLine(a: Added, i: number, v: LineLook): Added {
  const { lines: _, ...rest } = a, lines = indicatorOf(a.code)!.lines.map((_, n) => lineLook(n === i ? { ...a.lines?.[n], ...v } : a.lines?.[n]));
  return lines.some(l => Object.keys(l).length) ? { ...rest, lines } : rest;
}
const lineLook = (v: LineLook | undefined): LineLook => ({ ...(v?.off === true && { off: true }), ...(v?.dash === true && { dash: true }), ...([1, 2, 3, 4].includes(v?.width as number) && { width: v!.width! }) });
export const canColor = (l: Line) => !l.tone;
/** 第几条能改颜色的线，决定默认颜色 */
export const colorOf = (d: IndicatorDef, a: Added, i: number) => {
  const l = d.lines[i]!;
  if (l.tone) return l.tone === 'down' ? '--down' : '--up';
  return a.colors[i] ?? hueOf(d.code, l.key) ?? PALETTE[d.lines.slice(0, i).filter(canColor).length % PALETTE.length]!;
};

/** 来源是图上哪个指标 */
export const parentOf = (a: Added, items: readonly Added[]) => { const f = a.from; return typeof f === 'object' && 'id' in f ? items.find(x => x.id === f.id) : undefined; };
/** 从自己往上，一直到最初的来源 */
export function chainOf(a: Added, items: readonly Added[]): Added[] { const out = [a]; for (let p = parentOf(a, items); p && !out.includes(p); p = parentOf(p, items)) out.push(p); return out; }
/** 套在它上面的，连同再上面的 */
export const familyOf = (id: string, items: readonly Added[]) => items.filter(x => x.id !== id && chainOf(x, items).some(p => p.id === id));
/** 最初的来源是脚本的哪条线 */
export const pineOf = (a: Added, items: readonly Added[]) => { const f = chainOf(a, items).at(-1)!.from; return typeof f === 'object' && 'pine' in f ? f : undefined; };
/** 脚本改了，线的名称和画在哪里可能也变了，按现在的来 */
export function followPine(items: Added[], lines: readonly FromPine[]): Added[] {
  let changed = false; const next = items.map(a => { const f = a.from; if (typeof f !== 'object' || !('pine' in f)) return a; const now = lines.find(l => l.pine === f.pine && l.line === f.line); if (!now || now.main === f.main && now.name === f.name) return a; changed = true; return { ...a, from: now }; });
  return changed ? next : items;
}
/** 画在谁的格子里。均线跟着来源走，RSI 这类总是自己一格 */
export const hostOf = (a: Added, items: readonly Added[]) => chainOf(a, items).find((x, i, all) => isSub(x) || i === all.length - 1)!;
export const paneOf = (a: Added, items: readonly Added[]) => { const h = hostOf(a, items); if (isSub(h)) return `ind_${h.id}`; const f = pineOf(h, items); return f && !f.main ? `pine_${f.pine}` : MAIN; };
/** 这个周期不显示的。格子的主人不显示时，画在里面的也一起 */
export const quietOf = (items: readonly Added[], off: (id: string) => boolean) => items.filter(a => { const h = hostOf(a, items), f = isSub(h) ? undefined : pineOf(h, items); return off(a.id) || off(h.id) || !!f && off(f.pine); }).map(a => a.id);
/** 全部能加的。后面几个的数值不是从 K 线算的 */
export const ALL = [...INDICATORS, ...DATA_INDICATORS];
/** 能不能换周期算。成交量分布看的是画面里的 K 线，另外取数的本来就没有周期 */
export const canEvery = (a: Added, items: readonly Added[]) => { const d = indicatorOf(a.code)!; return !d.needs && d.lines.length > 0 && !isProfile(d.code) && !parentOf(a, items) && !(typeof a.from === 'object' && 'pine' in a.from); };
/** 按哪个周期算。一层套一层的都跟着最初的来源，不然算在 15 分钟 RSI 上的日线均线说不清是什么 */
export const everyOf = (a: Added, items: readonly Added[]): Interval | undefined => { const root = chainOf(a, items).at(-1)!; return canEvery(root, items) ? root.every : undefined; };
/** 数值要到别处取，不能直接用图上的 K 线算 */
export const isOutside = (a: Added, items: readonly Added[], interval: Interval) => { if (a.of) return false; const e = everyOf(a, items); return !!indicatorOf(a.code)!.needs || e !== undefined && e !== interval; };
/** 能不能建提醒 */
export const canBell = (a: Added) => !indicatorOf(a.code)!.needs && indicatorOf(a.code)!.lines.length > 0;
/** 日线、周线、15 分 */
export const everyName = (i: Interval) => { const t = intervalLabel(i); return t.length === 1 ? `${t}线` : t; };
export const usesVolume = (a: Added, items: readonly Added[]) => chainOf(a, items).some(x => indicatorOf(x.code)!.group === '成交量');
/** outer 给出脚本那条线的数值从哪取 */
export function feedOf(a: Added, items: readonly Added[], outer: (f: FromPine) => Feed = f => ({ outer: f.pine, rev: 0 })): Feed | undefined {
  if (typeof a.from !== 'object') return a.from; if ('pine' in a.from) return outer(a.from); const p = parentOf(a, items); if (!p) return undefined; const feed = feedOf(p, items, outer);
  return { code: p.code, params: p.params, line: a.from.line, ...(feed && { feed }) };
}
/** 能选哪些指标当来源：不能绕回自己，也不能套得太深 */
export function sourcesFor(a: Added, items: readonly Added[]): Added[] {
  const family = familyOf(a.id, items), under = Math.max(1, ...family.map(x => chainOf(x, items).findIndex(p => p.id === a.id) + 1));
  return items.filter(x => x.id !== a.id && !family.includes(x) && feedLines(indicatorOf(x.code)!).length > 0 && chainOf(x, items).length + under <= MAX_CHAIN);
}
/** 能不能在它上面再加 */
export const canHost = (a: Added, items: readonly Added[]) => feedLines(indicatorOf(a.code)!).length > 0 && chainOf(a, items).length < MAX_CHAIN;
export const plainName = (a: Added, params = true) => [...a.of ? [a.of.code] : [], a.code, ...params ? a.params : []].join(' ');
/** 来源怎么叫：RSI 14、MACD DIF、最高价。没换过来源是空的 */
export function fromName(a: Added, items: readonly Added[]): string { if (typeof a.from === 'object' && 'pine' in a.from) return a.from.name; const f = feedOf(a, items); return f ? feedName(f) : ''; }
export const nameOf = (a: Added, items: readonly Added[], params = true) => { const from = fromName(a, items), every = everyOf(a, items); return plainName(a, params) + (a.with ? ` · ${a.with.code}` : '') + (from && ` · ${from}`) + (every ? ` · ${everyName(every)}` : ''); };
/** 用中文名写的全名 */
export const fullName = (a: Added, items: readonly Added[]) => { const { of, ...own } = a, name = nameOf(own, items).replace(a.code, indicatorOf(a.code)!.name); return of ? `${of.code} ${name}` : name; };
/** 对比品种上画在 K 线上的，由对比那边自己画，这里不管 */
export const isOverlay = (a: Added, items: readonly Added[]) => !!a.of && paneOf(a, items) === MAIN;
/** 撤销删除：放回原来的位置，后来加的和改过的不动 */
export function putBack<T extends { id: string }>(now: readonly T[], old: readonly T[], gone: ReadonlySet<string>): T[] {
  const out = [...now]; old.forEach((a, i) => { if (!gone.has(a.id) || out.some(x => x.id === a.id)) return; const before = old.slice(0, i).findLast(x => out.some(y => y.id === x.id)); out.splice(before ? out.findIndex(x => x.id === before.id) + 1 : 0, 0, a); }); return out;
}
/** 数值按什么显示。算在 RSI 上的均线要按 RSI 的来，不是按价格 */
export function unitOf(a: Added, items: readonly Added[]): IndicatorDef['unit'] { const d = indicatorOf(a.code)!, p = parentOf(a, items), f = a.from; if (d.unit === 'price' && typeof f === 'object' && 'pine' in f) return f.main ? 'price' : 'free'; return p && d.unit === 'price' ? unitOf(p, items) : d.unit; }

/** 没选过时和比特币比 */
export const VERSUS = { id: 'binance:BTCUSDT', code: 'BTC' };
/** 新加一个。同一格里的线条尽量不重色，免得分不清 */
export function create(code: string, items: Added[], on?: Added | FromPine): Added {
  const d = indicatorOf(code)!, base = defaults(d), a: Added = { id: crypto.randomUUID(), code, ...base, hidden: false, ...(d.needs === 'other' && { with: VERSUS }), ...(on && { from: 'pine' in on ? on : { id: on.id, line: mainLine(indicatorOf(on.code)!)!.key } }) };
  if (!d.main) return a;
  const pane = paneOf(a, items), used = items.filter(x => paneOf(x, items) === pane).flatMap(x => { const o = indicatorOf(x.code)!; return o.lines.map((_, i) => colorOf(o, x, i)); });
  const times = (c: string) => used.filter(x => x === c).length;
  a.colors = d.lines.map((l, i) => {
    if (!canColor(l)) return null;
    const own = colorOf(d, a, i), best = PALETTE.reduce((x, y) => times(y) < times(x) ? y : x, own);
    used.push(best);
    return best === own ? null : best;
  });
  return a;
}
/** 自己占一格的放不下了。others 是脚本和对比品种占用的格子数 */
export const crowded = (code: string, items: readonly Added[], others = 0) => !indicatorOf(code)!.main && items.filter(isSub).length + others >= MAX_PANES ? `自己占一格的指标最多放 ${MAX_PANES} 个，并进别处的、脚本的和对比品种的也算，请先删除一些` : '';
/** 为什么不能再加，能加时是空的 */
export const refuse = (code: string, items: readonly Added[], others = 0) => items.length >= MAX_ADDED ? `最多同时用 ${MAX_ADDED} 个指标，请先删除一些` : crowded(code, items, others);

export function parse(raw: string | null): IndicatorSettings {
  const first = { items: [create('VOL', [])], favorites: [], folded: false };
  try {
    const v = JSON.parse(raw ?? 'null');
    if (!Array.isArray(v?.items)) return first;
    const items: Added[] = [];
    for (const a of v.items) {
      const d = indicatorOf(a?.code);
      if (!d || typeof a.id !== 'string' || items.some(x => x.id === a.id) || refuse(d.code, items)) continue;
      const base = defaults(d), colors = d.lines.map((_, i) => /^#[0-9a-f]{6}$/i.test(a.colors?.[i]) || PALETTE.includes(a.colors?.[i]) ? a.colors[i] as string : null);
      const ok = Array.isArray(a.params) && a.params.length === d.params.length && d.params.every((p, i) => paramOk(p, a.params[i]));
      const lines = Array.isArray(a.lines) ? d.lines.map((_, i) => lineLook(a.lines[i])) : [];
      items.push({ id: a.id, code: d.code, params: ok ? a.params : base.params, colors, width: [1, 2, 3, 4].includes(a.width) ? a.width : 1, ...(lines.some(l => Object.keys(l).length) && { lines }), hidden: a.hidden === true, ...(canFeed(d.code) && isFrom(a.from) && { from: typeof a.from === 'string' ? a.from : 'pine' in a.from ? { pine: a.from.pine, line: a.from.line, main: a.from.main, name: a.from.name } : { id: a.from.id, line: a.from.line } }), ...(isInterval(a.every) && { every: a.every }), ...(d.needs === 'other' && { with: typeof a.with?.id === 'string' && typeof a.with.code === 'string' ? { id: a.with.id, code: a.with.code } : VERSUS }) });
    }
    // 来源不在了、绕回自己或者套得太深的去掉。去掉一个可能带走套在它上面的
    const sound = (x: Added) => { if (typeof x.from !== 'object' || 'pine' in x.from) return true; const p = parentOf(x, items), chain = chainOf(x, items), key = x.from.line; return !!p && feedLines(indicatorOf(p.code)!).some(l => l.key === key) && chain.length <= MAX_CHAIN && !parentOf(chain.at(-1)!, items); };
    for (let bad = items.findIndex(x => !sound(x)); bad >= 0; bad = items.findIndex(x => !sound(x))) items.splice(bad, 1);
    return { items, favorites: Array.isArray(v.favorites) ? [...ALL.map(d => d.code).filter(c => v.favorites.includes(c)), ...new Set<string>(v.favorites.filter((c: unknown) => typeof c === 'string' && /^(kit|pine):[\w-]{1,80}$/.test(c)))].slice(0, 1000) : [], folded: v.folded === true };
  } catch { return first; }
}
const isFrom = (v: unknown): v is From => {
  if (typeof v === 'string') return Object.hasOwn(PRICES, v); const f = v as Partial<Record<'id' | 'line' | 'pine' | 'main' | 'name', unknown>> | null; if (!f || typeof f !== 'object' || typeof f.line !== 'string') return false;
  return typeof f.pine === 'string' ? f.id === undefined && typeof f.main === 'boolean' && typeof f.name === 'string' : typeof f.id === 'string';
};
const kept = () => { try { return localStorage.getItem(HEIGHTS); } catch { return null; } };
export const loadIndicators = () => parse(localStorage.getItem(KEY));
export const saveIndicators = (s: IndicatorSettings) => localStorage.setItem(KEY, JSON.stringify(s));

/** 数字越小越靠前，-1 表示不匹配 */
export function score(d: IndicatorDef, q: string) {
  const text = q.trim().toLowerCase();
  if (!text) return 0;
  const code = d.code.toLowerCase(), words = `${d.name} ${d.alias ?? ''}`.toLowerCase();
  if (code === text || words.split(' ').includes(text)) return 0;
  // 名字开头就是的排前面，别的叫法里带着的在后面
  return code.startsWith(text) || d.name.toLowerCase().startsWith(text) ? 1 : words.includes(text) ? 2 : code.includes(text) ? 3 : d.about.toLowerCase().includes(text) ? 4 : -1;
}

type Row = Record<string, number>;
/** 对比品种上的指标不按主图的 K 线算，到这里取算好的 */
export const foreign = new Map<string, (bars: readonly { timestamp: number }[]) => Row[]>();
export interface Rows { key: string; /** 数据变一次就换一个 */ rev: number }
interface Extra { mute: string; /** 美股品种，VWAP 从开盘算 */ us?: boolean; /** 成交量分布要用的颜色 */ tones?: Tones; /** 图表库改设置时会跳过 undefined、把对象合在一起，所以没有时写 null，来源存成一串字，不然旧的会留下来 */ rows: Rows | null; feed: string; /** 不画的线 */ off: readonly string[]; /** 不分深浅 */ plain: boolean; /** 变弱时用的淡色 */ ease: string | null; /** 抛物线转向在价格下面和上面时的颜色 */ side: readonly [string, string] | null; /** 成交量柱单独选过的颜色 */ up?: string | null; down?: string | null }
const feedIn = (e: unknown): Feed | undefined => { const f = (e as Extra | undefined)?.feed; return f ? JSON.parse(f) as Feed : undefined; };
/** 一根大周期的 K 线占着图上好几根，和前一根比就总是没变，所以比前一根大还是小要事先算好 */
export const MOVE = '$move ';
/** candle 是柱子跟着 K 线涨跌上色时，那根 K 线算涨多少 */
const sign = (l: Line, prev: Row | null | undefined, now: Row | null | undefined, candle: () => number) =>
  now?.[MOVE + l.key] ?? (l.tone === 'candle' ? candle() : l.tone === 'move' ? (now?.[l.key] ?? 0) - (prev?.[l.key] ?? 0) : now?.[l.key] ?? 0);

/** 柱子要知道这根 K 线是阴是阳，算完后附在结果里，键名不会和线重名 */
export const OPEN = '$open', CLOSE = '$close';
const barOf = (r: Row) => ({ open: r[OPEN] ?? 0, close: r[CLOSE] ?? 0 });
/** 正在画的画布的比例。每个指标都先走 draw 再画柱子，在那里更新 */
let ratio = 1;
const figure = (code: string) => (l: Line): IndicatorFigure<Row> => ({
  key: l.key, type: l.type === 'bar' ? 'bar' : l.type === 'dot' ? 'circle' : 'line',
  ...(l.type === 'bar' && { baseValue: 0, attrs: ({ coordinate: { prev, current, next }, yAxis }) => ({ ...columnAt(prev.x, current.x, next.x, ratio), ...columnFrom(yAxis.convertToPixel(0), current[l.key]!, ratio) }), styles: ({ data: { prev, current }, defaultStyles, indicator }) => {
    const v = sign(l, prev, current, () => current ? moveOf(barOf(current), prev && barOf(prev), (defaultStyles!.ohlc as { compareRule?: string }).compareRule === 'previous_close') : 0), b = defaultStyles!.bars[0]!;
    const own = indicator.extendData as Extra | undefined, base = v > 0 ? own?.up ?? b.upColor : v < 0 ? own?.down ?? b.downColor : b.noChangeColor;
    // 成交量和 K 线叠在一起，要半透明；单独一格的用实色才干净
    const color = l.tone === 'candle' ? base : shade(base, false);
    return { color: !l.fade || !v || own?.plain ? color : shade(color, weaker(v, stepOf(l.key, prev, current))) };
  } }),
  ...(easeOf(code) === l.key && { styles: ({ data: { prev, current }, indicator }) => { const ease = (indicator.extendData as Extra | undefined)?.ease; return ease && stepOf(l.key, prev, current) < 0 ? { color: ease } : {}; } }),
  ...(code === 'SAR' && { styles: ({ data: { current }, indicator }) => { const side = (indicator.extendData as Extra | undefined)?.side, at = current?.[CLOSE]; return side && at !== undefined ? { color: side[at >= (current?.[l.key] ?? 0) ? 0 : 1] } : {}; } }),
  ...(l.type === 'dot' && { attrs: ({ coordinate, barSpace }) => ({ x: coordinate.current.x, y: coordinate.current[l.key]!, r: Math.min(2.5, Math.max(1, barSpace.halfGapBar / 2)) }) }),
});
for (const d of ALL) registerIndicator<Row, number, Extra>({
  name: PREFIX + d.code, shortName: d.code, figures: d.lines.map(figure(d.code)), shouldFormatBigNumber: d.unit === 'volume', ...(d.code === 'VOL' && { minValue: 0 }),
  shouldUpdate: (a, b) => { const x = a.extendData as Extra | undefined, y = b.extendData as Extra, calc = String(a.calcParams) !== String(b.calcParams) || String(x?.off) !== String(y.off) || JSON.stringify([x?.feed, x?.rows, x?.us ?? false]) !== JSON.stringify([y.feed, y.rows, y.us ?? false]); return { calc, draw: calc || JSON.stringify([x, a.precision, a.visible, a.zLevel, a.styles]) !== JSON.stringify([y, b.precision, b.visible, b.zLevel, b.styles]) }; },
  calc: (bars, { calcParams, extendData }) => {
    const other = (extendData as Extra | undefined)?.rows, rows: Row[] = other ? foreign.get(other.key)?.(bars) ?? bars.map(() => ({})) : compute(d, bars as Parameters<IndicatorDef['calc']>[0], calcParams, feedIn(extendData), (extendData as Extra | undefined)?.us);
    if (!other && (d.code === 'SAR' || d.lines.some(l => l.tone === 'candle'))) rows.forEach((r, i) => { r[OPEN] = bars[i]!.open; r[CLOSE] = bars[i]!.close; });
    // 不画的线连数值也去掉，免得占着纵轴的地方
    const off = (extendData as Extra | undefined)?.off ?? []; if (off.length) return rows.map(r => { const v = { ...r }; for (const key of off) delete v[key]; return v; });
    return rows;
  },
  draw: ({ ctx, chart, indicator, bounding, xAxis, yAxis }) => {
    ratio = ratioOf(ctx);
    if (isProfile(d.code) && indicator.extendData.tones) drawProfile(d.code, ctx, chart, indicator.calcParams, bounding, indicator.extendData.tones, indicator.precision);
    if (!indicator.extendData.plain) { const b = chart.getStyles().indicator.bars[0]!; drawShade(d.code, { ctx, chart, rows: indicator.result, width: bounding.width, height: bounding.height, x: i => xAxis.convertToPixel(i), y: v => yAxis.convertToPixel(v), up: b.upColor, down: b.downColor }); }
    if (!d.levels) return false;
    ctx.strokeStyle = indicator.extendData.mute; ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
    for (const v of d.levels) {
      // 上下分界的零线画清楚。%B 的 0 是下轨，和别的参考线一样淡
      ctx.globalAlpha = isZeroLine(d.levels, v) ? 0.95 : 0.5;
      const at = zeroAt(yAxis.convertToPixel(v), ratio), y = at.top + at.size / 2; ctx.lineWidth = at.size;
      if (y > 0 && y < bounding.height) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(bounding.width, y); ctx.stroke(); }
    }
    return false;
  },
});

const digits = (unit: IndicatorDef['unit'], price: number) => unit === 'price' ? price : unit === 'percent' ? 2 : unit === 'volume' ? 0 : Math.min(price + 2, 8);

/** 图表库里的指标现在画在谁的格子里。并进别处的，用自己的刻度，名字就是原来那一格 */
const slotNow = (i: { paneId: string; yAxisId?: string }) => /^(ind|pine)_/.test(i.yAxisId ?? '') ? i.yAxisId! : i.paneId;
/** 这一格的东西该画在哪里。homes 是并进了别处的。low 是成交量，只占下面一小截 */
export function settle(k: Chart, id: string, slot: string, homes: ReadonlyMap<string, string>, low = false) {
  const to = homes.get(slot), pane = to && (to === MAIN || k.getSize(to)) ? to : slot, joined = pane !== slot, had = k.getIndicators({ id })[0], moved = !!had && (had.paneId !== pane || slotNow(had) !== slot);
  // 图表库不会自己换格子和刻度，删掉重加
  if (moved) k.removeIndicator({ id }); if (joined) ownAxis(k, slot, low, pane);
  return { fresh: !had || moved, moved, at: { paneId: pane, ...(joined && { yAxisId: slot }) } };
}
/** 那条线自己的颜色，淡一半多 */
const faint = (d: IndicatorDef, a: Added, colors: readonly string[]) => { const n = d.lines.findIndex(l => l.key === easeOf(a.code)), c = n < 0 ? undefined : /^#[\da-f]{6}/i.exec(colors[n]!)?.[0]; return c ? `${c}66` : null; };
/** 让图上的指标和列表一致 */
export function syncIndicators(k: Chart, items: Added[], price: number, css: (name: string) => string, volume: { up?: string | undefined; down?: string | undefined; /** 不分深浅 */ plain?: boolean } = {}, homes: ReadonlyMap<string, string> = new Map(), /** 脚本那条线从哪取，还没算出来时没有 */ outer: (f: FromPine) => Feed | undefined = () => undefined, /** 对比品种的数值从哪取 */ rowsOf: (a: Added) => Rows | undefined = () => undefined, us = false) {
  // 脚本还没算出来时，套在它上面的先不放
  const shown = items.filter(a => { if (isOverlay(a, items)) return false; const f = pineOf(a, items); return !f || !!outer(f); }), ids = new Set(shown.map(a => a.id)), old = k.getIndicators().filter(i => i.name.startsWith(PREFIX)), paint = (c: string) => c.startsWith('--') ? css(c) : c;
  let panes = false;
  for (const i of old) if (!ids.has(i.id)) { k.removeIndicator({ id: i.id }); panes ||= i.paneId !== MAIN; }
  // 并进别人格子的后放，那一格要先在
  const guest = (a: Added) => +homes.has(paneOf(a, items));
  for (const a of shown.toSorted((x, y) => guest(x) - guest(y))) {
    // 换了来源可能要换一格
    const { fresh, moved, at } = settle(k, a.id, paneOf(a, items), homes, hostOf(a, items).code === 'VOL'); panes ||= moved;
    const d = indicatorOf(a.code)!, colors = d.lines.map((_, i) => paint(colorOf(d, a, i)));
    const of = (type: Line['type']) => d.lines.flatMap((l, i) => l.type === type ? [i] : []);
    const lines = of(undefined), dots = of('dot').map(i => colors[i]!);
    const next: IndicatorCreate<Row, number, Extra> = {
      id: a.id, name: PREFIX + a.code, ...at, calcParams: a.params, visible: !a.hidden, precision: digits(unitOf(a, items), a.of?.digits ?? price), extendData: { mute: css('--mute'), us, ...(isProfile(a.code) && { tones: { up: volume.up ?? css('--up'), down: volume.down ?? css('--down'), ink: css('--ink'), panel: css('--panel') } }), rows: rowsOf(a) ?? null, feed: JSON.stringify(feedOf(a, items, f => outer(f)!)) ?? '', off: d.lines.filter((_, i) => isOff(a, i)).map(l => l.key), plain: volume.plain === true, ease: volume.plain ? null : faint(d, a, colors), side: a.code === 'SAR' && !a.colors[0] && !volume.plain ? [css('--up'), css('--down')] : null, ...(a.code === 'VOL' && { up: volume.up ? `${volume.up}80` : null, down: volume.down ? `${volume.down}80` : null }) },
      styles: {
        ...(lines.length && { lines: lines.map(i => ({ style: a.lines?.[i]?.dash ? 'dashed' as const : 'solid' as const, smooth: false, size: widthOf(a, i), color: colors[i]!, dashedValue: [5, 4] })) }),
        ...(dots.length && { circles: dots.map(color => ({ style: 'fill' as const, borderStyle: 'solid' as const, borderSize: 0, borderDashedValue: [2, 2], upColor: color, downColor: color, noChangeColor: color })) }),
      },
    };
    // 图表库的类型不带泛型，这里按同样的形状传进去
    if (!fresh) k.overrideIndicator(next as unknown as IndicatorCreate);
    else { k.createIndicator(next as unknown as IndicatorCreate, true); panes ||= at.paneId !== MAIN; }
  }
  if (panes) resizePanes(k);
}
/** 除了 K 线那一格还有哪些格子，内置指标和脚本都算 */
export const subPanes = (k: Chart) => [...new Set(k.getIndicators().map(i => i.paneId))].filter(id => id !== MAIN);
/** 有几个自己占一格的，并进别处的也算 */
export const slotCount = (k: Chart) => new Set(k.getIndicators().map(slotNow).filter(s => s !== MAIN)).size;
/** 手动拖过高度的格子，存的是占整张图几分之几。换品种、刷新、放大再还原都按它 */
const HEIGHTS = 'om.paneheights';
export const heightsIn = (text: string | null): Record<string, number> => { try { const v = JSON.parse(text ?? '{}') as unknown; return v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([, n]) => typeof n === 'number' && n > 0.02 && n < 0.95)) : {}; } catch { return {}; } };
/** 每格该多高。wish 是拖过的比例，没拖过的平分。K 线至少留 keep 那么高，放不下就一起变矮 */
export function shareOut(subs: readonly string[], wish: Readonly<Record<string, number>>, total: number, shut: number): Map<string, number> {
  const usual = Math.min(100, Math.max(40, (Math.min(total * 0.55, total - 196) - shut * 30) / subs.length)), want = subs.map(id => (wish[id] ? wish[id]! * total : usual));
  const room = total - 26 - shut * 30 - Math.min(170, total * (subs.some(id => wish[id]) ? 0.25 : 0.45)), sum = want.reduce((a, b) => a + b, 0), by = sum > room ? Math.max(0, room) / sum : 1;
  return new Map(subs.map((id, i) => [id, Math.max(26, Math.round(want[i]! * by))]));
}
/** 拖完分隔线，记下现在每格多高 */
export function keepHeights(k: Chart) {
  const total = k.getSize()?.height ?? 0, all = subPanes(k), stateOf = (id: string) => (k.getPaneOptions(id) as { state?: string } | null)?.state; if (!total || all.some(id => stateOf(id) === 'maximize')) return;
  const now = all.filter(id => stateOf(id) !== 'minimize').map(id => [id, +((k.getSize(id)?.height ?? 0) / total).toFixed(4)] as const).filter(([, h]) => h > 0), old = Object.entries(heightsIn(localStorage.getItem(HEIGHTS))).filter(([id]) => !now.some(([x]) => x === id));
  localStorage.setItem(HEIGHTS, JSON.stringify(Object.fromEntries([...old, ...now].slice(-60))));
}
/** 下方的格子最多占一半多一点的高度，格子多了就都变矮。图很矮时先保证 K 线 */
export function resizePanes(k: Chart) {
  // 收起来的只占一行，剩下的分。有一格占满整张图时先不分，还原时再分
  const all = subPanes(k), stateOf = (id: string) => (k.getPaneOptions(id) as { state?: string } | null)?.state; if (all.some(id => stateOf(id) === 'maximize')) return;
  const shut = all.filter(id => stateOf(id) === 'minimize'), subs = all.filter(id => !shut.includes(id)), total = k.getSize()?.height ?? 0;
  if (!subs.length || !total) return;
  for (const [id, height] of shareOut(subs, heightsIn(kept()), total, shut.length)) k.setPaneOptions({ id, height, minHeight: 26 });
}

export function format(d: Pick<IndicatorDef, 'unit'>, v: number | undefined, price: number) {
  if (v === undefined) return '无';
  if (d.unit === 'price') return fixed(v, price);
  if (d.unit === 'percent') return fixed(v, 2);
  const big = Math.abs(v);
  if (d.unit === 'volume' || big >= 1e5) return compact(v);
  // 很小的数保留 4 位有效数字
  return fixed(v, big >= 100 ? 2 : Math.min(10, Math.max(2, 3 - Math.floor(Math.log10(big || 1)))));
}
/** 名称旁边显示的数值 */
export function readings(k: Chart, a: Added, at: number, main: number, items: readonly Added[]) {
  const d = indicatorOf(a.code)!, unit = unitOf(a, items), rows = (k.getIndicators({ id: a.id })[0]?.result ?? []) as Row[], bars = k.getDataList(), price = a.of?.digits ?? main; let i = bars[at] ? at : bars.length - 1;
  // 对比品种这一根可能还没有成交，没指着哪一根时用它最近的
  if (a.of && !bars[at]) for (let n = i; n >= 0 && n > i - 500; n--) if (rows[n] && Object.keys(rows[n]!).length) { i = n; break; }
  return d.lines.flatMap((l, n) => {
    if (isOff(a, n)) return [];
    const v = rows[i]?.[l.key], color = colorOf(d, a, n);
    // 超级趋势每次只有一边有值
    if (v === undefined && l.tone) return [];
    const s = l.type === 'bar' && l.tone ? sign(l, rows[i - 1], rows[i], () => rows[i]?.[OPEN] !== undefined ? moveOf(barOf(rows[i] ?? {}), rows[i - 1] && barOf(rows[i - 1]!), usesPrev(k)) : bars[i] ? moveOf(bars[i]!, bars[i - 1], usesPrev(k)) : 0) : 0;
    return [{ key: l.key, value: v, label: d.lines.length > 1 ? lineName(l, a.params) : '', text: format({ unit }, v, price), color: s < 0 ? 'var(--down)' : color.startsWith('--') ? `var(${color})` : color }];
  });
}
