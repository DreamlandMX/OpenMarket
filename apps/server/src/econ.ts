import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Actuals } from './actuals.ts';
import { COUNTRIES, IMPACTS, nyTime, usDaysOff, type EconEvent, type EconPage, type EconRemind, type Impact } from '@om/shared';

type Kind = 'fomc' | 'cpi' | 'ppi' | 'jobs' | 'jolts' | 'gdp' | 'pce' | 'trade' | 'retail' | 'durable' | 'housing' | 'newhome' | 'claims' | 'shut' | 'short';
const KINDS: Record<Kind, { name: string; impact: Impact }> = {
  fomc: { name: '美联储利率决议', impact: 3 }, cpi: { name: 'CPI 消费者物价', impact: 3 }, jobs: { name: '非农就业和失业率', impact: 3 }, pce: { name: 'PCE 物价和个人收支', impact: 3 }, gdp: { name: 'GDP 国内生产总值', impact: 3 }, ppi: { name: 'PPI 生产者物价', impact: 2 }, retail: { name: '零售销售', impact: 2 }, jolts: { name: 'JOLTS 职位空缺', impact: 2 },
  claims: { name: '初请失业金人数', impact: 2 }, shut: { name: '美股休市', impact: 3 }, short: { name: '美股提前收盘', impact: 2 }, durable: { name: '耐用品订单', impact: 2 }, housing: { name: '新屋开工和营建许可', impact: 1 }, newhome: { name: '新屋销售', impact: 1 }, trade: { name: '贸易帐', impact: 1 },
};
/** 官方日程里的一次。note 是这一次特别的名字 */
export interface Fixed { kind: Kind; time: number; note?: string }
/** 一周数据里的一条 */
export interface Loose { title: string; country: string; time: number; impact: Impact; forecast: string; previous: string }
const at = (y: number, m: number, d: number, h: number, min: number) => nyTime(Date.UTC(y, m - 1, d, h, min));
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** 美联储的会议日程。下午两点公布决议。跨月的写成 Apr/May 30-1，算后一个月 */
export function parseFomc(html: string): Fixed[] {
  const out: Fixed[] = [];
  for (const [, year, body] of html.matchAll(/(\d{4}) FOMC Meetings([\s\S]*?)(?=\d{4} FOMC Meetings|$)/g)) {
    const months = [...body!.matchAll(/fomc-meeting__month[^>]*>\s*<strong>([^<]*)/g)], days = [...body!.matchAll(/fomc-meeting__date[^>]*>([^<]*)/g)];
    months.forEach((m, i) => {
      const last = /^(\d+)-(\d+)(\*?)$/.exec(days[i]?.[1]?.trim() ?? ''), month = MONTHS.indexOf(m[1]!.trim().split('/').at(-1)!.slice(0, 3).toLowerCase()) + 1; if (!last || !month) return;
      out.push({ kind: 'fomc', time: at(+year!, month, +last[2]!, 14, 0), ...(last[3] && { note: '美联储利率决议，附经济预测和点阵图' }) });
    });
  }
  return out;
}
const BEA: Record<string, Kind> = { 'Gross Domestic Product': 'gdp', 'Personal Income and Outlays': 'pce', 'U.S. International Trade in Goods and Services': 'trade' };
export const parseBea = (raw: Record<string, { release_dates?: string[] } | string>): Fixed[] => Object.entries(BEA).flatMap(([name, kind]) => { const v = raw[name]; return typeof v === 'object' ? (v.release_dates ?? []).map(d => Date.parse(d)).filter(Number.isFinite).map(time => ({ kind, time })) : []; });
const CENSUS: [RegExp, Kind][] = [[/^Advance Monthly Sales for Retail/, 'retail'], [/^Advance Report on Durable Goods/, 'durable'], [/^New Residential Construction/, 'housing'], [/^New Residential Sales/, 'newhome']];
export function parseCensus(html: string): Fixed[] {
  return [...html.matchAll(/<tr[^>]*>[\s\S]*?<\/tr>/g)].flatMap(([row]) => {
    const t = /sorttable_customkey="(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)"/.exec(row), name = /<a[^>]*>([\s\S]*?)<\/a>/.exec(row)?.[1]?.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() ?? '', kind = CENSUS.find(([r]) => r.test(name))?.[1];
    return t && kind ? [{ kind, time: at(+t[1]!, +t[2]!, +t[3]!, +t[4]!, +t[5]!) }] : [];
  });
}
/** 圣路易斯联储的发布日历，只有日期。时间是劳工部固定的 */
export function parseFred(html: string, kind: Kind): Fixed[] {
  const [h, min] = kind === 'jolts' ? [10, 0] as const : [8, 30] as const, days = new Set([...html.matchAll(/(?:Mon|Tues|Wednes|Thurs|Fri)day,? (\w{3})\w* (\d{1,2}), (\d{4})/g)].map(m => `${m[3]} ${MONTHS.indexOf(m[1]!.toLowerCase()) + 1} ${m[2]}`));
  return [...days].map(d => { const [y, m, day] = d.split(' ').map(Number) as [number, number, number]; return { kind, time: at(y, m, day, h, min) }; });
}
const FRED: Partial<Record<Kind, number>> = { cpi: 10, ppi: 46, jobs: 50, jolts: 192 };
/** 劳工部 2027 年的日程，2026-12-25 从 bls.gov 抄下来的。圣路易斯联储要到年初才有，在那之前用这份 */
const LABOR: Record<number, Partial<Record<Kind, string>>> = { 2027: {
  cpi: '1-13 2-11 3-10 4-13 5-12 6-10 7-14 8-11 9-14 10-14 11-10 12-10', ppi: '1-14 2-12 3-12 4-14 5-13 6-11 7-15 8-10 9-10 10-15 11-12 12-15',
  jobs: '1-8 2-5 3-5 4-2 5-7 6-4 7-2 8-6 9-3 10-8 11-5 12-3', jolts: '1-5 2-2 3-9 3-30 5-4 6-2 6-29 8-3 8-31 10-5 11-2 12-1',
} };
export const labor = (year: number, kind: Kind): Fixed[] => (LABOR[year]?.[kind]?.split(' ') ?? []).map(d => { const [m, day] = d.split('-').map(Number) as [number, number]; return { kind, time: kind === 'jolts' ? at(year, m, day, 10, 0) : at(year, m, day, 8, 30) }; });

