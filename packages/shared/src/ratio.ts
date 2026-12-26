import { floorTime, intervalMs, INTERVALS, type Interval } from './time.ts';
import { flipped, formulaOf, MAX_PARTS, spell } from './formula.ts';
import { capInstrument, capPair, isCap } from './caps.ts';
import { providerOf, type Candle, type Instrument, type SymbolId } from './types.ts';

/** 几个品种合成一张图：比值是相除，价差是相减。编号例："ratio:bitget:NVDAUSDT|hl:BTC" 是前面的除以后面的。三个以上时从左往右依次算，A|B|C 是 A÷B÷C。
 * 别的算法写成算式："calc:A/(A+B)*100|hl:BTC|hl:ETH"，A 是第一个品种 */
const HEADS = { ratio: 'ratio:', spread: 'spread:' } as const, CALC = 'calc:';
/** 等号开头的是算式 */
export type Op = keyof typeof HEADS | `=${string}`;
/** 比值和价差至少两个，算式可以只有一个 */
export type Legs<T> = [T, ...T[]];
export interface Pair { op: Op; legs: Legs<SymbolId> }
export const MAX_LEGS = 4;
const isCalc = (op: Op): op is `=${string}` => op.startsWith('=');
/** 按算法把几个代码写在一起 */
export const written = (op: Op, codes: readonly string[], pretty = false): string => isCalc(op) ? spell(op.slice(1), codes, pretty) : codes.join(pretty ? op === 'spread' ? ' − ' : ' ÷ ' : op === 'spread' ? '-' : '/');
/** 结果可能是零和负数 */
export const isSigned = (op: Op) => isCalc(op) ? op.includes('-') : op === 'spread';
const isMade = (id: SymbolId) => isCap(id) || id.startsWith(CALC) || id.startsWith(HEADS.ratio) || id.startsWith(HEADS.spread);
export const pairId = (op: Op, ...legs: SymbolId[]): SymbolId => isCalc(op) ? [CALC + op.slice(1), ...legs].join('|') : `${HEADS[op]}${legs.join('|')}`;
/** 不是合成的、不完整、有重复的、太多、里面又套了一层，都是 undefined */
export function pairOf(id: SymbolId): Pair | undefined {
  if (isCap(id)) return capPair(id);
  if (!isMade(id)) return; const plain = (legs: string[]): legs is Legs<SymbolId> => new Set(legs).size === legs.length && legs.every(x => x && !isMade(x));
  if (id.startsWith(CALC)) { const [text = '', ...legs] = id.slice(CALC.length).split('|'), f = formulaOf(text); return f && f.used === legs.length && legs.length <= MAX_PARTS && plain(legs) ? { op: `=${text}`, legs } : undefined; }
  const op = id.startsWith(HEADS.ratio) ? 'ratio' as const : 'spread' as const, legs = id.slice(HEADS[op].length).split('|');
  return legs.length > 1 && legs.length <= MAX_LEGS && plain(legs) ? { op, legs } : undefined;
}
export const legsOf = (id: SymbolId): Legs<SymbolId> | undefined => pairOf(id)?.legs;
/** 比值、价差和算式 */
export const isPair = isMade;
/** 价差和带减法的算式可以是零和负数，所以不能用对数和百分比，涨跌也不算百分比 */
export const isSpread = (id: SymbolId) => id.startsWith(HEADS.spread) || id.startsWith(CALC) && id.split('|', 1)[0]!.includes('-');
/** 行情来自哪几家。普通品种只有一家 */
export const providersOf = (id: SymbolId): string[] => [...new Set((legsOf(id) ?? [id]).map(providerOf))];
/** 两边对调，三个以上时整个倒过来。算式变成 1 除以它，带减法的变成相反数 */
export const swapped = (id: SymbolId): SymbolId => { const p = pairOf(id); return !p || isCap(id) ? id : isCalc(p.op) ? pairId(`=${flipped(p.op.slice(1))}`, ...p.legs) : pairId(p.op, ...p.legs.toReversed()); };

