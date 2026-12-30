import { DRAWING_POINTS, EXTENDS, isLine, type DrawingPoint, type DrawingTool, type Extend } from './drawings.ts';
import { canAlert, isFlat, isZone } from './drawline.ts';
import { canFeed, feedPath, indicatorOf, isFeed, isLineName, lineName, paramOk, type Feed } from './indicators.ts';
import { isSpread } from './ratio.ts';
import { isScript, type Script } from './scripts.ts';
import { intervalMs, isInterval, type Interval } from './time.ts';
import type { SymbolId } from './types.ts';
import { usSession } from './usmarket.ts';
import { isListId } from './watchlists.ts';

export type Cross = 'any' | 'up' | 'down' | 'above' | 'below' | 'enter' | 'exit' | 'inside' | 'outside' | 'rise' | 'fall' | 'riseP' | 'fallP' | 'moveP';
/** 通道，要填上下两个边 */
export const isChannel = (c: Cross) => c === 'enter' || c === 'exit' || c === 'inside' || c === 'outside';
/** 几根 K 线内涨跌了多少，P 是百分比。moveP 是涨或者跌都算 */
export const isMove = (c: Cross) => c === 'rise' || c === 'fall' || c === 'riseP' || c === 'fallP' || c === 'moveP';
/** 要和前一根比，看有没有穿过。别的只看现在 */
export const isEvent = (c: Cross) => c === 'any' || c === 'up' || c === 'down' || c === 'enter' || c === 'exit';
/** once 只一次；bar 每根 K 线最多一次；close 收盘后才判断；minute 一分钟最多一次 */
export type AlertWhen = 'once' | 'bar' | 'close' | 'minute';
/** 指标条件里代表收盘价的一条线 */
export const PRICE_LINE = '$price';
/** 套着的指标的来源那条线，例如 RSI 的均线里的 RSI */
export const SOURCE_LINE = '$source';
/** 画线这一刻的高度，有两边的是上边和下边 */
export const TOP_LINE = '$top', LOW_LINE = '$low';
export type AlertRule = (
  /** 通道的 value 是上边、low 是下边；涨跌的 value 是幅度、bars 是几根 K 线内 */
  | { kind: 'price'; cross: Cross; value: number; low?: number; bars?: number }
  /** value 是数值，或者同一指标的另一条线 */
  | { kind: 'indicator'; code: string; params: number[]; line: string; cross: Cross; value: number | string; low?: number | string; bars?: number; /** 数值从哪来，没有就是收盘价。存的是建提醒时的那份 */ feed?: Feed }
  /** 脚本画的一条线，和数值、价格或它的另一条线比。names 是用到的线各叫什么，main 是画在 K 线上、能和价格比 */
  | { kind: 'plot'; name: string; source: string; inputs: Script['inputs']; line: string; cross: Cross; value: number | string; low?: number | string; bars?: number; main: boolean; names: Record<string, string> }
  /** 价格和画线比。drawing 是画线的编号，画线移动了，这里的点跟着改。log 是画在对数坐标上 */
  | { kind: 'drawing'; drawing: string; name: string; tool: DrawingTool; points: DrawingPoint[]; /** 画线往哪边延长，没改过就没有 */ extend?: Extend; log?: true; cross: Cross }
  /** signal 是 alertcondition() 的标题，空的表示脚本里的 alert()。代码和参数是建提醒时的那份 */
  | { kind: 'script'; name: string; source: string; inputs: Record<string, string | number | boolean>; signal: string }) & { /** 这个条件自己看哪个周期，没有就是提醒的周期。只有价格和指标能选 */ every?: Interval };
