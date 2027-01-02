import { Indicator } from 'pinets';
import { backtestOf, isStrategy, ordersOf, overridesOf, settingsOf } from './backtest.ts';
import { bindInputs, resultOf } from './convert.ts';
import { followOf } from './follow.ts';
import { rename } from './names.ts';
import type { Cut, Info, Packed, Result, Signal } from './result.ts';
import { Redo } from './request.ts';
import { Stepper, TooMuch, type Limits } from './step.ts';

export type Fetch = (ticker: string, timeframe: string, from?: number, to?: number) => Promise<{ bars: Packed; info: Info }>;
interface Job { source: string; inputs: Record<string, unknown>; bars: Packed; warm?: number; cut?: Cut; info: Info; timeframe: string }

const unpack = (p: Packed) => Array.from({ length: p.length / 7 }, (_, i) => ({ openTime: p[i * 7]!, closeTime: p[i * 7 + 1]!, open: p[i * 7 + 2]!, high: p[i * 7 + 3]!, low: p[i * 7 + 4]!, close: p[i * 7 + 5]!, volume: p[i * 7 + 6]! }));
const symbolInfo = (i: Info) => ({
  ticker: i.ticker.slice(i.ticker.indexOf(':') + 1), tickerid: i.ticker, main_tickerid: i.ticker, prefix: i.ticker.slice(0, i.ticker.indexOf(':')), root: i.ticker.slice(i.ticker.indexOf(':') + 1), description: i.name,
  type: i.stock ? 'stock' : 'crypto', currency: i.currency, basecurrency: '', timezone: 'Etc/UTC', session: '24x7', volumetype: 'base', mintick: i.tick, minmove: 1, pricescale: Math.round(1 / i.tick), pointvalue: 1, mincontract: 1e-8, country: '', isin: '', industry: '', sector: '', shares_outstanding_total: i.shares ?? NaN,
});

interface Raised { type: string; title?: unknown; message: unknown; time: number }
const signalsFrom = (c: unknown): Signal[] => (c as { alerts: Raised[] }).alerts.map(a => ({ kind: a.type === 'alert' ? 'alert' : 'alertcondition', title: String(a.title ?? ''), message: String(a.message ?? ''), time: a.time }));

/** 同一段代码只编译一次，实时更新时直接重算 */
let last: { source: string; indicator: Indicator } | undefined;
/** 算得慢的脚本留着上次的状态，下次只算变了的那根 */
let live: { key: string; bars: Packed; engine: Stepper; context: Awaited<ReturnType<Stepper['run']>>; finish: (all: number, warm?: number) => Result; heavy: boolean; /** 每次算都有自己的编号，取行情要用这一次的 */ fetch: Fetch } | undefined;
/** 上次为了按时算完只用了多少根 */
let cap: { key: string; count: number; /** 别的周期也少取一些 */ brief: boolean; from?: number } | undefined;
/** 算完以后线程里留下了什么。下次开新线程时，截到哪一根要照旧 */
export const left = (): { kept: boolean; cut?: Cut } => ({ kept: !!live, ...(cap && { cut: { ...(Number.isFinite(cap.count) && cap.from !== undefined && { from: cap.from }), brief: cap.brief } }) });
/** 放宽到首屏 1000 根正常都能算完。会学习的脚本换个起点结果就不同，不能因为电脑忙就截短 */
const BUDGET = 30_000;
/** 回测要么算完要么不给结果，所以多等一会儿 */
const PATIENT = 80_000;
const LIMITS: Limits = { budget: BUDGET, slow: 40, step() {}, quick: true };

