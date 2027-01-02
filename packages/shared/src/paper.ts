import { usSession } from './usmarket.ts';
import { KEY_HOUSES, type Instrument, type KeyId, type SymbolId } from './types.ts';

/* 模拟交易：虚拟的钱，真的行情。这里全是纯计算，同样的输入一定得到同样的结果，不联网也不存东西。
   两条总规则：账对不上就停下来，不猜；宁可少赚，也不记一笔实际上拿不到的利润。 */

export const PAPER_START = 10_000, PAPER_FEE = 0.0005, PAPER_SLIP = 0.0002;
/** 开仓最少多少美元。平仓、止损和强制平仓不受限制 */
export const PAPER_MIN = 1;
/** 下单时看到的价，和成交时差这么多就不成交 */
export const PAPER_DRIFT = 0.01;
export const PAPER_RUNS = 2, PAPER_BLOCK = 200, PAPER_SLOTS = 11;
/** 手动账户最多几个；委托和日志一块放几条、最多几块；平完的交易一块放几笔、最多几块 */
export const PAPER_HANDS = 5, PAPER_NOTES = 50, PAPER_NOTE_SLOTS = 11, PAPER_DEALS = 200, PAPER_DEAL_BLOCKS = 50;
/** 电脑会做到哪一代的指令。手机看它决定显示什么 */
export const PAPER_DOES = 2;

/** 1 是做多或买入，-1 是做空或卖出 */
export type PaperSide = 1 | -1;
/** 为什么成交 */
export type PaperWhy = 'hand' | 'script' | 'stop' | 'take' | 'broke' | 'end';
/** live 实时成交；late 停机后补的；guess 数据不全，按不利的算 */
export type PaperHow = 'live' | 'late' | 'guess';

export interface PaperPosition {
  id: string; /** 从空仓到平完算一笔，同一笔里的各批一样 */ group: string; symbol: SymbolId; side: PaperSide; qty: number; /** 平均开仓价 */ price: number; at: number;
  /** 最近的成交价 */ last: number; stop?: number; take?: number;
  /** 还没摊到平仓里的开仓手续费 */ fee: number; /** 这一批已经平掉的部分赚了多少 */ made: number; /** 开仓以后拆过股，一股变成了几股 */ split?: number;
}
export interface PaperOrder {
  id: string; symbol: SymbolId; side: PaperSide; type: 'market' | 'limit' | 'stop'; qty: number;
  /** 挂的价格。市价单是下单时的价，用来占资金 */ price: number; at: number; until?: number; stop?: number; take?: number; group?: string;
  /** 有它就是平仓单，只会减少这一批 */ pos?: string; why: PaperWhy; /** 给人看的编号 */ no?: number;
}
export interface PaperFill {
  n: number; symbol: SymbolId; /** 1 是买，-1 是卖 */ side: PaperSide; qty: number; price: number; fee: number; at: number; why: PaperWhy; how: PaperHow; open: boolean; pos: string; group: string;
  /** 平仓时，扣掉来回手续费后赚了多少 */ profit?: number; entry?: number; /** 策略自己算的成交价，只拿来比 */ theory?: number; note?: string;
  /** 成交以后的余额。以前的版本没有存，启动时补上 */ balance?: number; /** 是哪张委托，和它的编号 */ order?: string; no?: number; /** 这一批到这时一股已经变成几股 */ split?: number;
}
/** 结束了的委托。done 成交；part 成交一部分；cancel 撤掉；late 过期；no 被拒；lost 当时没有记原因 */
export type PaperState = 'done' | 'part' | 'cancel' | 'late' | 'no' | 'lost';
export interface PaperPast {
  /** 第几条记录，和日志一起数 */ n: number; no: number; id: string; symbol: SymbolId; side: PaperSide; /** loss、take、broke 是持仓自己的止损、止盈和强制平仓 */ type: PaperOrder['type'] | 'loss' | 'take' | 'broke'; qty: number; price?: number; stop?: number; take?: number;
  at: number; end: number; state: PaperState; /** 平均成交价 */ paid?: number; done?: number; fee?: number; why?: string; /** 只减少持仓 */ close?: boolean;
}
/** 做过什么。一句话由页面按语言写 */
export interface PaperLog {
  n: number; at: number; do: 'sent' | 'fill' | 'gone' | 'guard' | 'limits' | 'lock' | 'goal' | 'open' | 'name' | 'reset' | 'away' | 'start' | 'pause' | 'resume' | 'end' | 'halt' | 'thaw' | 'split';
  symbol?: SymbolId; side?: PaperSide; qty?: number; price?: number; type?: PaperPast['type']; state?: PaperState; open?: boolean; made?: number; stop?: number | null; take?: number | null; limits?: PaperLimits; text?: string;
}
/** 每日限额，美元或次数。goal 只提醒，别的碰到了当天不能再开仓 */
export interface PaperLimits { goal?: number; loss?: number; drop?: number; deals?: number; streak?: number }
export type PaperLock = 'loss' | 'drop' | 'deals' | 'streak';
/** 这个交易日。lost、fell、lose 是今天最糟的时候，涨回来也不变小 */
export interface PaperDay { date: string; equity: number; peak: number; deals: number; /** 现在连亏几次 */ streak: number; lost: number; fell: number; lose: number; locked?: PaperLock; goal?: boolean; /** 换天以前的那一天。时钟跳错了又调回来，接着那天的算 */ was?: PaperDay }
/** 账户跟着跑的策略 */
export interface PaperRun {
  name: string; script: string; source: string; inputs: Record<string, unknown>; symbol: SymbolId; interval: string; /** 从哪根 K 线算起，开始以后不变 */ from: number;
  state: 'on' | 'paused' | 'halted'; /** 为什么停着 */ why?: string; /** 算过的最后一根 */ bar?: number; /** 算一次多久，毫秒 */ took?: number;
  links: PaperLink[]; /** 这一笔不跟了，等下一笔 */ skip?: string; /** 取不准、要等收盘后才处理的单子 */ slow: string[]; /** 开始时的价格，和一直拿着不动比 */ hold: number; /** 每一笔用多少钱，1 是全部。没写就照策略自己的比例 */ use?: number; /** 上一次看到、没有跟的开仓单 */ next?: string[]; /** 用户停掉的，不能再继续 */ ended?: boolean;
}
/** 策略的一批和账户的一批怎么对应 */
export interface PaperLink { /** 策略那一批 */ lot: string; group: string; /** 策略现在还有多少 */ size: number; /** 账户的哪一批，没有跟上就空着 */ pos?: string; /** 先按指令开了，还没在策略里看到 */ early?: boolean; /** 开仓和平仓是第几笔成交，等知道策略的价了再补上 */ into?: number; out?: number }
export interface PaperAccount {
  id: string; name: string; made: number; start: number; /** 本金加上已经实现的盈亏，减去手续费 */ balance: number; fee: number; slip: number;
  /** 每次变化加一 */ seq: number; /** 成交了多少笔 */ count: number; positions: PaperPosition[]; orders: PaperOrder[];
  peak: number; /** 最大回撤，0.1 是 10% */ worst: number; fees: number; trades: number; wins: number; /** 停着不开新仓，写着为什么 */ halted?: string; run?: PaperRun;
  /** 重置以前最早的那个账户，日记按它分 */ root?: string; limits?: PaperLimits; day?: PaperDay; /** 委托编到几号了 */ nos?: number; /** 委托和日志记到第几条了 */ notes?: number; /** 从以前的版本升级上来的：撤单、被拒和操作从什么时候开始记 */ since?: number;
}

