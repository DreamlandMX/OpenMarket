import { EMPTY, rewind, trade, type Paper, type Side } from './paper.ts';
import { nextTime, type Candle, type HistoryPage, type Interval } from '@om/shared';

export const SPEEDS = [0.5, 1, 2, 5, 10] as const;
/** 起点左边至少留这么多根，往回最多取这么多根 */
export const BEFORE = 300, MOST = 20_000;
export interface ReplayState { /** 正在选从哪根开始 */ picking: boolean; loading: boolean; /** 图上只有回放到的部分 */ on: boolean; playing: boolean; /** 每秒几根 */ speed: number; /** 图上最后一根的开盘时间 */ time: number | undefined; /** 后面还有走完的 K 线 */ more: boolean; error: string; /** 跟着别的图放，自己没有控制条 */ following: boolean; /** 能不能往回退一根 */ less: boolean; /** 图上最后一根的收盘价 */ price: number | undefined; /** 练手的模拟买卖 */ paper: Paper }
/** 图表要提供的几件事 */
export interface Stage { key: () => string; interval: () => Interval; load: (time: number, signal: AbortSignal) => Promise<HistoryPage>; /** 重新显示：回放中只给 head() */ reset: () => void; push: (c: Candle) => void }
const IDLE: ReplayState = { picking: false, loading: false, on: false, playing: false, speed: 1, time: undefined, more: false, error: '', following: false, less: false, price: undefined, paper: EMPTY };

/** 从现有的 K 线往前取，直到起点左边够看 */
export async function gather(list: Candle[], time: number, page: (to: number | undefined) => Promise<HistoryPage>): Promise<HistoryPage> {
  let hasMore = true;
  while (hasMore && list.filter(c => c.time <= time).length < BEFORE) {
    if (list.length >= MOST) { if (list[0]!.time <= time) break; throw new Error(`这个周期最多往回 ${MOST.toLocaleString('en-US')} 根，请选近一点的日期，或换大一点的周期`); }
    const first = list[0]?.time, got = await page(first), older = got.candles.filter(c => first === undefined || c.time < first);
    list = [...older, ...list]; hasMore = got.hasMore && older.length > 0;
  }
  return { candles: list, hasMore };
}

