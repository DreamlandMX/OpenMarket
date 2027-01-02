/* 模拟账户跟着策略买卖时，从引擎里取的东西：最后一根真实 K 线收盘时，手里有什么、下一根开盘要做什么、挂着什么。
   不看回测面板的成交列表，那里把强制平掉的并回了原来的交易；也不接假的 K 线。字段名是 PineTS 内部的，升级时要重新核对 */
/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

/** 策略手里的一批 */
export interface Lot { key: string; id: string; side: 1 | -1; size: number; price: number; time: number }
export interface Follow {
  /** 最后一根的开盘时间和收盘价 */ time: number; close: number; /** 第一根 */ from: number; bars: number; /** 策略自己的资金 */ equity: number; /** 这一笔从哪根开始的，空仓时没有 */ trade?: number; lots: Lot[];
  /** 下一根要开的，和挂着等价格的 */ entries: { id: string; side: 1 | -1; qty: number; type: 'market' | 'limit' | 'stop'; price?: number }[];
  /** 下一根一开盘就全平的，from 空着是全部 */ exits: { from: string }[];
  /** 止损和止盈，from 空着是全部 */ guards: { from: string; stop?: number; take?: number }[];
  /** 取不准、要等收盘后看结果的有哪几种 */ slow: string[]; /** 同一边最多几批 */ most: number; /** 最近平掉的几批是什么价 */ done: { key: string; price: number }[]; /** 缺了什么数据，不空就不能用 */ missing: string[];
}

const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : undefined;
/** 每根算完记一次，才知道这一笔是从哪根开始的。平了又开同一边的，是新的一笔 */
export class Trades {
  #side = 0; #ids = new Set<string>(); start: number | undefined;
  note(s: Any, time: number) {
    const side = Math.sign(s.position_size) || 0, ids = new Set<string>((s.opentrades as Any[]).map(t => `${t.entry_id} ${t.entry_bar_index}`));
    if (!side || !ids.size) this.start = undefined; else if (side !== this.#side || ![...ids].some(i => this.#ids.has(i))) this.start = time; this.#side = side; this.#ids = ids;
  }
}

/** 写在代码里就知道取不准的 */
const SLOW: [RegExp, string][] = [[/\bstrategy\.risk\./, '风险规则产生的单子'], [/\bcalc_on_order_fills\s*=\s*true/, '成交后马上重算'], [/\bcalc_on_every_tick\s*=\s*true/, '盘中重算'], [/\bprocess_orders_on_close\s*=\s*true/, '收盘时就成交'], [/\bstrategy\.order\s*\(/, 'strategy.order 下的单'], [/\boca_(?:name|type)\s*=/, '互相取消的单子'], [/\btrail_(?:points|price|offset)\s*=/, '移动止损'], [/\bstrategy\.exit\s*\([^\n]*\b(?:profit|loss)\s*=/, '按跳数写的止盈止损'], [/\b(?:qty_percent)\s*=/, '分批平仓']];
export const slowKinds = (source: string) => { const code = source.replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, '""').replace(/\/\/.*$/gm, ''); return SLOW.flatMap(([re, name]) => re.test(code) ? [name] : []); };

export function followOf(s: Any, trades: Trades, times: number[], close: number, source: string, missing: string[]): Follow {
  const slow = new Set(slowKinds(source)), lots = new Map<string, Lot>(), entries: Follow['entries'] = [], exits: Follow['exits'] = [], guards: Follow['guards'] = [];
  for (const t of s.opentrades as Any[]) { const time = times[t.entry_bar_index] ?? t.entry_time, key = `${t.entry_id}@${time}`, had = lots.get(key), size = Math.abs(t.size); if (!(size > 0)) continue; if (had) { had.price = (had.price * had.size + t.entry_price * size) / (had.size + size); had.size += size; } else lots.set(key, { key, id: String(t.entry_id), side: t.size > 0 ? 1 : -1, size, price: t.entry_price, time }); }
  const risky = Object.keys(s.risk_rules ?? {}).some(k => s.risk_rules[k] !== undefined);
  for (const o of s.pending_orders as Any[]) {
    if (o.status !== 'pending') continue; const limit = num(o.limit), stop = num(o.stop), hops = [o.profit, o.loss].some(v => num(v) !== undefined), trail = [o.trail_price, o.trail_points, o.trail_offset].some(v => num(v) !== undefined);
    if (o.category === 'exit') {
      const from = typeof o.from_entry === 'string' ? o.from_entry : '', part = num(o.qty_percent) !== undefined && o.qty_percent < 100 || num(o.qty) !== undefined && o.qty > 0;
      if (part) { slow.add('分批平仓'); continue; } if (hops) slow.add('按跳数写的止盈止损'); if (trail) slow.add('移动止损');
      if (limit === undefined && stop === undefined) { if (!hops && !trail) exits.push({ from }); continue; }
      if (guards.some(g => g.from === from)) { slow.add('分批平仓'); continue; } guards.push({ from, ...(stop !== undefined && { stop }), ...(limit !== undefined && { take: limit }) });
    } else if (o.category === 'entry' && !risky) {
      if (o.oca_name) { slow.add('互相取消的单子'); continue; } if (limit !== undefined && stop !== undefined) { slow.add('到价再挂的限价单'); continue; }
      const qty = num(o._base_qty) ?? num(o.qty); if (!(qty! > 0)) continue; entries.push({ id: String(o.id), side: o.direction > 0 ? 1 : -1, qty: qty!, type: limit !== undefined ? 'limit' : stop !== undefined ? 'stop' : 'market', ...(limit ?? stop) !== undefined && { price: (limit ?? stop)! } });
    } else slow.add(risky ? '风险规则产生的单子' : 'strategy.order 下的单');
  }
  const most = typeof s.config.pyramiding === 'function' ? s.config.pyramiding() : s.config.pyramiding;
  return { time: times.at(-1)!, close, from: times[0]!, bars: times.length, equity: s.equity, ...(trades.start !== undefined && { trade: trades.start }), lots: [...lots.values()], entries, exits, guards, slow: [...slow], done: (s.closedtrades as Any[]).slice(-20).map(t => ({ key: `${t.entry_id}@${times[t.entry_bar_index] ?? t.entry_time}`, price: t.exit_price })), most: Math.max(1, Number(most) || 1), missing };
}