const r8 = (v: number) => Math.round(v * 1e8) / 1e8;
/** 按这个品种的最小数量往下取整 */
export const paperQty = (v: number, digits: number) => { const k = 10 ** Math.min(8, Math.max(0, digits)); return Math.floor(v * k * (1 + 1e-12) + 1e-9) / k; };
export const newPaper = (id: string, name: string, now: number, set: { start?: number; fee?: number; slip?: number } = {}): PaperAccount => { const start = set.start ?? PAPER_START; return { id, name, made: now, start, balance: start, fee: set.fee ?? PAPER_FEE, slip: set.slip ?? PAPER_SLIP, seq: 0, count: 0, positions: [], orders: [], peak: start, worst: 0, fees: 0, trades: 0, wins: 0 }; };

const gain = (p: PaperPosition, price = p.last) => p.side * p.qty * (price - p.price);
/** 一张开仓单最多要花多少 */
const needs = (a: PaperAccount, o: PaperOrder, qty = o.qty) => o.pos || a.run && o.type !== 'market' ? 0 : qty * o.price * (1 + (o.type === 'limit' ? 0 : a.slip)) * (1 + a.fee);
/** 手动账户里和这张单方向相反的持仓：先平掉它，多出来的才开新仓 */
const facing = (a: PaperAccount, o: { symbol: SymbolId; side: PaperSide; pos?: string }) => a.run || o.pos ? undefined : a.positions.find(p => p.symbol === o.symbol && p.side !== o.side);
/** 挂着的单一共占多少钱。用来平掉反方向持仓的那部分不占 */
function holds(a: PaperAccount): number { const left = new Map<string, number>(); return a.orders.reduce((n, o) => { const p = facing(a, o); if (!p) return n + needs(a, o); const had = left.get(p.id) ?? p.qty, mine = Math.min(had, o.qty); left.set(p.id, had - mine); return n + needs(a, o, o.qty - mine); }, 0); }
/** equity 是现在值多少，free 是还能拿来开仓的 */
export function paperMoney(a: PaperAccount): { equity: number; used: number; held: number; free: number; floating: number } {
  let used = 0, floating = 0, risk = 0; for (const p of a.positions) { const g = gain(p); used += p.qty * p.price; floating += g; if (p.side < 0) risk += Math.min(0, g); }
  const held = holds(a); return { equity: r8(a.balance + floating), used: r8(used), held: r8(held), free: Math.max(0, r8(a.balance - used - held + risk)), floating: r8(floating) };
}

/** 美元计价，又有实时一分钟成交价的才能做。返回为什么不行 */
const TRADES = new Set(['binance', 'binancef', 'bitget', 'bybit', 'okx', 'mexc', 'coinbase', 'coinbasef', 'kraken', 'gemini', 'htx', 'deribit', 'hl', 'us']), DOLLARS = new Set(['USD', 'USDT', 'USDC', 'FDUSD', 'TUSD', 'BUSD', 'DAI', 'PYUSD', 'USD1', 'RLUSD', 'USDE']);
export function paperBar(i: Pick<Instrument, 'id' | 'kind' | 'code' | 'underlying' | 'marked' | 'legs'>, via?: KeyId): string | undefined {
  const house = i.id.slice(0, i.id.indexOf(':'));
  if (i.legs || i.kind === 'ratio' || i.kind === 'spread' || i.kind === 'calc' || i.kind === 'share') return '比值、价差和算式不是能买卖的东西';
  if (i.marked || house === 'gate') return '这里显示的是标记价，不是成交价，换一家的同名品种试试';
  if (i.kind === 'index') return '指数本身不能买卖，可以用它的永续合约';
  if (i.kind === 'future') return '第一版还不能模拟交易所的期货';
  if (i.kind === 'otc' || i.kind === 'fx-perp') return '第一版还不能模拟外汇';
  if (!TRADES.has(house)) return '这家没有实时的成交价，不能模拟';
  if (i.kind === 'crypto-spot' && !DOLLARS.has(i.code.split('/')[1] ?? '')) return '只能模拟用美元或美元稳定币计价的';
  if (/HKD$/.test(i.underlying)) return '只能模拟用美元或美元稳定币计价的';
  if (house === 'us') { const h = KEY_HOUSES.find(k => k.id === via); if (!h) return '美股正股要先填一家数据商的密钥，也可以用同名的永续合约'; if (h.pace === 'close') return `${h.name} 收盘后才更新，不能拿来模拟成交`; }
  return undefined;
}
/** 这时候能不能成交。正股只在盘中 */
export const paperOpen = (i: Pick<Instrument, 'kind'>, at: number) => i.kind !== 'stock' || usSession(at).phase === 'regular';

