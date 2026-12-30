import { EN } from './words.ts';
import { assetKey, MAX_SCAN, MAX_SCRIPT_SCAN, type ScanResult, type ScriptRow, type ScriptScan, isListId, isListName, isScanInterval, type Instrument, type Quote, type ScanInterval, type SymbolId, type Tech, scriptName, signalsOf, type Script } from '@om/shared';

export const KINDS = { all: '全部', stock: '股票合约', perp: '加密合约', spot: '加密现货', other: '指数、商品、外汇' } as const;
export type Kind = keyof typeof KINDS;
export const kindOf = (i: Pick<Instrument, 'kind'>): Exclude<Kind, 'all'> => i.kind === 'stock' || i.kind === 'stock-perp' ? 'stock' : i.kind === 'crypto-perp' ? 'perp' : i.kind === 'crypto-spot' ? 'spot' : 'other';
export const MOVES = { any: '不限', up: '上涨', down: '下跌', up5: '涨超 5%', down5: '跌超 5%', up10: '涨超 10%', down10: '跌超 10%' } as const;
export type MoveFilter = keyof typeof MOVES;
/** 成交额至少多少美元 */
export const FLOORS = { 0: '不限', 100000: '10 万以上', 1000000: '100 万以上', 10000000: '1000 万以上', 100000000: '1 亿以上' } as const;
type Test = (t: Tech) => boolean;
export const RSIS = { any: '不限', low30: '30 以下，超卖', low40: '40 以下', high60: '60 以上', high70: '70 以上，超买' } as const;
export const MAS = { any: '不限', up20: '刚站上 20 均线', down20: '刚跌破 20 均线', over20: '在 20 均线上面', under20: '在 20 均线下面', over50: '在 50 均线上面', under50: '在 50 均线下面', over200: '在 200 均线上面', under200: '在 200 均线下面', golden: '50 均线刚上穿 200', dead: '50 均线刚下穿 200' } as const;
export const GRADES = { any: '不限', up2: '强烈偏多', up1: '偏多以上', flat: '中性', down1: '偏空以下', down2: '强烈偏空' } as const;
export const MACDS = { any: '不限', golden: '刚金叉', dead: '刚死叉', above: '柱在零上面', below: '柱在零下面' } as const;
export const BANDS = { any: '不限', over: '突破上轨', near: '靠近上轨', low: '靠近下轨', under: '跌破下轨' } as const;
export const PEAKS = { any: '不限', h20: '创 20 根新高', h60: '创 60 根新高', h250: '创 250 根新高', l20: '创 20 根新低', l60: '创 60 根新低', l250: '创 250 根新低' } as const;
export const SURGES = { any: '不限', x15: '1.5 倍以上', x2: '2 倍以上', x3: '3 倍以上', x5: '5 倍以上' } as const;
const RSI_TEST: Record<keyof typeof RSIS, Test> = { any: () => true, low30: t => t.rsi! <= 30, low40: t => t.rsi! <= 40, high60: t => t.rsi! >= 60, high70: t => t.rsi! >= 70 };
const MA_TEST: Record<keyof typeof MAS, Test> = { any: () => true, up20: t => t.cross20 === 'up', down20: t => t.cross20 === 'down', over20: t => t.off20! > 0, under20: t => t.off20! < 0, over50: t => t.off50! > 0, under50: t => t.off50! < 0, over200: t => t.off200! > 0, under200: t => t.off200! < 0, golden: t => t.gold === 'up', dead: t => t.gold === 'down' };
const GRADE_TEST: Record<keyof typeof GRADES, Test> = { any: () => true, up2: t => t.grade === 2, up1: t => t.grade! >= 1, flat: t => t.grade === 0, down1: t => t.grade! <= -1, down2: t => t.grade === -2 };
const MACD_TEST: Record<keyof typeof MACDS, Test> = { any: () => true, golden: t => t.macd === 'up', dead: t => t.macd === 'down', above: t => t.hist! > 0, below: t => t.hist! < 0 };
const BAND_TEST: Record<keyof typeof BANDS, Test> = { any: () => true, over: t => t.band! > 100, near: t => t.band! >= 80, low: t => t.band! <= 20, under: t => t.band! < 0 };
const PEAK_TEST: Record<keyof typeof PEAKS, Test> = { any: () => true, h20: t => t.high! >= 20, h60: t => t.high! >= 60, h250: t => t.high! >= 250, l20: t => t.low! >= 20, l60: t => t.low! >= 60, l250: t => t.low! >= 250 };
const SURGE_TEST: Record<keyof typeof SURGES, Test> = { any: () => true, x15: t => t.surge! >= 1.5, x2: t => t.surge! >= 2, x3: t => t.surge! >= 3, x5: t => t.surge! >= 5 };
/** 按指标筛的条件。on 是打开了这一排，every 是用哪个周期算 */
export interface TechFilters { on: boolean; every: ScanInterval; rsi: keyof typeof RSIS; ma: keyof typeof MAS; grade: keyof typeof GRADES; macd: keyof typeof MACDS; band: keyof typeof BANDS; peak: keyof typeof PEAKS; surge: keyof typeof SURGES }
const PLAIN: TechFilters = { on: false, every: '1d', rsi: 'any', ma: 'any', grade: 'any', macd: 'any', band: 'any', peak: 'any', surge: 'any' };
export const picky = (t: TechFilters) => t.on && (['rsi', 'ma', 'grade', 'macd', 'band', 'peak', 'surge'] as const).some(k => t[k] !== 'any');
export const passes = (t: Tech, f: TechFilters) => RSI_TEST[f.rsi](t) && MA_TEST[f.ma](t) && GRADE_TEST[f.grade](t) && MACD_TEST[f.macd](t) && BAND_TEST[f.band](t) && PEAK_TEST[f.peak](t) && SURGE_TEST[f.surge](t);
export type SortKey = 'code' | 'last' | 'change' | 'swing' | 'place' | 'turnover' | 'funding' | TechKey;
export type TechKey = 'rsi' | 'off20' | 'band' | 'surge' | 'score';
export const TECH_KEYS: readonly SortKey[] = ['rsi', 'off20', 'band', 'surge', 'score'];
const SORTS: SortKey[] = ['code', 'last', 'change', 'swing', 'place', 'turnover', 'funding'];
export interface Filters { kind: Kind; move: MoveFilter; floor: number; text: string; /** 只看哪张自选表。空的是全部品种 */ mine: string; sort: SortKey; down: boolean; map: boolean; tech: TechFilters; /** 自己填的条件 */ rules: Rule[]; /** 满足一个就行，不用全部满足 */ any: boolean; /** 自己填的那几行展开着。收起来照样算 */ open: boolean; /** 同一个品种在几家都有时，只列成交额最高的那一家 */ merge: boolean }
/** 正在看的那张自选表，和全部自选表 */
export const LIST_NOW = 'now', LIST_ALL = '*';
export const FIRST: Filters = { kind: 'all', move: 'any', floor: 0, text: '', mine: '', sort: 'turnover', down: true, map: false, tech: PLAIN, rules: [], any: false, open: true, merge: true };
export interface ScreenRow { i: Instrument; q: Quote; /** 24 小时涨跌，百分之几 */ change: number; /** 24 小时最高到最低，占现价百分之几。数据源没给时没有 */ swing?: number; /** 现价在 24 小时高低之间的位置，0 到 100 */ place?: number; /** 换成美元 */ turnover: number; /** 每 8 小时的资金费率，百分之几 */ funding?: number; tech?: Tech; /** 自定义条件用到的各个周期的指标 */ techs?: Partial<Record<ScanInterval, Tech>>; /** 脚本的结果，键见 scriptKey */ ran?: Record<string, ScriptRow> }

