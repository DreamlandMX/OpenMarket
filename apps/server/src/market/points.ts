import { nativeOf, OI_PERIODS, providerOf, type Instrument, type OiPeriod, type Point, type PointPage } from '@om/shared';
import { fetchJson, WeightLimiter, type FetchOpts } from '../providers/http.ts';
import type { MarketProvider } from '../providers/provider.ts';

interface Contract { instId: string; instCategory: string }
/** OKX 对品种的分类。加密货币和股票有重名的，要连分类一起对 */
const CATEGORY: Partial<Record<Instrument['kind'], string>> = { 'crypto-spot': '1', 'crypto-perp': '1', 'stock-perp': '3', 'index-perp': '3', 'commodity-perp': '4' };
/** 同一个标的，OKX 用的另一个代码 */
const ALIAS: Record<string, string> = { GOLD: 'XAU', SILVER: 'XAG', PLATINUM: 'XPT', PALLADIUM: 'XPD', COPPER: 'XCU', NATGAS: 'NG', BRENTOIL: 'BZ', SP500: 'US500', XYZ100: 'US100', NDX100: 'US100', kPEPE: 'PEPE', kBONK: 'BONK', CAT: 'CATERPILLAR' };
const KEEP = 60_000, MOST = 400;

/** 资金费率和持仓量的历史，都是公开免费的。取到的先留在内存里 */
export class Points {
  readonly #provider: (id: string) => MarketProvider | undefined; readonly #find: (id: string) => Instrument | undefined; readonly #okx: string;
  readonly #kept = new Map<string, { at: number; page: Promise<PointPage> }>(); #contracts?: { at: number; list: Promise<Contract[]> } | undefined;
  // 官方上限是 2 秒 10 次
  readonly #limit = new WeightLimiter(240, 5);
  constructor(find: (id: string) => Instrument | undefined, provider: (id: string) => MarketProvider | undefined, okx = 'https://www.okx.com/api/v5') { this.#find = find; this.#provider = provider; this.#okx = okx; }

  /** 同一页一分钟内不重复取，更早的那些页不会变，一直留着 */
  #once(key: string, old: boolean, get: () => Promise<PointPage>) {
    const had = this.#kept.get(key); if (had && (old || Date.now() - had.at < KEEP)) return had.page;
    const page = get(); this.#kept.delete(key); this.#kept.set(key, { at: Date.now(), page }); page.catch(() => { if (this.#kept.get(key)?.page === page) this.#kept.delete(key); });
    if (this.#kept.size > MOST) this.#kept.delete(this.#kept.keys().next().value!); return page;
  }
  async funding(i: Instrument, to?: number, opts?: FetchOpts): Promise<PointPage> {
    if (i.legs) return { points: [], hasMore: false, none: '合成的图没有资金费率' };
    // 现货没有资金费率，用 Hyperliquid 上同一个币的合约
    const spot = i.kind === 'crypto-spot', other = spot ? this.#find(`hl:${i.underlying}`) : i, p = other && this.#provider(providerOf(other.id)); if (!other || !p?.funding) return { points: [], hasMore: false, none: spot ? '现货没有资金费率，Hyperliquid 上也没有它的合约' : '这个品种没有资金费率' };
    const native = nativeOf(other.id), got = await this.#once(`f ${other.id} ${to ?? ''}`, to !== undefined, async () => p.funding!(native, to, opts)); return { ...got, ...(spot && { from: 'Hyperliquid 合约' }) };
  }
  async #contract(i: Instrument): Promise<string | undefined> {
    if (!this.#contracts || Date.now() - this.#contracts.at > 6 * 36e5) { const list = fetchJson(`${this.#okx}/public/instruments?instType=SWAP`).then(r => { if (!Array.isArray(r?.data)) throw new Error('OKX 返回的格式不对'); return r.data as Contract[]; }), mine = this.#contracts = { at: Date.now(), list }; list.catch(() => { if (this.#contracts === mine) this.#contracts = undefined; }); }
    const want = CATEGORY[i.kind]; if (!want) return undefined; const all = await this.#contracts.list;
    return [ALIAS[i.underlying], i.underlying].flatMap(c => c ? all.filter(x => x.instCategory === want && x.instId === `${c}-USDT-SWAP`) : [])[0]?.instId;
  }
  async openInterest(i: Instrument, period: OiPeriod, to?: number, opts?: FetchOpts): Promise<PointPage> {
    if (i.legs) return { points: [], hasMore: false, none: '合成的图没有持仓量' };
    const id = await this.#contract(i); if (!id) return { points: [], hasMore: false, none: 'OKX 上没有这个标的的合约，查不到持仓量' };
    return this.#once(`o ${id} ${period} ${to ?? ''}`, to !== undefined, async () => {
      const span = OI_PERIODS[period], out: Point[] = []; let end = to === undefined ? undefined : to - span, more = true;
      for (let n = 0; n < 3 && more; n++) {
        await this.#limit.acquire(1, opts); const r = await fetchJson(`${this.#okx}/rubik/stat/contracts/open-interest-history?${new URLSearchParams({ instId: id, period, limit: '100', ...(end !== undefined && { end: String(end) }) })}`);
        if (r?.code !== '0' || !Array.isArray(r.data)) throw new Error(`OKX 返回错误：${r?.msg || r?.code}`);
        const rows = (r.data as string[][]).map(x => [+x[0]!, +x[3]!] as const).filter(([t, v]) => t > 0 && v > 0 && (end === undefined || t < end)); more = rows.length >= 90; if (!rows.length) break;
        end = Math.min(...rows.map(x => x[0]));
        // 给的时间是这一段的开头，数值是结尾时的，所以往后挪一段。还没走完的那一段不要，免得提前露出后面的数
        for (const [t, v] of rows) if (t + span <= Date.now()) out.push([t + span, v]);
      }
      return { points: out.sort((a, b) => a[0] - b[0]), hasMore: more && out.length > 0, from: 'OKX' };
    });
  }
}