export interface AlertInput { id: string; symbol: SymbolId; /** 盯整张自选表，写的是表的编号。这时 symbol 只是建的时候看的那个 */ list?: string; interval: Interval; rule: AlertRule; /** 另外还要同时满足的条件，不能是脚本 */ also?: AlertRule[]; /** 提醒的名称 */ name?: string; when: AlertWhen; until?: number; note: string; sound: boolean; /** 放哪种声音。没有的是以前建的，用 Windows 自己的通知声 */ tone?: Tone; /** 响几秒，0 是只响一遍 */ seconds?: number; /** false 是不发桌面通知 */ desktop?: boolean; /** false 是网页角落不弹出 */ popup?: boolean; /** true 是也发到邮箱、手机这些地方 */ away?: boolean; /** 只在这个时段通知，没有的是全天。别的时间照样触发，只记在记录里 */ hours?: AlertHours; on: boolean }
export const HOURS_LABEL = { regular: '只在美股盘中', extended: '美股盘前到盘后' } as const;
export type AlertHours = keyof typeof HOURS_LABEL;
export const inHours = (h: AlertHours | undefined, now: number) => { if (!h) return true; const { phase } = usSession(now); return phase === 'regular' || (h === 'extended' && (phase === 'pre' || phase === 'post')); };
/** 最后两个是真人语音，念 Attention */
export const TONES = { chime: '叮咚', bell: '铃声', alarm: '警报', male: '男声 Attention', female: '女声 Attention' } as const;
export type Tone = keyof typeof TONES;
export const TONE_SECONDS: readonly number[] = [0, 3, 5, 10, 30, 60];
export const isTone = (v: unknown): v is Tone => typeof v === 'string' && Object.hasOwn(TONES, v);
export interface Alert extends AlertInput { created: number; /** 上次触发的时间，以及当时那根 K 线 */ hit?: number; bar?: number; error?: string; /** 几个周期一起看的：已经满足、也通知过了，等不满足以后才会再通知 */ held?: true; /** 盯整张表时，每个品种上次触发的时间、那根 K 线和 held。时间是 0 的还没触发过 */ marks?: Record<SymbolId, [hit: number, bar: number, held?: 1]> }
export interface AlertEvent { id: number; alert: string; symbol: SymbolId; interval: Interval; time: number; price: number; title: string; text: string; /** 网页角落不弹出 */ quiet?: true }

export const MAX_ALERTS = 100, MAX_SCRIPT_ALERTS = 10, MAX_EVENTS = 500, MAX_CONDITIONS = 5, MAX_MOVE_BARS = 500, MAX_MESSAGE = 500, MAX_LIST_ALERTS = 5, /** 一张表最多盯几个品种 */ MAX_LIST_WATCHED = 100;
/** 这个条件能不能自己选周期。画线和脚本跟着提醒的周期 */
export const canOwn = (r: AlertRule) => r.kind === 'price' ? !isTimeless(r) : r.kind === 'indicator' && !pieceOf(r);
/** 几个条件用到了不同的周期 */
export const isMixed = (a: Pick<AlertInput, 'interval' | 'rule' | 'also'>) => rulesOf(a).some(r => r.every !== undefined && r.every !== a.interval);
/** 按最短的那个周期来判断，别的条件各写各的周期。有画线或脚本时周期不能换 */
export function shortest(interval: Interval, rules: readonly AlertRule[]): { interval: Interval; rules: AlertRule[] } {
  const own = rules.filter(canOwn), stuck = rules.some(r => !canOwn(r) && !isTimeless(r)), main = stuck || !own.length ? interval : own.map(r => r.every ?? interval).reduce((a, b) => intervalMs(b) < intervalMs(a) ? b : a);
  return { interval: main, rules: rules.map(r => { const { every, ...rest } = r, e = every ?? interval; return (canOwn(r) && e !== main ? { ...rest, every: e } : rest) as AlertRule; }) };
}
export const CROSS_LABEL: Record<Cross, string> = { any: '穿过', up: '上穿', down: '下穿', above: '大于', below: '小于', enter: '进入通道', exit: '离开通道', inside: '在通道内', outside: '在通道外', rise: '上涨', fall: '下跌', riseP: '上涨 %', fallP: '下跌 %', moveP: '涨跌 %' };
/** 每种方式是什么意思，选的时候写在下面 */
export const CROSS_ABOUT: Record<Cross, string> = { any: '从下面涨过去，或者从上面跌下来，都会提醒', up: '从下面涨到这个数时提醒', down: '从上面跌到这个数时提醒', above: '只要比它大就提醒，现在就大的话马上会响', below: '只要比它小就提醒，现在就小的话马上会响', enter: '从外面走进上边和下边之间时提醒', exit: '从上边和下边之间走出去时提醒', inside: '只要在上边和下边之间就提醒', outside: '只要不在上边和下边之间就提醒', rise: '几根 K 线里涨了这么多就提醒', fall: '几根 K 线里跌了这么多就提醒', riseP: '几根 K 线里涨了百分之几就提醒', fallP: '几根 K 线里跌了百分之几就提醒', moveP: '几根 K 线里涨或跌了百分之几，都会提醒' };
export const WHEN_LABEL: Record<AlertWhen, string> = { once: '只一次', bar: '每根 K 线一次', close: 'K 线收盘时', minute: '每分钟一次' };