const DOLLARS = new Set(['USD', 'USDT', 'USDC', 'FDUSD', 'TUSD', 'USDP', 'USD1', 'DAI', 'BUSD', 'BFUSD', 'USDE', 'RLUSD', 'XUSD', 'USDS', 'U']);
/** 一个计价货币值多少美元。换不了的是 undefined，不能拿日元和美元比大小 */
export function dollars(unit: string, quotes: Readonly<Record<SymbolId, Quote>>): number | undefined {
  if (DOLLARS.has(unit)) return 1; const direct = quotes[`binance:${unit}USDT`]?.last, turned = quotes[`binance:USDT${unit}`]?.last; return direct || (turned ? 1 / turned : undefined);
}
export function rowsOf(all: readonly Instrument[], quotes: Readonly<Record<SymbolId, Quote>>): ScreenRow[] {
  return all.flatMap((i): ScreenRow[] => {
    const q = quotes[i.id]; if (!q || !(q.prev > 0) || !(q.last > 0)) return [];
    const unit = i.kind === 'crypto-spot' ? i.code.split('/')[1] ?? 'USD' : 'USD', rate = dollars(unit, quotes), { high, low } = q, wide = high !== undefined && low !== undefined && high > low;
    return [{ i, q, change: (q.last / q.prev - 1) * 100, turnover: rate === undefined ? NaN : q.turnover * rate, ...(wide && { swing: (high - low) / q.last * 100, place: Math.min(100, Math.max(0, (q.last - low) / (high - low) * 100)) }), ...(q.funding !== undefined && Number.isFinite(q.funding) && { funding: q.funding * 100 * 8 / (q.fundingHours || 8) }) }];
  });
}
const LIMIT: Record<MoveFilter, (v: number) => boolean> = { any: () => true, up: v => v > 0, down: v => v < 0, up5: v => v >= 5, down5: v => v <= -5, up10: v => v >= 10, down10: v => v <= -10 };
const valueOf = (r: ScreenRow, k: SortKey): string | number | undefined => k === 'code' ? r.i.code : k === 'last' ? r.q.last : k === 'rsi' || k === 'off20' || k === 'band' || k === 'surge' || k === 'score' ? r.tech?.[k] : r[k];
export function screen(rows: readonly ScreenRow[], f: Filters, mine: ReadonlySet<SymbolId>): ScreenRow[] {
  const t = f.text.trim().toLowerCase(), dir = f.down ? -1 : 1;
  return rows.filter(r => (f.kind === 'all' || kindOf(r.i) === f.kind) && LIMIT[f.move](r.change) && (!f.floor || r.turnover >= f.floor) && (!f.mine || mine.has(r.i.id)) && (!t || `${r.i.code} ${r.i.name}`.toLowerCase().includes(t)))
    // 没有数的总在最后
    .sort((a, b) => { const x = valueOf(a, f.sort), y = valueOf(b, f.sort), no = (v: typeof x) => v === undefined || Number.isNaN(v); return no(x) || no(y) ? +no(x) - +no(y) : (typeof x === 'string' ? x.localeCompare(y as string) : x! as number - (y as number)) * dir; });
}
export function parseFilters(raw: string | null): Filters { try { return filtersOf(JSON.parse(raw ?? '{}')); } catch { return FIRST; } }
function filtersOf(v: any): Filters {
  const one = <T extends object>(all: T, x: unknown) => (typeof x === 'string' && Object.hasOwn(all, x) ? x : 'any') as keyof T; { const t = v.tech ?? {}, on = t.on === true, tech: TechFilters = { on, every: isScanInterval(t.every) ? t.every : '1d', rsi: one(RSIS, t.rsi) as TechFilters['rsi'], ma: one(MAS, t.ma) as TechFilters['ma'], grade: one(GRADES, t.grade) as TechFilters['grade'], macd: one(MACDS, t.macd) as TechFilters['macd'], band: one(BANDS, t.band) as TechFilters['band'], peak: one(PEAKS, t.peak) as TechFilters['peak'], surge: one(SURGES, t.surge) as TechFilters['surge'] }; return { rules: Array.isArray(v.rules) ? v.rules.flatMap(ruleOf).slice(0, MAX_RULES) : [], kind: Object.hasOwn(KINDS, v.kind) ? v.kind : 'all', move: Object.hasOwn(MOVES, v.move) ? v.move : 'any', floor: Object.hasOwn(FLOORS, v.floor) ? +v.floor : 0, text: '', mine: v.mine === true ? LIST_NOW : v.mine && (v.mine === LIST_NOW || v.mine === LIST_ALL || isListId(v.mine)) ? v.mine : '', any: v.any === true, open: v.open !== false, merge: v.merge !== false, sort: [...SORTS, ...on ? TECH_KEYS : []].includes(v.sort) ? v.sort : 'turnover', down: v.down !== false, map: v.map === true, tech }; }
}

