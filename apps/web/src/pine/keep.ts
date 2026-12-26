import type { Result } from './result.ts';

/** 上次算好的图。count 是算了多少根，last 是最后一根的开盘时间，用来和现在的 K 线对齐 */
export interface Kept { version: string; source: string; inputs: string; result: Result; first: number; last: number; count: number; ms: number; at: number }
export interface Keeper { get: (key: string) => Promise<Kept | undefined>; put: (key: string, v: Kept) => Promise<void>; drop: (script: string) => Promise<void> }
export const keyOf = (script: string, symbol: string, interval: string) => `${script} ${symbol} ${interval}`;

/** 上次的图能不能直接放到现在的 K 线上。差一根都会让信号错位，所以头尾都要对得上 */
export function aligned(v: Pick<Kept, 'first' | 'last' | 'count'>, bars: { timestamp: number }[], indexAt: (time: number) => number): boolean {
  let end = bars.length - 1; while (end >= 0 && bars[end]!.timestamp > v.last) end--;
  return end >= 0 && bars[end]!.timestamp === v.last && Math.round(indexAt(v.first)) === end - v.count + 1;
}

const MOST = 40;
const ask = <T>(r: IDBRequest<T>) => new Promise<T>((done, fail) => { r.onsuccess = () => done(r.result); r.onerror = () => fail(r.error); });
/** 存在浏览器本地，最多留 40 份，先删最久没更新的。存不了时只是没有这个加速，不影响使用 */
export function browserKeeper(): Keeper {
  let db: Promise<IDBDatabase> | undefined;
  const store = async (mode: IDBTransactionMode) => {
    db ??= (() => { const r = indexedDB.open('om-pine', 1); r.onupgradeneeded = () => r.result.createObjectStore('results').createIndex('at', 'at'); return ask(r); })();
    return (await db).transaction('results', mode).objectStore('results');
  };
  return {
    async get(key) { try { return await ask((await store('readonly')).get(key)) as Kept | undefined; } catch { return undefined; } },
    async put(key, v) {
      try {
        const s = await store('readwrite'); await ask(s.put(v, key));
        const old = await ask(s.index('at').getAllKeys()); for (const k of old.slice(0, Math.max(0, old.length - MOST))) s.delete(k);
      } catch { /* 空间不够或浏览器不让存 */ }
    },
    async drop(script) { try { (await store('readwrite')).delete(IDBKeyRange.bound(`${script} `, `${script} \uffff`)); } catch { /* 同上 */ } },
  };
}
