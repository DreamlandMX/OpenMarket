/* 手机里的引擎，跑在后台线程。用的就是电脑版后台那份代码：接口、行情、提醒、筛选、备份都是同一套，只换掉手机上没有的几样 */
import './node/ready.ts';
import { DatabaseSync, open, shelf } from './node/sqlite.ts';
import { looksHurt, openMain, openOr } from './mend.ts';
import { askOnce, Thrift } from './thrift.ts';
import { dropRecovered, readRecovered } from '../../server/src/recover.ts';
import { useFiles, writeFileSync } from './node/files.ts';
import { lastHeard, wake } from './node/ws.ts';
import type { App, Line } from './node/fastify.ts';
import { goThrough, nativeOnly, outsideFetch, plainer } from './faraway.ts';
import { APK } from './apk.ts';
import { catchMissed, missedText } from './missed.ts';
import { quoted, type Ask, type Calls, type FarGot, type Past, type Tell } from './talk.ts';
import { inHours, LANG_KEY, sayLines, spanWords, type Alert, type AlertInput, type ServerMessage, type SymbolId } from '@om/shared';
import { buildApp } from '../../server/src/app.ts';
import { ifRoom, roomy } from './roomy.ts';
import { askTime } from './rightTime.ts';
import { Rest } from './rest.ts';
import { clock as rightTime } from '../../server/src/clock.ts';
import type { Store } from '../../server/src/db/store.ts';
import { Market } from '../../server/src/market/market.ts';
import { CapFeed } from '../../server/src/market/caps.ts';
import { Rates } from '../../server/src/market/rates.ts';
import { ScriptScanner } from '../../server/src/market/scriptscan.ts';
import { Alerts } from '../../server/src/alerts/watch.ts';
import { Outside } from '../../server/src/alerts/outside.ts';
import { ScriptRunner } from '../../server/src/alerts/script.ts';
import { PaperRemote } from '../../server/src/paper/remote.ts';
import { loud, speaker, voice, wave } from '../../server/src/alerts/sound.ts';
import { Backups } from '../../server/src/backup.ts';
import { Companies } from '../../server/src/company.ts';
import { Disk } from '../../server/src/disk.ts';
import { Econ } from '../../server/src/econ.ts';
import { iconUrls } from '../../server/src/icons.ts';
import { Images } from '../../server/src/images.ts';
import { Ipos } from '../../server/src/ipo.ts';
import { PayoutFeed } from '../../server/src/payouts.ts';
import { Binance } from '../../server/src/providers/binance.ts';
import { BinanceFutures } from '../../server/src/providers/binancef.ts';
import { Bitget } from '../../server/src/providers/bitget.ts';
import { Bybit } from '../../server/src/providers/bybit.ts';
import { Coinbase } from '../../server/src/providers/coinbase.ts';
import { CoinbaseFutures } from '../../server/src/providers/coinbasef.ts';
import { Gate } from '../../server/src/providers/gate.ts';
import { Hyperliquid } from '../../server/src/providers/hyperliquid.ts';
import { Cme } from '../../server/src/providers/cme.ts';
import { Keys } from '../../server/src/providers/keys.ts';
import { Oanda } from '../../server/src/providers/oanda.ts';
import { Stocks } from '../../server/src/providers/stocks.ts';
import { Mexc } from '../../server/src/providers/mexc.ts';
import { Okx } from '../../server/src/providers/okx.ts';
import { SOUNDS } from '../../server/src/paths.ts';
import { Cboe } from '../../server/src/providers/cboe.ts';
import { fed, fedVix } from '../../server/src/sync/feeds.ts';
import { Sync } from '../../server/src/sync/sync.ts';

const port = self as unknown as { postMessage(m: Tell, move?: Transferable[]): void; onmessage: ((e: MessageEvent<Ask>) => void) | null };
const post = (m: Tell, move?: Transferable[]) => port.postMessage(m, move);