/** 正在起作用的条件有几个。怎么排、看列表还是热力图不算 */
export const countOf = (f: Filters) => +(f.kind !== 'all') + +(f.move !== 'any') + +(f.floor > 0) + +!!f.mine + +!!f.text.trim() + (f.tech.on ? (['rsi', 'ma', 'grade', 'macd', 'band', 'peak', 'surge'] as const).filter(k => f.tech[k] !== 'any').length : 0) + f.rules.filter(ruleReady).length;
/** 同一个品种只留成交额最高的那一家，别的几家收在它下面。先后照原来的 */
export function merged(rows: readonly ScreenRow[]): { row: ScreenRow; rest: ScreenRow[]; key: string }[] {
  const all = new Map<string, ScreenRow[]>(); for (const r of rows) { const key = `${kindOf(r.i)} ${assetKey(r.i)}`, had = all.get(key); if (had) had.push(r); else all.set(key, [r]); }
  return [...all].map(([key, list]) => { const row = list.reduce((a, b) => (b.turnover || 0) > (a.turnover || 0) ? b : a); return { key, row, rest: list.filter(r => r !== row).sort((a, b) => (b.turnover || 0) - (a.turnover || 0)) }; });
}
/** 取了名字存起来的一套条件 */
export interface Screen { id: string; name: string; f: Filters }
export const MAX_SCREENS = 20;
export function parseScreens(raw: string | null): Screen[] { try { const v = JSON.parse(raw ?? '[]'); return Array.isArray(v) ? v.filter(s => s && typeof s.id === 'string' && isListName(s.name)).slice(0, MAX_SCREENS).map(s => ({ id: s.id, name: s.name, f: filtersOf(s.f ?? {}) })) : []; } catch { return []; } }
/** 两套条件是不是一样。搜的字和看列表还是热力图不算，没打开指标时指标那排也不算 */
export function sameScreen(a: Filters, b: Filters): boolean { const key = ({ text: _, map: __, tech, ...f }: Filters) => JSON.stringify([f.kind, f.move, f.floor, f.mine, f.sort, f.down, tech.on && Object.keys(PLAIN).map(k => tech[k as keyof TechFilters]), f.rules.filter(ruleReady), f.any && f.rules.filter(ruleReady).length > 1]); return key(a) === key(b); }
/** 一行说清这套条件筛什么 */
export function aboutScreen(f: Filters): string {
  const t = f.tech, has = <K extends string>(name: string, all: Record<K, string>, k: K) => k as string === 'any' ? [] : [`${name}${all[k]}`];
  const parts = [...f.kind === 'all' ? [] : [KINDS[f.kind]], ...has('', MOVES, f.move), ...f.floor ? [`成交额 ${FLOORS[f.floor as keyof typeof FLOORS]}`] : [], ...f.mine ? ['只看自选'] : [], ...t.on ? [...has('RSI ', RSIS, t.rsi), ...has('', MAS, t.ma), ...has('MACD ', MACDS, t.macd), ...has('', BANDS, t.band), ...has('', PEAKS, t.peak), ...has('放量 ', SURGES, t.surge), ...has('评级', GRADES, t.grade)] : [], ...f.rules.filter(ruleReady).length ? [f.rules.filter(ruleReady).map(ruleText).join(f.any ? ' 或者 ' : '，')] : []]; return parts.join('，') || '不限';
}

