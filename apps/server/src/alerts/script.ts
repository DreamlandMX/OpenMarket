import { fork, type ChildProcess } from 'node:child_process';
import type { Candle, Instrument, Interval } from '@om/shared';
import { infoOf, pack, ScriptMarket, toTimeframe } from '../../../web/src/pine/market.ts';
import { explain } from '../../../web/src/pine/messages.ts';
import type { Follow } from '../../../web/src/pine/follow.ts';
import type { Signal } from '../../../web/src/pine/result.ts';
import type { Market } from '../market/market.ts';
import { CHILD, CHILD_READS } from '../paths.ts';
import type { FromChild, Last, ToChild } from './child.ts';

export interface Job { source: string; inputs: Record<string, unknown>; /** 要哪几条线的数值 */ lines: string[]; /** 要策略的买卖信号 */ orders?: boolean; /** 只要每条线最后一根的数值 */ scan?: boolean; /** 模拟账户跟单用 */ follow?: boolean; bars: Candle[]; instrument: Instrument; interval: Interval }
/** lines 和 bars 一样长，没有值的是 NaN */
export interface Outcome { signals: Signal[]; lines: Record<string, ArrayLike<number>>; last?: Last[]; follow?: Follow }
export interface Runner { /** key 相同的留着状态，下次只算新的那根 */ run(key: string, job: Job): Promise<Outcome>; drop(key: string): void; stop(): void }

const NOTHING: Outcome = { signals: [], lines: {} };
const LIMIT = 60_000, AT_ONCE = 2;
interface Slot { child: ChildProcess | undefined; done: ((v: Outcome) => void) | undefined; fail: ((e: Error) => void) | undefined; id: number; job: Job | undefined }

/** 每份脚本一个进程，同时最多算两份 */
export class ScriptRunner implements Runner {
  readonly #market: Market; readonly #data: ScriptMarket; readonly #slots = new Map<string, Slot>(); readonly #queue: (() => void)[] = []; #busy = 0; #stopped = false;
  constructor(market: Market, shares?: (symbol: string) => Promise<number | undefined>) { this.#market = market; this.#data = new ScriptMarket((s, i, to, _signal, limit = 1000) => market.page(s, i as Interval, to, limit), shares); }

  /** 同一份脚本排队算，后一次不会顶掉前一次 */
  readonly #turn = new Map<string, Promise<unknown>>();
  run(key: string, job: Job): Promise<Outcome> {
    const gone = this.#gone.get(key), mine = (this.#turn.get(key) ?? Promise.resolve()).then(() => this.#run(key, job, () => this.#gone.get(key) !== gone)), tail = mine.catch(() => {}).then(() => { if (this.#turn.get(key) === tail) { this.#turn.delete(key); this.#gone.delete(key); } });
    this.#turn.set(key, tail); return mine;
  }
  async #run(key: string, job: Job, gone: () => boolean): Promise<Outcome> {
    if (this.#busy >= AT_ONCE) await new Promise<void>(go => this.#queue.push(go)); else this.#busy++;
    let s: Slot | undefined, timer: NodeJS.Timeout | undefined;
    try {
      if (this.#stopped || /* 排队的时候已经删掉了 */ gone()) return NOTHING;
      s = this.#slots.get(key); if (!s) this.#slots.set(key, s = { child: undefined, done: undefined, fail: undefined, id: 0, job: undefined });
      const slot = s, child = slot.child ??= this.#spawn(slot), id = ++slot.id; slot.job = job;
      const result = new Promise<Outcome>((done, fail) => { slot.done = done; slot.fail = fail; });
      timer = setTimeout(() => slot.fail?.(new Error('TOO_LONG')), LIMIT);
      child.send({ type: 'run', id, source: job.source, inputs: job.inputs, lines: job.lines, ...(job.orders && { orders: true }), ...(job.scan && { scan: true }), ...(job.follow && { follow: true }), bars: pack(job.bars, job.interval), info: infoOf(job.instrument), timeframe: toTimeframe(job.interval) } satisfies ToChild);
      return await result;
    } catch (e) {
      // 出错后换新的进程，不留半截状态
      s?.child?.kill(); if (s) s.child = undefined;
      throw new Error(explain((e as Error).message).text);
    } finally {
      clearTimeout(timer); if (s) s.done = s.fail = undefined;
      const next = this.#queue.shift(); if (next) next(); else this.#busy--;
    }
  }
  /** 每个脚本丢掉过几次 */ readonly #gone = new Map<string, number>();
  drop(key: string) { if (this.#turn.has(key)) this.#gone.set(key, (this.#gone.get(key) ?? 0) + 1); const s = this.#slots.get(key); this.#slots.delete(key); s?.child?.kill(); s?.done?.(NOTHING); }
  stop() { this.#stopped = true; for (const k of [...this.#slots.keys()]) this.drop(k); this.#queue.splice(0).forEach(go => go()); }

  #spawn(s: Slot): ChildProcess {
    const read = CHILD_READS.map(p => `--allow-fs-read=${p}`);
    const child = fork(CHILD, [], { execArgv: ['--permission', ...read, '--max-old-space-size=1024'], serialization: 'advanced', env: { SystemRoot: process.env.SystemRoot }, stdio: ['ignore', 'ignore', 'pipe', 'ipc'] });
    let err = ''; child.stderr!.on('data', d => { err = (err + d).slice(-2000); });
    child.on('message', async (m: FromChild) => {
      if (s.child !== child) return;
      if (m.type === 'need') {
        const answer = (a: Omit<Extract<ToChild, { type: 'bars' }>, 'type' | 'key'>) => { if (s.child === child && child.connected) child.send({ type: 'bars', key: m.key, ...a } satisfies ToChild); };
        try { answer(await this.#data.bars(m.ticker, m.timeframe, m.from, m.to, await this.#market.instruments(), s.job!.instrument)); } catch (e) { answer({ error: (e as Error).message }); }
      } else if (m.id !== s.id) return;
      else if (m.type === 'done') s.done?.({ signals: m.alerts, lines: m.lines, ...(m.last && { last: m.last }), ...(m.follow && { follow: m.follow }) }); else s.fail?.(new Error(m.error));
    });
    child.on('error', e => { if (s.child === child) s.fail?.(e); });
    child.on('exit', () => { if (s.child !== child) return; s.child = undefined; if (err) console.warn('脚本进程退出', err); s.fail?.(new Error('运行脚本的进程意外退出')); });
    return child;
  }
}
