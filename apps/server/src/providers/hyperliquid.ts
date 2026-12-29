import { intervalMs, isValidCandle, perEight, type Point, type PointPage, type Candle, type Instrument, type InstrumentKind, type Interval, type Quote, type Range, type Trade, joinBooks, type Book, type Level } from '@om/shared';
import type { MarketProvider } from './provider.ts';
import { fetchJson, WeightLimiter, type FetchOpts } from './http.ts';
import { Stream } from './stream.ts';
import { cnName } from './names.ts';

const COMMODITY = new Set('GOLD SILVER CL COPPER NATGAS URANIUM ALUMINIUM PLATINUM PALLADIUM BRENTOIL CORN WHEAT TTF HO'.split(' '));
const INDEX = new Set('XYZ100 SP500 JP225 KR200 VIX DXY NIFTY IBOV'.split(' '));
const FX = new Set('JPY EUR GBP KRW'.split(' '));
/** 别的分市场，很小 */
const SMALL = ['para', 'io'], DEXES = ['', 'xyz', ...SMALL];
const CATEGORY: Record<string, InstrumentKind> = { stocks: 'stock-perp', stock: 'stock-perp', preipo: 'stock-perp', indices: 'index-perp', rates: 'index-perp', commodities: 'commodity-perp', FX: 'fx-perp', crypto: 'crypto-perp' };
const kindOf = (code: string): InstrumentKind => COMMODITY.has(code) ? 'commodity-perp' : INDEX.has(code) ? 'index-perp' : FX.has(code) ? 'fx-perp' : 'stock-perp';

/** Hyperliquid 永续价格最多 5 位有效数字，小数位不超过 6 - szDecimals，整数价格总是允许 */
export const pricePrecision = (price: number, szDecimals: number) =>
  Math.max(0, Math.min(6 - szDecimals, price > 0 ? 4 - Math.floor(Math.log10(price)) : 6));

/** 合并价格要换算成“保留几位有效数字”。没有刚好的就用更细的，剩下的由我们再合并 */
export function mergeParams(price: number, step: number): { nSigFigs?: number; mantissa?: number } {
  const n = price > 0 ? step / 10 ** (Math.floor(Math.log10(price)) - 4) * (1 + 1e-9) : 0;
  return n >= 1000 ? { nSigFigs: 2 } : n >= 100 ? { nSigFigs: 3 } : n >= 10 ? { nSigFigs: 4 } : n >= 5 ? { nSigFigs: 5, mantissa: 5 } : n >= 2 ? { nSigFigs: 5, mantissa: 2 } : {};
}

export function depthStep(price: number, range: number): number {
  if (!(price > 0)) return 1;
  const unit = 10 ** (Math.floor(Math.log10(price)) - 4), steps = [1, 2, 5, 10, 100, 1000].map(n => Number((n * unit).toPrecision(12)));
  return range ? steps.find(s => s * 20 >= price * range) ?? steps.at(-1)! : steps[3]!;
}

const MAX_BARS = 5000, CHUNK = MAX_BARS - 1;

export function parseCandle(k: any): Candle { return { time: k.t, open: +k.o, high: +k.h, low: +k.l, close: +k.c, volume: +k.v }; }

export class Hyperliquid implements MarketProvider {
  id = 'hl';
  // 它的周线从周四开始，“月线”是固定 30 天，所以都用日线合成
  missing: readonly Interval[] = ['1w', '1M'];
  readonly #rest: string; readonly #ws: string; readonly #stream: Stream; readonly #prices = new Map<string, number>();
  readonly mergesBook = true;
  // 官方上限是每分钟 1200。看盘是一阵一阵的，所以把额度多留给突发请求。
  readonly #limit = new WeightLimiter(540, 600);