/** 改之前先抄一份，写进账本以后才换上 */
export const paperCopy = (a: PaperAccount): PaperAccount => ({ ...a, positions: a.positions.map(p => ({ ...p })), orders: a.orders.map(o => ({ ...o })), ...(a.run && { run: { ...a.run, links: a.run.links.map(l => ({ ...l })) } }), ...(a.day && { day: { ...a.day } }) });

export interface PaperCtx { at: number; how: PaperHow; digits: (s: SymbolId) => number; fills: PaperFill[]; /** 这一刻算哪一天，没有就不管每日限额 */ day?: ((at: number) => string) | undefined; /** 没有成交就结束的委托，要写明为什么 */ gone?: PaperGone[]; /** 一下就成交、没有挂过的委托 */ made?: PaperOrder[]; logs?: PaperSaid[] }
export interface PaperGone { id: string; state: PaperState; why?: string }
export type PaperSaid = Omit<PaperLog, 'n' | 'at'>;
/** 下一张委托编几号 */
export const paperNo = (a: PaperAccount) => a.nos = Math.max(a.nos ?? 0, a.nos === undefined ? a.count : 0) + 1;
/** 拿掉一张没成交的委托 */
const dismiss = (a: PaperAccount, o: PaperOrder, state: PaperState, c: Pick<PaperCtx, 'gone'>, why?: string) => { a.orders = a.orders.filter(x => x !== o); c.gone?.push({ id: o.id, state, ...(why && { why }) }); };
const put = (a: PaperAccount, c: PaperCtx, f: Omit<PaperFill, 'n' | 'at' | 'how'> & { how?: PaperHow }) => { a.count++; a.fees = r8(a.fees + f.fee); c.fills.push({ n: a.count, at: c.at, how: c.how, ...f, balance: a.balance, ...(f.profit !== undefined && { profit: r8(f.profit) }) }); };

// ---- 每日限额 ----
export const PAPER_LOCKS: Record<PaperLock, (l: PaperLimits) => string> = { loss: l => `今天最多亏 ${l.loss} 美元，已经到了，不能再开新仓`, drop: l => `今天最大回撤 ${l.drop} 美元，已经到了，不能再开新仓`, deals: l => `今天最多开 ${l.deals} 笔，已经到了，不能再开新仓`, streak: l => `今天最多连亏 ${l.streak} 次，已经到了，不能再开新仓` };
/** 今天不能再开仓的原因 */
export const paperLocked = (a: Pick<PaperAccount, 'day' | 'limits'>) => a.day?.locked ? PAPER_LOCKS[a.day.locked](a.limits ?? {}) : undefined;
/** 换到这一刻的那一天，返回换了没有。补算的（live 是假的）只会往后换，它的时间是一段的末尾，正好零点的算前一天。
 *  现在的日期比记着的早，说明时钟跳错过：刚离开的那天接着算，别的日子只改日期，锁和用掉的都留着 */
export function paperDay(a: PaperAccount, at: number, day: ((at: number) => string) | undefined, live = true): boolean {
  if (a.run || !day) return false; const date = day(live ? at : at - 1), d = a.day; if (d && (date === d.date || !live && date < d.date)) return false;
  const { was, ...now } = d ?? {} as PaperDay, left = d && { was: now as PaperDay };
  // 往后走又到了离开过的那天，用那天自己的；往回走才把两边的合起来取大的
  if (d && was?.date === date && date > d.date) { a.day = { ...was, ...left }; return true; }
  if (d && was?.date === date) { const locked = was.locked ?? d.locked; a.day = { ...was, peak: Math.max(was.peak, d.peak), deals: Math.max(was.deals, d.deals), streak: Math.max(was.streak, d.streak), lost: Math.max(was.lost, d.lost), fell: Math.max(was.fell, d.fell), lose: Math.max(was.lose, d.lose), ...(locked && { locked }), ...(d.goal && { goal: true }), ...left }; return true; }
  if (d && date < d.date) { a.day = { ...now as PaperDay, date, ...left }; return true; }
  const { equity } = paperMoney(a); a.day = { date, equity, peak: equity, deals: 0, streak: 0, lost: 0, fell: 0, lose: 0, ...left }; return true;
}
/** 这件事算在今天：停机后补算昨天的，不算到今天头上 */
const today = (a: PaperAccount, c: Pick<PaperCtx, 'at' | 'day' | 'how'>) => !a.run && !!a.day && !!c.day && (c.how === 'live' || c.day(c.at - 1) >= a.day.date);
/** 看有没有碰到限额。碰到了就锁上，还没成交的开仓单撤掉。price 是这个品种现在的价 */
function check(a: PaperAccount, c: PaperCtx, symbol?: SymbolId, price?: number): void {
  const d = a.day, l = a.limits ?? {}; if (!today(a, c) || !d) return; const e = a.balance + a.positions.reduce((n, p) => n + gain(p, p.symbol === symbol && price !== undefined ? price : p.last), 0);
  d.peak = Math.max(d.peak, e); d.lost = Math.max(d.lost, d.equity - e); d.fell = Math.max(d.fell, d.peak - e); d.lose = Math.max(d.lose, d.streak); const over = (v: number, most: number | undefined) => most !== undefined && v >= most - 1e-9;
  if (!d.goal && over(e - d.equity, l.goal)) { d.goal = true; c.logs?.push({ do: 'goal', limits: { goal: l.goal! } }); }
  const hit: PaperLock | undefined = over(d.lost, l.loss) ? 'loss' : over(d.fell, l.drop) ? 'drop' : over(d.deals, l.deals) ? 'deals' : over(d.lose, l.streak) ? 'streak' : undefined; if (!hit || d.locked) return;
  d.locked = hit; const why = PAPER_LOCKS[hit](l); c.logs?.push({ do: 'lock', text: why }); for (const o of [...a.orders]) if (!o.pos && !facing(a, o)) dismiss(a, o, 'cancel', c, why);
}
const isLimits = (v: unknown): v is PaperLimits => !!v && typeof v === 'object' && Object.entries(v).every(([k, x]) => k === 'goal' || k === 'loss' || k === 'drop' ? num(x, 0.01, 1e9) : (k === 'deals' || k === 'streak') && num(x, 1, 1000) && Number.isInteger(x));
/** 改限额。放宽以后按今天最糟的时候再判断一次，还是超过就继续锁着 */
export function paperLimit(a: PaperAccount, limits: PaperLimits, c: PaperCtx): { text: string } {
  paperDay(a, c.at, c.day); a.limits = { ...limits }; if (!Object.keys(limits).length) delete a.limits; const d = a.day; if (d) { delete d.locked; if (limits.goal === undefined || paperMoney(a).equity - d.equity < limits.goal) delete d.goal; }
  c.logs?.push({ do: 'limits', limits: { ...limits } }); check(a, c); a.seq++; return { text: a.day?.locked ? '限额改好了。今天还是超过，继续锁着' : '限额改好了' };
}
/** 重置：换成新编号的账户。限额和今天已经用掉的一起带过去，不能靠重置绕开 */
export function paperReset(old: PaperAccount, next: PaperAccount): PaperAccount {
  const d = old.day, by = next.start - paperMoney(old).equity; return { ...next, root: old.root ?? old.id, ...(old.limits && { limits: { ...old.limits } }), ...(d && { day: { ...d, equity: d.equity + by, peak: d.peak + by, ...(d.was && { was: { ...d.was, equity: d.was.equity + by, peak: d.was.peak + by } }) } }) };
}