/* 安卓软件里，不让网页读的网站交给外壳去取。线程里用不了外壳，由主线程转一下 */
const far = new Map<number, { done: (g: FarGot) => void; fail: (e: Error) => void }>(); let farNext = 0;
const throughShell: typeof fetch = async (input, init) => {
  const url = String(input instanceof Request ? input.url : input), signal = init?.signal, id = ++farNext; signal?.throwIfAborted();
  try {
    const got = await new Promise<FarGot>((done, fail) => {
      far.set(id, { done, fail }); signal?.addEventListener('abort', () => { if (!far.has(id)) return; post({ far: id, drop: true }); fail(signal.reason as Error); }, { once: true });
      post({ far: id, ask: { url, method: init?.method ?? 'GET', /* 平常的请求都带这两样，少了有的网站不回应 */ headers: { accept: '*/*', 'accept-language': '*', ...Object.fromEntries(new Headers(init?.headers)) }, ...(typeof init?.body === 'string' && { body: init.body }) } });
    });
    return new Response([204, 304].includes(got.status) ? null : Uint8Array.from(atob(got.data), c => c.charCodeAt(0)), { status: got.status, headers: { 'content-type': got.type, ...(got.after && { 'retry-after': got.after }) } });
  } finally { far.delete(id); }
};
if (APK) { const usual = globalThis.fetch.bind(globalThis); goThrough(throughShell); globalThis.fetch = (input, init) => nativeOnly(String(input instanceof Request ? input.url : input)) ? throughShell(input, init) : usual(input, init); }

