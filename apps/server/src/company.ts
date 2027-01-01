import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Company, Earning, Instrument, Past, Profile, Quarter } from '@om/shared';

/** 股票代码对应的证监会公司编号，2026-12-24 逐个核对过。只有按季度交财报的美国公司 */
const CIK = new Map(`AAL 6201, AAOI 1158114, AAPL 320193, ABBV 1551152, ABNB 1559720, ACHR 1824502, ACN 1467373, ADBE 796343, ADI 6281, AEHR 1040470, AKAM 1086222, ALAB 1736297, AMAT 6951, AMC 1411579,
AMD 2488, AMGN 318154, AMKR 1047127, AMZN 1018724, ANET 1596532, APD 2969, APLD 1144879, APP 1751008, ASTS 1780312, AVAV 1368622, AVGO 1730168, AXON 1069183, AXTI 1051627, BA 12927,
BAC 70858, BE 1664703, BKNG 1075531, BMNR 1829311, BX 1393818, C 831001, CAT 18230, CCL 815097, CEG 1868275, CGNX 851205, CIEN 936395, CLS 1030894, CLSK 827876, CMCSA 1166691,
COHR 820318, COIN 1679788, COP 1163165, CORZ 1839341, COST 909832, CPNG 1834584, CRCL 1876042, CRDO 1807794, CRM 1108524, CRWD 1535527, CRWV 1769628, CSCO 858877, CSX 277948, CVNA 1690820,
CVX 93410, DASH 1792789, DDOG 1561550, DE 315189, DELL 1571996, DHR 313616, DIS 1744489, DJT 1849635, DKNG 1883685, EBAY 1065088, EQT 33213, ETN 1551182, FCX 831259, FISV 798354,
FLNC 1868941, FOXA 1754301, FTNT 1262039, GE 40545, GEV 1996810, GILD 882095, GLW 24741, GME 1326380, GNRC 1474735, GOOGL 1652044, GPRO 1500435, GS 886982, GTLB 1653482, HD 354950,
HIMS 1773751, HLT 1585689, HON 773840, HOOD 1783879, HPE 1645590, HPQ 47217, HUT 1964789, IBKR 1381197, IBM 51143, ICE 1571949, INTC 50863, IONQ 1824920, IREN 1878848, ISRG 1035267,
JNJ 200406, JOBY 1819848, JPM 19617, KLAC 319201, KMB 55785, KO 21344, KOPN 771266, KTOS 1069258, LEN 920760, LIN 1707925, LITE 1633978, LLY 59478, LMT 936468, LNG 3570,
LRCX 707549, LWLG 1325964, MA 1141391, MAR 1048286, MARA 1507605, MCD 63908, MDB 1441816, MDT 1613103, MELI 1099590, META 1326801, MO 764180, MP 1801368, MRK 310158, MRNA 1682852,
MRVL 1835632, MS 895421, MSCI 1408198, MSFT 789019, MSTR 1050446, MU 723125, NEM 1164727, NET 1477333, NFLX 1065280, NKE 320187, NOC 1133421, NOW 1373715, NTAP 1002047, NVDA 1045810,
NXPI 1413447, OKLO 1849056, OKTA 1660134, ON 1097864, ONDS 1646188, ORCL 1341439, OSS 1394056, OUST 1816581, OXY 797468, PANW 1327567, PATH 1734722, PCVX 1649094, PENG 1616533, PEP 77476,
PFE 78003, PG 80424, PL 1836833, PLTR 1321655, PURR 2078856, PYPL 1633917, QBTS 1907982, QCOM 804328, QUBT 1758009, RBLX 1315098, RDDT 1713445, RDW 1819810, RGTI 1838359, RIVN 1874178,
RKLB 1819994, ROK 1024478, RTX 101829, RUM 1830081, S 1583708, SBUX 829224, SDGR 1490978, SHOP 1594805, SITM 1451809, SMCI 1375365, SMR 1822966, SNDK 2023554, SNOW 1640147, SNPS 883241,
SOFI 1818874, SPCX 1181412, SPIR 1816017, STX 1137789, T 732717, TEAM 1650372, TEM 1717115, TER 97210, TSLA 1318605, TTWO 946581, TWLO 1447669, TWST 1581280, TXN 97476, U 1810806,
UBER 1543151, UNH 731766, USAR 1970622, V 1403161, VEEV 1393052, VKTX 1607678, VLO 1035002, VRT 1674101, VST 1692819, WDC 106040, WEN 30697, WMT 104169, WULF 1083301, XOM 34088,
ZM 1585521, ZS 1713683`.split(',').map(x => x.trim().split(' ') as [string, string]));