/* —— 自己填的条件 —— */
/** 填上下限的。every 是要选周期的 */
export const FIELDS = {
  last: { name: '现价', unit: '' }, change: { name: '24h 涨跌', unit: '%' }, swing: { name: '24h 振幅', unit: '%' }, place: { name: '高低位置', unit: '%' }, turnover: { name: '24h 成交额', unit: '美元' }, funding: { name: '资金费率', unit: '%' },
  rsi: { name: 'RSI', unit: '', every: true }, surge: { name: '量比', unit: '倍', every: true }, off20: { name: '离 20 均线', unit: '%', every: true }, off50: { name: '离 50 均线', unit: '%', every: true }, off200: { name: '离 200 均线', unit: '%', every: true }, band: { name: '布林位置', unit: '%', every: true }, score: { name: '评级分数', unit: '', every: true },
} as const satisfies Record<string, { name: string; unit: string; every?: true }>;
export type Field = keyof typeof FIELDS;
/** 从几样里选一样的 */
export const PICKS = { macd: { name: 'MACD', all: MACDS }, ma: { name: '均线', all: MAS }, peak: { name: '新高新低', all: PEAKS }, grade: { name: '技术评级', all: GRADES } } as const;
export type PickField = keyof typeof PICKS;
export type Rule = { what: Field; every: ScanInterval; min: number | null; max: number | null } | { what: PickField; every: ScanInterval; is: string }
  /** out 是看脚本的哪一样：s: 开头是提醒，l: 开头是一条线，空的是还没选。outName 是它显示的名字 */
  | { what: 'script'; script: string; name: string; every: ScanInterval; out: string; outName: string; min: number | null; max: number | null };