/** 从一边到了另一边。碰到就算穿过；一开始就在线上的不算 */
export function crossed(cross: Cross, was: number, wasLine: number, now: number, line: number): boolean {
  return (cross !== 'down' && was < wasLine && now >= line) || (cross !== 'up' && was > wasLine && now <= line);
}

/** 一个条件现在满不满足。at(k, back) 是 k 这条线往前数第 back 根的值，k 是数值时就是它自己 */
export function meets(r: Exclude<AlertRule, { kind: 'script' }>, at: (k: number | string, back: number) => number): boolean {
  const drawn = r.kind === 'drawing', { line, value, low: bottom, bars: count = 1 } = drawn ? { line: PRICE_LINE, value: TOP_LINE, low: LOW_LINE } : r.kind === 'price' ? { ...r, line: PRICE_LINE } : r, c = r.cross, now = at(line, 0), was = at(line, 1);
  if (isMove(c)) {
    const up = c === 'rise' || c === 'riseP', size = value as number;
    for (let i = 1; i <= count; i++) { const from = at(line, i), d = (c === 'moveP' ? Math.abs(now - from) : up ? now - from : from - now) / (c.endsWith('P') ? Math.abs(from) / 100 : 1); if (Number.isFinite(d) && d >= size) return true; }
    return false;
  }
  const top = at(value, 0); if (c === 'above') return now > top; if (c === 'below') return now < top;
  if (!isChannel(c)) return crossed(c, was, at(value, 1), now, top);
  const low = at(bottom!, 0), within = now <= top && now >= low, known = Number.isFinite(now + top + low); if (!known) return false;
  if (c === 'inside') return within; if (c === 'outside') return !within;
  const oldTop = at(value, 1), oldLow = at(bottom!, 1), before = was <= oldTop && was >= oldLow; return Number.isFinite(was + oldTop + oldLow) && within !== before && within === (c === 'enter');
}
/** 这个指标能拿来比的线。来源是别的指标时单位不同，不能和价格比 */
export const alertLines = (code: string, feed: Feed | undefined): string[] => [...(typeof feed === 'object' && !('plot' in feed && feed.main) ? [] : [PRICE_LINE]), ...(feed ? [SOURCE_LINE] : []), ...indicatorOf(code)!.lines.map(l => l.key)];
export const rulesOf = (a: Pick<AlertInput, 'rule' | 'also'>): AlertRule[] => [a.rule, ...a.also ?? []];
/** 这个条件要先跑哪份脚本，用它的哪几条线 */
export interface Piece { source: string; inputs: Script['inputs']; lines: string[]; /** 要策略的买卖信号 */ orders?: true }
export function pieceOf(r: AlertRule): Piece | undefined {
  if (r.kind === 'price' || r.kind === 'drawing') return undefined; if (r.kind === 'script') return { source: r.source, inputs: r.inputs, lines: [], ...(isOrders(r.signal) && { orders: true }) };
  if (r.kind === 'plot') return { source: r.source, inputs: r.inputs, lines: [r.line, r.value, r.low].filter((k): k is string => typeof k === 'string' && k !== PRICE_LINE) };
  let f = r.feed; while (typeof f === 'object' && 'code' in f) f = f.feed; return typeof f === 'object' && 'plot' in f ? { source: f.source, inputs: f.inputs, lines: [f.plot] } : undefined;
}
/** 要跑脚本的提醒，只在收盘后判断 */
export const needsScript = (a: Pick<AlertInput, 'rule' | 'also'>) => rulesOf(a).some(r => !!pieceOf(r));

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** any 是零和负数也行，价差才有 */
function isRule(r: AlertRule, any: boolean): boolean {
  if (!r || typeof r !== 'object') return false; if (r.every !== undefined && (!isInterval(r.every) || !['price', 'indicator'].includes(r.kind))) return false;
  if (r.kind === 'drawing') return typeof r.drawing === 'string' && /^[\w-]{1,64}$/.test(r.drawing) && typeof r.name === 'string' && r.name.length <= 100 && typeof r.tool === 'string' && canAlert(r.tool) && drawCrosses(r.tool).includes(r.cross) && (r.log === undefined || r.log === true) && (r.extend === undefined || isLine(r.tool) && EXTENDS.includes(r.extend))
    && Array.isArray(r.points) && r.points.length === DRAWING_POINTS[r.tool] && r.points.every(p => finite(p?.time) && finite(p?.value));
  if (r.kind !== 'script') {
    if (!Object.hasOwn(CROSS_LABEL, r.cross)) return false;
    if (isMove(r.cross) ? !finite(r.value) || r.value <= 0 || !Number.isInteger(r.bars) || r.bars! < 1 || r.bars! > MAX_MOVE_BARS : isChannel(r.cross) ? r.low === undefined || r.low === r.value || finite(r.value) && finite(r.low) && r.low > r.value : false) return false;
  }
  if (r.kind === 'price') return finite(r.value) && (any || r.value > 0) && (!isChannel(r.cross) || finite(r.low) && (any || r.low > 0));
  if (r.kind === 'indicator') {
    const d = indicatorOf(r.code), fed = !!d && !d.needs && (r.feed === undefined || canFeed(r.code) && isFeed(r.feed)), lines = fed ? alertLines(r.code, r.feed) : undefined;
    const target = (v: unknown) => finite(v) || (typeof v === 'string' && lines!.includes(v) && v !== r.line);
    return !!d && !!lines && (r.every === undefined || !pieceOf(r)) && Array.isArray(r.params) && r.params.length === d.params.length && d.params.every((p, i) => paramOk(p, r.params[i]))
      && lines.includes(r.line) && target(r.value) && (!isChannel(r.cross) || target(r.low));
  }
  if ((r.kind !== 'script' && r.kind !== 'plot') || typeof r.name !== 'string' || r.name.length > 200 || !isScript({ id: 'x', source: r.source, inputs: r.inputs, on: true, hidden: false })) return false;
  if (r.kind === 'script') return typeof r.signal === 'string' && r.signal.length <= 200;
  const names = r.names, known = (k: unknown) => typeof k === 'string' && (k === PRICE_LINE ? r.main : Object.hasOwn(names, k)), target = (v: unknown) => finite(v) || known(v) && v !== r.line;
  return typeof r.main === 'boolean' && !!names && typeof names === 'object' && !Array.isArray(names) && Object.keys(names).length <= 3 && Object.entries(names).every(e => e.every(isLineName)) && known(r.line) && target(r.value) && (!isChannel(r.cross) || target(r.low));
}
/** 画线能用的几种方式 */
export const drawCrosses = (tool: DrawingTool): readonly Cross[] => isZone(tool) ? ['enter', 'exit', 'inside', 'outside'] : ['any', 'up', 'down', 'above', 'below'];
/** 这个条件能不能拿去盯整张表。每个品种价格不同，固定的价格和画线没有意义；脚本太慢 */
export const fitsList = (r: AlertRule) => r.kind === 'price' ? isMove(r.cross) && r.cross.endsWith('P') : r.kind === 'indicator' && !pieceOf(r);
/** 只看价格有没有穿过一个固定的高度，和周期没有关系 */
export const isTimeless = (r: AlertRule) => (r.kind === 'price' || r.kind === 'drawing' && isFlat(r.tool)) && isEvent(r.cross) && !isChannel(r.cross);
export function isAlertInput(v: unknown): v is AlertInput {
  const a = v as AlertInput;
  return !!a && typeof a === 'object' && typeof a.id === 'string' && /^[\w-]{1,64}$/.test(a.id) && typeof a.symbol === 'string' && a.symbol.length <= 500 && isInterval(a.interval)
    && Object.hasOwn(WHEN_LABEL, a.when) && (a.until === undefined || finite(a.until)) && typeof a.note === 'string' && a.note.length <= MAX_MESSAGE && (a.name === undefined || typeof a.name === 'string' && a.name.length <= 100) && (a.also === undefined || Array.isArray(a.also) && a.also.length < MAX_CONDITIONS && a.rule?.kind !== 'script' && a.also.every(r => r?.kind !== 'script' && isRule(r, isSpread(a.symbol)))) && typeof a.sound === 'boolean' && (a.tone === undefined || isTone(a.tone)) && (a.seconds === undefined || [...TONE_SECONDS, 1, 2].includes(a.seconds)) && [a.desktop, a.popup, a.away].every(v => v === undefined || typeof v === 'boolean') && (a.hours === undefined || Object.hasOwn(HOURS_LABEL, a.hours)) && typeof a.on === 'boolean' && isRule(a.rule, isSpread(a.symbol)) && (a.list === undefined || isListId(a.list) && rulesOf(a).every(fitsList));
}

