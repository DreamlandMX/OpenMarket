import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { CAP_COINS, isCaps, setCaps, type Caps } from '@om/shared';
import { fetchJson } from '../providers/http.ts';

const FRESH = 6 * 36e5, RETRY = 30 * 6e4;
interface Coin { id: string; circulating_supply: number | null; market_cap: number | null }
const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);

/** 从 CoinGecko 取各个币的流通数量，算市值占比用。只取公开数据，每 6 小时一次 */
export class CapFeed {
  #timer: NodeJS.Timeout | undefined; #stopped = false; readonly #file: string; readonly #base: string;
  constructor(file: string, base = 'https://api.coingecko.com/api/v3') { this.#file = file; this.#base = base; }

  async start() {
    let at = 0; try { const old: unknown = JSON.parse(await readFile(this.#file, 'utf8')); if (isCaps(old)) { setCaps(old); at = old.at; } } catch { /* 第一次用，还没有存过 */ }
    this.#later(Math.max(0, at + FRESH - Date.now()));
  }
  stop() { this.#stopped = true; clearTimeout(this.#timer); }
  #later(ms: number) { if (this.#stopped) return; this.#timer = setTimeout(() => void this.#turn(), Math.min(ms, FRESH)); this.#timer.unref(); }
  async #turn() {
    try { const c = await this.load(); if (this.#stopped) return; setCaps(c); this.#later(FRESH); await mkdir(dirname(this.#file), { recursive: true }); await writeFile(this.#file, JSON.stringify(c)); }
    catch (e) { console.warn('流通数量没有取到，市值占比先用上次的', (e as Error).message); this.#later(RETRY); }
  }
  async load(): Promise<Caps> {
    const get = (path: string) => fetchJson(this.#base + path, { headers: { 'user-agent': 'OpenMarket/1.0' } });
    const total: number = (await get('/global')).data.total_market_cap.usd, coins: Coin[] = await get(`/coins/markets?vs_currency=usd&ids=${CAP_COINS.map(([, id]) => id).join(',')}`), stables: Coin[] = await get('/coins/markets?vs_currency=usd&category=stablecoins&per_page=100');
    const mine = CAP_COINS.map(([, id]) => coins.find(c => c.id === id)), caps = mine.map(c => c?.market_cap ?? NaN), stable = sum(stables.map(c => c.market_cap ?? 0));
    const made: Caps = { supply: mine.map(c => c?.circulating_supply ?? NaN), stable, other: total - sum(caps) - stable, alts: sum(caps.slice(1)), at: Date.now() };
    if (!isCaps(made)) throw new Error('CoinGecko 给的数不完整'); return made;
  }
}