export const MAX_RULES = 8;
const bound = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : null, words = (v: unknown, n: number) => typeof v === 'string' ? v.slice(0, n) : '';
function ruleOf(v: any): Rule[] {
  if (!v || typeof v !== 'object') return []; const every = isScanInterval(v.every) ? v.every : '1d', range = { min: bound(v.min), max: bound(v.max) };
  if (v.what === 'script') return typeof v.script === 'string' && v.script ? [{ what: 'script', script: v.script.slice(0, 64), name: words(v.name, 200), every, out: /^[sl]:/.test(v.out) ? words(v.out, 210) : '', outName: words(v.outName, 200), ...range }] : [];
  if (typeof v.what !== 'string') return []; if (Object.hasOwn(FIELDS, v.what)) return [{ what: v.what as Field, every, ...range }];
  return Object.hasOwn(PICKS, v.what) && Object.hasOwn(PICKS[v.what as PickField].all, v.is) ? [{ what: v.what as PickField, every, is: v.is }] : [];
}
/** 填完整了，可以拿来筛 */
export const ruleReady = (r: Rule) => 'is' in r ? r.is !== 'any' : r.what === 'script' && r.out.startsWith('s:') ? true : r.what === 'script' && !r.out ? false : (r.min !== null || r.max !== null) && (r.min === null || r.max === null || r.min <= r.max);
const within = (v: number | undefined, { min, max }: { min: number | null; max: number | null }) => v !== undefined && Number.isFinite(v) && (min === null || v >= min) && (max === null || v <= max);
export const scriptKey = (r: { script: string; every: ScanInterval }) => `${r.script} ${r.every}`;
const usesTech = (r: Rule) => r.what !== 'script' && ('is' in r || 'every' in FIELDS[r.what]);
/** 这个条件看的数值。还没算出来的是 undefined */
export function ruleValue(r: Rule, row: ScreenRow): number | undefined {
  if ('is' in r) return undefined; if (r.what === 'script') return row.ran?.[scriptKey(r)]?.v[r.out.slice(2)];
  return usesTech(r) ? row.techs?.[r.every]?.[r.what as 'rsi'] : row[r.what as 'change'] ?? (r.what === 'last' ? row.q.last : undefined);
}
export function fits(r: Rule, row: ScreenRow): boolean {
  if ('is' in r) { const t = row.techs?.[r.every]; return !!t && passes(t, { ...PLAIN, [r.what]: r.is }); }
  if (r.what === 'script' && r.out.startsWith('s:')) return !!row.ran?.[scriptKey(r)]?.hit.includes(r.out.slice(2)); return within(ruleValue(r, row), r);
}
const EVERY_NAME: Record<ScanInterval, string> = { '5m': '5 分钟', '15m': '15 分钟', '30m': '30 分钟', '1h': '1 小时', '2h': '2 小时', '4h': '4 小时', '1d': '日线', '1w': '周线' };
export const everyName = (i: ScanInterval) => EVERY_NAME[i];
/** 数值带上单位。大数写成几万几亿 */
const plainNumber = (v: number) => EN && Math.abs(v) >= 1e6 ? Math.abs(v) >= 1e9 ? `${+(v / 1e9).toPrecision(6)}B` : `${+(v / 1e6).toPrecision(6)}M` : EN ? String(+v.toPrecision(10)) : Math.abs(v) >= 1e8 ? `${+(v / 1e8).toPrecision(6)} 亿` : Math.abs(v) >= 1e4 ? `${+(v / 1e4).toPrecision(6)} 万` : String(+v.toPrecision(10));
export function ruleText(r: Rule): string {
  const range = (unit: string) => { const f = r as { min: number | null; max: number | null }, u = unit === '%' ? '%' : unit && ` ${unit}`; return f.min === null ? `不高于 ${plainNumber(f.max!)}${u}` : f.max === null ? `不低于 ${plainNumber(f.min)}${u}` : `${plainNumber(f.min)} 到 ${plainNumber(f.max)}${u}`; };
  if ('is' in r) return `${everyName(r.every)} ${PICKS[r.what].name} ${(PICKS[r.what].all as Record<string, string>)[r.is]}`;
  if (r.what === 'script') return `${everyName(r.every)} ${r.name} ${r.outName}${r.out.startsWith('s:') ? '' : ` ${range('')}`}`;
  return `${usesTech(r) ? `${everyName(r.every)} ` : ''}${FIELDS[r.what].name} ${range(FIELDS[r.what].unit)}`;
}
/** 自己打的数。可以写 1000万、2.5亿、10m。空的是不限，看不懂是 undefined */
export function readNumber(text: string): number | null | undefined {
  const t = text.trim().replace(/[,，\s]/g, ''); if (!t) return null; const m = /^([+\-−]?)(\d+\.?\d*|\.\d+)(万|亿|k|m|b)?%?$/i.exec(t); if (!m) return undefined;
  return +(+m[2]! * ({ 万: 1e4, 亿: 1e8, k: 1e3, m: 1e6, b: 1e9 }[m[3]?.toLowerCase() ?? ''] ?? 1)).toPrecision(12) * (m[1] && m[1] !== '+' ? -1 : 1);
}