/** 减少一批持仓。price 已经算过滑点 */
function cut(a: PaperAccount, p: PaperPosition, qty: number, price: number, why: PaperWhy, c: PaperCtx, more: { theory?: number; note?: string; how?: PaperHow } = {}, o?: PaperOrder) {
  const no = o?.no ?? paperNo(a);
  const all = qty >= p.qty * (1 - 1e-9), n = all ? p.qty : qty, fee = r8(n * price * a.fee), share = all ? p.fee : r8(p.fee * n / p.qty), gross = p.side * n * (price - p.price), profit = gross - fee - share;
  a.balance = r8(a.balance + gross - fee); p.made = r8(p.made + profit); p.fee = r8(p.fee - share);
  put(a, c, { symbol: p.symbol, side: -p.side as PaperSide, qty: n, price, fee, why, open: false, pos: p.id, group: p.group, profit, entry: p.price, no, ...(p.split && { split: p.split }), ...(o && { order: o.id }), ...more });
  if (all) { a.positions = a.positions.filter(x => x !== p); for (const x of a.orders.filter(x => x.pos === p.id)) dismiss(a, x, 'cancel', c, '持仓已经平掉了'); a.trades++; if (p.made > 0) a.wins++; if (today(a, c)) { if (p.made < 0) a.day!.streak++; else if (p.made > 0) a.day!.streak = 0; } }
  else { p.qty = r8(p.qty - n); for (const o of a.orders) if (o.pos === p.id) o.qty = Math.min(o.qty, p.qty); }
  check(a, c, p.symbol, price);
}
const slid = (a: PaperAccount, price: number, side: PaperSide) => price * (1 + side * a.slip);
/** 开仓。钱不够就少买一点，少到没有意义就不买，返回为什么 */
function open(a: PaperAccount, o: PaperOrder, price: number, c: PaperCtx, theory?: number): PaperPosition | string {
  if (a.halted) return a.halted; check(a, c, o.symbol, price); const shut = paperLocked(a); if (shut) return shut;
  const free = paperMoney(a).free, most = paperQty(free / (price * (1 + a.fee)), c.digits(o.symbol)), qty = Math.min(o.qty, most); if (!(qty > 0) || qty * price < PAPER_MIN) return '可用的钱不够';
  const fee = r8(qty * price * a.fee), /* 策略用全部本金时，总要让出一点付手续费，这点零头不用每笔都说 */ note = qty < o.qty * (a.run ? 0.995 : 1) ? `钱不够，少开了 ${r8(o.qty - qty)}` : undefined;
  // 手动账户同一个品种合成一份，策略的各批分开记
  let fresh = false, p = a.run ? undefined : a.positions.find(x => x.symbol === o.symbol && x.side === o.side);
  if (p) { p.price = (p.price * p.qty + price * qty) / (p.qty + qty); p.qty = r8(p.qty + qty); p.fee = r8(p.fee + fee); p.last = price; } else { fresh = true; a.positions.push(p = { id: o.id, group: o.group ?? o.id, symbol: o.symbol, side: o.side, qty, price, at: c.at, last: price, fee, made: 0 }); }
  if (o.stop !== undefined) p.stop = o.stop; if (o.take !== undefined) p.take = o.take; a.balance = r8(a.balance - fee);
  put(a, c, { symbol: o.symbol, side: o.side, qty, price, fee, why: o.why, open: true, pos: p.id, group: p.group, order: o.id, ...(p.split && { split: p.split }), ...(o.no !== undefined && { no: o.no }), ...(theory !== undefined && { theory }), ...(note && { note }) }); if (fresh && today(a, c)) a.day!.deals++; check(a, c, o.symbol, price); return p;
}
/** 手动账户的一张单成交：先平掉反方向的，多出来的才开新仓。left 是多出来却没有开成的原因 */
function deal(a: PaperAccount, o: PaperOrder, price: number, c: PaperCtx, theory?: number): { shut?: { side: PaperSide; qty: number; made: number }; into?: PaperPosition; left?: string } {
  const p = facing(a, o); let qty = o.qty, shut: { side: PaperSide; qty: number; made: number } | undefined;
  if (p) { const n = Math.min(qty, p.qty), before = p.made; cut(a, p, n, price, o.why, c, {}, o); shut = { side: p.side, qty: n, made: p.made - before }; qty = r8(qty - n); if (!(paperQty(qty, c.digits(o.symbol)) > 0) || qty * price < PAPER_MIN) return { shut }; }
  const got = open(a, { ...o, qty }, price, c, theory); return { ...(shut && { shut }), ...(typeof got === 'string' ? { left: got } : { into: got }) };
}

