import { OPTION_COINS, TERMS, YIELD_FROM, type YieldArea, type OptionBoard, type OptionCoin, type OptionQuote, type YieldDay } from '@om/shared';

const HEAD = { 'user-agent': 'OpenMarket/1.0 (personal local app)' };
/** 财政部的表格，从旧到新 */
export function parseYields(csv: string): YieldDay[] {
  const [head, ...rows] = csv.trim().split(/\r?\n/).map(l => l.split(',').map(c => c.replace(/^"|"$/g, '').trim())), at = TERMS.map(t => head!.indexOf(t));
  return rows.flatMap(r => { const m = /^(\d\d)\/(\d\d)\/(\d{4})$/.exec(r[0] ?? ''); return m ? [{ day: `${m[3]}-${m[1]}-${m[2]}`, y: at.map(i => { const v = i < 0 || !r[i] ? NaN : Number(r[i]); return Number.isFinite(v) ? v : null; }) }] : []; }).sort((a, b) => a.day.localeCompare(b.day));
}
/** 欧洲央行按 AAA 级国债算的曲线，和 TERMS 一一对应，没有 1 个月的 */
const EURO = ['', 'SR_3M', 'SR_6M', 'SR_1Y', 'SR_2Y', 'SR_3Y', 'SR_5Y', 'SR_7Y', 'SR_10Y', 'SR_20Y', 'SR_30Y'];
export function parseEuro(csv: string): YieldDay[] {
  const [head, ...rows] = csv.trim().split(/\r?\n/).map(l => l.split(',')), out = new Map<string, (number | null)[]>(), [term, day, value] = ['DATA_TYPE_FM', 'TIME_PERIOD', 'OBS_VALUE'].map(k => head!.indexOf(k)) as [number, number, number];
  for (const r of rows) { const i = EURO.indexOf(r[term]!), v = Number(r[value]); if (i < 1 || !r[value] || !Number.isFinite(v) || !/^\d{4}-\d\d-\d\d$/.test(r[day]!)) continue; let y = out.get(r[day]!); if (!y) out.set(r[day]!, y = TERMS.map(() => null)); y[i] = +v.toFixed(3); }
  return [...out].map(([d, y]) => ({ day: d, y })).sort((a, b) => a.day.localeCompare(b.day));
}
/** 日本财务省的表格，最短 1 年 */
export function parseJapan(csv: string): YieldDay[] {
  const lines = csv.trim().split(/\r?\n/).map(l => l.split(',').map(c => c.trim())), head = lines.find(l => l[0] === 'Date') ?? [], at = TERMS.map(t => t.endsWith('Yr') ? head.indexOf(`${t.slice(0, -3)}Y`) : -1);
  return lines.flatMap(r => { const m = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(r[0] ?? ''); return m ? [{ day: `${m[1]}-${m[2]!.padStart(2, '0')}-${m[3]!.padStart(2, '0')}`, y: at.map(i => { const v = i < 0 || !r[i] ? NaN : Number(r[i]); return Number.isFinite(v) ? v : null; }) }] : []; }).sort((a, b) => a.day.localeCompare(b.day));
}
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'], num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : undefined;
/** Deribit 的期权报价以币计价，换成美元 */
export function parseOptions(rows: Record<string, unknown>[], now: number): OptionBoard {
  let spot = 0; const list = rows.flatMap((r): OptionQuote[] => {
    const m = /^[A-Z]+-(\d{1,2})([A-Z]{3})(\d\d)-(\d+)-([CP])$/.exec(String(r.instrument_name)), month = m ? MONTHS.indexOf(m[2]!) : -1, base = num(r.estimated_delivery_price) ?? num(r.underlying_price), mark = num(r.mark_price), iv = num(r.mark_iv); if (!m || month < 0 || !base || mark === undefined || iv === undefined) return [];
    spot ||= base; const own = num(r.underlying_price) ?? base, usd = (v: unknown) => { const x = num(v); return x === undefined ? undefined : x * own; }, bid = usd(r.bid_price), ask = usd(r.ask_price);
    return [{ expiry: `20${m[3]}-${String(month + 1).padStart(2, '0')}-${m[1]!.padStart(2, '0')}`, strike: +m[4]!, type: m[5] as 'C' | 'P', ...(bid !== undefined && { bid }), ...(ask !== undefined && { ask }), mark: mark * own, iv, oi: num(r.open_interest) ?? 0, volume: num(r.volume) ?? 0 }];
  });
  return { spot, at: now, list };
}
/** 美国国债收益率和加密货币期权。看的时候才取 */
export class Rates {
  readonly #fetch: typeof fetch; readonly #now: () => number; readonly #years = new Map<string, { at: number; days: YieldDay[] }>(); #jp: { at: number; days: YieldDay[] } | undefined; readonly #boards = new Map<OptionCoin, OptionBoard>(); readonly #busy = new Map<string, Promise<unknown>>();
  constructor(get: typeof fetch = fetch, now: () => number = Date.now) { this.#fetch = get; this.#now = now; }
  #once<T>(key: string, run: () => Promise<T>): Promise<T> { const had = this.#busy.get(key) as Promise<T> | undefined; if (had) return had; const job = run().finally(() => this.#busy.delete(key)); this.#busy.set(key, job); return job; }
  /** 最近两年的。欧洲那边一年要等十几秒，只取最近几天的 */
  async yields(area: YieldArea = 'us'): Promise<YieldDay[]> {
    const now = new Date(this.#now()); if (area === 'eu') return this.until('eu', now.toISOString().slice(0, 10)); if (area === 'jp') return (await this.#japan(true)).slice(-20);
    const y = now.getUTCFullYear(), [old, own] = await Promise.all([this.#year(y - 1).catch(() => []), this.#year(y)]); return [...old, ...own];
  }
  /** 某一天和它前面十天的，那天休市时用得上 */
  async until(area: YieldArea, day: string): Promise<YieldDay[]> {
    const y = Number(day.slice(0, 4)), from = new Date(Date.parse(day) - 10 * 864e5).toISOString().slice(0, 10), inside = (all: YieldDay[]) => all.filter(d => d.day >= from && d.day <= day);
    if (area === 'jp') return inside(await this.#japan(this.#now() - Date.parse(day) < 70 * 864e5));
    if (area === 'us') { const years = [...new Set([Number(from.slice(0, 4)), y])].filter(x => x >= YIELD_FROM.us); return inside((await Promise.all(years.map(x => this.#year(x)))).flat()); }
    return this.#kept(`eu ${day}`, this.#now() - Date.parse(day) > 20 * 864e5, async () => parseEuro(await this.#text(`https://data-api.ecb.europa.eu/service/data/YC/B.U2.EUR.4F.G_N_A.SV_C_YM.${EURO.filter(Boolean).join('+')}?startPeriod=${from}&endPeriod=${day}&format=csvdata&detail=dataonly`)));
  }
  /** 财政部一年一个文件 */
  #year(year: number) { return this.#kept(`us ${year}`, year < new Date(this.#now()).getUTCFullYear(), async () => parseYields(await this.#text(`https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/${year}/all?type=daily_treasury_yield_curve&field_tdr_date_value=${year}&page&_format=csv`))); }
  /** 以前的取一次就够，新的六小时取一次，断网时用旧的 */
  #kept(key: string, old: boolean, get: () => Promise<YieldDay[]>): Promise<YieldDay[]> {
    const had = this.#years.get(key); if (had && (old || this.#now() - had.at < 216e5)) return Promise.resolve(had.days);
    return this.#once(key, async () => { try { const days = await get(); this.#years.delete(key); this.#years.set(key, { at: this.#now(), days }); if (this.#years.size > 60) this.#years.delete(this.#years.keys().next().value!); return days; } catch (e) { if (had) return had.days; throw e; } });
  }
  async #text(url: string) { const r = await this.#fetch(url, { headers: HEAD, signal: AbortSignal.timeout(25_000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); }
  /** 日本的历史是一整份，这个月的另外一份 */
  async #japan(now: boolean): Promise<YieldDay[]> {
    const at = 'https://www.mof.go.jp/english/policy/jgbs/reference/interest_rate/', all = this.#jp && this.#now() - this.#jp.at < 432e5 ? this.#jp.days : await this.#once('jp all', async () => { const days = parseJapan(await this.#text(`${at}historical/jgbcme_all.csv`)); this.#jp = { at: this.#now(), days }; return days; }); if (!now) return all;
    const last = all.at(-1)?.day ?? '', month = await this.#text(`${at}jgbcme.csv`).then(parseJapan, () => []); return [...all, ...month.filter(d => d.day > last)];
  }
  options(coin: OptionCoin): Promise<OptionBoard> {
    const had = this.#boards.get(coin); if (had && this.#now() - had.at < 15_000) return Promise.resolve(had);
    return this.#once(coin, async () => { if (!OPTION_COINS.includes(coin)) throw new Error('没有这个币的期权'); const r = await this.#fetch(`https://www.deribit.com/api/v2/public/get_book_summary_by_currency?currency=${coin}&kind=option`, { headers: HEAD, signal: AbortSignal.timeout(15_000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); const b = parseOptions(((await r.json()) as { result?: Record<string, unknown>[] }).result ?? [], this.#now()); if (!b.list.length) throw new Error('没有期权数据'); this.#boards.set(coin, b); return b; });
  }
}
