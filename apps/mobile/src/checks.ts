import { intervalMs, type Candle, type SymbolId } from '@om/shared';
import type { Instrument, FeedStatus, Interval } from '@om/shared';
import { Box } from './box.ts';
import { beats, engine } from './bridge.ts';
import type { Started } from './talk.ts';
import { getInstruments, getPage, getSince } from '../../web/src/lib/api.ts';
import { feed } from '../../web/src/lib/feed.ts';
import { guarded, runSamples, sealed } from './pine.ts';
import { APK } from './apk.ts';

export const started = new Box<Started | undefined>(undefined);
/** 检查要问引擎的几样，走电脑版页面同样的接口 */
const find = async (id: SymbolId): Promise<Instrument | undefined> => (await getInstruments()).find(i => i.id === id), page = (id: SymbolId, i: Interval, to: number | undefined, n: number) => getPage(id, i, to, undefined, n);
const statusOf = (h: string): FeedStatus | undefined => feed.state.providers[h];
/* 真机检查。放在“更多”里，要点一下才跑 */
export type State = 'wait' | 'ok' | 'bad' | 'later';
export const LABELS: Record<State, string> = { wait: '检查中', ok: '通过', bad: '没通过', later: '还没试' };
export const checks = new Box<ReadonlyMap<string, { state: State; text: string }>>(new Map()), running = new Box(false);
const row = (name: string, state: State, text = '') => checks.set(new Map([...checks.get(), [name, { state, text }]]));
const SYMBOLS: [SymbolId, string, string][] = [['binance:BTCUSDT', 'BTC', 'Binance'], ['bitget:NVDAUSDT', 'NVDA', 'Bitget'], ['hl:ETH', 'ETH', 'Hyperliquid']];
const secs = (ms: number) => `${(ms / 1000).toFixed(1)} 秒`, wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms)), span = (ms: number) => ms < 60_000 ? `${Math.round(ms / 1000)} 秒` : `${(ms / 60_000).toFixed(1)} 分钟`;
async function check(name: string, f: () => Promise<string>) { row(name, 'wait'); try { row(name, 'ok', await f()); } catch (e) { row(name, 'bad', String((e as Error)?.message ?? e)); } }
const within = <T>(ms: number, p: Promise<T>, what: string) => Promise.race([p, wait(ms).then(() => { throw new Error(`${what}，等了 ${ms / 1000} 秒`); })]);
/** 1 分钟线中间缺了几根 */
const holes = (all: Candle[]) => all.slice(1).reduce((n, c, i) => n + Math.round((c.time - all[i]!.time) / 60_000) - 1, 0);
export const standalone = () => APK || matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
export const apple = /iP(hone|ad|od)/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;