/** 每周四上午 8 点半公布初请失业金，周四放假就提前到周三。美股休市日按交易所的规则算 */
export function yearly(y: number): Fixed[] {
  const off = usDaysOff(y), shut = new Set(off.filter(x => !x.early).map(x => x.d)), out: Fixed[] = off.map(x => ({ kind: x.early ? 'short' : 'shut', time: nyTime(x.d + (x.early ? 13 : 9.5) * 36e5), note: `${x.early ? '美股提前收盘' : '美股休市'}：${x.name}` }));
  for (let d = Date.UTC(y, 0, 1); d < Date.UTC(y + 1, 0, 1); d += 864e5) if (new Date(d).getUTCDay() === 4) out.push({ kind: 'claims', time: nyTime(d - (shut.has(d) ? 864e5 : 0) + 8.5 * 36e5) });
  return out;
}
const LEVEL: Record<string, Impact> = { High: 3, Medium: 2, Low: 1, Holiday: 1 };
export const parseWeek = (raw: { title: string; country: string; date: string; impact: string; forecast?: string; previous?: string }[]): Loose[] => raw.flatMap(e => { const time = Date.parse(e.date); return Number.isFinite(time) && typeof e.title === 'string' && Object.hasOwn(COUNTRIES, e.country) ? [{ title: e.title.slice(0, 120), country: e.country, time, impact: LEVEL[e.impact] ?? 1, forecast: String(e.forecast ?? '').slice(0, 20), previous: String(e.previous ?? '').slice(0, 20) }] : []; });
const SAME: [RegExp, Kind][] = [[/^(Core )?CPI\b/, 'cpi'], [/^(Core )?PPI\b/, 'ppi'], [/^(Non-Farm Employment Change|Unemployment Rate|Average Hourly Earnings)/, 'jobs'], [/^JOLTS/, 'jolts'], [/\bGDP\b/, 'gdp'], [/PCE Price|^Personal (Income|Spending)/, 'pce'], [/Retail Sales/, 'retail'], [/Durable Goods/, 'durable'], [/^(Building Permits|Housing Starts)/, 'housing'], [/^New Home Sales/, 'newhome'], [/^Trade Balance/, 'trade'], [/^Unemployment Claims/, 'claims'], [/^Federal Funds Rate|^FOMC (Statement|Economic Projections|Press Conference)/, 'fomc']];
/** 常见的英文名。没有的照原样显示 */
const TITLES: Record<string, string> = {
  'CPI m/m': 'CPI 月率', 'CPI y/y': 'CPI 年率', 'Core CPI m/m': '核心 CPI 月率', 'Core CPI y/y': '核心 CPI 年率', 'PPI m/m': 'PPI 月率', 'Core PPI m/m': '核心 PPI 月率', 'Core PCE Price Index m/m': '核心 PCE 物价月率', 'Personal Income m/m': '个人收入月率', 'Personal Spending m/m': '个人支出月率',
  'Non-Farm Employment Change': '非农就业人数', 'Unemployment Rate': '失业率', 'Average Hourly Earnings m/m': '平均时薪月率', 'ADP Non-Farm Employment Change': 'ADP 就业人数', 'ADP Weekly Employment Change': 'ADP 周度就业人数', 'Unemployment Claims': '初请失业金人数', 'JOLTS Job Openings': 'JOLTS 职位空缺',
  'Advance GDP q/q': 'GDP 季率初值', 'Prelim GDP q/q': 'GDP 季率修正值', 'Final GDP q/q': 'GDP 季率终值', 'Advance GDP Price Index q/q': 'GDP 物价指数初值', 'Prelim GDP Price Index q/q': 'GDP 物价指数修正值', 'Final GDP Price Index q/q': 'GDP 物价指数终值', 'GDP m/m': 'GDP 月率', 'GDP q/q': 'GDP 季率',
  'Retail Sales m/m': '零售销售月率', 'Core Retail Sales m/m': '核心零售销售月率', 'Durable Goods Orders m/m': '耐用品订单月率', 'Core Durable Goods Orders m/m': '核心耐用品订单月率', 'Building Permits': '营建许可', 'Housing Starts': '新屋开工', 'New Home Sales': '新屋销售', 'Existing Home Sales': '成屋销售', 'Pending Home Sales m/m': '成屋签约销售月率', 'Trade Balance': '贸易帐',
  'ISM Manufacturing PMI': 'ISM 制造业 PMI', 'ISM Services PMI': 'ISM 服务业 PMI', 'Flash Manufacturing PMI': '制造业 PMI 初值', 'Flash Services PMI': '服务业 PMI 初值', 'Final Manufacturing PMI': '制造业 PMI 终值', 'Final Services PMI': '服务业 PMI 终值', 'Manufacturing PMI': '制造业 PMI', 'CB Consumer Confidence': '谘商会消费者信心', 'Prelim UoM Consumer Sentiment': '密歇根消费者信心初值', 'Revised UoM Consumer Sentiment': '密歇根消费者信心终值', 'Prelim UoM Inflation Expectations': '密歇根通胀预期初值',
  'Crude Oil Inventories': '原油库存', 'Natural Gas Storage': '天然气库存', 'Industrial Production m/m': '工业产出月率', 'Federal Funds Rate': '联邦基金利率', 'FOMC Statement': '美联储声明', 'FOMC Economic Projections': '美联储经济预测', 'FOMC Press Conference': '美联储记者会', 'FOMC Meeting Minutes': '美联储会议纪要', 'Main Refinancing Rate': '欧洲央行利率决议', 'ECB Press Conference': '欧洲央行记者会', 'BOJ Policy Rate': '日本央行利率决议', 'Official Bank Rate': '英国央行利率决议', 'Bank Holiday': '银行休假',
  'Tokyo Core CPI y/y': '东京核心 CPI 年率', 'National Core CPI y/y': '全国核心 CPI 年率', 'Trimmed Mean CPI y/y': '截尾均值 CPI 年率', 'Median CPI y/y': 'CPI 中值年率', 'Common CPI y/y': '共同 CPI 年率', 'CPI Flash Estimate y/y': 'CPI 年率初值', 'Core CPI Flash Estimate y/y': '核心 CPI 年率初值', 'CPI q/q': 'CPI 季率', 'PPI y/y': 'PPI 年率', 'Employment Change': '就业人数变化', 'Claimant Count Change': '申请失业金人数变化', 'Average Earnings Index 3m/y': '平均薪资年率', 'Non-Manufacturing PMI': '非制造业 PMI', 'Retail Sales y/y': '零售销售年率', 'Industrial Production y/y': '工业产出年率', 'Overnight Rate': '加拿大央行利率决议', 'Cash Rate': '澳大利亚央行利率决议', 'Official Cash Rate': '新西兰央行利率决议', 'SNB Policy Rate': '瑞士央行利率决议', 'Monetary Policy Statement': '货币政策声明', 'Richmond Manufacturing Index': '里士满制造业指数', 'Empire State Manufacturing Index': '纽约州制造业指数', 'Philly Fed Manufacturing Index': '费城制造业指数', 'Chicago PMI': '芝加哥 PMI', 'Factory Orders m/m': '工厂订单月率', 'German Prelim CPI m/m': '德国 CPI 月率初值', 'German ifo Business Climate': '德国 ifo 商业景气', 'API Weekly Statistical Bulletin': 'API 周度原油库存',
};
/** 官方日程加上这一周的预测值。同一天同一样的并在一起，其余的单独列 */
export function mergeEcon(fixed: readonly Fixed[], week: readonly Loose[]): EconEvent[] {
  const out = new Map<string, EconEvent>(), nameOf = (t: string) => Object.hasOwn(TITLES, t) ? TITLES[t]! : t;
  for (const f of fixed) { const id = `${f.kind} ${new Date(f.time).toISOString().slice(0, 10)}`, k = KINDS[f.kind]; if (!out.has(id)) out.set(id, { id, time: f.time, name: f.note ?? k.name, impact: k.impact, country: 'USD' }); }
  for (const w of week) {
    const kind = w.country === 'USD' ? SAME.find(([r]) => r.test(w.title))?.[1] : undefined, same = kind && out.get(`${kind} ${new Date(w.time).toISOString().slice(0, 10)}`), part = { name: nameOf(w.title), forecast: w.forecast, previous: w.previous };
    if (same) { (same.parts ??= []).push(part); if (w.impact > same.impact) same.impact = w.impact; continue; }
    out.set(`${w.country} ${w.time} ${w.title}`, { id: `${w.country} ${w.time} ${w.title}`, time: w.time, name: part.name, impact: w.impact, country: w.country, ...((part.forecast || part.previous) && { parts: [part] }) });
  }
  return [...out.values()].sort((a, b) => a.time - b.time || b.impact - a.impact);
}

