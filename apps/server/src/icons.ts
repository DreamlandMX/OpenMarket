import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Instrument } from '@om/shared';

export interface Icon { type: string; body: Buffer }
const MAX = 300_000, RETRY = 7 * 86400_000, PARALLEL = 6;
const HL = (c: string) => `https://app.hyperliquid.xyz/coins/${c}.svg`, BINANCE = (c: string) => `https://bin.bnbstatic.com/static/assets/logos/${c}.png`;
/** 同一个东西在各家叫法不同，统一成图标站用的代码 */
const SAME: Record<string, string> = {
  XAU: 'GOLD', XAG: 'SILVER', XPT: 'PLATINUM', XPD: 'PALLADIUM', BZ: 'BRENTOIL', NDX100: 'XYZ100', EURUSD: 'EUR', USDJPY: 'JPY', GBPUSD: 'GBP',
  TENCENT: 'TCEHY', LENOVO: 'LNVGY', XIAOMI: 'XIACY', HDFCBANK: 'HDB', ICICIBANK: 'IBN', JPSONY: 'SONY', TWTSM: 'TSM', POPMART: 'PMRTY', MURATA: 'MRAAY',
};
const COIN = new Set(['PAXG', 'XAUT']);

/** 依次去这些地方找，都免费、不用登录 */
export function iconUrls({ kind, underlying }: Pick<Instrument, 'kind' | 'underlying'>): string[] {
  const code = encodeURIComponent(SAME[underlying] ?? SAME[underlying.replace(/HKD$/, '')] ?? underlying);
  // 1000SATS、kPEPE 是按一千个报价，图标还是原来那个币
  if (kind.startsWith('crypto') || COIN.has(underlying)) return [...new Set([code, code.replace(/^(1000000|1000|1M|k)(?=[A-Z])/, '')])].flatMap(c => [BINANCE(c), HL(c)]);
  const xyz = HL(`xyz:${code}`);
  return kind.startsWith('stock') ? [xyz, `https://financialmodelingprep.com/image-stock/${code}.png`, `https://companiesmarketcap.com/img/company-logos/64/${code}.png`] : [xyz];
}

/** 只认图片的内容，不看对方说是什么：有的网站找不到时会回一个网页 */
export function imageType(b: Buffer): string | null {
  if (b.length > MAX) return null;
  if (b.subarray(0, 4).toString('latin1') === '\x89PNG') return 'image/png';
  if (b.subarray(0, 3).toString('hex') === 'ffd8ff') return 'image/jpeg';
  if (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return /^\uFEFF?\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>/]/i.test(b.subarray(0, 2000).toString('utf8')) ? 'image/svg+xml' : null;
}

/** 品种图标。每个只从网上取一次，存在本机；确定没有的记一个空文件，一周后再找 */
export class Icons {
  readonly #dir: string; readonly #fetch: typeof fetch; readonly #busy = new Map<string, Promise<Icon | null>>();
  #running = 0; readonly #waiting: (() => void)[] = [];
  constructor(dir: string, get: typeof fetch = fetch) { this.#dir = dir; this.#fetch = get; }

  get(i: Pick<Instrument, 'kind' | 'underlying'>): Promise<Icon | null> {
    const key = `${i.kind.split('-')[0]}-${encodeURIComponent(i.underlying).replaceAll('*', '%2A')}`, now = this.#busy.get(key); if (now) return now;
    const job = this.#load(join(this.#dir, key), iconUrls(i)).finally(() => this.#busy.delete(key));
    this.#busy.set(key, job); return job;
  }

  async #load(file: string, urls: string[]): Promise<Icon | null> {
    const kept = await readFile(file).catch(() => null);
    if (kept?.length) { const type = imageType(kept); if (type) return { type, body: kept }; }
    if (kept && !kept.length && Date.now() - +(await readFile(`${file}.none`, 'utf8').catch(() => '0')) < RETRY) return null;
    if (this.#running >= PARALLEL) await new Promise<void>(r => this.#waiting.push(r));
    this.#running++;
    try {
      let failed: unknown;
      for (const url of urls) try {
        const r = await this.#fetch(url, { signal: AbortSignal.timeout(8000) });
        if (r.status >= 500 || r.status === 429) throw new Error(`图标网站返回 ${r.status}`);
        if (!r.ok) { await r.body?.cancel(); continue; }
        const body = Buffer.from(await r.arrayBuffer()), type = imageType(body); if (!type) continue;
        await this.#save(file, body); return { type, body };
      } catch (e) { failed = e; }
      // 断网时不能当成没有
      if (failed) throw failed;
      await this.#save(file, Buffer.alloc(0)); await this.#save(`${file}.none`, String(Date.now()));
      return null;
    } finally { this.#running--; this.#waiting.shift()?.(); }
  }
  async #save(file: string, data: Buffer | string) { await mkdir(this.#dir, { recursive: true }); await writeFile(file, data); }
}
