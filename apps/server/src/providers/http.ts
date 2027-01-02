import { clock } from '../clock.ts';

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

/** quiet 是回测要的长历史，让正在看的图先取；background 是后台存档，再给前两种留一半额度。short 是给图看的，合成很费的周期可以先少给几根。signal 中止后不再取 */
export interface FetchOpts { background?: boolean; quiet?: boolean; short?: boolean; signal?: AbortSignal }
interface Waiting { weight: number; reserve: number; rank: number; signal: AbortSignal | undefined; done: () => void; fail: (e: unknown) => void }

/** 令牌桶。每分钟最多用掉 perMinute + burst 的权重。急的先放行，同样急的先来先走 */
export class WeightLimiter {
  #tokens: number; #at = Date.now(); #waiting: Waiting[] = []; #busy = false; #wake = () => {};
  readonly #rate: number; readonly #burst: number;
  constructor(perMinute: number, burst: number) { this.#rate = perMinute / 60_000; this.#burst = this.#tokens = burst; }

  acquire(weight: number, { background, quiet, signal }: FetchOpts = {}): Promise<void> {
    return new Promise((done, fail) => {
      const rank = background ? 2 : quiet ? 1 : 0, at = this.#waiting.findIndex(w => w.rank > rank);
      this.#waiting.splice(at < 0 ? this.#waiting.length : at, 0, { weight: Math.min(weight, this.#burst), reserve: background ? this.#burst * 0.5 : 0, rank, signal, done, fail });
      if (!this.#busy) void this.#run(); else if (at === 0) this.#wake();
    });
  }
  async #run() {
    this.#busy = true;
    for (let w; w = this.#waiting[0];) {
      if (w.signal?.aborted) { this.#waiting.shift(); w.fail(w.signal.reason); continue; }
      const need = Math.min(this.#burst, w.weight + w.reserve), now = Date.now();
      this.#tokens = Math.min(this.#burst, this.#tokens + Math.max(0, now - this.#at) * this.#rate); this.#at = now;
      if (this.#tokens >= need) { this.#waiting.shift(); this.#tokens -= w.weight; w.done(); }
      // 期间来了更急的就叫醒
      else await Promise.race([sleep(Math.min(1000, Math.max(20, (need - this.#tokens) / this.#rate))), new Promise<void>(r => { this.#wake = r; })]);
    }
    this.#busy = false;
  }
}

/** 超时 10 秒。没有回音时再试一次，遇到 429 和 5xx 再试两次，其余错误直接抛出。 */
export async function fetchJson(url: string, init?: RequestInit): Promise<any> {
  for (let attempt = 0; ; attempt++) {
    let res: Response; const sent = Date.now();
    try { res = await fetch(url, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000) }); clock.hear(new URL(url).host, res.headers.get('date'), sent, Date.now(), res.headers.get('age')); if (res.ok) return await res.json(); }
    catch (e) {
      if (init?.signal?.aborted || (e as Error).name !== 'TimeoutError') throw e;
      if (attempt >= 1) throw new Error(`${new URL(url).host} 一直没有回应，可能是网络不稳定`); continue;
    }
    await res.body?.cancel();
    if (attempt >= 2 || (res.status !== 429 && res.status < 500)) throw new Error(`${new URL(url).host} 返回 ${res.status}`);
    // 对方要我们等很久时不干等，先报错，由要数据的那边过后再来
    const wait = Number(res.headers.get('retry-after')) * 1000 || 1000 * 2 ** attempt; if (wait > 15_000) throw new Error(`${new URL(url).host} 返回 ${res.status}`);
    await sleep(wait);
  }
}