/** 一段行情。first 是这一段开头的价，接着上一次看到的就没有；hi 和 lo 只算新出现的 */
export interface PaperMove { symbol: SymbolId; at: number; /** 补算的这一段从什么时候开始。这以后才开的仓、挂的单，只看这一段最后的价 */ from?: number; first?: number | undefined; hi: number; lo: number; last: number; how: PaperHow }
/** 止损和止盈碰到了没有。返回成交价 */
function hit(a: PaperAccount, p: PaperPosition, e: PaperMove, fresh: boolean): { price: number; why: 'stop' | 'take'; note?: string } | undefined {
  const s = p.side, { stop, take } = p, out = -s as PaperSide, far = s > 0 ? e.lo : e.hi, near = s > 0 ? e.hi : e.lo;
  if (e.first !== undefined && !fresh) {
    if (stop !== undefined && s * (e.first - stop) <= 0) return { price: slid(a, e.first, out), why: 'stop' };
    if (take !== undefined && s * (e.first - take) > 0) return { price: e.first, why: 'take' };
  }
  const lost = stop !== undefined && s * (far - stop) <= 0, won = !fresh && take !== undefined && s * (near - take) > 0;
  // 实时的时候，触发以后能拿到的是现在的价，可能比止损价更差
  if (lost) return { price: slid(a, e.how === 'live' && s * (e.last - stop!) < 0 ? e.last : stop!, out), why: 'stop', ...(won && { note: '这段时间止盈和止损都碰到了，看不出先后，按先止损算' }) };
  return won ? { price: take!, why: 'take' } : undefined;
}
/** 行情走了一段。直接改 a，成交放进 c.fills，返回账本有没有变 */
export function paperMove(a: PaperAccount, e: PaperMove, c: Omit<PaperCtx, 'at' | 'how'>): boolean {
  const ctx: PaperCtx = { ...c, at: e.at, how: e.how }, was = c.fills.length, turned = paperDay(a, e.at, c.day, e.how === 'live'), worth = paperMoney(a).equity, sign = `${a.day?.locked} ${a.day?.goal}`; let changed = false;
  const settle = (p: PaperPosition, fresh: boolean) => { const m = fresh ? e : part(p.at), h = m && hit(a, p, m, fresh); if (h) cut(a, p, p.qty, h.price, h.why, ctx, h.note ? { note: h.note, how: e.how === 'live' ? 'live' : 'guess' } : {}); };
  // 下单以前的行情不算数：整段都在下单前的跳过，下单正好在这一段里的只认最后的价
  const whole = e, part = (at: number): PaperMove | undefined => whole.from === undefined || at <= whole.from ? whole : at >= whole.at ? undefined : { ...whole, first: undefined, hi: whole.last, lo: whole.last };
  for (const p of a.positions.filter(p => p.symbol === e.symbol)) settle(p, false);
  for (const o of a.orders.filter(o => o.symbol === whole.symbol)) {
    if (!a.orders.includes(o)) continue; const e = part(o.at); if (!e) continue; const drop = () => { a.orders = a.orders.filter(x => x !== o); changed = true; };
    if (o.until !== undefined && e.at > o.until) { dismiss(a, o, 'late', ctx); changed = true; continue; }
    const s = o.side, first = e.first, near = s > 0 ? e.lo : e.hi, far = s > 0 ? e.hi : e.lo; let price: number | undefined;
    if (o.type === 'market') price = slid(a, first ?? e.last, s);
    else if (o.type === 'limit') price = first !== undefined && s * (first - o.price) < 0 ? first : s * (near - o.price) < 0 ? o.price : undefined;
    else price = first !== undefined && s * (first - o.price) >= 0 ? slid(a, first, s) : s * (far - o.price) >= 0 ? slid(a, e.how === 'live' && s * (e.last - o.price) > 0 ? e.last : o.price, s) : undefined;
    if (price === undefined) continue; drop();
    if (o.pos) { const p = a.positions.find(x => x.id === o.pos); if (p) cut(a, p, Math.min(o.qty, p.qty), price, o.why, ctx, {}, o); else ctx.gone?.push({ id: o.id, state: 'cancel', why: '持仓已经平掉了' }); continue; }
    // 策略反手时先平掉旧的
    if (a.run) for (const p of a.positions.filter(p => p.symbol === o.symbol && p.side !== s)) cut(a, p, p.qty, price, 'script', ctx);
    const d = deal(a, o, price, ctx); if (d.into) settle(d.into, true); else if (d.left) ctx.gone?.push({ id: o.id, state: 'no', why: d.left });
  }
  for (const p of a.positions) if (p.symbol === e.symbol) p.last = e.last;
  broke(a, e, ctx); const own = a.positions.find(p => p.symbol === e.symbol); if (own) check(a, ctx, e.symbol, own.side > 0 ? e.lo : e.hi); check(a, ctx); const { equity } = paperMoney(a);
  // 补算昨天的：今天的起点跟着挪，不算成今天的盈亏
  if (!today(a, ctx) && a.day && c.day) { a.day.equity += equity - worth; a.day.peak += equity - worth; }
   a.peak = Math.max(a.peak, equity); a.worst = Math.max(a.worst, a.peak > 0 ? Math.min(1, (a.peak - equity) / a.peak) : 0);
  if (c.fills.length > was || changed || sign !== `${a.day?.locked} ${a.day?.goal}`) { a.seq++; return true; } return turned;
}
/** 拆股：a 股变 b 股时 ratio 是 b / a。数量乘、价格除，钱一分不变 */
export function paperSplit(a: PaperAccount, symbol: SymbolId, ratio: number): boolean {
  const own = [...a.positions, ...a.orders].filter(x => x.symbol === symbol); if (!own.length) return false; const to = (v: number) => v / ratio;
  for (const x of own) { x.qty = r8(x.qty * ratio); x.price = to(x.price); if (x.stop !== undefined) x.stop = to(x.stop); if (x.take !== undefined) x.take = to(x.take); if ('last' in x) { x.last = to(x.last); x.split = (x.split ?? 1) * ratio; } } a.seq++; return true;
}
/** 亏光了就全部平掉。跳空亏成负的也照实记 */
function broke(a: PaperAccount, e: PaperMove, c: PaperCtx) {
  const shorts = a.positions.filter(p => p.side < 0); if (!shorts.length) return;
  const rest = a.balance + a.positions.reduce((n, p) => n + (p.symbol === e.symbol ? 0 : gain(p)), 0), mine = a.positions.filter(p => p.symbol === e.symbol), at = (x: number) => rest + mine.reduce((n, p) => n + gain(p, x), 0); if (at(Math.max(e.hi, e.last)) > 0) return;
  // 一路走上去的，刚好亏光时就平了；一开头就越过去的，只能按那时的价
  let price = e.first !== undefined && at(e.first) <= 0 ? e.first : e.last; if (at(price) > 0) { let lo = price, hi = e.hi; for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (at(mid) > 0) lo = mid; else hi = mid; } price = hi; }
  for (const p of [...a.positions]) { const own = p.symbol === e.symbol ? price : p.last; cut(a, p, p.qty, slid(a, own, -p.side as PaperSide), 'broke', c, { note: '钱亏光了，被强制平仓' }); }
  for (const o of [...a.orders]) dismiss(a, o, 'cancel', c, '钱亏光了，被强制平仓'); a.halted = '钱亏光了，重置以后才能再开仓'; if (a.run) { a.run.state = 'halted'; a.run.why = a.halted; }
}

