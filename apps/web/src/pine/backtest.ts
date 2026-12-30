import type { Backtest, Deal, Input } from './result.ts';

/* 把 PineTS 的成交和统计整理成固定的格式。这里不能引入 pinets，页面也要用 */
type Any = Record<string, any>;
/** 回测固定用最近这么多根，拖动图表不会改变结果 */
export const BARS = 10_000;
export const isStrategy = (source: string) => /^[ \t]*strategy[ \t]*\(/m.test(source);
const text = (v: unknown) => typeof v === 'string' ? v : '';
const finite = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : undefined;

/** 回测设置和脚本参数存在一起，名字前面加 @，不会和变量名重复 */
const SETTINGS = [
  { name: 'initial_capital', type: 'float', title: '本金', min: 1 },
  { name: 'default_qty_type', type: 'string', title: '每次下单', options: ['fixed', 'cash', 'percent_of_equity'], names: ['固定数量', '固定金额', '资金的百分比'], tooltip: '脚本下单时自己写了数量的，以脚本为准' },
  { name: 'default_qty_value', type: 'float', title: '下单量', min: 0 },
  { name: 'commission_type', type: 'string', title: '手续费算法', options: ['percent', 'cash_per_contract', 'cash_per_order'], names: ['按成交金额的百分比', '每一份收固定金额', '每次成交收固定金额'] },
  { name: 'commission_value', type: 'float', title: '手续费（% 或美元，看上一行）', min: 0, tooltip: '开仓和平仓各收一次。按百分比时，填 0.1 就是 0.1%' },
  { name: 'slippage', type: 'int', title: '滑点（几个最小价位）', min: 0, max: 100_000, tooltip: '成交价比理想价格差几个最小价位' },
] as const;
const good = (s: typeof SETTINGS[number], v: unknown) => 'options' in s ? (s.options as readonly unknown[]).includes(v) : typeof v === 'number' && Number.isFinite(v) && v >= s.min && v <= ('max' in s ? s.max : 1e15) && (s.type !== 'int' || Number.isInteger(v));
/** 改过的设置，运行时盖过脚本里写的 */
export const overridesOf = (saved: Record<string, unknown>): Record<string, unknown> => Object.fromEntries(SETTINGS.flatMap(s => good(s, saved[`@${s.name}`]) ? [[s.name, saved[`@${s.name}`]]] : []));
/** config 是实际用的设置，declared 是脚本里写的 */
export function settingsOf(config: Any, declared: Any, saved: Record<string, unknown>): Input[] {
  const mine = overridesOf(saved);
  return SETTINGS.map(s => {
    const own = s.name in mine, defval = own ? declared[s.name] : typeof config[s.name] === 'function' ? config[s.name]() : config[s.name];
    return { key: `@${s.name}`, type: s.type, title: s.title, group: '回测设置', tooltip: 'tooltip' in s ? s.tooltip : '', value: own ? mine[s.name] : defval, defval, ...('options' in s && { options: [...s.options], names: [...s.names] }), ...('min' in s && { min: s.min }), ...('max' in s && { max: s.max }) };
  });
}

/** 钱不够付手续费和浮亏时，引擎会强制平掉一点点。那不是一笔交易，并回原来那一笔，不然笔数和胜率都会被带偏 */
const CALL = 'Margin call';
export function joinCalls(all: readonly Deal[]): Deal[] {
  if (!all.some(d => d.exitName === CALL)) return [...all];
  const key = (d: Deal) => `${d.buy} ${d.name} ${d.entryAt} ${d.entry}`, homes = new Map<string, Deal>(), out: Deal[] = [];
  for (const d of all) if (d.exitName !== CALL) { const own = { ...d }; if (!homes.has(key(d))) homes.set(key(d), own); out.push(own); }
  for (const d of all) if (d.exitName === CALL) {
    const home = homes.get(key(d)); if (!home) { const own = { ...d, exitName: '保证金不够，被强制平仓' }; homes.set(key(d), own); out.push(own); continue; }
    home.size += d.size; home.profit += d.profit; home.fee += d.fee; home.percent = home.profit / Math.abs(home.entry * home.size) * 100;
    // 全是被强制平掉的，就算到最后那一次
    if (home.exitAt !== undefined && d.exitAt! > home.exitAt) Object.assign(home, { exit: d.exit, exitAt: d.exitAt, exitTime: d.exitTime });
  }
  return out.sort((a, b) => Number(a.exitAt === undefined) - Number(b.exitAt === undefined) || (a.exitAt ?? 0) - (b.exitAt ?? 0));
}
/** 脚本下单时自己写了数量，改“每次下单”没有用 */
export const ownQty = (source: string) => /strategy\.(?:entry|order)\s*\([^\n]*?(?:\bqty\s*=|,\s*strategy\.(?:long|short)\s*,(?!\s*\w+\s*=))/.test(source);
/** 每次只用了本金的很小一部分，盈亏看着就像没有。返回一般买多少、占百分之几；正常的是 undefined */
export function tinyBet(b: Pick<Backtest, 'deals' | 'capital'>): { size: number; share: number } | undefined {
  const all = b.deals.map(d => ({ size: d.size, share: Math.abs(d.entry * d.size) / b.capital * 100 })).sort((x, y) => x.share - y.share), mid = all[all.length >> 1]; return mid && mid.share < 20 ? mid : undefined;
}
/** 给手续费留 1% */
export const WHOLE = { '@default_qty_type': 'percent_of_equity', '@default_qty_value': 99 } as const;

/** equity 是每根 K 线收盘时的资金，bars 是每根 K 线的开盘时间 */
export function backtestOf(s: Any, equity: number[], times: number[], close: number): Backtest {
  const deal = (t: Any, open: boolean): Deal => {
    const buy = t.size > 0, size = Math.abs(t.size), fee = finite(t.commission) ?? 0, profit = open ? (close - t.entry_price) * t.size - fee : t.profit;
    return { buy, name: text(t.entry_comment) || text(t.entry_id), size, entry: t.entry_price, entryAt: t.entry_bar_index, entryTime: times[t.entry_bar_index] ?? t.entry_time,
      ...(!open && { exitName: text(t.exit_comment) || text(t.exit_id), exit: t.exit_price, exitAt: t.exit_bar_index, exitTime: times[t.exit_bar_index] ?? t.exit_time }), profit, percent: profit / Math.abs(t.entry_price * size) * 100, fee };
  };
  const deals = joinCalls([...(s.closedtrades as Any[]).map(t => deal(t, false)), ...(s.opentrades as Any[]).map(t => deal(t, true))]), closed = deals.filter(d => d.exit !== undefined), open = deals.filter(d => d.exit === undefined), capital = s.initial_capital as number;
  const line = Float64Array.from(equity); if (line.length) line[line.length - 1] = capital + s.netprofit + s.openprofit;
  const joined = deals.length < s.closedtrades.length + s.opentrades.length, sum = (all: Deal[], way: 1 | -1) => all.reduce((n, d) => n + Math.max(0, d.profit * way), 0);
  const has = closed.length + open.length > 0;
  return {
    capital, currency: text(s.account_currency), net: s.netprofit, open: s.openprofit, gross: joined ? sum(closed, 1) : s.grossprofit, loss: joined ? sum(closed, -1) : Math.abs(s.grossloss), drawdown: s.max_drawdown, drawdownPercent: s.max_drawdown_percent_value,
    wins: joined ? closed.filter(d => d.profit > 0).length : s.wintrades, losses: joined ? closed.filter(d => d.profit < 0).length : s.losstrades, evens: joined ? closed.filter(d => d.profit === 0).length : s.eventrades, fees: [...closed, ...open].reduce((a, d) => a + d.fee, 0), free: !(Number(s.config.commission_value) > 0) && !(Number(s.config.slippage) > 0),
    ...(has && { hold: finite(s.buy_and_hold_pnl), holdPercent: finite(s.buy_and_hold_per_gain) }), from: times[0] ?? 0, to: times.at(-1) ?? 0, bars: times.length, times: Float64Array.from(times), equity: line, deals,
  };
}

/**
 * 策略在 at 这根 K 线上的买卖信号。后面接了一根假的 K 线，让等着开盘成交的单子成交，才知道哪些真的会成交。
 * 这根开盘成交的，上一根收盘时已经报过了；碰到止盈止损价才成交的，在这根报。
 */
export function ordersOf(deals: readonly Deal[], waiting: readonly boolean[], at: number, open: number, slip: number): { buy: boolean; text: string }[] {
  const out: { buy: boolean; text: string }[] = [], put = (i: number, price: number, buy: boolean, what: string, name: string) => {
    const next = i === at + 1; if (next ? !waiting[at] : i !== at || !!waiting[at - 1] && Math.abs(price - open) <= slip) return;
    const text = `${what}${name ? ` ${name}` : ''}，${next ? '下一根开盘成交' : `成交价 ${+price.toPrecision(10)}`}`; if (!out.some(o => o.text === text)) out.push({ buy, text });
  };
  for (const d of deals) { if (d.exit !== undefined) put(d.exitAt!, d.exit, !d.buy, d.buy ? '平多' : '平空', d.exitName ?? ''); put(d.entryAt, d.entry, d.buy, d.buy ? '开多' : '开空', d.name); }
  return out;
}

/** 图上的一个箭头。分批平仓会把同一次开仓拆成几行，这里合回一个 */
export interface Fill { at: number; buy: boolean; price: number; size: number; name: string; /** 平仓时才有 */ profit?: number }
const made = new WeakMap<Backtest, Fill[]>();
export function fillsOf(b: Backtest): Fill[] {
  let out = made.get(b); if (out) return out;
  const all = new Map<string, Fill>();
  const add = (at: number, buy: boolean, price: number, size: number, name: string, profit?: number) => {
    const key = `${at} ${buy} ${price} ${profit === undefined} ${name}`, f = all.get(key);
    if (!f) all.set(key, { at, buy, price, size, name, ...(profit !== undefined && { profit }) }); else { f.size += size; if (profit !== undefined) f.profit! += profit; }
  };
  for (const d of b.deals) { add(d.entryAt, d.buy, d.entry, d.size, d.name); if (d.exit !== undefined) add(d.exitAt!, !d.buy, d.exit, d.size, d.exitName!, d.profit); }
  // 同一根里先画平仓，再画开仓
  out = [...all.values()].sort((a, c) => a.at - c.at || Number(a.profit === undefined) - Number(c.profit === undefined));
  made.set(b, out); return out;
}