  constructor(rest = 'https://api.hyperliquid.xyz/info', ws = 'wss://api.hyperliquid.xyz/ws') {
    this.#rest = rest; this.#ws = ws;
    const topic = (s: { type: string; coin: string; interval?: string }) => [s.type, s.coin, s.interval ?? ''].join(' ');
    this.#stream = new Stream({
      url: ws, ping: '{"method":"ping"}',
      encode: (method, topics) => topics.map(t => {
        const [type, coin, interval] = t.split(' ');
        return JSON.stringify({ method, subscription: interval ? { type, coin, interval } : { type, coin } });
      }),
      decode: raw => {
        const { channel, data } = JSON.parse(raw);
        if (channel === 'candle') return { topic: topic({ type: channel, coin: data.s, interval: data.i }), data };
        if (channel === 'trades') return data.length ? { topic: topic({ type: channel, coin: data[0].coin }), data } : null;
        if (channel === 'activeAssetCtx') return { topic: topic({ type: channel, coin: data.coin }), data: data.ctx };
        if (channel === 'error') console.warn('Hyperliquid 拒绝了请求', data);
        return null;
      },
    });
  }

  async #info(body: object, weight: number, opts?: FetchOpts) {
    await this.#limit.acquire(weight, opts);
    return fetchJson(this.#rest, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), ...(opts?.signal && { signal: opts.signal }) });
  }

  /** 小分市场取不到时当作没有，不能连累主要的 */
  async #dex(dex: string): Promise<[any, any]> { const get = this.#info(dex ? { type: 'metaAndAssetCtxs', dex } : { type: 'metaAndAssetCtxs' }, 20); return SMALL.includes(dex) ? get.then(r => Array.isArray(r) ? r as [any, any] : [{ universe: [] }, []], () => [{ universe: [] }, []]) : get; }

  async listInstruments(): Promise<Instrument[]> {
    const kinds = new Map<string, string>(await this.#info({ type: 'perpCategories' }, 20).then((r: unknown) => Array.isArray(r) ? r : [], () => []));
    const lists = await Promise.all(DEXES.map(async dex => {
      const [meta, ctxs] = await this.#dex(dex);
      return meta.universe.flatMap((u: any, i: number): Instrument[] => {
        const px = +ctxs[i]?.markPx;
        if (u.isDelisted || !(px > 0)) return [];
        this.#prices.set(u.name, px);
        const code = dex ? u.name.slice(dex.length + 1) : u.name, small = SMALL.includes(dex), kind = !dex ? 'crypto-perp' as const : small ? CATEGORY[kinds.get(u.name) ?? ''] : kindOf(code), precision = pricePrecision(px, u.szDecimals);
        // 小分市场里没有分类的，不知道是什么，不要
        if (!kind) return [];
        return [{
          id: `hl:${u.name}`, code, name: cnName(code, !!dex), kind, underlying: code,
          priceTick: 10 ** -precision, pricePrecision: precision, volumePrecision: u.szDecimals, session: '24x7',
        }];
      });
    }));
    return lists.flat();
  }

  /** 小分市场里的加密货币，别处有的就不要 */
  fills(i: Instrument) { return i.kind === 'crypto-perp' && SMALL.some(d => i.id.startsWith(`hl:${d}:`)); }

  /** 每小时结算一次，一次最多给 500 条。按固定的 500 小时分段，同一段可以重复用 */
  async funding(coin: string, to?: number, opts?: FetchOpts): Promise<PointPage> {
    // to 是上一段的第一条，常常比那一段的开头晚几毫秒，要退到再前面一段
    const span = 500 * 36e5, now = Date.now(), at = Math.floor((to === undefined ? now : to - 6 * 36e5) / span) * span, end = Math.min(at + span, to ?? Infinity);
    const rows = await this.#info({ type: 'fundingHistory', coin, startTime: at, endTime: end - 1 }, 45, opts); if (!Array.isArray(rows)) throw new Error('Hyperliquid 返回的格式不对');
    const points = rows.map((r: any): Point => [+r.time, +r.fundingRate]).filter(([t, v]) => t < end && Number.isFinite(v)).sort((a, b) => a[0] - b[0]);
    // 最新这一段刚开始时可能还没有几条，不能当成前面没有了
    return { points: perEight(points), hasMore: to === undefined && now - at < 2 * 36e5 || points.length > 0 && points[0]![0] - at < 6 * 36e5 };
  }

  earliest(interval: Interval, now: number) { return now - (MAX_BARS - 1) * intervalMs(interval); }

  async getCandles(coin: string, interval: Interval, [from, to]: Range, opts?: FetchOpts): Promise<Candle[]> {
    const ms = intervalMs(interval), out: Candle[] = [];
    for (let a = from; a < to; a += CHUNK * ms) {
      const b = Math.min(to, a + CHUNK * ms), bars = Math.ceil((b - a) / ms);
      const rows = await this.#info({ type: 'candleSnapshot', req: { coin, interval, startTime: a, endTime: b + ms } }, 20 + Math.ceil((bars + 1) / 60), opts);
      if (!Array.isArray(rows)) throw new Error('Hyperliquid 返回了无法识别的 K 线');
      // 对较早的数据，它只返回收盘时间早于 endTime 的 K 线；对近期数据则按开盘时间。所以多要一根再裁剪。
      out.push(...rows.map(parseCandle).filter(c => c.time >= a && c.time < b));
    }
    return out;
  }

  subscribeCandle(coin: string, interval: Interval, on: (c: Candle) => void) {
    return this.#stream.subscribe(`candle ${coin} ${interval}`, k => { const c = parseCandle(k); if (isValidCandle(c)) on(c); });
  }

  #quote(c: any): Quote | undefined { const last = +(c?.markPx ?? 0); return last > 0 ? { last, prev: +c.prevDayPx, turnover: +c.dayNtlVlm, mark: last, oracle: +c.oraclePx, funding: +c.funding, fundingHours: 1, openInterest: +c.openInterest } : undefined; }
  async allQuotes() {
    const all = await Promise.all(DEXES.map(async dex => { const [meta, ctxs] = await this.#dex(dex); return meta.universe.flatMap((u: any, i: number): [string, Quote][] => { const q = this.#quote(ctxs[i]); return q && !u.isDelisted ? [[u.name, q]] : []; }); }));
    return all.flat();
  }
  subscribeQuote(coin: string, on: (q: Quote) => void) { return this.#stream.subscribe(`activeAssetCtx ${coin} `, c => { const q = this.#quote(c); if (q) on(q); }); }

  /**
   * 前 5 档约半秒一次，20 档约十几秒一次，接在一起用。
   * 推送里不写合并到多少，同一条连接分不清两种合并，所以每个盘口单独一条连接。
   */
  /** 每边只给 20 档，要看得远就得合并得粗。自动时取中间的一档 */
  depthStep(coin: string, range: number) { return depthStep(this.#prices.get(coin) ?? 0, range); }
  subscribeBook(coin: string, step: number, on: (b: Book | null) => void) {
    const merge = mergeParams(this.#prices.get(coin) ?? 0, step);
    const parse = (d: any): Book => { const [bids, asks] = d.levels.map((side: any[]) => side.map((l): Level => [+l.px, +l.sz])); return { bids, asks, ...(d.spread && { spread: +d.spread }) }; };
    let fast: { book: Book; time: number } | undefined, slow: { book: Book; time: number; at: number } | undefined;
    const stream = new Stream({
      url: this.#ws, ping: '{"method":"ping"}',
      encode: (method, topics) => topics.map(t => JSON.stringify({ method, subscription: { type: 'l2Book', coin, ...merge, ...(t === 'fast' && { fast: true }) } })),
      decode: raw => {
        const { channel, data } = JSON.parse(raw);
        if (channel === 'error') console.warn('Hyperliquid 拒绝了盘口请求', data);
        return channel === 'l2Book' && data.coin === coin ? { topic: data.fast ? 'fast' : 'slow', data } : null;
      },
    });
    const emit = () => { if (slow && (!fast || slow.time >= fast.time)) on({ ...slow.book, near: 0, deep: slow.at }); else if (fast) on(slow ? joinBooks(fast.book, slow.book, slow.at) : fast.book); };
    stream.subscribe('fast', d => { fast = { book: parse(d), time: d.time }; emit(); });
    stream.subscribe('slow', d => { slow = { book: parse(d), time: d.time, at: Date.now() }; emit(); });
    stream.onStatus(s => { if (s === 'offline') { fast = slow = undefined; on(null); } });
    // 快速翻看品种时不必每个都连
    const timer = setTimeout(() => stream.start(), 150);
    return () => { clearTimeout(timer); stream.stop(); };
  }
  subscribeTrades(coin: string, on: (t: Trade[]) => void) {
    return this.#stream.subscribe(`trades ${coin} `, (rows: any[]) => on(rows.map((t): Trade => ({ id: String(t.tid), time: t.time, price: +t.px, size: +t.sz, buy: t.side === 'B' })).sort((a, b) => a.time - b.time)));
  }
  async recentTrades() { return []; }

  status() { return this.#stream.status; }
  onStatus(f: Parameters<Stream['onStatus']>[0]) { this.#stream.onStatus(f); }
  onResync(f: () => void) { this.#stream.onResync(f); }
  start() { this.#stream.start(); }
  stop() { this.#stream.stop(); }
}
