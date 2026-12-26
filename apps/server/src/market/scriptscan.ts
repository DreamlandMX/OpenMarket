import { createHash } from 'node:crypto';
import { SCRIPT_SCAN_BARS, type ScanInterval, type Script, type ScriptRow, type ScriptScan, type SymbolId } from '@om/shared';
import type { Runner } from '../alerts/script.ts';
import type { Market } from './market.ts';
import { freshFor } from './scan.ts';

const GONE = 15_000, AGAIN = 60_000, EACH = 2, KEEP = 6000;
interface Done { at: number; row: ScriptRow | null; error?: string }
interface Want { script: Pick<Script, 'source' | 'inputs'>; symbols: readonly SymbolId[]; interval: ScanInterval; asked: number; lines: ScriptScan['lines'] }

/** 用脚本一个个品种算过去。同时最多两个，页面不再来问就停，进程也关掉 */
export class ScriptScanner {
  readonly #market: Pick<Market, 'page' | 'instrument'>; readonly #runner: Runner; readonly #now: () => number;
  readonly #done = new Map<string, Done>(); readonly #want = new Map<string, Want>(); readonly #busy = new Set<string>(); readonly #free = Array.from({ length: EACH }, (_, i) => `scan${i}`); #timer: NodeJS.Timeout | undefined;
  constructor(market: Pick<Market, 'page' | 'instrument'>, runner: Runner, now: () => number = Date.now) { this.#market = market; this.#runner = runner; this.#now = now; }

  ask(script: Want['script'], symbols: readonly SymbolId[], interval: ScanInterval): ScriptScan {
    // 代码或参数改了就是另一份
    const id = createHash('sha1').update(JSON.stringify([script.source, script.inputs, interval])).digest('hex'), old = this.#want.get(id), w: Want = { script, symbols, interval, asked: this.#now(), lines: old?.lines ?? [] };
    this.#want.set(id, w); this.#fill(); this.#timer ??= setInterval(() => this.#rest(), GONE).unref();
    const rows: ScriptScan['rows'] = {}; let left = 0, error: string | undefined, good = false;
    for (const s of symbols) { const key = `${id} ${s}`, d = this.#done.get(key); if (d) { rows[s] = d.row; if (d.error) error = d.error; else good = true; } if (!this.#fresh(key, interval)) left++; }
    // 有的品种能算、有的不能，多半是那个品种历史不够，不算脚本有错
    return { rows, left, lines: w.lines, ...(error && !good && { error }) };
  }
  stop() { clearInterval(this.#timer); this.#want.clear(); this.#runner.stop(); }
  #fresh(key: string, i: ScanInterval) { const d = this.#done.get(key); return !!d && this.#now() - d.at < (d.error ? AGAIN : freshFor(i)); }
  /** 没人用了就关掉脚本进程 */
  #rest() { for (const [id, w] of this.#want) if (this.#now() - w.asked > GONE) this.#want.delete(id); if (this.#want.size || this.#busy.size) return; clearInterval(this.#timer); this.#timer = undefined; for (const k of this.#free) this.#runner.drop(k); }
  #fill() {
    for (const [id, w] of this.#want) if (this.#now() - w.asked <= GONE) for (const s of w.symbols) {
      const key = `${id} ${s}`; if (this.#busy.has(key) || this.#fresh(key, w.interval)) continue; const slot = this.#free.pop(); if (!slot) return;
      this.#busy.add(key); void this.#one(slot, id, w, s, key).finally(() => { this.#busy.delete(key); this.#free.push(slot); this.#fill(); });
    }
  }
  async #one(slot: string, id: string, w: Want, s: SymbolId, key: string) {
    let done: Done;
    try {
      const instrument = this.#market.instrument(s); if (!instrument) throw new Error('没有这个品种');
      const { candles: bars } = await this.#market.page(s, w.interval, undefined, SCRIPT_SCAN_BARS, { background: true }); if (!bars.length) throw new Error('没有 K 线');
      const { signals, last = [] } = await this.#runner.run(slot, { ...w.script, lines: [], scan: true, bars, instrument, interval: w.interval }), from = bars.at(-2)?.time ?? 0;
      const now = this.#want.get(id); if (now) now.lines = last.map(({ key, name }) => ({ key, name }));
      done = { at: this.#now(), row: { v: Object.fromEntries(last.filter(l => Number.isFinite(l.value)).map(l => [l.key, l.value])), hit: [...new Set(signals.filter(x => x.kind !== 'order' && x.time >= from).map(x => x.kind === 'alert' ? '' : x.title))] } };
    } catch (e) { done = { at: this.#now(), row: null, error: (e as Error).message }; }
    this.#done.delete(key); this.#done.set(key, done); if (this.#done.size > KEEP) this.#done.delete(this.#done.keys().next().value!);
  }
}