/** 界面上能做的事。编号在第一次点确认时就定好，重试用同一个 */
export type PaperAct =
  | { do: 'order'; account: string; symbol: SymbolId; side: PaperSide; type: 'market' | 'limit' | 'stop'; qty: number; price?: number; stop?: number; take?: number; until?: number; /** 下单时看到的价 */ seen?: number; /** 新版发的。旧版看不到选的是哪个账户，账户多了就不收它的开仓单 */ v?: 2 }
  | { do: 'open'; name: string; start: number; fee: number; slip: number }
  | { do: 'rename'; account: string; name: string }
  | { do: 'away'; account: string }
  | { do: 'limits'; account: string; limits: PaperLimits }
  | { do: 'close'; account: string; pos: string; qty?: number }
  | { do: 'guard'; account: string; pos: string; stop?: number | null; take?: number | null }
  | { do: 'cancel'; account: string; order: string }
  | { do: 'pause' | 'resume' | 'end'; account: string }
  | { do: 'reset'; account: string; start: number; fee: number; slip: number }
  | { do: 'run'; script: string; symbol: SymbolId; interval: string; start: number; fee: number; slip: number; use?: number }
  | { do: 'drop'; account: string };
export interface PaperRequest { id: string; at: number; act: PaperAct }
export interface PaperReply { id: string; ok: boolean; text: string; at: number; /** 隔太久了，要看着现价再点一次 */ again?: boolean }
/** 手机看到的一份，和电脑上看到的一样 */
export interface PaperBook { accounts: PaperAccount[]; replies: PaperReply[]; at: number; /** 正在哪台电脑上跑，空的就是这台 */ remote?: { seen: number; /** 电脑会做到哪一代，没有就是旧版 */ does?: number } | { waiting: true } | { paired: false }; /** 手机发出去还没有结果的 */ asked?: PaperAsked[]; /** 账本对不上，只能看 */ frozen?: string }
export interface PaperAsked extends PaperRequest { /** 已经送到中转 */ sent: boolean }

/** 账户的名字 */
export const isPaperName = (v: unknown): v is string => typeof v === 'string' && v.trim() === v && v.length > 0 && v.length <= 20 && !/[\u0000-\u001f]/.test(v);
const ID = /^[\w-]{8,64}$/, num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi, price = (v: unknown) => num(v, 1e-12, 1e9), opt = (v: unknown, f: (v: unknown) => boolean) => v === undefined || f(v), sym = (v: unknown) => typeof v === 'string' && v.length > 2 && v.length < 80 && v.includes(':');
const money = (a: { start?: unknown; fee?: unknown; slip?: unknown }) => num(a.start, 10, 1e7) && num(a.fee, 0, 0.05) && num(a.slip, 0, 0.05);
export function isPaperRequest(v: unknown): v is PaperRequest {
  const r = v as PaperRequest | null, a = r?.act as unknown as Record<string, unknown> | undefined; if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !ID.test(r.id) || !num(r.at, 1, 1e14) || !a || typeof a !== 'object') return false;
  const own = typeof a.account === 'string' && ID.test(a.account);
  switch (a.do) {
    case 'order': return own && sym(a.symbol) && (a.side === 1 || a.side === -1) && num(a.qty, 1e-12, 1e12) && (a.type === 'market' ? a.price === undefined : (a.type === 'limit' || a.type === 'stop') && price(a.price)) && opt(a.v, x => x === 2) && opt(a.stop, price) && opt(a.take, price) && opt(a.until, x => num(x, 1, 1e14)) && opt(a.seen, price);
    case 'close': return own && typeof a.pos === 'string' && opt(a.qty, x => num(x, 1e-12, 1e12));
    case 'guard': return own && typeof a.pos === 'string' && [a.stop, a.take].every(x => x === null || opt(x, price));
    case 'cancel': return own && typeof a.order === 'string';
    case 'pause': case 'resume': case 'end': case 'drop': return own;
    case 'reset': return own && money(a);
    case 'open': return isPaperName(a.name) && money(a);
    case 'rename': return own && isPaperName(a.name);
    case 'away': return own;
    case 'limits': return own && isLimits(a.limits);
    case 'run': return typeof a.script === 'string' && a.script.length < 200 && sym(a.symbol) && typeof a.interval === 'string' && a.interval.length < 8 && money(a) && opt(a.use, x => num(x, 0.01, 1));
    default: return false;
  }
}
/** 隔多久就不算数了，毫秒。撤单和暂停一直算数 */
export const paperLife = (a: PaperAct) => a.do === 'order' ? a.type === 'market' ? 60_000 : 30 * 864e5 : a.do === 'run' || a.do === 'resume' || a.do === 'reset' || a.do === 'drop' || a.do === 'open' || a.do === 'rename' || a.do === 'away' || a.do === 'limits' ? 60_000 : a.do === 'close' || a.do === 'end' ? 600_000 : Infinity;
/** 手机的指令满了也留得出位置的 */
export const paperUrgent = (a: PaperAct) => a.do === 'close' || a.do === 'cancel' || a.do === 'pause' || a.do === 'end';

