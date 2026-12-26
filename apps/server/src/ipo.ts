import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { Ipo, IpoStatus } from '@om/shared';

const text = (v: unknown, n = 80) => typeof v === 'string' ? v.trim().slice(0, n) : '', num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0, day = (v: unknown) => num(v) ? new Date(v as number).toISOString().slice(0, 10) : '', GROUP: Record<IpoStatus, number> = { expected: 0, priced: 1, filed: 2, postponed: 3, withdrawn: 4 };
/** 纽交所的上市日历，纳斯达克的也在里面 */
export function parseIpos(raw: { calendarList?: Record<string, unknown>[] }): Ipo[] {
  if (!Array.isArray(raw.calendarList)) throw new Error('没有认出内容');
  return raw.calendarList.flatMap((r): Ipo[] => {
    const name = text(r.issuer_nm); if (!name) return []; const why = text(r.withdrawn_postponed_txt, 300), said = text(r.deal_status_desc).toLowerCase(), off = num(r.withdrawn_postponed_dt) > 0, expected = text(r.expected_dt_report, 40), fixed = num(r.offer_px_usd);
    const status: IpoStatus = off || /postpon|withdr/.test(said) ? /withdr/i.test(said) || /withdr/i.test(why) && !/postpon/i.test(why) ? 'withdrawn' : 'postponed' : /pric/.test(said) || fixed ? 'priced' : expected && !/^(tba|tbd|n\/a)$/i.test(expected) ? 'expected' : 'filed';
    return [{ name, code: text(r.symbol, 12), exchange: text(r.custom_group_exchange_nm, 20), industry: text(r.custom_group_industry_nm, 40), price: fixed ? fixed.toFixed(2) : text(r.current_file_price_range_usd, 30).replace(/^n\/a$/i, ''), shares: num(r.offer_size_inc_shoe_qty) || num(r.current_shares_filed), raise: num(r.offer_greenshoe_inc_proceeds_usd_amt) || num(r.current_filed_proceeds_with_overallotment_usd_amt), status, expected: status === 'expected' ? expected : '', day: status === 'priced' ? day(r.price_dt) : status === 'filed' ? day(r.amended_file_dt) || day(r.init_file_dt) : off ? day(r.withdrawn_postponed_dt) : '' }];
  }).sort((a, b) => GROUP[a.status] - GROUP[b.status] || b.day.localeCompare(a.day) || a.name.localeCompare(b.name));
}
/** 美国要上市的公司。看的时候才取，六小时一次 */
export class Ipos {
  readonly #file: string; readonly #fetch: typeof fetch; readonly #now: () => number; #busy: Promise<{ at: number; list: Ipo[] }> | undefined; #had: { at: number; list: Ipo[] } | undefined; #bad = 0;
  constructor(file: string, get: typeof fetch = fetch, now: () => number = Date.now) { this.#file = file; this.#fetch = get; this.#now = now; }
  get() { return this.#busy ??= this.#load().finally(() => { this.#busy = undefined; }); }
  async #load() {
    const had = this.#had ??= await readFile(this.#file, 'utf8').then(t => JSON.parse(t) as { at: number; list: Ipo[] }).catch(() => undefined); if (had && (this.#now() - had.at < 216e5 || this.#now() - this.#bad < 6e5)) return had;
    try { const r = await this.#fetch('https://www.nyse.com/api/ipo-center/calendar', { headers: { 'user-agent': 'OpenMarket/1.0 (personal local app)', accept: 'application/json' }, signal: AbortSignal.timeout(15_000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); const v = this.#had = { at: this.#now(), list: parseIpos(await r.json() as never) }; await mkdir(dirname(this.#file), { recursive: true }); await writeFile(this.#file, JSON.stringify(v)); return v; } catch (e) { this.#bad = this.#now(); if (had) return had; throw e; }
  }
}