/** 至少 5 位有效数字 */
export const ratioDigits = (value: number) => value > 0 && Number.isFinite(value) ? Math.min(16, Math.max(2, 4 - Math.floor(Math.log10(value)))) : 5;
const short = (i: Instrument) => i.code.replace(/\/(USDT|USDC|USD)$/, '');
/** 由几个品种合成的这个编号，对应的品种 */
export const madeInstrument = (id: SymbolId, op: Op, legs: Legs<Instrument>) => isCap(id) ? capInstrument(id, legs) : joinInstruments(op, legs);
/** value 是现在的比值，用来定小数位。价差不需要，用几个里最细的那个 */
export const pairInstrument = (op: Op, a: Instrument, b: Instrument, value = NaN) => joinInstruments(op, [a, b], value);
export function joinInstruments(op: Op, legs: Legs<Instrument>, value = NaN): Instrument {
  const own = Math.max(...legs.map(i => i.pricePrecision)), digits = !isSigned(op) ? ratioDigits(value) : op.includes('/') ? Math.min(8, ratioDigits(Math.abs(value))) : own, code = written(op, legs.map(short));
  return { id: pairId(op, ...legs.map(i => i.id)), code, name: written(op, legs.map(i => i.name), true), kind: isCalc(op) ? 'calc' : op, underlying: code, priceTick: +`1e-${digits}`, pricePrecision: digits, volumePrecision: 0, session: '24x7', legs };
}

/** 算出来的一个价。相减会多出一长串小数，去掉 */
export const combine = (op: Op, ...v: number[]): number => isCalc(op) ? (x => isSigned(op) ? +x.toFixed(10) : x)(formulaOf(op.slice(1))?.run(v) ?? NaN) : op === 'spread' ? +v.reduce((a, b) => a - b).toFixed(10) : v.reduce((a, b) => a / b);
/** 同一时刻的几根合成一根，对不上的不要。最高和最低不一定在同一刻，直接算只是近似，所以修到包住开盘和收盘 */
export function merge(op: Op, ...lists: (readonly Candle[])[]): Candle[] {
  const [first = [], ...more] = lists, others = more.map(l => new Map(l.map(c => [c.time, c]))), out: Candle[] = [];
  for (const x of first) {
    const rest = others.map(o => o.get(x.time)); if (!rest.every(y => y !== undefined)) continue;
    const at = (k: 'open' | 'high' | 'low' | 'close') => combine(op, x[k], ...rest.map(y => y[k])), open = at('open'), close = at('close'), all = [open, close, at('high'), at('low')]; if (!all.every(v => Number.isFinite(v) && (isSigned(op) || v > 0))) continue;
    out.push({ time: x.time, open, high: Math.max(...all), low: Math.min(...all), close, volume: 0 });
  }
  return out;
}

/** 用多小的周期来找最高和最低。1 分钟没有更小的 */
export function finerOf(i: Interval): Interval | undefined {
  const ms = intervalMs(i); if (/[wM]$/.test(i)) return '1d'; if (i.endsWith('d')) return parseInt(i) < 4 ? '1h' : '1d';
  return INTERVALS.findLast(x => /[mh]$/.test(x) && intervalMs(x) * 4 <= ms && ms % intervalMs(x) === 0) ?? (i === '1m' ? undefined : '1m');
}
/** 开盘和收盘用 whole，最高和最低换成 parts 里的。小周期缺了一半以上的那根不换 */
export function refine(whole: Candle[], parts: readonly Candle[], interval: Interval, finer: Interval, now: number): Candle[] {
  const found = new Map<number, { high: number; low: number; n: number }>();
  for (const c of parts) { const t = floorTime(interval, c.time), f = found.get(t); if (f) { f.high = Math.max(f.high, c.high); f.low = Math.min(f.low, c.low); f.n++; } else found.set(t, { high: c.high, low: c.low, n: 1 }); }
  const step = intervalMs(finer);
  return whole.map((c, i) => {
    const f = found.get(c.time), end = Math.min(whole[i + 1]?.time ?? now, c.time + intervalMs(interval)); if (!f || f.n * 2 < Math.floor((end - c.time) / step)) return c;
    return { ...c, high: Math.max(c.open, c.close, f.high), low: Math.min(c.open, c.close, f.low) };
  });
}