/** 止损和止盈放在价格的对的那一边没有 */
export const guardError = (side: PaperSide, at: number, stop?: number | null, take?: number | null) => typeof stop === 'number' && side * (at - stop) <= 0 ? side > 0 ? '止损价要低于现价' : '止损价要高于现价' : typeof take === 'number' && side * (take - at) <= 0 ? side > 0 ? '止盈价要高于现价' : '止盈价要低于现价' : undefined;
/** 下单。price 是现在的价；wait 是要等开盘 */
export function paperOrder(a: PaperAccount, o: { id: string; symbol: SymbolId; side: PaperSide; type: 'market' | 'limit' | 'stop'; qty: number; price?: number | undefined; stop?: number | undefined; take?: number | undefined; until?: number | undefined; group?: string; why: PaperWhy }, now: { price: number; wait: boolean; theory?: number }, c: PaperCtx): string | { text: string; pos?: string } {
  if (a.halted) return a.halted; paperDay(a, c.at, c.day); const at = o.price ?? now.price, qty = paperQty(o.qty, c.digits(o.symbol)), over = o.type === 'limit' && o.side * (now.price - at) < 0 || o.type === 'stop' && o.side * (now.price - at) >= 0;
  if (!(qty > 0)) return '数量太少了'; if (!a.run && o.type === 'stop' && over) return o.side > 0 ? '买入的触发价要高于现价' : '卖出的触发价要低于现价';
  const face = facing(a, o), rest = face ? r8(qty - Math.min(qty, face.qty)) : qty; if (rest > 0 && !face && qty * at < PAPER_MIN) return `一次至少 ${PAPER_MIN} 美元`;
  // 全部用来平仓的，止损止盈用不上，也不受每日限额管
  const bad = a.run || !(rest > 0) ? undefined : guardError(o.side, at, o.stop, o.take); if (bad) return bad; check(a, c, o.symbol, now.price); const shut = paperLocked(a); if (shut && !face) return shut;
  const order: PaperOrder = { id: o.id, symbol: o.symbol, side: o.side, type: o.type, qty, price: at, at: c.at, why: o.why, no: paperNo(a), ...(o.until !== undefined && { until: o.until }), ...(rest > 0 && o.stop !== undefined && { stop: o.stop }), ...(rest > 0 && o.take !== undefined && { take: o.take }), ...(o.group && { group: o.group }) };
  if (!now.wait && (o.type === 'market' || over)) {
    const d = deal(a, order, o.type === 'limit' ? now.price : slid(a, now.price, o.side), c, now.theory); if (d.left && !d.shut) return d.left; c.made?.push(order); if (d.left) c.gone?.push({ id: o.id, state: 'no', why: d.left }); if (d.into) d.into.last = now.price; a.seq++;
    const f = c.fills.at(-1)!, paid = Number(f.price.toPrecision(8)), more = d.shut ? `${d.into ? `。反手做${o.side > 0 ? '多' : '空'} ${f.qty}，价格 ${paid}` : d.left ? `。多出来的没有反手。${d.left}` : ''}` : ''; 
    return { text: d.shut ? `模拟${o.side > 0 ? '买入' : '卖出'}成交 ${d.shut.qty}，平掉${d.shut.side > 0 ? '多' : '空'}单，${d.shut.made >= 0 ? '赚' : '亏'} ${Math.abs(d.shut.made).toFixed(2)} 美元${more}${d.into && f.note ? `。${f.note}` : ''}` : `模拟${o.side > 0 ? '买入' : '卖空'}成交 ${f.qty}，价格 ${paid}${f.note ? `。${f.note}` : ''}`, ...(d.into && { pos: d.into.id }) };
  }
  const { free, held } = paperMoney(a), unit = needs(a, order, 1); a.orders.push(order); const need = holds(a) - held;
  if (need > free) { const cover = qty - need / unit; order.qty = paperQty(cover + free / unit * (1 - 1e-9), c.digits(o.symbol)); if (!(order.qty > 0) || !face && order.qty * at < PAPER_MIN) { a.orders.pop(); return '可用的钱不够'; } }
  a.seq++; c.logs?.push({ do: 'sent', symbol: o.symbol, side: o.side, type: o.type, qty: order.qty, price: at }); return { text: `${now.wait && o.type === 'market' ? '现在休市，开盘后成交' : '挂上了'}${order.qty < qty ? `。钱不够，数量改成 ${order.qty}` : ''}` };
}
/** 平仓。没写数量就全平 */
export function paperClose(a: PaperAccount, id: string, qty: number | undefined, why: PaperWhy, now: { price: number; wait: boolean; order: string; theory?: number; note?: string }, c: PaperCtx): string | { text: string } {
  const p = a.positions.find(x => x.id === id); if (!p) return '这笔已经平掉了';
  const n = qty === undefined || qty >= p.qty ? p.qty : paperQty(qty, c.digits(p.symbol)); if (!(n > 0)) return '数量太少了';
  if (now.wait) { for (const o of a.orders.filter(o => o.pos === id)) dismiss(a, o, 'cancel', c, '换成了新的平仓单'); a.orders.push({ id: now.order, no: paperNo(a), symbol: p.symbol, side: -p.side as PaperSide, type: 'market', qty: n, price: p.last, at: c.at, pos: id, why }); a.seq++; return { text: '现在休市，开盘后平仓' }; }
  const before = p.made, order: PaperOrder = { id: now.order, symbol: p.symbol, side: -p.side as PaperSide, type: 'market', qty: n, price: now.price, at: c.at, pos: id, why, no: paperNo(a) }; c.made?.push(order); p.last = now.price; cut(a, p, n, slid(a, now.price, -p.side as PaperSide), why, c, { ...(now.theory !== undefined && { theory: now.theory }), ...(now.note && { note: now.note }) }, order); a.seq++;
  const made = p.made - before; return { text: `已平仓，${made >= 0 ? '赚' : '亏'} ${Math.abs(made).toFixed(2)} 美元` };
}
/** 改止损和止盈。null 是去掉，没写的不动 */
export function paperGuard(a: PaperAccount, id: string, set: { stop?: number | null | undefined; take?: number | null | undefined }, price: number, c: Pick<PaperCtx, 'logs'> = {}): string | { text: string } {
  const p = a.positions.find(x => x.id === id); if (!p) return '这笔已经平掉了'; const bad = guardError(p.side, price, set.stop, set.take); if (bad) return `${bad}，价格可能已经走过去了`;
  for (const k of ['stop', 'take'] as const) { const v = set[k]; if (v === null) delete p[k]; else if (v !== undefined) p[k] = v; } a.seq++; c.logs?.push({ do: 'guard', symbol: p.symbol, side: p.side, stop: p.stop ?? null, take: p.take ?? null }); return { text: '改好了' };
}
export function paperCancel(a: PaperAccount, id: string, c: Pick<PaperCtx, 'gone'> = {}, why?: string): string | { text: string } { const o = a.orders.find(o => o.id === id); if (!o) return '来不及了，这张单已经成交或者撤掉了'; dismiss(a, o, 'cancel', c, why); a.seq++; return { text: '撤掉了' }; }