/** 新行情是不是只改了最后一根、或在后面加了几根。是的话返回和上次对齐的部分 */
export function follow(old: Packed, now: Packed): Packed | undefined {
  let from = 0; while (from < now.length && now[from] !== old[0]) from += 7;
  const next = now.subarray(from), sure = old.length - 7;
  if (next.length < old.length || next[sure] !== old[sure]) return;
  for (let i = 0; i < sure; i++) if (next[i] !== old[i]) return;
  return next;
}
/** 在后面接一根不动的 K 线，开盘价是最后的收盘价 */
function extended(bars: Packed): Packed { const n = bars.length, [open, close, , , , price] = bars.subarray(n - 7) as unknown as number[], out = new Float64Array(n + 7); out.set(bars); out.set([close! + 1, close! + 1 + (close! - open!), price!, price!, price!, price!, 0], n); return out; }
export async function runScript(job: Job, fetchBars: Fetch, limits: Partial<Limits> = {}): Promise<Result> {
  if (limits.orders && job.bars.length) job = { ...job, bars: extended(job.bars) };
  const key = JSON.stringify([job.source, job.inputs, job.info, job.timeframe]), kept = live, next = kept?.key === key ? follow(kept.bars, job.bars) : undefined;
  live = undefined;
  // 往前补了历史就要从头算。太重的脚本除外：多半算不完，留着已经算好的
  if (kept && next && (kept.heavy || next.length === job.bars.length)) {
    kept.bars = next; kept.fetch = fetchBars;
    try { kept.engine.again(); await kept.engine.updateTail(kept.context); const result = kept.finish(job.bars.length / 7, job.warm); live = kept; return result; } catch (e) { if (!(e instanceof Redo || e instanceof TooMuch)) throw e; }
  }
  if (cap?.key !== key && job.cut) { const i = job.cut.from === undefined ? -1 : job.bars.findIndex((v, i) => i % 7 === 0 && v === job.cut!.from); if (i >= 0 || job.cut.from === undefined) cap = { key, count: i < 0 ? Infinity : (job.bars.length - i) / 7, brief: job.cut.brief }; }
  if (cap?.key !== key) cap = undefined;
  for (let { count, brief } = cap?.key === key ? cap : { count: Infinity, brief: false };;) {
    const bars = job.bars.subarray(-Math.min(count, job.bars.length / 7) * 7);
    if (cap) cap.from = bars[0]!;
    try { return await full(job, key, bars, fetchBars, { ...LIMITS, ...(isStrategy(job.source) && !limits.alerts && { budget: PATIENT }), ...(brief && { full: false }), ...limits }); }
    catch (e) { if (!(e instanceof TooMuch)) throw e; if (isStrategy(job.source) && !limits.alerts) throw new Error('STRATEGY_SLOW'); if (!brief && /calc_bars_count/.test(job.source)) brief = true; else count = e.keep; cap = { key, count, brief }; }
  }
}
/** 写在外面：indicator 会一直留着，在里面写的话，上一次回测的全部历史也会跟着留在内存里 */
const always = <T>(v: T) => () => v;
async function full(job: Job, key: string, used: Packed, fetchBars: Fetch, limits: Limits): Promise<Result> {
  if (last?.source !== job.source) { last = undefined; last = { source: job.source, indicator: new Indicator(rename(job.source)) }; }
  const { indicator } = last, type = indicator.getDeclarationType();
  const { ids, inputs } = bindInputs(indicator.getInputsMeta(), job.inputs);
  indicator.inputs = ids;
  if (type === 'strategy') indicator.getRuntimePropOverrides = always(overridesOf(job.inputs));
  const infos = new Map<string, Info>(), failed = new Set<string>(), ticker = job.info.ticker, count = used.length / 7, begun = performance.now();
  let asked = false, ready = false;
  // 代码或参数里有一串品种时，要到其中一个就把其余的一起取，不然几十个要排队等
  const lists = [job.source, ...Object.values(job.inputs).filter(v => typeof v === 'string')].flatMap(t => [...t.matchAll(/[\w.]+:[\w.&!]+(?:\s*,\s*[\w.]+:[\w.&!]+)+/g)].map(m => m[0].split(',').map(x => x.trim()))), early = new Map<string, ReturnType<Fetch>>();
  const load = (id: string, ...rest: [string, number?, number?]) => {
    const at = (x: string) => [x.slice(x.indexOf(':') + 1), ...rest].join(' '), found = early.get(at(id)); if (found) return found;
    const list = lists.find(l => l.some(x => at(x) === at(id))), first = fetchBars(id, ...rest); early.set(at(id), first);
    if (list) { const queue = list.slice(0, 40).filter(x => !early.has(at(x))); for (const x of queue) early.set(at(x), Promise.resolve().then(() => fetchBars(x, ...rest))); for (const x of queue) early.get(at(x))!.catch(() => { /* 用到时再报 */ }); }
    return first;
  };
  // 指标以后可能只更新最后一根，每次成交都重算的策略要退回去重来，都离不开历史
  const state = { key, bars: used, fetch: fetchBars }, whole = !/calc_on_order_fills/.test(job.source);
  const engine = new Stepper({
    configure() {},
    async getMarketData(id: string, timeframe: string, _limit?: number, from?: number, to?: number) {
      if (id === ticker && timeframe === job.timeframe && from === undefined) return unpack(state.bars);
      // 只更新最后一根时，从上次的最后一根要起
      if (ready && (id !== ticker || timeframe !== job.timeframe)) { const r = await state.fetch(id, timeframe, from, to); return unpack(r.bars); }
      if (ready) { let i = state.bars.length - 7; while (i > 0 && state.bars[i]! > from!) i -= 7; return unpack(state.bars.subarray(i)); }
      asked = true;
      try { const r = await load(id, timeframe, from, to); infos.set(id, r.info); return unpack(r.bars); }
      catch (e) { failed.add((e as Error).message); return []; }
    },
    async getSymbolInfo(id: string) {
      // 算市值要总股数，不影响别的，取不到就空着
      if (/shares_outstanding_total/.test(job.source) && infos.get(id)?.shares === undefined) try { infos.set(id, (await load(id, '')).info); } catch { /* 没有这个品种 */ }
      return symbolInfo(infos.get(id) ?? { ...job.info, ...(id !== ticker && { ticker: id.includes(':') ? id : `${ticker.slice(0, ticker.indexOf(':'))}:${id}` }) });
    },
  }, ticker, job.timeframe, count, { trim: { main: whole && type === 'strategy', side: whole }, ...limits });
  const context = await engine.run(indicator);
  // 代码有错时也读不出声明，所以先运行，让真正的错误先报出来
  if (!type) throw new Error('NO_DECLARATION');
  const finish = (all: number, warm = 0) => {
    let orders: Signal[] = [];
    const used = state.bars.length / 7, skip = Math.max(0, warm - (all - used)), count = used - skip;
    const result = resultOf(context as unknown as Parameters<typeof resultOf>[0], type, inputs, job.source);
    const s = (context as unknown as { strategy?: Record<string, any> }).strategy;
    if (type === 'strategy' && s) {
      result.inputs.push(...settingsOf(s.config, indicator.prop as Record<string, unknown>, job.inputs));
      const times = Array.from({ length: used }, (_, i) => state.bars[i * 7]!); result.backtest = backtestOf(s, engine.equity, times, state.bars.at(-2)!);
    }
    if (limits.orders && result.backtest) {
      const i = used - 2, slip = (Number(s!.config.slippage) || 0) * job.info.tick + job.info.tick / 1e3, time = state.bars[i * 7]!;
      orders = ordersOf(result.backtest.deals, engine.waiting, i, state.bars[i * 7 + 2]!, slip).map(o => ({ kind: 'order', title: o.buy ? 'buy' : 'sell', message: o.text, time }));
    }
    if (limits.follow) { if (type !== 'strategy' || !s) throw new Error('NOT_STRATEGY'); const times = Array.from({ length: used }, (_, i) => state.bars[i * 7]!); result.follow = followOf(s, engine.trades, times, state.bars.at(-2)!, job.source, [...failed, ...engine.lacks, ...(Number.isFinite(engine.since) && engine.since > times[0]! + 864e5 ? ['更小周期的历史不够长'] : [])]); }
    if (result.backtest && engine.since > result.backtest.from + 864e5 && Number.isFinite(engine.since)) result.warnings.unshift(`脚本用到的更小周期只有 ${new Date(engine.since).toISOString().slice(0, 10)} 以后的数据，更早的部分没有信号`);
    result.warnings.unshift(...failed, ...engine.lacks, ...(count < all - warm ? [`计算量很大，只算了最近 ${count.toLocaleString('en-US')} 根 K 线，更早的部分没有画`] : []));
    return Object.assign(result, { first: state.bars[skip * 7]!, count, ...(skip && { skip }), ...(limits.alerts && { alerts: [...signalsFrom(context), ...orders] }) });
  };
  const result = finish(job.bars.length / 7, job.warm), heavy = used.length < job.bars.length || performance.now() - begun > limits.budget / 6;
  // 取小周期的脚本、有行情没取到的、策略和 varip 变量每次都从头算，保证结果正确
  if (engine.kept && (!asked || engine.tails && !failed.size) && type === 'indicator' && !/\bvarip\b/.test(job.source)) { ready = true; live = Object.assign(state, { engine, context, finish, heavy }); }
  return result;
}