/** 后台已经算好的。键是周期，脚本的键见 scriptKey */
export interface Got { techs: Partial<Record<ScanInterval, ScanResult>>; scripts: Record<string, ScriptScan> }
export interface Ask { /** 要哪几个周期的指标，给哪些品种算 */ every: ScanInterval[]; symbols: SymbolId[]; /** 只算成交额最高的，有的没算 */ cut: boolean; scripts: { key: string; script: string; every: ScanInterval; symbols: SymbolId[] }[] }
/** 这一步要算的品种有几个，算到哪了。skipped 是排不上的，failed 是历史太短或者没取到 */
export interface Cover { all: number; done: number; failed: number; left: number; skipped: number }
const coverOf = (all: number, asked: readonly SymbolId[], rows: readonly (Readonly<Record<SymbolId, unknown>> | undefined)[]): Cover => { let done = 0, failed = 0; for (const s of asked) { const got = rows.map(r => r?.[s]); if (got.includes(null)) failed++; else if (!got.includes(undefined)) done++; } return { all, done, failed, left: asked.length - done - failed, skipped: all - asked.length }; };
/** 先用不要钱的条件筛一遍，再给剩下的算指标，最后才跑脚本。返回该显示的，和要后台算什么。
    自己填的条件选了满足一个就行时，前面的不能先筛掉，最后一起看 */
