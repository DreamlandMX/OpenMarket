import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { dividendDates, isUsShare, type Dividend, type Instrument, type Payouts, type SymbolId } from '@om/shared';

const FRESH = 864e5, AGAIN = 6e5;
interface Raw { chart?: { result?: { events?: { dividends?: Record<string, { amount: number; date: number }>; splits?: Record<string, { date: number; numerator: number; denominator: number }> } }[] | null } }
/** 日期是美东开盘的时刻，换成那天 */
const dayOf = (seconds: number) => new Date(seconds * 1000).toISOString().slice(0, 10);
export function parsePayouts(raw: Raw): Payouts {
  const { dividends = {}, splits = {} } = raw.chart?.result?.[0]?.events ?? {}, byDay = (a: { day: string }, b: { day: string }) => a.day.localeCompare(b.day);
  return {
    dividends: Object.values(dividends).filter(d => d.amount > 0 && d.date > 0).map(d => ({ day: dayOf(d.date), amount: d.amount })).sort(byDay),
    splits: Object.values(splits).filter(s => s.numerator > 0 && s.denominator > 0 && s.date > 0).map(s => ({ day: dayOf(s.date), a: s.numerator, b: s.denominator })).sort(byDay),
  };
}
/** 美股和 ETF 的除息日、拆股日，来自雅虎财经的公开接口。一天最多取一次，存在本机 */
export class PayoutFeed {
  readonly #dir: string; readonly #fetch: typeof fetch; readonly #busy = new Map<string, Promise<Payouts | null>>(); readonly #bad = new Map<string, number>(); #last: Promise<unknown> = Promise.resolve();
  constructor(dir: string, get: typeof fetch = fetch) { this.#dir = dir; this.#fetch = get; }
  /** 一批股票的分红日期。先给已经知道的，其余慢慢取，left 是还剩几家。不分红的是 null */
  readonly #known = new Map<string, { at: number; v: Payouts | null }>();
  dividends(list: readonly Pick<Instrument, 'id' | 'kind' | 'underlying'>[], now = Date.now()): { rows: Record<SymbolId, Dividend | null>; left: number } {
    const rows: Record<SymbolId, Dividend | null> = {}, left = new Set<string>();
    for (const i of list) {
      const code = i.underlying; if (!isUsShare(i) || !/^[A-Z]{1,6}$/.test(code)) { rows[i.id] = null; continue; } const k = this.#known.get(code); if (k) rows[i.id] = k.v && dividendDates(k.v.dividends, now);
      if (!k || now - k.at > FRESH) { if (!k) left.add(code); if (!this.#busy.has(code)) void this.get(i).then(v => { this.#known.set(code, { at: Date.now(), v }); }, () => { this.#known.set(code, { at: Date.now() - FRESH + AGAIN, v: k?.v ?? null }); }); }
    }
    return { rows, left: left.size };
  }
  /** 不是美股的返回 null */
  get(i: Pick<Instrument, 'kind' | 'underlying'>, /** 存着的只认十分钟以内的，取不到就抛错 */ fresh = false): Promise<Payouts | null> {
    const code = i.underlying; if (!isUsShare(i) || !/^[A-Z]{1,6}$/.test(code)) return Promise.resolve(null); const key = `${code}${fresh ? ' now' : ''}`, now = this.#busy.get(key); if (now) return now;
    const job = this.#load(code, fresh).finally(() => this.#busy.delete(key)); this.#busy.set(key, job); return job;
  }
  async #load(code: string, fresh: boolean): Promise<Payouts | null> {
    const file = join(this.#dir, `${code}.json`), kept = await readFile(file, 'utf8').then(t => JSON.parse(t) as { at: number; v: Payouts | null }).catch(() => null);
    if (kept && Date.now() - kept.at < (fresh ? AGAIN : FRESH)) return kept.v; if (Date.now() - (this.#bad.get(code) ?? 0) < (fresh ? 1e4 : AGAIN)) { if (kept && !fresh) return kept.v; throw new Error('刚刚没有取到'); }
    // 一个一个取
    const turn = this.#last.then(async () => {
      const r = await this.#fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${code}?range=10y&interval=3mo&events=div%2Csplit`, { headers: { 'user-agent': 'OpenMarket/1.0 (personal local app)' }, signal: AbortSignal.timeout(15_000) });
      if (r.status === 404) return null; if (!r.ok) throw new Error(`HTTP ${r.status}`); return parsePayouts(await r.json() as Raw);
    }); this.#last = turn.catch(() => {});
    try { const v = await turn; await mkdir(this.#dir, { recursive: true }); await writeFile(file, JSON.stringify({ at: Date.now(), v })); return v; } catch (e) { this.#bad.set(code, Date.now()); if (kept && !fresh) return kept.v; throw e; }
  }
}
