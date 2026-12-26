import { indicatorOf, isPair, isSpread, type SymbolId } from '@om/shared';
import { canColor, create, defaults, isSub, MAIN, PALETTE, paneOf, parentOf, parse, type Added } from '../chart/indicators.ts';

/** 图上的一个对比品种。color 是第几种颜色，删掉别的品种时它不变 */
export interface Compared { id: SymbolId; hidden: boolean; color: number; /** 自己选的颜色，没选过时用第几种颜色 */ paint?: string; /** 画成 K 线，不写就是线 */ candle?: true; /** 按它自己的价格算的指标 */ lines?: Added[] }
export const MAX_COMPARED = 5, MAX_LINES = 5;
/** 网页里用的颜色 */
export const inkOf = (c: Pick<Compared, 'color' | 'paint'>) => c.paint ?? `var(--cmp${c.color + 1})`;
/** 比值没有成交量，要用成交量算的不能加 */
export const lineFits = (code: string, pair: boolean) => { const d = indicatorOf(code); return !!d && !d.needs && d.lines.length > 0 && !(pair && (d.volume || d.group === '成交量')); };
export const addLine = (c: Compared, code: string): Compared => (c.lines?.length ?? 0) >= MAX_LINES ? c : { ...c, lines: [...c.lines ?? [], { ...create(code, []), ...defaults(indicatorOf(code)!) }] };
/** 来源的指标删掉了，套在它上面的也去掉 */
const rooted = (lines: Added[]): Added[] => { const left = lines.filter(a => typeof a.from !== 'object' || !!parentOf(a, lines)); return left.length === lines.length ? lines : rooted(left); };
export const setLines = ({ lines: _, ...c }: Compared, all: Added[]): Compared => { const lines = rooted(all); return lines.length ? { ...c, lines } : c; };

/** 要占几个格子。MACD 这类自己占一格的才算 */
export const roomOf = (list: readonly Compared[]) => list.reduce((n, c) => n + (c.lines ?? []).filter(isSub).length, 0);
/** 单独一格的指标没选过颜色时用什么。只有一条线的跟着品种的颜色，套在上面的均线换着用，免得分不清。空的是按指标自己的 */
export function tintOf(c: Compared, a: Added): string | null {
  const lines = c.lines ?? [], pane = paneOf(a, lines); if (indicatorOf(a.code)!.lines.filter(canColor).length !== 1) return null; if (isSub(a)) return c.paint ?? `--cmp${c.color + 1}`;
  return PALETTE[lines.filter(x => !isSub(x) && paneOf(x, lines) === pane).findIndex(x => x.id === a.id) % PALETTE.length]!;
}
/** 设置窗口里“默认颜色”是哪个。画在 K 线上的都用品种的颜色 */
export const lineInk = (c: Compared, a: Added): string | undefined => { if (paneOf(a, c.lines ?? []) === MAIN) return inkOf(c); const t = tintOf(c, a); return t ? t.startsWith('--') ? `var(${t})` : t : undefined; };
/** 对比品种上的指标，和主图的放在一起排格子。画在 K 线上的也在里面，只用来找来源，看 isOverlay */
export const guestsOf = (list: readonly Compared[], about: (id: SymbolId) => { code: string; digits: number }): Added[] => list.flatMap(c => (c.lines ?? []).map(a => { const below = paneOf(a, c.lines!) !== MAIN, tint = below ? tintOf(c, a) : null, d = indicatorOf(a.code)!; return { ...a, hidden: a.hidden || c.hidden, ...(tint && { colors: d.lines.map((l, i) => a.colors[i] ?? (canColor(l) ? tint : null)) }), of: { id: c.id, ...about(c.id) } }; }));
/** 这个指标是哪个对比品种的 */
export const ownerOf = (list: readonly Compared[], line: string) => list.find(c => c.lines?.some(a => a.id === line));
/** 撤销删掉一个对比品种。颜色被别人用了就换一种，主图换成它了或者放不下就算了 */
export function returnCompared(list: Compared[], c: Compared, at: number, main: SymbolId): Compared[] {
  if (isSpread(main) || c.id === main || list.length >= MAX_COMPARED || list.some(x => x.id === c.id)) return list;
  return list.toSpliced(at, 0, list.some(x => x.color === c.color) ? { ...c, color: free(list) } : c);
}

const free = (list: readonly Compared[]) => { for (let i = 0; ; i++) if (!list.some(c => c.color === i)) return i; };
/** 加上或者去掉。主图的品种和第 6 个加不进去 */
export function toggleCompared(list: Compared[], id: SymbolId, main: SymbolId): Compared[] {
  if (list.some(c => c.id === id)) return list.filter(c => c.id !== id);
  return isSpread(main) || id === main || list.length >= MAX_COMPARED ? list : [...list, { id, hidden: false, color: free(list) }];
}
/** 换成的主品种正好在对比里时，去掉那一条。价差不能算百分比，全部去掉 */
export const without = (list: Compared[], main: SymbolId) => isSpread(main) ? list.length ? [] : list : list.some(c => c.id === main) ? list.filter(c => c.id !== main) : list;

/** 几家都有同一个代码时，后面写上是哪一家 */
export const nameOf = (id: SymbolId, all: readonly SymbolId[], code: (id: SymbolId) => string, source: (id: SymbolId) => string) => all.some(x => x !== id && code(x) === code(id)) ? `${code(id)} ${source(id)}` : code(id);

export function parseCompared(raw: unknown, main: SymbolId): Compared[] {
  const out: Compared[] = []; if (!Array.isArray(raw)) return out;
  for (const c of raw) {
    if (typeof c?.id !== 'string' || c.id === main || out.length >= MAX_COMPARED || out.some(o => o.id === c.id)) continue;
    const ok = Number.isInteger(c.color) && c.color >= 0 && c.color < MAX_COMPARED && !out.some(o => o.color === c.color); out.push({ id: c.id, hidden: c.hidden === true, color: ok ? c.color : free(out), ...(/^#[0-9a-f]{6}$/i.test(c.paint) && { paint: c.paint }), ...(c.candle === true && { candle: true as const }) });
    const lines = Array.isArray(c.lines) ? rooted(parse(JSON.stringify({ items: c.lines })).items.filter(a => lineFits(a.code, isPair(c.id))).slice(0, MAX_LINES)) : []; if (lines.length) out.at(-1)!.lines = lines;
  }
  return out;
}