/** 数字加上千位逗号，小数位照原样 */
export const comma = (v: number) => { const [whole, rest] = (Math.abs(v) >= 1e21 ? String(v) : v.toLocaleString('en-US', { maximumFractionDigits: 12, useGrouping: false })).split('.'); return whole!.replace(/\B(?=(\d{3})+$)/g, ',') + (rest ? `.${rest}` : ''); };
/** 固定小数位，加千位逗号 */
export const priceText = (v: number, digits: number) => { const [whole, rest] = v.toFixed(digits).split('.'); return whole!.replace(/\B(?=(\d{3})+$)/g, ',') + (rest ? `.${rest}` : ''); };
/** 条件写成一句话 */
export const ruleText = (r: AlertRule) => [r.every, ...sentence(r)].filter(Boolean).join(' ');
/** 看的是哪条线，比如 RSI 14 */
export const ruleLine = (r: AlertRule) => sentence(r)[0];
function sentence(r: AlertRule): [who: string, how: string] {
  if (r.kind === 'script') return [isOrders(r.signal) ? `${r.name}：策略${ORDER_SIGNALS[r.signal]}` : r.signal ? `${r.name}：${r.signal}` : `${r.name}：脚本里的 alert()`, ''];
  if (r.kind === 'drawing') return ['价格', { enter: `进入“${r.name}”`, exit: `离开“${r.name}”`, inside: `在“${r.name}”里面`, outside: `在“${r.name}”外面` }[r.cross as string] ?? `${CROSS_LABEL[r.cross]}“${r.name}”${isFlat(r.tool) ? `（${r.points[0]!.value}）` : ''}`];
  const how = (value: string, low: string) => isMove(r.cross) ? `${r.bars} 根 K 线内${CROSS_LABEL[r.cross].replace(' %', '')} ${value}${r.cross.endsWith('P') ? '%' : ''}` : isChannel(r.cross) ? `${CROSS_LABEL[r.cross]} ${low} 到 ${value}` : `${CROSS_LABEL[r.cross]} ${value}`;
  if (r.kind === 'price') return ['价格', how(comma(r.value), comma(r.low ?? 0))];
  if (r.kind === 'plot') { const own = (k: number | string) => typeof k === 'number' ? String(k) : k === PRICE_LINE ? '价格' : r.names[k] ?? k; return [own(r.line), how(own(r.value), r.low === undefined ? '' : own(r.low))]; }
  const d = indicatorOf(r.code)!, line = (k: number | string) => {
    if (typeof k === 'number') return String(k);
    if (k === PRICE_LINE) return '价格'; if (k === SOURCE_LINE) return feedPath(r.feed!);
    const name = lineName(d.lines.find(l => l.key === k)!, r.params); return name.startsWith(r.code) ? name : `${r.code} ${name}`;
  };
  if (r.feed) {
    // 来源没写在句子里时才补在后面
    const seen = [r.line, r.value, r.low].includes(SOURCE_LINE), own = (k: number | string) => { if (typeof k === 'number' || k.startsWith('$')) return line(k); const l = d.lines.length > 1 ? lineName(d.lines.find(x => x.key === k)!, r.params) : '', base = [r.code, ...r.params].join(' '); return !l ? base : l.startsWith(r.code) ? l : `${base} ${l}`; };
    return [own(r.line), `${how(own(r.value), r.low === undefined ? '' : own(r.low))}${seen ? '' : `（算在 ${feedPath(r.feed)} 上）`}`];
  }
  return [line(r.line), `${how(line(r.value), r.low === undefined ? '' : line(r.low))}${r.params.length && !d.lines.some(l => l.named !== undefined) ? `（${r.params.join('、')}）` : ''}`];
}

