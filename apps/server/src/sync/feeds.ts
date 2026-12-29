import type { Candle, Instrument, SymbolId } from '@om/shared';
import { isUsStock } from '@om/shared';
import type { Store } from '../db/store.ts';

/* 有些网站不让手机网页读取。电脑取好以后放一小份进加密的同步，手机从那里看。
   只放自选里的美股，内容没变就不送，免得白白占中转的次数 */
const MIN = 60_000, HOUR = 60 * MIN, STOCKS = 60, VIX_BARS = 1500, VIX = 'cboe:VIX';
type Ask = (method: 'GET' | 'POST', url: string, body?: unknown) => Promise<unknown>;
interface Kept { at: number; body: unknown }
const FEED = 'feed:';

export interface FeedTools { ask: Ask; instrument: (id: SymbolId) => Instrument | undefined; changed: () => void; now?: () => number; pause?: number; /** 组里有没有手机。不给就查数据库 */ phone?: () => boolean }
/** 电脑这边：组里有手机才取 */
export class Feeds {
  readonly #store: Pick<Store, 'extras' | 'setExtras' | 'syncRows' | 'watchlists' | 'syncSaved'>; readonly #tools: FeedTools; readonly #next = new Map<string, number>(); #timer: NodeJS.Timeout | undefined; #busy = false;
  constructor(store: Pick<Store, 'extras' | 'setExtras' | 'syncRows' | 'watchlists' | 'syncSaved'>, tools: FeedTools) { this.#store = store; this.#tools = tools; }
  start() { this.#timer = setInterval(() => void this.tick(), /* 手机刚配对上时很快就有 */ 5000); this.#timer.unref(); }
  stop() { clearInterval(this.#timer); }
  #now() { return (this.#tools.now ?? Date.now)(); }
  /** 自选里的美股，同一家公司只算一次 */
  #stocks() { const out = new Map<string, SymbolId>(); for (const l of this.#store.watchlists()) for (const id of l.items) { const i = this.#tools.instrument(id); if (i && isUsStock(i) && !out.has(i.underlying) && out.size < STOCKS) out.set(i.underlying, id); } return out; }

  async tick(): Promise<void> {
    const saved = this.#store.syncSaved<{ fresh: boolean }>(); if (this.#busy || !saved || saved.fresh || !(this.#tools.phone ?? (() => this.#store.syncRows().some(r => (r.wait ?? r.value) !== null && r.key.startsWith('lay:phone|'))))()) return; this.#busy = true;
    const { ask } = this.#tools, had = this.#store.extras(), now = this.#now(), stocks = this.#stocks();
    let out: Record<string, string | null> = {}, sent = Date.now();
    /** 取到一批就先送，不用等全部取完。隔几秒才送一次，省中转的次数 */
    const flush = () => { sent = Date.now(); if (!Object.keys(out).length) return; this.#store.setExtras(out); out = {}; this.#tools.changed(); };
    const put = (key: string, body: unknown) => { const old = had[FEED + key]; if (old && JSON.stringify((JSON.parse(old) as Kept).body) === JSON.stringify(body)) return; out[FEED + key] = JSON.stringify({ at: now, body } satisfies Kept); };
    /** 取不到时过半小时再试，手机上先用原来的 */
    const job = async (key: string, every: number, get: () => Promise<unknown>, /** 存成什么名字 */ name = key) => { if ((this.#next.get(key) ?? 0) > now) return; this.#next.set(key, now + Math.min(every, HOUR / 2)); try { const v = await get(); if (v !== undefined) { put(name, v); this.#next.set(key, now + every); } else /* 后台还在取，过一分钟再问 */ this.#next.set(key, now + MIN); } catch { /* 下次再取 */ } if (Date.now() - sent > 5000) flush(); };
    try {
      await job('ipos', 6 * HOUR, () => ask('GET', '/api/ipos')); await job('yields us', 3 * HOUR, () => ask('GET', '/api/yields?area=us')); await job('yields jp', 3 * HOUR, () => ask('GET', '/api/yields?area=jp'));
      await job('econ', HOUR / 2, async () => { const v = await ask('GET', '/api/econ') as { loading?: boolean }; return v.loading ? undefined : v; });
      await job('vix', HOUR, async () => (await ask('GET', `/api/candles?symbol=${VIX}&interval=1d&limit=${VIX_BARS}`) as { candles: Candle[] }).candles.map(c => [c.time, c.open, c.high, c.low, c.close]));
      flush();
      for (const [code, id] of stocks) for (const kind of ['company', 'payouts'] as const) {
        const key = `${kind} ${code}`; if ((this.#next.get(key) ?? 0) > now) continue; await job(key, 12 * HOUR, () => ask('GET', `/api/${kind}?symbol=${encodeURIComponent(id)}`));
        // 慢慢取，不和正在看的图抢
        if (this.#tools.pause !== 0) await new Promise(r => setTimeout(r, this.#tools.pause ?? 300));
      }
      const codes = [...stocks.keys()], byCode = async (url: string) => { const once = () => ask('POST', url, { symbols: [...stocks.values()] }) as Promise<{ rows: Record<SymbolId, unknown>; left: number }>; let v = await once(); /* 第一次问时后台才开始取，等一下再问 */ for (let i = 0; v.left && i < 5; i++) { await new Promise(r => setTimeout(r, this.#tools.pause === 0 ? 0 : 2000)); v = await once(); } return v.left ? undefined : Object.fromEntries([...stocks].flatMap(([code, id]) => id in v.rows ? [[code, v.rows[id]]] : [])); };
      if (codes.length) { const set = codes.join(); await job(`earnings@${set}`, 6 * HOUR, () => byCode('/api/earnings'), 'earnings'); await job(`dividends@${set}`, 6 * HOUR, () => byCode('/api/dividends'), 'dividends'); }
      // 从自选里去掉的，不再占地方
      for (const key of Object.keys(had)) { const m = /^feed:(?:company|payouts) (.+)$/.exec(key); if (m && !stocks.has(m[1]!)) { out[key] = null; this.#next.delete(key.slice(FEED.length)); } }
    } finally { flush(); this.#busy = false; }
  }
}

/** 手机这边：电脑放过来的就直接用，没有就返回 undefined，照原来的办法做 */
export function fed(store: Pick<Store, 'extras'>, instrument: (id: SymbolId) => Instrument | undefined, method: string, url: string, body?: string): { at: number; body: unknown } | undefined {
  const all = store.extras(), read = (key: string) => { const raw = all[FEED + key]; return raw === undefined ? undefined : JSON.parse(raw) as Kept; }, { pathname, searchParams } = new URL(url, 'http://localhost'), code = (id: string) => instrument(id)?.underlying;
  if (method === 'GET') switch (pathname) {
    case '/api/ipos': return read('ipos'); case '/api/econ': return read('econ');
    // 选了某一天的不在里面
    case '/api/yields': return searchParams.has('day') ? undefined : read(`yields ${searchParams.get('area') ?? 'us'}`);
    case '/api/company': case '/api/payouts': { const c = code(searchParams.get('symbol') ?? ''); return c === undefined ? undefined : read(`${pathname.slice(5)} ${c}`); }
  }
  if (method === 'POST' && (pathname === '/api/earnings' || pathname === '/api/dividends')) {
    const kept = read(pathname.slice(5)); if (!kept) return undefined; let symbols: string[]; try { symbols = (JSON.parse(body ?? '') as { symbols: string[] }).symbols; } catch { return undefined; } if (!Array.isArray(symbols)) return undefined;
    const rows = kept.body as Record<string, unknown>; return { at: kept.at, body: { rows: Object.fromEntries(symbols.map(id => [id, rows[code(id) ?? ''] ?? null])), left: 0 } };
  }
  return undefined;
}
/** VIX 的日线，给手机上的那一家用 */
export function fedVix(store: Pick<Store, 'extras'>): Candle[] { const raw = store.extras()[`${FEED}vix`]; return raw === undefined ? [] : ((JSON.parse(raw) as Kept).body as number[][]).map(([time, open, high, low, close]) => ({ time: time!, open: open!, high: high!, low: low!, close: close!, volume: 0 })); }
