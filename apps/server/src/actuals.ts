import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { EconEvent } from '@om/shared';

/* 公布以后的实际值，来自圣路易斯联储。它留着每次公布时的那一版，拿公布当天和前一天的两版对比：
   多出来的那个月就是这次公布的，上个月的数变了就是修正过 */
type Points = ReadonlyMap<string, number>;
interface Series { /** 和预测值里的名字对得上才并在一起 */ name: string; same?: RegExp; id: string; how: (p: number[]) => number | undefined; show: (v: number) => string; /** 一季公布几次，后两次没有多出新的一季 */ again?: true }
const pct = (n: number) => (p: number[]) => { const a = p.at(-1), b = p.at(-1 - n); return a === undefined || !b ? undefined : (a / b - 1) * 100; }, plain = (p: number[]) => p.at(-1), diff = (p: number[]) => p.length < 2 ? undefined : p.at(-1)! - p.at(-2)!;
const tidy = (v: number, n: number) => (Math.abs(v) < 0.5 / 10 ** n ? 0 : v).toFixed(n), P = (v: number) => `${tidy(v, 1)}%`, P2 = (v: number) => `${v.toFixed(2)}%`, K = (v: number) => `${Math.round(v)}K`, M = (v: number) => `${(v / 1000).toFixed(2)}M`, B = (v: number) => `${(v / 1000).toFixed(1)}B`, one = pct(1), year = pct(12);
export const ACTUALS: Record<string, Series[]> = {
  cpi: [{ name: 'CPI 月率', id: 'CPIAUCSL', how: one, show: P }, { name: 'CPI 年率', id: 'CPIAUCNS', how: year, show: P }, { name: '核心 CPI 月率', id: 'CPILFESL', how: one, show: P }, { name: '核心 CPI 年率', id: 'CPILFENS', how: year, show: P }],
  ppi: [{ name: 'PPI 月率', id: 'PPIFIS', how: one, show: P }, { name: '核心 PPI 月率', id: 'PPIFES', how: one, show: P }],
  jobs: [{ name: '非农就业人数', id: 'PAYEMS', how: diff, show: K }, { name: '失业率', id: 'UNRATE', how: plain, show: P }, { name: '平均时薪月率', id: 'CES0500000003', how: one, show: P }],
  jolts: [{ name: 'JOLTS 职位空缺', id: 'JTSJOL', how: plain, show: M }],
  gdp: [{ name: 'GDP 季率', same: /^GDP 季率/, id: 'A191RL1Q225SBEA', how: plain, show: P, again: true }, { name: 'GDP 物价指数', same: /^GDP 物价指数/, id: 'A191RI1Q225SBEA', how: plain, show: P, again: true }],
  pce: [{ name: '核心 PCE 物价月率', id: 'PCEPILFE', how: one, show: P }, { name: '个人收入月率', id: 'PI', how: one, show: P }, { name: '个人支出月率', id: 'PCE', how: one, show: P }],
  trade: [{ name: '贸易帐', id: 'BOPGSTB', how: plain, show: B }],
  retail: [{ name: '零售销售月率', id: 'RSAFS', how: one, show: P }, { name: '核心零售销售月率', id: 'RSFSXMV', how: one, show: P }],
  durable: [{ name: '耐用品订单月率', id: 'DGORDER', how: one, show: P }, { name: '核心耐用品订单月率', id: 'ADXTNO', how: one, show: P }],
  housing: [{ name: '新屋开工', id: 'HOUST', how: plain, show: M }, { name: '营建许可', id: 'PERMIT', how: plain, show: M }],
  newhome: [{ name: '新屋销售', id: 'HSN1F', how: plain, show: K }],
  fomc: [{ name: '联邦基金利率', id: 'DFEDTARU', how: plain, show: P2 }],
  claims: [{ name: '初请失业金人数', id: 'ICSA', how: plain, show: v => K(v / 1000) }],
  output: [{ name: '工业产出月率', id: 'INDPRO', how: one, show: P }],
};
/** 这一次公布要查哪几样。别的国家和没有免费来源的是空的 */
export function seriesFor(e: EconEvent): Series[] {
  if (e.country !== 'USD') return []; const own = Object.hasOwn(ACTUALS, e.id.split(' ')[0]!) ? ACTUALS[e.id.split(' ')[0]!] : undefined;
  return own ?? Object.values(ACTUALS).flat().filter(s => e.parts?.some(p => p.name === s.name || s.same?.test(p.name)));
}
const dayBefore = (d: string) => new Date(Date.parse(d) - 864e5).toISOString().slice(0, 10);
/** 联储那边两版各一列，列名是编号加日期，返回后一版和前一版 */
export function parseVintages(csv: string, id: string, day: string, old = dayBefore(day)): [now: Points, before: Points] {
  const [head, ...rows] = csv.trim().split(/\r?\n/).map(l => l.split(',')), read = (d: string) => { const at = head!.indexOf(`${id}_${d.replaceAll('-', '')}`); return new Map(at < 0 ? [] : rows.flatMap(r => { const v = Number(r[at]); return r[at] && Number.isFinite(v) ? [[r[0]!, v] as const] : []; })); }; if (!head?.[0]?.startsWith('observation_date')) throw new Error('没有认出内容');
  return [read(day), read(old)];
}
export interface Value { name: string; actual: string; previous: string; /** 上一期的数改成了多少 */ revised?: string }
/** 从两版里算出这次的值。这一版还没有新的一期时是 null */
export function valueOf(s: Series, [now, before]: [Points, Points], late: boolean): Value | null {
  const all = [...now], fresh = all.length > 0 && !before.has(all.at(-1)![0]), changed = all.some(([k, v]) => before.get(k) !== v); if (!fresh && !(s.again && (changed || late))) return null;
  const nums = all.map(x => x[1]), old = [...before].map(x => x[1]), v = s.how(nums), was = s.how(old), mended = fresh ? s.how(nums.slice(0, -1)) : undefined; if (v === undefined) return null;
  const previous = was === undefined ? '' : s.show(was), after = mended === undefined ? '' : s.show(mended); return { name: s.name, actual: s.show(v), previous, ...(after && previous && after !== previous && { revised: after }) };
}
interface Kept { at: number; tries: number; values: Value[]; /** 全都有了 */ done: boolean; failed?: true }
const KEEP = 35 * 864e5, GIVE_UP = 6 * 864e5;
export class Actuals {
  readonly #file: string; readonly #dir: string; readonly #fetch: typeof fetch; readonly #now: () => number; #kept: Record<string, Kept> | undefined; #busy = false;
  constructor(dir: string, get: typeof fetch, now: () => number) { this.#dir = dir; this.#file = join(dir, 'actuals.json'); this.#fetch = get; this.#now = now; }
  async #load() { return this.#kept ??= await readFile(this.#file, 'utf8').then(t => JSON.parse(t) as Record<string, Kept>).catch((): Record<string, Kept> => ({})); }
  /** 把已经有的填进去，缺的在后面慢慢取 */
  async fill(events: readonly EconEvent[]): Promise<EconEvent[]> {
    const kept = await this.#load(), now = this.#now(), due = events.filter(e => e.time <= now && e.time > now - KEEP && seriesFor(e).length && this.#wants(kept[e.id], e.time)); if (due.length && !this.#busy) { this.#busy = true; void this.#work(due.reverse()).finally(() => { this.#busy = false; }); }
    // 还没公布的，把最近一次公布的写成“上次”
    const last = new Map<string, EconEvent>(); for (const e of events) if (e.time <= now && kept[e.id]?.values.length) last.set(e.id.split(' ')[0]!, e);
    return events.map(e => {
      if (e.time > now) { const values = e.country === 'USD' ? kept[last.get(e.id.split(' ')[0]!)?.id ?? '']?.values ?? [] : [], had = e.parts ?? []; return !values.length || had.some(p => p.previous) ? e : { ...e, parts: had.length ? had.map(p => { const v = values.find(v => v.name === p.name); return v ? { ...p, previous: v.actual } : p; }) : values.map(v => ({ name: v.name, forecast: '', previous: v.actual })) }; } const list = seriesFor(e); if (!list.length || e.time <= now - KEEP) return e.parts?.length || list.length ? { ...e, actual: 'none' as const } : e;
      const k = kept[e.id], parts = [...e.parts ?? []]; for (const v of k?.values ?? []) { const s = list.find(x => x.name === v.name), n = parts.findIndex(p => p.name === v.name || s?.same?.test(p.name)), extra = { actual: v.actual, ...(v.revised && { revised: v.revised }) }; if (n < 0) parts.push({ name: v.name, forecast: '', previous: v.previous, ...extra }); else parts[n] = { ...parts[n]!, previous: parts[n]!.previous || v.previous, ...extra }; }
      return { ...e, ...(parts.length && { parts }), ...(!k?.done && { actual: !k ? 'load' as const : k.failed ? 'failed' as const : now - e.time > GIVE_UP ? 'none' as const : 'wait' as const }) };
    });
  }
  /** 刚公布的几分钟看一次，半天以后六小时一次，六天还没有就不再问 */
  #wants(k: Kept | undefined, time: number) { if (!k) return true; if (k.done) return false; const past = this.#now() - time; return (past < GIVE_UP || !!k.failed) && this.#now() - k.at > (k.failed ? 18e5 : past < 432e5 ? 6e5 : 216e5); }
  async #work(due: EconEvent[]) {
    const kept = await this.#load();
    for (const e of due) {
      const list = seriesFor(e), had = kept[e.id]; let values: Value[] = [], failed = false; try { values = await this.#one(list, e.time); } catch (x) { failed = true; console.warn('实际值没有取到', e.id, (x as Error).message); }
      kept[e.id] = { at: this.#now(), tries: (had?.tries ?? 0) + 1, values: values.length ? values : had?.values ?? [], done: values.length === list.length, ...(failed && { failed }) }; if (failed) break;
    }
    for (const [k, v] of Object.entries(kept)) if (v.at < this.#now() - 2 * KEEP) delete kept[k];
    try { await mkdir(this.#dir, { recursive: true }); await writeFile(this.#file, JSON.stringify(kept)); } catch (e) { console.warn('实际值没有存下来', (e as Error).message); }
  }
  async #one(list: Series[], time: number): Promise<Value[]> {
    // 利率是第二天才生效的，那边按天记
    const rate = list[0]!.id === 'DFEDTARU', day = new Date(time + (rate ? 864e5 : 0)).toISOString().slice(0, 10), from = new Date(time - 500 * 864e5).toISOString().slice(0, 10), twice = <T,>(f: (s: Series) => [T, T]) => list.flatMap(f).join(','), late = this.#now() - time > 2 * 864e5;
    // 有的隔一天才更新，过了一天就看后一天的那版
    const seen = this.#now() - time > 1.5 * 864e5 ? new Date(time + 864e5).toISOString().slice(0, 10) : day, old = dayBefore(day);
    if (rate) { const text = await this.#text(`id=DFEDTARU&cosd=${new Date(time - 5 * 864e5).toISOString().slice(0, 10)}&coed=${day}`), rows = text.trim().split(/\r?\n/).slice(1).map(l => l.split(',') as [string, string]).filter(r => r[1]), now = rows.at(-1), was = rows.at(-2); return now?.[0] === day && was ? [{ name: list[0]!.name, actual: P2(Number(now[1])), previous: P2(Number(was[1])) }] : []; }
    const csv = await this.#text(`id=${twice(s => [s.id, s.id])}&vintage_date=${twice(() => [seen, old])}&cosd=${twice(() => [from, from])}`); return list.flatMap(s => valueOf(s, parseVintages(csv, s.id, seen, old), late) ?? []);
  }
  async #text(query: string) { const r = await this.#fetch(`https://alfred.stlouisfed.org/graph/alfredgraph.csv?${query}`, { headers: { 'user-agent': 'OpenMarket/1.0 (personal local app)' }, signal: AbortSignal.timeout(20_000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); }
}