/** 一次多出来的比这还多，就整张重画 */
const JUMP = 50;
/** 一格图的回放。后面的 K 线只留在这里，图、指标和脚本都拿不到 */
export class Replay {
  #state = IDLE; readonly #listeners = new Set<() => void>(); #stage: Stage | null = null;
  /** 放到了什么时刻。换到大周期再换回来，还在原来的地方 */
  #at = 0;
  #tape: Candle[] = []; #pos = 0; #hasMore = false; #key = ''; #timer: ReturnType<typeof setTimeout> | undefined; #abort = new AbortController();
  state = () => this.#state;
  subscribe = (f: () => void) => { this.#listeners.add(f); return () => { this.#listeners.delete(f); }; };
  #set(v: Partial<ReplayState>) { this.#state = { ...this.#state, ...v }; if (this.#state.on) { this.#state.less = this.#pos > 1; this.#state.price = this.#tape[this.#pos - 1]?.close; } this.#listeners.forEach(f => f()); }
  get active() { const { picking, loading, on } = this.#state; return picking || loading || on; }

  attach(s: Stage) { this.#stage = s; return () => { this.#off(); this.#stage = null; }; }
  /** 图表重新取数时调用。换了品种或周期：自己在放的，停在同一个时刻接着放，返回的等它换好，换不过去时是原因；还没开始放的和跟着别的图放的就退出 */
  check(): Promise<string> | undefined {
    if (!this.active && !this.#state.following || this.#stage?.key() === this.#key) return undefined;
    if (!this.#state.on || this.#state.following) { this.#off(); return undefined; }
    return this.#move();
  }
  async #move(): Promise<string> {
    const stage = this.#stage!, at = this.#at, same = stage.key().split(' ')[0] === this.#key.split(' ')[0]; this.pause(); this.#abort.abort(); const { signal } = this.#abort = new AbortController(); this.#key = stage.key(); this.#tape = []; this.#pos = 0; this.#set({ picking: false, loading: true, error: '', ...(!same && { paper: EMPTY }) });
    try {
      const { candles, hasMore } = await stage.load(at, signal); if (signal.aborted) return '';
      this.#tape = candles; const pos = this.#upTo(at); if (!pos) throw new Error('那时候还没有 K 线');
      this.#pos = pos; this.#hasMore = hasMore; this.#set({ loading: false, on: true, time: candles[pos - 1]!.time, more: this.#more() }); return '';
    } catch (e) { if (signal.aborted) return ''; this.#off(); return (e as Error).message; }
  }
  /** 图上现在能看到的 */
  head = (): HistoryPage => ({ candles: this.#tape.slice(0, this.#pos), hasMore: this.#hasMore });
  /** 取到的全部，包括还没放到的 */
  tape = (): readonly Candle[] => this.#tape;

  pick() { if (!this.#stage || this.#state.following) return; this.pause(); this.#key = this.#stage.key(); this.#set({ picking: true, error: '' }); }
  cancel() { if (!this.#state.on) this.#off(); else this.#set({ picking: false, error: '' }); }
  async start(time: number) {
    const stage = this.#stage; if (!stage) return;
    this.pause(); this.#abort.abort(); const { signal } = this.#abort = new AbortController(); this.#key = stage.key(); this.#set({ picking: false, loading: true, error: '' });
    try {
      const { candles, hasMore } = await stage.load(time, signal); if (signal.aborted) return;
      let pos = 0; while (pos < candles.length && candles[pos]!.time <= time && this.#closed(candles[pos]!)) pos++;
      if (!pos) throw new Error('这个时间之前没有 K 线，请选晚一点的');
      this.#tape = candles; this.#pos = pos; this.#hasMore = hasMore; this.#at = nextTime(stage.interval(), candles[pos - 1]!.time); this.#set({ paper: EMPTY, loading: false, on: true, time: candles[pos - 1]!.time, more: this.#more() });
      stage.reset();
    } catch (e) { if (!signal.aborted) this.#set({ loading: false, picking: true, error: (e as Error).message }); }
  }
  /** 放到了什么时刻，图上最后一根这时已经走完 */
  get until() { const { on, time } = this.#state; return on && time !== undefined ? this.#at : undefined; }
  #target = 0;
  /** 跟着别的图放到 t，只显示那时候已经走完的 */
  async follow(t: number) {
    const stage = this.#stage; if (!stage) return; const { on, loading, following } = this.#state, back = t < this.#target; this.#target = t;
    // 正在取数时只记下新的时间，取好以后放到那里
    if (following && loading && !back) return;
    if (following && on && !back) return this.#advance();
    // 往回退一两根，手上的就够，不用重新取
    if (following && on && !loading) { const to = this.#upTo(t); if (to >= Math.min(BEFORE, this.#pos - 1) && to > 0) { this.#pos = to; this.#set({ time: this.#tape[to - 1]!.time, more: this.#more() }); this.#stage!.reset(); return; } }
    // 上次没跟上：那时候还没有 K 线的，到了有的时候再开始；没取到的不反复去取
    if (following && !back) { if (this.#upTo(t)) this.#join(); return; }
    this.#abort.abort(); clearTimeout(this.#timer); const { signal } = this.#abort = new AbortController(); this.#key = stage.key(); // 已经收到的留着，取的时候要接在后面
    this.#set({ ...IDLE, speed: this.#state.speed, following: true, loading: true });
    try {
      const { candles, hasMore } = await stage.load(t, signal); if (signal.aborted) return;
      this.#tape = candles; this.#hasMore = hasMore; if (!this.#upTo(this.#target)) throw new Error('那时候还没有 K 线'); this.#join();
    } catch (e) { if (!signal.aborted) this.#set({ ...IDLE, speed: this.#state.speed, following: true, error: (e as Error).message }); }
  }
  #join() { this.#pos = this.#upTo(this.#target); this.#set({ loading: false, on: true, error: '', time: this.#tape[this.#pos - 1]!.time, more: this.#more() }); this.#stage!.reset(); }
  #upTo(t: number) { const iv = this.#stage!.interval(); let n = 0; while (n < this.#tape.length && nextTime(iv, this.#tape[n]!.time) <= t && this.#closed(this.#tape[n]!)) n++; return n; }
  #advance() {
    const to = this.#upTo(this.#target), more = to - this.#pos; if (more <= 0) return;
    if (more > JUMP) this.#pos = to; else while (this.#pos < to) this.#stage!.push(this.#tape[this.#pos++]!);
    this.#set({ time: this.#tape[to - 1]!.time, more: this.#more() }); if (more > JUMP) this.#stage!.reset();
  }
  /** 没走完的 K 线不放，不然会看到它中途的样子 */
  #closed(c: Candle) { return nextTime(this.#stage!.interval(), c.time) <= Date.now(); }
  #more() { const c = this.#tape[this.#pos]; return !!c && this.#closed(c); }
  /** 回放时收到的实时行情，先存着 */
  live(c: Candle) {
    if (this.#state.loading && !this.#tape.length) return;
    const last = this.#tape.at(-1); if (last && c.time < last.time) return;
    if (last?.time === c.time) this.#tape[this.#tape.length - 1] = c; else this.#tape.push(c);
    if (this.#more() !== this.#state.more) this.#set({ more: this.#more() });
  }
  step() {
    if (!this.#state.on || this.#state.loading) return;
    if (!this.#more()) { this.pause(); if (this.#state.more) this.#set({ more: false }); return; }
    const c = this.#tape[this.#pos++]!; this.#at = Math.max(this.#at, nextTime(this.#stage!.interval(), c.time)); this.#stage!.push(c); this.#set({ time: c.time, more: this.#more() }); if (!this.#state.more) this.pause();
  }
  /** 往回退一根 */
  back() {
    if (!this.#state.on || this.#state.loading || this.#pos <= 1) return; this.pause();
    const c = this.#tape[--this.#pos - 1]!; this.#at = nextTime(this.#stage!.interval(), c.time); this.#set({ time: c.time, more: this.#more(), paper: rewind(this.#state.paper, this.#at) }); this.#stage!.reset();
  }
  /** 按图上最后一根的收盘价模拟买卖 */
  trade(act: Side | 'flat') { const c = this.#tape[this.#pos - 1]; if (this.#state.on && c) this.#set({ paper: trade(this.#state.paper, act, this.#at, c.close) }); }
  toggle() { if (this.#state.playing) this.pause(); else if (this.#state.on && !this.#state.loading && this.#more()) { this.#set({ playing: true, picking: false }); this.#tick(); } }
  pause() { clearTimeout(this.#timer); if (this.#state.playing) this.#set({ playing: false }); }
  speed(n: number) { this.#set({ speed: n }); if (this.#state.playing) this.#tick(); }
  #tick() { clearTimeout(this.#timer); this.#timer = setTimeout(() => { this.step(); if (this.#state.playing) this.#tick(); }, 1000 / this.#state.speed); }
  /** 回到实时行情 */
  exit() { const { on } = this.#state; this.#off(); if (on) this.#stage?.reset(); }
  #off() { clearTimeout(this.#timer); this.#abort.abort(); this.#tape = []; this.#pos = 0; if (this.active || this.#state.following) this.#set({ ...IDLE, speed: this.#state.speed }); }
}