/** 到止损价预计亏 risk 美元，能买多少。算上来回手续费和滑点。算出来超过能买的就按能买的 */
export function paperSize(a: Pick<PaperAccount, 'fee' | 'slip'>, side: PaperSide, price: number, stop: number, risk: number): number | undefined {
  const into = price * (1 + side * a.slip), out = stop * (1 - side * a.slip), each = side * (into - out) + (into + out) * a.fee; return each > 0 && side * (price - stop) > 0 && risk > 0 ? risk / each : undefined;
}
/** 最多能买多少。手里有反方向的持仓时，先平掉它再算 */
export function paperMost(a: PaperAccount, price: number, digits: number, market = true, o?: { symbol: SymbolId; side: PaperSide }): number {
  const each = price * (1 + (market ? a.slip : 0)) * (1 + a.fee), p = o && facing(a, o); if (!p) return paperQty(paperMoney(a).free / each, digits);
  const b = paperCopy(a), q = b.positions.find(x => x.id === p.id)!; cut(b, q, q.qty, slid(b, price, o.side), 'hand', { at: 0, how: 'live', digits: () => digits, fills: [] }); return paperQty(p.qty + paperMoney(b).free / each, digits);
}

/** 写账以前把这一次发生的整理成委托记录和日志。有一张挂单不见了却没写明结果，就不让写 */
export function paperNotes(was: readonly PaperOrder[], a: PaperAccount, c: Pick<PaperCtx, 'fills' | 'gone' | 'made' | 'logs'>, at: number): { past: PaperPast[]; logs: PaperLog[] } {
  const past: PaperPast[] = [], logs: PaperLog[] = [], next = () => a.notes = (a.notes ?? 0) + 1, log = (v: PaperSaid, when = at) => { logs.push({ n: next(), at: when, ...v }); }, kept = new Set(a.orders.map(o => o.id)), sum = (fs: readonly PaperFill[], f: (x: PaperFill) => number) => r8(fs.reduce((n, x) => n + f(x), 0));
  const money = (fs: readonly PaperFill[]) => { const done = sum(fs, f => f.qty); return { done, paid: fs.reduce((n, f) => n + f.qty * f.price, 0) / done, fee: sum(fs, f => f.fee), end: fs.at(-1)!.at }; };
  for (const v of c.logs ?? []) if (v.do !== 'lock' && v.do !== 'goal') log(v);
  for (const f of c.fills) log({ do: 'fill', symbol: f.symbol, side: f.side, qty: f.qty, price: f.price, open: f.open, type: f.why === 'stop' ? 'loss' : f.why === 'take' ? 'take' : f.why === 'broke' ? 'broke' : 'market', ...(f.profit !== undefined && { made: f.profit }) }, f.at);
  for (const o of [...was.filter(o => !kept.has(o.id)), ...c.made ?? []]) {
    const fs = c.fills.filter(f => f.order === o.id), g = c.gone?.find(x => x.id === o.id); if (!fs.length && !g) throw new Error('有一张挂单没有写明结果，这一次没有记账');
    past.push({ n: next(), no: o.no ?? 0, id: o.id, symbol: o.symbol, side: o.side, type: o.type, qty: o.qty, ...(o.type !== 'market' && { price: o.price }), ...(o.stop !== undefined && { stop: o.stop }), ...(o.take !== undefined && { take: o.take }), at: o.at, end: at, state: fs.length ? g ? 'part' : 'done' : g!.state, ...(fs.length && money(fs)), ...(g?.why && { why: g.why }), ...((o.pos || fs.length > 0 && fs.every(f => !f.open)) && { close: true }) });
    if (!fs.length) log({ do: 'gone', symbol: o.symbol, side: o.side, type: o.type, qty: o.qty, ...(o.type !== 'market' && { price: o.price }), state: g!.state, ...(g!.why && { text: g!.why }) });
  }
  // 持仓自己的止损止盈没有挂过委托
  for (const f of c.fills) if (!f.order) past.push({ n: next(), no: f.no ?? f.n, id: `fill-${f.n}`, symbol: f.symbol, side: f.side, type: f.why === 'stop' ? 'loss' : f.why === 'take' ? 'take' : f.why === 'broke' ? 'broke' : 'market', qty: f.qty, at: f.at, state: 'done', close: !f.open, ...money([f]) });
  for (const v of c.logs ?? []) if (v.do === 'lock' || v.do === 'goal') log(v); return { past, logs };
}