const HALF_DAY = 432e5, AGAIN = 18e5;
interface Kept { at: number; list: unknown[] }
/** 经济日历。只在有人看或者开了提醒时才去取，存在本机 */
export class Econ {
  readonly #file: string; readonly #dir: string; readonly #fetch: typeof fetch; readonly #now: () => number; #kept: Record<string, Kept> | undefined; #busy: Promise<void> | undefined; readonly #bad = new Map<string, number>();
  readonly #told = new Set<string>(); readonly #actuals: Actuals; #timer: NodeJS.Timeout | undefined;
  constructor(dir: string, get: typeof fetch = fetch, now: () => number = Date.now) { this.#dir = dir; this.#file = join(dir, 'econ.json'); this.#fetch = get; this.#now = now; this.#actuals = new Actuals(dir, get, now); }

  /** 日程，过去的带上实际值 */
  async full(): Promise<EconPage> { const p = await this.get(); return { ...p, events: await this.#actuals.fill(p.events) }; }
  async get(): Promise<EconPage> {
    const kept = await this.#load(), stale = this.#jobs().filter(j => this.#stale(j.name, j.fresh)); if (stale.length) this.#busy ??= this.#refresh().finally(() => { this.#busy = undefined; });
    const names = this.#jobs(), fixed = names.filter(j => j.name !== 'week').flatMap(j => (kept[j.name]?.list.length ? kept[j.name]!.list as Fixed[] : j.spare ?? []));
    const now = this.#now(), y = new Date(now).getUTCFullYear(), own = [y - 1, y, y + 1].flatMap(yearly).filter(f => f.time > now - 40 * 864e5 && f.time < now + 200 * 864e5);
    return { events: mergeEcon([...fixed, ...own], (kept.week?.list ?? []) as Loose[]), failed: [...new Set(names.filter(j => this.#bad.has(j.name)).map(j => j.from))], loading: names.some(j => !kept[j.name] && !this.#bad.has(j.name)) };
  }
  async #load() { return this.#kept ??= await readFile(this.#file, 'utf8').then(t => JSON.parse(t) as Record<string, Kept>).catch((): Record<string, Kept> => ({})); }
  #stale(name: string, fresh: number) { const bad = this.#bad.get(name); return this.#now() - (this.#kept?.[name]?.at ?? 0) > fresh && (bad === undefined || this.#now() - bad > AGAIN); }
  #jobs(): { name: string; from: string; fresh: number; spare?: Fixed[]; run: () => Promise<unknown[]> }[] {
    const text = async (url: string) => { const r = await this.#fetch(url, { headers: { 'user-agent': 'OpenMarket/1.0 (personal local app)' }, signal: AbortSignal.timeout(20_000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); }, y = new Date(this.#now()).getUTCFullYear();
    // 网页改了版、一条都认不出来时当作没取到，不能把原来的冲掉
    const some = <T,>(list: T[]) => { if (!list.length) throw new Error('没有认出内容'); return list; };
    return [
      { name: 'fomc', from: '美联储', fresh: 2 * HALF_DAY, run: async () => some(parseFomc(await text('https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm'))) },
      { name: 'bea', from: '美国经济分析局', fresh: 2 * HALF_DAY, run: async () => some(parseBea(JSON.parse(await text('https://apps.bea.gov/API/signup/release_dates.json')))) },
      { name: 'census', from: '美国普查局', fresh: 2 * HALF_DAY, run: async () => some(parseCensus(await text('https://www.census.gov/economic-indicators/calendar-listview.html'))) },
      { name: 'week', from: '本周预测值', fresh: HALF_DAY / 3, run: async () => {
        const list = some(parseWeek(JSON.parse(await text('https://nfs.faireconomy.media/ff_calendar_thisweek.json')))), first = Math.min(...list.map(e => e.time)), old = (this.#kept?.week?.list ?? []) as Loose[];
        // 它只给这一周的，以前的留三个月
        return [...old.filter(e => e.time < first && e.time > this.#now() - 90 * 864e5), ...list];
      } },
      ...[y - 1, y, y + 1].flatMap(year => (Object.entries(FRED) as [Kind, number][]).map(([kind, rid]) => ({ name: `${kind} ${year}`, from: '圣路易斯联储', fresh: year < y ? 60 * HALF_DAY : 2 * HALF_DAY, spare: labor(year, kind), run: async () => { const list = parseFred(await text(`https://fred.stlouisfed.org/releases/calendar?rid=${rid}&y=${year}`), kind); /* 明年的还没公布时是空的 */ return year > y ? list : some(list); } }))),
    ];
  }
  /** 一个一个取，取到一个存一个 */
  async #refresh() {
    const kept = await this.#load(); let fresh = false;
    for (const j of this.#jobs()) if (this.#stale(j.name, j.fresh)) try { kept[j.name] = { at: this.#now(), list: await j.run() }; this.#bad.delete(j.name); fresh = true; } catch (e) { this.#bad.set(j.name, this.#now()); console.warn('经济日历没有取到', j.name, (e as Error).message); }
    if (fresh) try { await mkdir(this.#dir, { recursive: true }); await writeFile(this.#file, JSON.stringify(kept)); } catch (e) { console.warn('经济日历没有存下来', (e as Error).message); }
  }

  /** 每半分钟看一次有没有快到的 */
  start(remind: () => EconRemind, tell: (title: string, text: string) => void, words: (s: string) => string) { this.#timer = setInterval(() => void this.check(remind(), tell, words), 30_000); this.#timer.unref(); }
  stop() { clearInterval(this.#timer); }
  async check(r: EconRemind, tell: (title: string, text: string) => void, /** 名字先换成界面的语言，再拼成句子 */ words: (s: string) => string = s => s) {
    if (!r.on) return; const now = this.#now(), { events } = await this.get(), soon = events.filter(e => e.time > now && e.time - now <= r.minutes * 60_000 && e.impact >= r.impact && (!r.us || e.country === 'USD') && !this.#told.has(e.id)); if (!soon.length) return;
    for (const e of soon) this.#told.add(e.id);
    // 同一时刻的合成一条
    for (const time of new Set(soon.map(e => e.time))) {
      const list = soon.filter(e => e.time === time), left = Math.max(1, Math.round((time - now) / 60_000));
      tell(`${left} 分钟后：${list.map(e => `${words(COUNTRIES[e.country] ?? e.country)} ${words(e.name)}`).join('、')}`.slice(0, 200), list.flatMap(e => e.parts ?? []).filter(p => p.forecast || p.previous).map(p => `${words(p.name)}：预测 ${p.forecast || words('无')}，上次 ${p.previous || words('无')}`).join('\n') || IMPACTS[list[0]!.impact]);
    }
  }
}