interface Fact { start?: string; end: string; val: number; filed: string }
interface Facts { entityName: string; facts: Record<string, Record<string, { units: Record<string, Fact[]> }>> }
const days = (f: Fact) => f.start ? (Date.parse(f.end) - Date.parse(f.start)) / 864e5 : 0;
/** 按季度取数。只公布了从年初累计的数时（例如第四季度），用相邻两次累计相减 */
function byQuarter(list: Fact[]): Map<string, number> {
  const latest = new Map<string, Fact>(), out = new Map<string, number>();
  // 同一段时间后来又公布过的，以最新的为准，拆股后才对得上
  for (const f of list) if (f.start) { const k = `${f.start} ${f.end}`, old = latest.get(k); if (!old || f.filed >= old.filed) latest.set(k, f); }
  for (const f of latest.values()) if (days(f) > 76 && days(f) < 105) out.set(f.end, f.val);
  for (const f of latest.values()) if (days(f) > 160 && days(f) < 380 && !out.has(f.end)) {
    const before = [...latest.values()].find(x => x.start === f.start && days(f) - days(x) > 76 && days(f) - days(x) < 125);
    if (before) out.set(f.end, +(f.val - before.val).toFixed(4));
  }
  return out;
}
const TAGS = {
  eps: ['EarningsPerShareDiluted', 'EarningsPerShareBasicAndDiluted', 'IncomeLossFromContinuingOperationsPerDilutedShare', 'EarningsPerShareBasic'],
  revenue: ['Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'RevenueFromContractWithCustomerIncludingAssessedTax', 'RevenuesNetOfInterestExpense', 'SalesRevenueNet'],
  income: ['NetIncomeLoss', 'ProfitLoss'], dividend: ['CommonStockDividendsPerShareDeclared', 'CommonStockDividendsPerShareCashPaid'],
  paid: ['PaymentsOfDividendsCommonStock', 'PaymentsOfDividends', 'PaymentsOfOrdinaryDividends'],
} as const;
const FRESH = 200 * 864e5;

/** 整理成最近五个季度。没有季度数据，或者很久没更新的，返回 null */
export function parseCompany(raw: Facts, now = Date.now()): Company | null {
  const us = raw.facts['us-gaap'] ?? {}, of = (tag: string, unit: string) => us[tag]?.units[unit] ?? [], found = {} as Record<keyof typeof TAGS, Map<string, number>>;
  for (const key of Object.keys(TAGS) as (keyof typeof TAGS)[]) {
    const all = found[key] = new Map<string, number>(), unit = key === 'eps' || key === 'dividend' ? 'USD/shares' : 'USD';
    for (const tag of TAGS[key]) for (const [end, v] of byQuarter(of(tag, unit))) if (!all.has(end)) all.set(end, v);
  }
  const ends = [...new Set([...found.income.keys(), ...found.eps.keys()])].sort().slice(-5), last = ends.at(-1);
  if (!last || now - Date.parse(last) > FRESH) return null;
  const quarters = ends.map((end): Quarter => ({ end, ...Object.fromEntries((Object.keys(TAGS) as (keyof typeof TAGS)[]).flatMap(k => found[k].has(end) ? [[k, found[k].get(end)!]] : [])) }));
  // 数值用后来改过的（拆股后才对得上），日期用第一次公布的
  const first = new Map<string, string>(); for (const key of ['income', 'eps', 'revenue'] as const) for (const tag of TAGS[key]) for (const f of of(tag, key === 'eps' ? 'USD/shares' : 'USD')) if (f.start && days(f) > 76 && (first.get(f.end) ?? '9') > f.filed) first.set(f.end, f.filed);
  const history = [...new Set([...found.income.keys(), ...found.eps.keys(), ...found.revenue.keys()])].sort().flatMap((end): Past[] => { const at = first.get(end); return !at || Date.parse(at) - Date.parse(end) > 150 * 864e5 ? [] : [{ end, at, ...Object.fromEntries((['eps', 'revenue', 'income'] as const).flatMap(k => found[k].has(end) ? [[k, found[k].get(end)!]] : [])) }]; });
  const newest = (list: Fact[]) => list.filter(f => now - Date.parse(f.end) < FRESH && f.val > 0).sort((a, b) => a.end.localeCompare(b.end) || a.filed.localeCompare(b.filed)).at(-1)?.val;
  const shares = newest(raw.facts.dei?.EntityCommonStockSharesOutstanding?.units.shares ?? []) ?? newest(of('WeightedAverageNumberOfDilutedSharesOutstanding', 'shares').filter(f => days(f) < 105));
  const filed = [...of('NetIncomeLoss', 'USD'), ...of('ProfitLoss', 'USD'), ...TAGS.eps.flatMap(t => of(t, 'USD/shares'))].reduce((m, f) => f.filed > m ? f.filed : m, '');
  return { name: raw.entityName, quarters, ...(shares && { shares }), history, filed };
}

interface Filings { name: string; sic?: string; exchanges?: (string | null)[]; fiscalYearEnd?: string | null; addresses?: { business?: { city?: string | null; stateOrCountry?: string | null } }; filings: { recent: { form: string[]; filingDate: string[]; items: string[] } } }
/** 每次发财报的日期，从新到旧 */
export function reportDates(raw: Filings): string[] {
  const { form, filingDate, items } = raw.filings.recent, dates = (ok: (i: number) => boolean) => form.flatMap((_, i) => ok(i) ? [filingDate[i]!] : []).sort().reverse();
  // 特斯拉公布交付量用的也是同一类公告。每份季报或年报只认它之前最近的那一份
  const news = dates(i => form[i] === '8-K' && /\b2\.02\b/.test(items[i] ?? '')), reports = dates(i => form[i] === '10-Q' || form[i] === '10-K').flatMap(d => { const n = news.find(x => x <= d); return n && Date.parse(d) - Date.parse(n) < 45 * 864e5 ? [n] : []; });
  // 公告已经发了、季报还没交的那一次也算，离上一次要够久
  const fresh = news[0]; if (fresh && reports[0] && Date.parse(fresh) - Date.parse(reports[0]) > 80 * 864e5) reports.unshift(fresh);
  return [...new Set(reports)];
}
/** 公司资料和发财报的日期 */
export function parseProfile(raw: Filings): Profile {
  const reports = reportDates(raw), at = raw.addresses?.business, city = at?.city?.toLowerCase().replace(/(^|[\s.-])[a-z]/g, c => c.toUpperCase()), month = Number(raw.fiscalYearEnd?.slice(0, 2)), exchange = raw.exchanges?.find(Boolean);
  return { ...(raw.sic && { sic: raw.sic }), ...(exchange && { exchange }), ...(city && { city: at?.stateOrCountry && /^[A-Z]{2}$/.test(at.stateOrCountry) ? `${city}, ${at.stateOrCountry}` : city }), ...(month >= 1 && month <= 12 && { yearEnd: month }), reports: reports.slice(0, 5) };
}
/** 业绩公告常常比季报早几天到几周，按公告那天算 */
export const announced = (history: readonly Past[], dates: readonly string[]): Past[] => history.map(q => { const at = dates.findLast(d => d > q.end && d <= q.at); return at ? { ...q, at } : q; });
/** 存着的格式变了就加一，旧的会重新取 */
const FORMAT = 3;

/** 公司财报，来自美国证监会的公开接口，免费、不用登录。每家半天最多取一次，存在本机 */
export class Companies {
  readonly #dir: string; readonly #fetch: typeof fetch; readonly #busy = new Map<string, Promise<Company | null>>(); #last: Promise<unknown> = Promise.resolve();
  constructor(dir: string, get: typeof fetch = fetch) { this.#dir = dir; this.#fetch = get; }

  /** 每家公司的行业编号，几乎不会变，取到以后一直留着 */
  #sics: Promise<Map<string, string | null>> | undefined; readonly #asked = new Map<string, number>();
  /** 一批品种的行业。马上返回已经知道的，其余的在后面慢慢取，left 是还剩几家。没有资料的是 null */
  async industries(list: readonly Pick<Instrument, 'id' | 'kind' | 'underlying'>[]): Promise<{ rows: Record<string, string | null>; left: number }> {
    const file = join(this.#dir, 'industries.json'), sics = await (this.#sics ??= readFile(file, 'utf8').then(t => JSON.parse(t) as Record<string, string | null>).catch(() => ({})).then(all => new Map(Object.entries(all)))); // 同时来问两次也只读一份
    const rows: Record<string, string | null> = {}, waiting = new Set<string>();
    for (const i of list) {
      const cik = i.kind.startsWith('stock') ? CIK.get(i.underlying) : undefined; if (!cik) { rows[i.id] = null; continue; } if (sics.has(cik)) { rows[i.id] = sics.get(cik)!; continue; }
      // 没取到的过十分钟再试
      const at = this.#asked.get(cik); if (at === undefined || at && Date.now() - at > 6e5) {
        this.#asked.set(cik, 0); this.#last = this.#last.then(async () => {
          const got = await this.#ask('submissions/', cik) as Filings; sics.set(cik, got.sic || null); await mkdir(this.#dir, { recursive: true }); await writeFile(file, JSON.stringify(Object.fromEntries(sics)));
        }).catch(() => { this.#asked.set(cik, Date.now()); });
      }
      if (this.#asked.get(cik) === 0) waiting.add(cik); else rows[i.id] = null;
    }
    return { rows, left: waiting.size };
  }
  /** 每家发财报的日期，半天取一次 */
  #news: Promise<Map<string, Earning & { at: number }>> | undefined; readonly #tried = new Map<string, number>();
  /** 一批品种的财报日期。和行业一样，先给已经知道的，其余慢慢取。不是美国公司的是 null */
  async earnings(list: readonly Pick<Instrument, 'id' | 'kind' | 'underlying'>[], now = Date.now()): Promise<{ rows: Record<string, Earning | null>; left: number }> {
    const file = join(this.#dir, 'earnings.json'), news = await (this.#news ??= readFile(file, 'utf8').then(t => JSON.parse(t) as Record<string, Earning & { at: number }>).catch(() => ({})).then(all => new Map(Object.entries(all))));
    const rows: Record<string, Earning | null> = {}, waiting = new Set<string>();
    for (const i of list) {
      const cik = i.kind.startsWith('stock') ? CIK.get(i.underlying) : undefined; if (!cik) { rows[i.id] = null; continue; }
      const had = news.get(cik), at = this.#tried.get(cik); if (had) rows[i.id] = { name: had.name, reports: had.reports };
      if ((!had || now - had.at > 432e5) && (at === undefined || at && now - at > 6e5)) {
        this.#tried.set(cik, 0); this.#last = this.#last.then(async () => {
          const got = await this.#ask('submissions/', cik) as Filings; news.set(cik, { name: got.name, reports: reportDates(got).slice(0, 5), at: Date.now() }); this.#tried.delete(cik); await mkdir(this.#dir, { recursive: true }); await writeFile(file, JSON.stringify(Object.fromEntries(news)));
        }).catch(() => { this.#tried.set(cik, Date.now()); });
      }
      if (!had) { if (this.#tried.get(cik) === 0) waiting.add(cik); else rows[i.id] = null; }
    }
    return { rows, left: waiting.size };
  }
  async #ask(path: string, cik: string) { const r = await this.#fetch(`https://data.sec.gov/${path}CIK${cik.padStart(10, '0')}.json`, { headers: { 'user-agent': 'OpenMarket/1.0 (personal local app)' }, signal: AbortSignal.timeout(20_000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() as Promise<unknown>; }
  get(i: Pick<Instrument, 'kind' | 'underlying'>): Promise<Company | null> {
    const cik = i.kind.startsWith('stock') ? CIK.get(i.underlying) : undefined; if (!cik) return Promise.resolve(null);
    const now = this.#busy.get(cik); if (now) return now;
    const job = this.#load(cik).finally(() => this.#busy.delete(cik)); this.#busy.set(cik, job); return job;
  }
  async #load(cik: string): Promise<Company | null> {
    const file = join(this.#dir, `${cik}.json`), kept = await readFile(file, 'utf8').then(t => JSON.parse(t) as { at: number; format?: number; company: Company | null }).catch(() => null);
    if (kept && kept.format === FORMAT && Date.now() - kept.at < 432e5) return kept.company;
    // 一个一个取，不给对方添负担
    const turn = this.#last.then(async () => {
      const ask = async (path: string) => { const r = await this.#fetch(`https://data.sec.gov/${path}CIK${cik.padStart(10, '0')}.json`, { headers: { 'user-agent': 'OpenMarket/1.0 (personal local app)' }, signal: AbortSignal.timeout(20_000) }); if (!r.ok) throw new Error(`证监会网站返回 ${r.status}`); return r.json() as Promise<unknown>; };
      const company = parseCompany(await ask('api/xbrl/companyfacts/') as Facts);
      // 资料取不到不影响财报，过十分钟再试
      const more = await ask('submissions/').then(x => ({ name: (x as Filings).name, profile: parseProfile(x as Filings), dates: reportDates(x as Filings) })).catch(() => null);
      return { full: !!more, company: more ? { ...(company ?? { quarters: [], filed: '' }), name: company?.name || more.name, profile: more.profile, ...(company?.history && { history: announced(company.history, more.dates) }) } : company };
    });
    this.#last = turn.catch(() => {});
    try {
      const { company, full } = await turn; await mkdir(this.#dir, { recursive: true }); await writeFile(file, JSON.stringify({ at: full ? Date.now() : Date.now() - 432e5 + 6e5, format: FORMAT, company })); return company;
    } catch (e) { if (kept) return kept.company; throw e; }
  }
}