/** 连着的交易所都有新数据。停在“更多”页时没有订阅报价，所以这三家自己订阅 */
async function allLive(since: number, ms: number): Promise<string> { const offs = SYMBOLS.map(([id]) => feed.watchQuote(id, () => {})); try { return await fresh(since, ms); } finally { offs.forEach(f => f()); } }
async function fresh(since: number, ms: number): Promise<string> {
  const houses = () => new Set([...SYMBOLS.map(x => x[0] as string), ...beats.keys()].map(id => id.split(':')[0]!));
  for (const end = performance.now() + ms; ;) {
    const all = [...houses()], got = all.filter(h => statusOf(h) === 'live' && [...beats].some(([id, at]) => id.startsWith(`${h}:`) && at > since));
    if (all.length && got.length === all.length) return `${all.length} 家都有新数据，用了 ${secs(performance.now() - since)}`; if (performance.now() > end) throw new Error(`${all.filter(h => !got.includes(h)).join('、') || '交易所'} 没有新数据，等了 ${ms / 1000} 秒`); await wait(100);
  }
}
export async function runChecks() {
  const s = started.get(); if (!s || running.get()) return; running.set(true); const back = checks.get().get(BACK); checks.set(new Map(back ? [[BACK, back]] : []));
  row('引擎启动', 'ok', `${secs(s.ms)}，SQLite ${s.sqlite}`); const { past } = s;
  row('重开后数据还在', past.launches < 2 ? 'later' : past.bars > 0 ? 'ok' : 'bad', past.launches < 2 ? '关掉再打开一次' : `第 ${past.launches} 次打开，存着 ${past.bars} 根 K 线`);
  if (!APK) row('从主屏幕打开', standalone() ? 'ok' : 'later', standalone() ? '全屏，没有地址栏' : '现在是在浏览器里打开的'); const kept = await navigator.storage?.persisted?.().catch(() => false); if (!APK) row('长期保存', kept ? 'ok' : 'later', kept ? '系统答应不随便清理' : '系统还没答应，从主屏幕打开后再看'); if (!back) row(BACK, 'later', '切走至少 5 秒再回来');
  await check('实时行情', () => allLive(performance.now(), 40_000));
  for (const [id, code, house] of SYMBOLS) await check(`${house} 历史 K 线`, async () => { const at = performance.now(), { candles } = await within(40_000, page(id, '1m', undefined, 1000), '没有取到'), n = holes(candles); if (candles.length < 900) throw new Error(`${code} 只有 ${candles.length} 根`); return `${code} 1 分钟线 ${candles.length} 根，${n ? `中间缺 ${n} 根` : '没有缺'}，${secs(performance.now() - at)}`; });
  await check('写入数据库', async () => { const { ms, ok } = await engine.write(20_000); if (!ok) throw new Error('写进去和读出来的不一样'); return `2 万行，${secs(ms)}`; });
  await check('Pine 脚本', async () => { const btc = await find(SYMBOLS[0]![0]); if (!btc) throw new Error('没有品种资料'); await guarded(); const { candles } = await page(btc.id, '15m', undefined, 5000), r = await runSamples(candles, btc, '15m'); if (r.failed.length) throw new Error(r.failed.join('；')); return `${r.count} 个示例，各算 ${candles.length} 根，一共 ${secs(r.ms)}，最慢 ${secs(r.slowest)}`; });
  await check('脚本不能联网', async () => { await guarded(); if (!await sealed()) throw new Error('脚本的线程能联网'); return '试着联网，被拦住了'; });
  running.set(false);
}

const BACK = '切到后台再回来'; let left: number | undefined, longest = 0, /** 切走过几次 */ gone = 0;
/** 切走和回来。冻住的连接马上重连，再看有没有缺 K 线 */
export function watchAway(broken: (text: string) => void) {
  document.addEventListener('visibilitychange', () => void (async () => {
    if (!started.get()) return; if (document.visibilityState === 'hidden') { left = Date.now(); gone++; return void engine.hidden(); } if (left === undefined) return;
    const from = left, away = Date.now() - from, since = performance.now(); left = undefined; const was = gone, back = engine.shown(); let cut: number; try { cut = await within(10_000, back, '引擎没有回应').catch(e => { /* 等的时候又切走了，页面和引擎一起冻住，不是引擎坏了。再等一次 */ if (gone === was) throw e; return within(10_000, back, '引擎没有回应'); }); } catch { return broken('行情引擎没有回应，请关掉再打开 OpenMarket'); }
    // 只有在做真机检查的人才要这份结果。平常每次回来都去订三家、取 K 线，费流量
    if (away < 5000 || !checks.get().has(BACK)) return; longest = Math.max(longest, away);
    await check(BACK, async () => {
      const live = await allLive(since, 40_000), all = await within(20_000, getSince(SYMBOLS[0]![0], '1m', from - 5 * intervalMs('1m')), '补 K 线没有回应'), n = holes(all), behind = Date.now() - (all.at(-1)?.time ?? 0), { ok } = await engine.write(100);
      if (!ok) throw new Error('回来后数据库写不进去'); if (n) throw new Error(`离开 ${span(away)}，回来后缺 ${n} 根 K 线`); if (behind > 130_000) throw new Error(`离开 ${span(away)}，最后一根停在 ${span(behind)}前`);
      return `离开 ${span(away)}，断开重连 ${cut} 条，${live}，K 线没有缺。试过最久的是 ${span(longest)}`;
    });
  })());
}
export const report = () => [`OpenMarket ${APK ? '安卓版' : '手机版'} ${__BUILT__}`, navigator.userAgent, `屏幕 ${innerWidth}×${innerHeight}，倍数 ${devicePixelRatio}`, ...[...checks.get()].map(([n, c]) => `${LABELS[c.state]}　${n}${c.text ? `：${c.text}` : ''}`)].join('\n');
