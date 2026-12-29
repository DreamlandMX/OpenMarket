import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { DiskFreed, DiskUse } from '@om/shared';
import type { Store } from './db/store.ts';
import type { Market } from './market/market.ts';

/** 整个文件夹有多大。边量边被删掉的跳过 */
async function sizeOf(dir: string): Promise<number> {
  const all = await readdir(dir, { withFileTypes: true }).catch(() => []);
  return (await Promise.all(all.map(f => f.isDirectory() ? sizeOf(join(dir, f.name)) : f.isFile() ? stat(join(dir, f.name)).then(s => s.size, () => 0) : 0))).reduce((a, b) => a + b, 0);
}

/** 占用大小，和清掉能重新下载的 K 线 */
export class Disk {
  readonly #store: Store; readonly #market: Market; readonly #dir: string; #job?: Promise<DiskFreed>;
  constructor(store: Store, market: Market, dir: string) { this.#store = store; this.#market = market; this.#dir = dir; }

  async use(): Promise<DiskUse> {
    let bars = 0, kept = 0;
    for (const s of this.#store.series()) { const n = this.#store.barsSize(s); if (this.#market.canRefetch(s.symbol)) bars += n; else kept += n; }
    // 估出来的不会比整个文件夹还大
    const total = await sizeOf(this.#dir), fit = Math.min(1, total / (bars + kept || 1)); return { total, bars: Math.round(bars * fit), kept: Math.round(kept * fit) };
  }
  /** 软件和网页同时点，只清一次 */
  clear(): Promise<DiskFreed> { return this.#job ??= this.#clear().finally(() => { this.#job = undefined; }); }
  async #clear(): Promise<DiskFreed> {
    this.#store.flush(); const was = await sizeOf(this.#dir); await this.#market.clearBars();
    const now = await this.use(); return { ...now, freed: Math.max(0, was - now.total) };
  }
}