/** 手机不在后台存档，免得一打开就下载几十万根 */
class PhoneMarket extends Market {
  readonly #roomy = roomy(() => this.clearBars());
  override async archive() { /* 不存 */ } override async record() { /* 不存 */ }
  override page(...a: Parameters<Market['page']>) { return this.#roomy(() => super.page(...a)); }
  override since(...a: Parameters<Market['since']>) { return this.#roomy(() => super.since(...a)); }
}

/** 手机读不了芝加哥期权交易所的网站，VIX 用电脑放过来的日线。电脑没放过就不列出来 */
class PcVix extends Cboe { constructor() { super(undefined, undefined, () => fedVix(store)); } override async listInstruments() { return fedVix(store).length ? super.listInstruments() : []; } }

let thrift: Thrift, frugal = false;
let market: PhoneMarket, store: Store, alerts: Alerts, own: DatabaseSync, app: App, sync: Sync;
/** 切到后台 20 秒后页面的行情先停 */
const rest = new Rest<Line>(20_000, line => { for (const [n, l] of lines) if (l === line) post({ line: n, text: JSON.stringify({ type: 'resync', provider: '*' } satisfies ServerMessage) }); });
const lines = new Map<number, Line>(), asking = new Map<number, AbortController>(), /** 每个品种最近的一条报价，原样留着，用到才拆开。一秒要来很多条 */ last = new Map<SymbolId, { text: string; at: number }>();
/** 空间满了记不下就算了：切走、回来要做的事不能因为它停下 */
const note = (key: string, value: number) => ifRoom(() => { own.prepare('INSERT INTO notes VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value); });
const noted = (key: string) => own.prepare('SELECT value FROM notes WHERE key = ?').get(key)?.value as number | undefined;

/** 同一时间只能有一个页面用数据库。刷新时上一个页面要一会儿才放开 */
function claim(): Promise<void> {
  if (!navigator.locks) return Promise.resolve();
  return new Promise((done, fail) => {
    const late = new AbortController(), timer = setTimeout(() => late.abort(), 4000);
    navigator.locks.request('openmarket-db', { signal: late.signal }, () => { clearTimeout(timer); done(); return new Promise<void>(() => { /* 一直拿着，页面关掉时自动放开 */ }); })
      .catch(() => fail(new Error('OpenMarket 已经在另一个页面打开了，请先关掉那一个')));
  });
}

/** 英文词表有四百 KB，用中文的人用不到，就不读进内存 */
let en: Record<string, string> | undefined; const english = () => store.page().page?.[LANG_KEY] === 'en', learn = async () => { en ??= (await import('../../../packages/shared/src/en.json')).default; };
let words = (s: string) => s;
const catching = new Map<string, () => void>(), letGo = (id: string) => { catching.get(id)?.(); catching.delete(id); };
/** 补响一次，记录和引擎自己响的一样 */
function ringMissed(a: Alert, price: number) {
  const { id, symbol, interval, sound } = a, loud = inHours(a.hours, Date.now()), { title, text } = missedText(market.instrument(symbol)?.code ?? symbol, a), now = `现价 ${price.toFixed(market.instrument(symbol)?.pricePrecision ?? 2)}`, fired = store.addEvent({ alert: id, symbol, interval, time: Date.now(), price, title, text, ...((!loud || a.popup === false) && { quiet: true as const }) });
  // 原来的设置都留着，只响一次的才停用。put 会留住 a 上的触发时间，列表里才会写“已触发”
  a.hit = fired.time; alerts.put({ ...a, on: a.when !== 'once' }); const m = JSON.stringify({ type: 'alert', event: fired } satisfies ServerMessage); for (const l of lines.values()) l.send(m); if (!loud) return;
  if (a.desktop !== false) post({ note: { title: words(title), text: words([now, text].filter(Boolean).join('\n')), sound } }); alerts.away?.({ title, text, symbol, code: market.instrument(symbol)?.code ?? symbol, interval, price: price.toFixed(market.instrument(symbol)?.pricePrecision ?? 2), time: fired.time, event: fired.id }, a.away === true);
}
/** 新建的价格提醒，从用户看到的价格开始看。看不到这个品种的页面不收它的价格，记着的可能是几分钟前的，超过 5 秒就不用 */
function guard(a: AlertInput) { letGo(a.id); const seen = last.get(a.symbol), from = seen && Date.now() - seen.at < 5000 ? (JSON.parse(seen.text) as { quote: { last: number } }).quote.last : undefined; if (!a.also?.length && !a.list) catching.set(a.id, catchMissed({ subscribeCandle: (...x) => market.subscribeCandle(...x), get: id => alerts.state().alerts.find(x => x.id === id), fire: ringMissed }, a, from)); }

/** 念出来的提示音是两个录好的文件，用到时才取 */
async function spoken(who: 'male' | 'female') { const path = `${SOUNDS}/attention-${who}.wav`, { existsSync, writeFileSync } = await import('./node/files.ts'); if (!existsSync(path)) { const r = await fetch(new URL(`attention-${who}.wav`, new URL('../', location.href)), { cache: 'force-cache' }); if (!r.ok) throw new Error('声音文件没有取到'); writeFileSync(path, new Uint8Array(await r.arrayBuffer())); } }
const play = speaker(async (tone, seconds, stop, volume = store.volume()) => {
  if (volume <= 0) return ''; try {
    if (tone === 'male' || tone === 'female') await spoken(tone); const b = loud(tone === 'male' || tone === 'female' ? voice(tone, seconds) : wave(tone, seconds || 1), volume), copy = new Uint8Array(b).buffer as ArrayBuffer, ms = (copy.byteLength - 44) / (tone === 'male' || tone === 'female' ? 96 : 44.1);
    if (stop?.aborted) return ''; post({ play: copy }, [copy]); await new Promise<void>(done => { const t = setTimeout(done, ms); stop?.addEventListener('abort', () => { clearTimeout(t); post({ stop: true }); done(); }, { once: true }); }); return '';
  } catch (e) { return `声音没有放出来：${(e as Error).message}`; }
});

let started: ReturnType<Calls['start']> | undefined, begun = () => {};
/** 页面可能在引擎启动之前就来连，先等着 */
const asked = new Promise<void>(done => { begun = done; }), ready = async () => { await asked; await started; };
const calls: Calls = {
  start: () => { started ??= (async () => {
    const at = performance.now(); await claim(); const sqlite = await open(); openOr('/files', shelf, p => { const d = new DatabaseSync(p); try { useFiles(d); } catch (e) { d.close(); throw e; } });
    own = openOr('/check', shelf, p => { const d = new DatabaseSync(p); try { d.exec('CREATE TABLE IF NOT EXISTS notes (key TEXT PRIMARY KEY, value REAL NOT NULL); CREATE TABLE IF NOT EXISTS rows (n INTEGER PRIMARY KEY, v REAL NOT NULL); CREATE TABLE IF NOT EXISTS texts (key TEXT PRIMARY KEY, value TEXT NOT NULL)'); return d; } catch (e) { d.close(); throw e; } });
    const main = openMain('/openmarket', shelf, '/data/backup', noted('hurt') === 1); store = main.store; if (main.got) { writeFileSync('/data/recovered.json', JSON.stringify(main.got)); note('hurt', 0); } const look = new DatabaseSync(main.path);
    const past: Past = { launches: (noted('launches') ?? 0) + 1, first: noted('first') ?? Date.now(), last: noted('last'), killed: noted('away') === 1, bars: Number(look.prepare('SELECT count(*) n FROM candles').get()!.n) };
    const journal = String(Object.values(look.prepare('PRAGMA journal_mode').get()!)[0]); look.close();
    note('launches', past.launches); note('first', past.first); note('last', Date.now()); note('away', 0);
    // MEXC 和 Coinbase 合约不让网页读，网页版就没有这两家
    // 密钥由电脑加密同步过来，手机自己去取
    const keys = new Keys('/data/stocks.json', { now: rightTime.now, web: true }), stocks = new Stocks(keys, '/data/stocks');
    const real = market = new PhoneMarket(store, [new Bitget(), new Hyperliquid(), new Binance(), new BinanceFutures(), new Bybit(), new Gate(), new Okx(), new Coinbase(), ...(APK ? [new Mexc(), new CoinbaseFutures(), new Cboe()] : [new PcVix()]), stocks, new Cme(keys, '/data/stocks'), new Oanda(keys)]);
    const companies = new Companies('/data/company', outsideFetch), shares = async (s: string) => { const i = market.instrument(s); return i && (await companies.get(i))?.shares; };
    if (english()) await learn(); words = s => { if (!english()) return spanWords(s); if (en) return sayLines(en, s); void learn(); return spanWords(s); }; const outside = new Outside('/data/outside.json', outsideFetch), econ = new Econ('/data/econ', outsideFetch), backups = new Backups(store, '/data/backup');
    alerts = new Alerts(store, market, async n => { const e = store.events().filter(x => x.title === n.title && Date.now() - x.time < 60_000).sort((a, b) => b.time - a.time)[0]; post({ note: { title: words(n.title), text: words(n.text), sound: n.sound, ...(e ? { open: e.symbol, every: e.interval } : { alone: true as const }) } }); return ''; }, new ScriptRunner(market, shares), rightTime.now, play);
    alerts.away = (n, forced) => outside.send({ ...n, title: words(n.title), text: words(n.text) }, forced);
    // 模拟交易的账在电脑上，这里只看和发指令。编号和没结果的指令放在 own 里，不跟着备份走，不然换手机后会重号
    const paper = new PaperRemote({ market, keep: { get: () => own.prepare('SELECT value FROM texts WHERE key = ?').get('paper')?.value as string | undefined, set: text => { own.prepare('INSERT INTO texts VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run('paper', text); } }, now: rightTime.now, changed: () => sync.touch(), paired: () => sync.state.on && /* 这一组已经解散，再等也送不出去 */ sync.state.phase !== 'stopped' });
    const images = new Images('/data/images'); sync = new Sync({ store, kind: 'phone', alerts, keys, paper, has: s => market.has(s), /* 电脑送来新数据，让页面知道 */ extra: got => { if (got.some(k => k.startsWith('key:') || k.startsWith('stk:'))) for (const p of ['us', 'cme', 'oanda']) void market.relist(p).catch(e => console.warn('品种名单没有换上', p, (e as Error).message)); if (got.some(k => k.startsWith('feed:') || k.startsWith('push:'))) { const m = JSON.stringify({ type: 'changed', what: 'sync' } satisfies ServerMessage); for (const l of lines.values()) l.send(m); } } }, { images, backup: () => backups.save() });
    thrift = new Thrift((...a) => real.subscribeQuote(...a), askOnce()); thrift.set(frugal);
    /* 只有页面看的报价跟着省流量走，提醒用的还是原来那个 */ const seen = new Proxy(real, { get: (m, k) => { if (k === 'subscribeQuote') return thrift.subscribe; const v = Reflect.get(m, k, m) as unknown; return typeof v === 'function' ? v.bind(m) : v; } });
    app = await buildApp(seen, store, undefined, alerts, undefined, companies, backups, images, { scripts: new ScriptScanner(market, new ScriptRunner(market, shares)), payouts: new PayoutFeed('/data/payouts', outsideFetch), ipos: new Ipos('/data/ipo.json', outsideFetch), econ, rates: new Rates(outsideFetch), outside, words, disk: new Disk(store, market, '/data'), sync, paper, stocks, keys, recovered: { get: () => readRecovered('/data'), drop: () => dropRecovered('/data') } }) as unknown as App;
    econ.start(() => store.remind(), (title, text) => { void alerts.announce(title, text); outside.send({ title: words(title), text: words(text), time: Date.now() }, store.remind().away); }, words);
    void new CapFeed('/data/caps.json').start().catch(e => console.warn('市值没有取到', e)); market.start(); backups.start(); sync.start(); setTimeout(() => { void askTime(rightTime); }, 2000); setInterval(() => { void askTime(rightTime); }, 3600_000);
    if (APK) { const tell = () => post({ beat: { alerts: alerts.state().alerts.filter(a => a.on).length, econ: store.remind().on, heard: lastHeard() } }); setTimeout(tell, 4000); setInterval(tell, 30_000); /* 新建、停用、删除提醒以后马上说一声 */ let soon: ReturnType<typeof setTimeout> | undefined; alerts.onChange(() => { clearTimeout(soon); soon = setTimeout(tell, 300); }); }
    void alerts.start().catch(e => console.warn('提醒没有启动', e)); return { sqlite, journal, ms: Math.round(performance.now() - at), past };
  })(); begun(); return started; },
  hidden: async () => { note('away', 1); note('last', Date.now()); sync.touch(); store.flush(); rest.hidden(); },
  shown: async () => { note('away', 0); note('last', Date.now()); sync.wake(); void askTime(rightTime); const cut = wake(); rest.shown(); return cut; },
  thrift: async on => { frugal = on; thrift?.set(on); },
  write: async rows => {
    const at = performance.now(), sum = (rows - 1) * rows / 2; own.exec('BEGIN; DELETE FROM rows'); const put = own.prepare('INSERT INTO rows VALUES (?, ?)'); for (let n = 0; n < rows; n++) put.run(n, n); own.exec('COMMIT');
    return { ok: own.prepare('SELECT sum(v) s FROM rows').get()!.s === sum, ms: Math.round(performance.now() - at) };
  },
  fromPc: async () => { let at = 0; for (const [k, v] of Object.entries(store.extras())) if (k.startsWith('feed:')) at = Math.max(at, Number(/^\{"at":(\d+)/.exec(v)?.[1]) || 0); return at; },
  icons: async id => { await market.instruments(); const i = market.instrument(id); return i ? iconUrls(i) : []; },
};
/** 后台还没有取完的 */
const partial = (body: unknown) => { try { const v = JSON.parse(String(body)) as { loading?: boolean; left?: number } | null; return !!v?.loading || !!v?.left; } catch { return false; } };
port.onmessage = async ({ data: m }) => {
  if ('far' in m) { const w = far.get(m.far); if (m.got) w?.done(m.got); else w?.fail(m.error === 'TIMEOUT' ? new DOMException('没有回应', 'TimeoutError') : new Error(m.error)); return; }
  if ('cut' in m) { asking.get(m.cut)?.abort(); return; }
  if ('line' in m) {
    if ('open' in m) { await ready(); lines.set(m.line, app.connect(m.open, text => { const q = quoted(text); if (q) last.set(q, { text, at: Date.now() }); post({ line: m.line, text }); })); }
    else { await ready(); const l = lines.get(m.line); if (!l) return; if ('text' in m) rest.hear(l, m.text); else { l.close(); rest.drop(l); lines.delete(m.line); } } return;
  }
  const { id } = m;
  try {
    if ('call' in m) return post({ id, value: await (calls[m.call] as (...a: unknown[]) => Promise<unknown>)(...m.args) });
    await ready(); const cut = new AbortController(); asking.set(id, cut); const { method, url, body } = m.ask, given = fed(store, x => market.instrument(x), method, url, typeof body === 'string' ? body : undefined), fromPc = given && { status: 200, type: 'application/json', body: JSON.stringify(given.body) }; /* 安卓软件自己取得到，取不全时才用电脑送来的 */ if (fromPc && !APK) return post({ id, answer: fromPc });
    let answer = await app.ask(m.ask, cut.signal); if (fromPc && (answer.status === 502 || answer.status === 200 && partial(answer.body))) answer = fromPc; const said = plainer(method, url, answer.status); if (said) answer.body = JSON.stringify({ error: said }); if (looksHurt(answer.status, answer.body) && noted('hurt') !== 1) { note('hurt', 1); post({ hurt: true }); }
    /* 刚换成英文，先备好 */ if (method === 'PUT' && !en && english()) void learn();
    if (answer.status === 200 && url.startsWith('/api/alerts/')) { if (method === 'PUT') guard(JSON.parse(body as string) as AlertInput); else if (method === 'DELETE') letGo(decodeURIComponent(url.slice(12))); }
    post({ id, answer });
  } catch (e) { console.warn(e); post({ id, error: String((e as Error)?.message ?? e) }); } finally { asking.delete(id); }
};