export function sift(plain: readonly ScreenRow[], f: Filters, got: Got): { found: ScreenRow[]; ask: Ask; cover: { tech?: Cover; script?: Cover } } {
  const ready = f.rules.filter(ruleReady), any = f.any && ready.length > 1, cheap = ready.filter(r => r.what !== 'script' && !usesTech(r)), slow = ready.filter(usesTech), code = ready.filter(r => r.what === 'script');
  const every = [...new Set([...f.tech.on ? [f.tech.every] : [], ...slow.map(r => r.every)])], wanted = f.rules.flatMap(r => r.what === 'script' ? [r] : []), cover: { tech?: Cover; script?: Cover } = {};
  let rows = any ? [...plain] : plain.filter(r => cheap.every(c => fits(c, r))), symbols: SymbolId[] = [], cut = false; const byMoney = (n: number) => [...rows].sort((a, b) => (b.turnover || 0) - (a.turnover || 0)).slice(0, n).map(r => r.i.id);
  if (every.length) {
    symbols = byMoney(MAX_SCAN); cut = rows.length > symbols.length; cover.tech = coverOf(rows.length, symbols, every.map(e => got.techs[e]?.rows)); const asked = new Set(symbols), need = picky(f.tech) || !any && slow.length > 0;
    rows = rows.filter(r => !need || asked.has(r.i.id)).map(r => { const techs = Object.fromEntries(every.flatMap(e => { const t = got.techs[e]?.rows[r.i.id]; return t ? [[e, t]] : []; })) as NonNullable<ScreenRow['techs']>, tech = f.tech.on ? techs[f.tech.every] : undefined; return { ...r, techs, ...(tech && { tech }) }; })
      .filter(r => (!picky(f.tech) || r.tech && passes(r.tech, f.tech)) && (any || slow.every(c => fits(c, r))));
  }
  const scripts: Ask['scripts'] = [];
  if (wanted.length) {
    const most = byMoney(MAX_SCRIPT_SCAN), asked = new Set(most), all = rows.length; if (code.length) { cut ||= all > most.length; if (!any) rows = rows.filter(r => asked.has(r.i.id)); }
    // 还没选看哪一样时先算一个，好知道脚本有哪些线
    for (const r of wanted) { const key = scriptKey(r), had = scripts.find(s => s.key === key), list = ruleReady(r) ? most : most.slice(0, 1); if (!had) scripts.push({ key, script: r.script, every: r.every, symbols: list }); else if (list.length > had.symbols.length) had.symbols = list; }
    if (code.length) { cover.script = coverOf(all, most, [...new Set(code.map(r => scriptKey(r as Rule & { what: 'script' })))].map(k => got.scripts[k]?.rows)); rows = rows.map(r => ({ ...r, ran: Object.fromEntries(scripts.flatMap(s => { const v = got.scripts[s.key]?.rows[r.i.id]; return v ? [[s.key, v]] : []; })) })).filter(r => any || code.every(c => fits(c, r))); }
  }
  if (any) rows = rows.filter(r => ready.some(c => fits(c, r)));
  return { found: rows, ask: { every, symbols, cut, scripts }, cover };
}

export interface Tile<T> { item: T; x: number; y: number; w: number; h: number }
/** 按大小把长方形切成小块，每块尽量方。sizes 要从大到小，结果的单位和 w、h 一样 */
export function tiles<T>(items: readonly T[], sizeOf: (t: T) => number, w: number, h: number): Tile<T>[] {
  const out: Tile<T>[] = [], total = items.reduce((s, t) => s + sizeOf(t), 0); if (!(total > 0) || !(w > 0) || !(h > 0)) return out;
  let x = 0, y = 0, left = w, tall = h; const area = items.map(t => sizeOf(t) / total * w * h);
  for (let i = 0; i < items.length;) {
    const side = Math.min(left, tall); let n = 1, sum = area[i]!; const worst = (s: number, k: number) => { const d = s / side; let bad = 0; for (let j = i; j < i + k; j++) { const len = area[j]! / d; bad = Math.max(bad, len / d, d / len); } return bad; };
    while (i + n < items.length && worst(sum + area[i + n]!, n + 1) <= worst(sum, n)) sum += area[i + n++]!;
    const deep = sum / side; let at = 0;
    for (let j = i; j < i + n; j++) { const len = area[j]! / deep; out.push(left >= tall ? { item: items[j]!, x, y: y + at, w: deep, h: len } : { item: items[j]!, x: x + at, y, w: len, h: deep }); at += len; }
    if (left >= tall) { x += deep; left -= deep; } else { y += deep; tall -= deep; } i += n;
  }
  return out;
}
export interface ScreenAsk { script: Script; every: ScanInterval }
/** 用一份脚本筛正在看的自选表。脚本里写了提醒就先选第一个，没有就等它算出有哪些线再选 */
export function screenWith({ script, every }: ScreenAsk): Filters { const { titles, any } = signalsOf(script.source), out = titles.length ? `s:${titles[0]}` : any ? 's:' : '', outName = titles.length ? `触发“${titles[0]}”` : any ? '触发脚本里的 alert()' : ''; return { ...FIRST, mine: LIST_NOW, rules: [{ what: 'script', script: script.id, name: scriptName(script.source), every, out, outName, min: null, max: null }] }; }
