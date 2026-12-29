import type { Candle, Instrument, Interval } from '@om/shared';
import { infoOf, pack, toTimeframe } from '../../web/src/pine/market.ts';
import { APK } from './apk.ts';
import type { FromWorker, ToWorker } from '../../web/src/pine/result.ts';
import { SAMPLES } from '../../web/src/pine/samples.ts';

/** 把自带的几个示例脚本都跑一遍。用电脑版那个不能联网的线程 */
export async function runSamples(bars: Candle[], instrument: Instrument, interval: Interval): Promise<{ count: number; ms: number; slowest: number; failed: string[] }> {
  const worker = new Worker(new URL('../../web/src/pine/pine-worker.ts', import.meta.url), { type: 'module', name: 'pine' }), failed: string[] = []; let ms = 0, slowest = 0;
  try {
    for (const [id, source] of SAMPLES.entries()) {
      const at = performance.now(), m = await new Promise<FromWorker>(done => {
        const late = setTimeout(() => done({ type: 'fail', id, error: '超过 90 秒' }), 90_000), end = (v: FromWorker) => { clearTimeout(late); done(v); };
        worker.onerror = e => end({ type: 'fail', id, error: e.message || '线程没有启动' });
        worker.onmessage = ({ data }: MessageEvent<FromWorker>) => { if (data.type === 'need') worker.postMessage({ type: 'bars', key: data.key, error: '测试页不取别的品种' } satisfies ToWorker); else if (data.type !== 'step') end(data); };
        worker.postMessage({ type: 'run', id, source, inputs: {}, bars: pack(bars, interval), info: infoOf(instrument), timeframe: toTimeframe(interval) } satisfies ToWorker);
      }), took = Math.round(performance.now() - at);
      ms += took; slowest = Math.max(slowest, took); if (m.type === 'fail') failed.push(`第 ${id + 1} 个：${m.error}`); else if (m.type === 'done' && !m.result.layers.length && !Object.values(m.result.drawings.main).some(l => l.length)) failed.push(`第 ${id + 1} 个没有画出东西`);
    }
  } finally { worker.terminate(); }
  return { count: SAMPLES.length, ms, slowest, failed };
}
/** 离线缓存那一层接管以后，Pine 的线程才有禁止联网的限制。没接管就不能运行别人写的脚本 */
let tried: Promise<void> | undefined;
export async function guarded(): Promise<void> {
  // 安卓软件里由外壳加上限制。每次打开先真的试一次，能联网就一个脚本也不跑
  if (APK) return tried ??= sealed().then(ok => { if (!ok) throw new Error('保护没有装上，脚本不运行'); }).catch(e => { tried = undefined; throw e; });
  const sw = navigator.serviceWorker; if (!sw) throw new Error('这个浏览器装不了保护，脚本不运行'); if (sw.controller) return;
  await Promise.race([new Promise<void>(done => { sw.addEventListener('controllerchange', () => done(), { once: true }); if (sw.controller) done(); }), new Promise<never>((_, fail) => setTimeout(() => fail(new Error('保护没有装上，脚本不运行')), 20_000))]);
}
/** 真的开一个同样受限的线程，让它试着联网 */
export function sealed(): Promise<boolean> {
  return new Promise((done, fail) => { const w = new Worker('pine-worker-check.js'), late = setTimeout(() => { w.terminate(); fail(new Error('试联网的线程没有回应')); }, 10_000); w.onmessage = e => { clearTimeout(late); w.terminate(); done(e.data === 'sealed'); }; w.onerror = () => { clearTimeout(late); fail(new Error('试联网的线程没有启动')); }; });
}
