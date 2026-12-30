import { isExternalRow, externalCode, isUsStock } from '@om/shared';
import type { FeedStatus, Instrument, InstrumentKind, Interval, Quote, SymbolId } from '@om/shared';
import { EN } from './words.ts';
import { isCap, isSpread, nativeOf, pairOf, providersOf, written } from '@om/shared';

const UNIT_LABEL = { m: '分', h: '时', d: '日', w: '周', M: '个月' } as const;
export const intervalLabel = (i: Interval) => { if (EN) return /[mh]$/.test(i) ? i : i.toUpperCase(); const n = parseInt(i), u = i.at(-1) as keyof typeof UNIT_LABEL; return n > 1 || u === 'm' || u === 'h' ? `${n}${UNIT_LABEL[u]}` : u === 'M' ? '月' : UNIT_LABEL[u]; };
/** 顶栏用的短写 */
export const shortInterval = (i: Interval) => EN ? /[mh]$/.test(i) ? i : i.replace(/^1(?=\D)/, '').toUpperCase() : intervalLabel(i);
export const KIND_LABEL: Record<InstrumentKind, string> = { stock: '股票', index: '指数', 'stock-perp': '股票合约', 'crypto-spot': '加密现货', 'crypto-perp': '加密合约', 'commodity-perp': '商品合约', 'index-perp': '指数合约', 'fx-perp': '外汇合约', ratio: '比值', spread: '价差', calc: '组合', share: '市值占比' };
/** 市值占比是怎么算的 */
export const CAP_NOTE = '价格是实时的，流通数量来自 CoinGecko，每 6 小时更新。以前的按现在的数量估算，越往前越不准，2022 年以前不显示。';
/** 用标记价的品种 */
export const MARK_NOTE = '这个品种成交很少，成交价可能停在很久以前。图和现价用的是标记价，它跟着标的走，没有成交量。';
/** 指数本身 */
export const INDEX_NOTE = '芝加哥期权交易所每天收盘后公布的官方数据，从 1990 年开始。没有盘中的价格。';
export const PROVIDER_LABEL: Record<string, string> = { bitget: 'Bitget', hl: 'Hyperliquid', binance: 'Binance', binancef: 'Binance 合约', okx: 'OKX', coinbase: 'Coinbase', coinbasef: 'Coinbase 合约', bybit: 'Bybit', mexc: 'MEXC', gate: 'Gate', cboe: 'Cboe' };
export const STATUS_LABEL: Record<FeedStatus, string> = { live: '正常', stale: '数据过期', offline: '已断开，正在重连' };
/** 已经下架、只剩编号时显示的代码 */
export const codeOf = (id: SymbolId) => { if (isExternalRow(id)) return externalCode(id); if (isCap(id)) return nativeOf(id); const p = pairOf(id), codes = (p?.legs ?? [id]).map(x => nativeOf(x).split(':').at(-1)!); return p ? written(p.op, codes) : codes[0]!; };
/** 比值和价差的两边来自不同交易所时，两家都写 */
const ABROAD = '换算成美元的合约价，不是当地交易所的价格';
/** 价格是什么钱。算不准的、本来没有单位的（指数、比值）不写。note 是要多说一句的 */
export function moneyOf(i: Pick<Instrument, 'kind' | 'code' | 'underlying' | 'abroad'>): { unit: string; note?: string } | null {
  if (i.kind === 'crypto-spot') { const unit = i.code.split('/')[1]; return unit ? { unit: /^(USD|FDUSD|TUSD|BUSD|DAI)/.test(unit) ? '美元' : unit } : null; }
  if (i.kind === 'stock-perp') return /HKD$/.test(i.underlying) ? null : { unit: '美元', ...(!isUsStock(i) && { note: ABROAD }) };
  return i.kind === 'crypto-perp' || i.kind === 'commodity-perp' || i.kind === 'stock' ? { unit: '美元' } : null;
}
export const sourceOf = (id: SymbolId) => providersOf(id).map(p => PROVIDER_LABEL[p] ?? p).join(id.startsWith('calc:') ? '、' : isSpread(id) ? ' − ' : ' ÷ ');

// 每次新建格式很慢，按小数位留着用
const formats = new Map<number, Intl.NumberFormat>();
export const fixed = (v: number, digits: number) => { let f = formats.get(digits); if (!f) formats.set(digits, f = new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })); return f.format(v); };
export const signed = (v: number, digits = 2) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${fixed(Math.abs(v), digits)}`;
export function compact(v: number) {
  if (EN) { for (const [n, u] of [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']] as const) if (Math.abs(v) >= n) return `${(v / n).toFixed(2)}${u}`; return fixed(v, 2); }
  for (const [n, u] of [[1e12, '万亿'], [1e8, '亿'], [1e4, '万']] as const) if (Math.abs(v) >= n) return `${(v / n).toFixed(2)}${u}`;
  // 不到 1 的写成 0.00 会以为没有
  return fixed(v, 2) === '0.00' && v ? String(+v.toPrecision(2)) : fixed(v, 2);
}
export const tone = (v: number) => v > 0 ? 'up' : v < 0 ? 'down' : '';
/** 涨跌百分比。价差可能是零或负数，算出来会误导人，所以没有 */
export const percentOf = (i: Pick<Instrument, 'id'>, diff: number, base: number) => isSpread(i.id) || !(base > 0) ? '' : `${signed(diff / base * 100)}%`;
/** 涨跌额，后面括号里是百分比 */
export const changeText = (i: Instrument, diff: number, base: number) => { const p = percentOf(i, diff, base); return `${signed(diff, i.pricePrecision)}${p && `（${p}）`}`; };
/** 和 24 小时前比涨跌多少。不知道那时的价就没有 */
export const dayMove = (i: Pick<Instrument, 'id'>, q: Quote | undefined, last = q?.last) => q && last !== undefined && (isSpread(i.id) ? typeof q.prev === 'number' : q.prev > 0) ? last - q.prev : undefined;