/** 几个条件连成一句话 */
export const alertText = (a: Pick<AlertInput, 'rule' | 'also'>) => rulesOf(a).map(ruleText).join('，并且 ');

/** 消息里能写的占位符，触发时换成当时的内容 */
export const PLACEHOLDERS = { ticker: '代码', exchange: '交易所', interval: '周期', time: '这根 K 线的时间', timenow: '触发时间', open: '开盘价', high: '最高价', low: '最低价', close: '现价', volume: '成交量' } as const;

/** 盯策略的买卖，不是脚本里写的提醒。开头的 @ 不会和标题重复 */
export const ORDER_SIGNALS = { '@any': '买入或卖出', '@buy': '只看买入（开多、平空）', '@sell': '只看卖出（开空、平多）' } as const;
export const isOrders = (signal: string): signal is keyof typeof ORDER_SIGNALS => Object.hasOwn(ORDER_SIGNALS, signal);

/** 脚本里能选的提醒：alertcondition() 的标题，以及有没有 alert() */
export function signalsOf(source: string): { titles: string[]; any: boolean; /** 是策略，有买卖信号 */ orders: boolean } {
  // 逐字读，跳过注释和引号里的内容
  const titles: string[] = []; let any = false, orders = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i]!;
    if (c === '/' && source[i + 1] === '/') { while (i < source.length && source[i] !== '\n') i++; continue; }
    if (c === '"' || c === "'") { i = endOf(source, i); continue; }
    if (!/[A-Za-z_]/.test(c)) continue;
    const word = /^[A-Za-z_][\w.]*/.exec(source.slice(i, i + 80))![0]; i += word.length - 1;
    if (word !== 'alert' && word !== 'alertcondition' && word !== 'strategy') continue;
    const open = /^\s*\(/.exec(source.slice(i + 1, i + 40)); if (!open) continue;
    if (word === 'alert') { any = true; continue; } if (word === 'strategy') { orders = true; continue; }
    const args = argsOf(source, i + 1 + open[0].length), named = args.map(a => /^\s*title\s*=(?!=)([\s\S]*)$/.exec(a)?.[1]).find(x => x !== undefined);
    const raw = named ?? (args[1] && !/^\s*\w+\s*=(?!=)/.test(args[1]) ? args[1] : undefined), title = raw && /^\s*(["'])([\s\S]*)\1\s*$/.exec(raw)?.[2]?.replace(/\\(.)/g, '$1');
    if (title && !titles.includes(title)) titles.push(title);
  }
  return { titles, any, orders };
}
function endOf(s: string, i: number) { const q = s[i]; for (i++; i < s.length && s[i] !== q && s[i] !== '\n'; i++) if (s[i] === '\\') i++; return i; }
function argsOf(s: string, i: number): string[] {
  const out: string[] = []; let from = i, depth = 0;
  for (; i < s.length; i++) {
    const c = s[i]!;
    if (c === '"' || c === "'") i = endOf(s, i);
    else if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) { if (!depth--) { out.push(s.slice(from, i)); break; } }
    else if (c === ',' && !depth) { out.push(s.slice(from, i)); from = i + 1; }
  }
  return out;
}
