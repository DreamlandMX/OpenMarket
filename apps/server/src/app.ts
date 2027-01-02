import { clock } from './clock.ts';
import { publicListId, readPublicList } from './tradingview.ts';
import { houseOf, type KeyId, type Recovered, isPushId, isPushKeys, isPushSub, PUSH_KEYS, type PushState, isExternalRow, validSection } from '@om/shared';
import { existsSync } from 'node:fs';
import type { Socket } from 'node:net';
import type { Quote } from '@om/shared';
import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import websocket from '@fastify/websocket';
import { isDrawingPatch, patchDrawings, SHARED, type Shared, isPair, OI_PERIODS, type OiPeriod, DEPTH_RANGES, isTone, TONE_SECONDS, isAlertInput, isDrawing, isFlags, isInterval, isListId, isListName, isNotes, isMePatch, isBackupId, isPagePatch, isChannelName, OUTSIDE_FIELDS, isEconRemind, isYieldArea, isOptionCoin, isScanInterval, MAX_SCRIPT_SCAN, isScript, isTemplate, MAX_DRAWINGS, MAX_IMAGE, MAX_SCAN, MAX_LIST_ITEMS, MAX_LIST_NAME, MAX_LISTS, MAX_NOTE, MAX_SCRIPTS, MAX_TEMPLATES, type ClientMessage, type ServerMessage, type WatchList } from '@om/shared';
import type { Market } from './market/market.ts';
import type { Alerts } from './alerts/watch.ts';
import type { Store } from './db/store.ts';
import type { Icons } from './icons.ts';
import type { Companies } from './company.ts';
import type { Backups } from './backup.ts';
import type { Net } from './net.ts';
import type { Images } from './images.ts';
import type { Stocks } from './providers/stocks.ts';
import type { Keys } from './providers/keys.ts';
import { Points } from './market/points.ts';
import type { Ipos } from './ipo.ts';
import { Scanner } from './market/scan.ts';
import { Sparks } from './market/sparks.ts';
import type { ScriptScanner } from './market/scriptscan.ts';
import type { PayoutFeed } from './payouts.ts';
import type { Econ } from './econ.ts';
import type { Rates } from './market/rates.ts';
import type { Disk } from './disk.ts';
import { readUpdatePrefs, UPDATE_ACTS, type UpdateAct } from '@om/shared';
import type { Updates } from './updates.ts';
import type { Outside } from './alerts/outside.ts';
import type { Sync } from './sync/sync.ts';
import type { Pusher } from './sync/push.ts';
import { changeZone, isJournalEntry, isJournalKey, isPaperRequest, isTimeZone, journalText, MAX_KEPT, mergeEntry, sameEntry, ZONES_KEY, type JournalEntry } from '@om/shared';
import type { PaperPort } from './paper/port.ts';

/** 现价最多多久往页面发一次，毫秒 */
const QUOTE_GAP = 50;
const LOCAL = new Set(['127.0.0.1', 'localhost']);
const hostOf = (v: string) => { try { return new URL(v).hostname; } catch { return ''; } };

const isVolume = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v <= 100 && v % 10 === 0;
/** 后来加的几样，没有就没有对应的接口 */
export interface Extras { scripts?: ScriptScanner; payouts?: PayoutFeed; ipos?: Ipos; econ?: Econ; rates?: Rates; outside?: Outside; /** 换成界面的语言 */ words?: (s: string) => string; disk?: Disk; updates?: Updates; sync?: Sync; pusher?: Pusher; /** 模拟交易 */ paper?: PaperPort; /** 走不走代理。手机版没有 */ net?: Net; /** 美股正股，要自己填密钥。手机版没有 */ stocks?: Stocks; keys?: Keys; /** 数据文件坏过、换了新的，要告诉用户 */ recovered?: { get: () => Recovered | null; drop: () => void }; /** 出了错，看看是不是数据文件坏了 */ broken?: (e: unknown) => void }
export async function buildApp(market: Market, store: Store, webDir?: string, alerts?: Alerts, icons?: Icons, companies?: Companies, backups?: Backups, images?: Images, more: Extras = {}) {
  const app = Fastify({ bodyLimit: 256 * 1024 });
  await app.register(websocket, { options: { maxPayload: 16 * 1024 } });

  /** 送来的和原来一样，不用通知别的窗口 */
  const quiet = new WeakSet<object>();
  /** 每个窗口，和它自己报的编号 */
  const clients = new Map<(m: ServerMessage) => void, string | undefined>();
  market.onInstruments(() => clients.forEach((_, f) => f({ type: 'changed', what: 'instruments' })));
  if (more.updates) more.updates.on = () => clients.forEach((_, f) => f({ type: 'changed', what: 'update' }));
  if (more.sync) more.sync.on = m => clients.forEach((_, f) => f({ type: 'changed', ...m }));
  // 一个窗口存了东西，就告诉其他窗口重新取
  app.addHook('onResponse', async (req, reply) => {
    if (req.method === 'GET' || reply.statusCode !== 200) return; more.sync?.touch(); const path = req.url.split('?')[0]!.split('/')[2], what: Shared | undefined = path === 'backups' && req.url.endsWith('/restore') || path === 'backup-file' ? 'all' : SHARED.find(x => x === path); if (!what || quiet.has(req)) return;
    const { symbol } = req.query as { symbol?: string }, from = req.headers['x-om-window']; clients.forEach((id, f) => { if (!id || id !== from) f({ type: 'changed', what, ...(symbol && { symbol }) }); });
  });
  // 只接受本机页面的访问，防止其他网站借浏览器读写本机数据
  app.addHook('onRequest', async (req, reply) => {
    const { host, origin } = req.headers;
    if (!LOCAL.has(hostOf(`http://${host}`)) || (origin && !LOCAL.has(hostOf(origin)))) return reply.code(403).send({ error: '只允许本机访问' });
  });
  app.setErrorHandler((e: Error & { statusCode?: number }, req, reply) => {
    const code = e.statusCode ?? 502;
    if (code >= 500) { const q = req.query as { symbol?: unknown; interval?: unknown } | undefined; console.warn('请求失败', req.method, req.url.split('?')[0], ...[q?.symbol, q?.interval].filter(x => typeof x === 'string'), e.message); }
    more.broken?.(e); void reply.code(code).send({ error: e.message });
  });

  const { net, recovered } = more;
  if (net) {
    app.get('/api/net', () => net.state()); app.post('/api/net/test', () => net.test());
    app.put<{ Body: { mode?: unknown; url?: unknown } | null }>('/api/net', async (req, reply) => { const { mode, url = '' } = req.body ?? {}; if (mode !== 'auto' && mode !== 'off' && mode !== 'manual' || typeof url !== 'string' || url.length > 200) return reply.code(400).send({ error: '代理设置不对' }); const error = net.set(mode, url); if (error) return reply.code(400).send({ error }); void market.retry(); return net.state(); });
  }
  const { stocks, keys } = more;
  if (stocks) {
    const board = () => ({ ...stocks.board(), synced: !!more.sync?.state.on }); app.get('/api/keys', board);
    /** 哪家的密钥变了，它的品种名单跟着变 */
    const again = async (id: KeyId) => { await Promise.all((id === 'oanda' ? ['oanda'] : id === 'massive' ? ['us', 'cme'] : ['us']).map(p => market.relist(p).catch(e => console.warn('品种名单没有换上', p, (e as Error).message)))); return board(); };
    app.put<{ Params: { id: string }; Body: { key?: unknown; secret?: unknown } | null }>('/api/keys/:id', { bodyLimit: 1024 }, async (req, reply) => { const h = houseOf(req.params.id), key = req.body?.key, secret = req.body?.secret; if (!h) return reply.code(404).send({ error: '没有这一家' }); if (typeof key !== 'string' || !key.trim()) return reply.code(400).send({ error: '还没填密钥' }); const error = await keys!.meter(h.id).fill(key, typeof secret === 'string' ? secret : ''); if (error) return reply.code(400).send({ error }); more.sync?.touch(); return again(h.id); });
    app.delete<{ Params: { id: string } }>('/api/keys/:id', async (req, reply) => { const h = houseOf(req.params.id); if (!h) return reply.code(404).send({ error: '没有这一家' }); keys!.drop(h.id); more.sync?.touch(); return again(h.id); });
    app.put<{ Body: { on?: unknown } | null }>('/api/keys-share', { bodyLimit: 1024 }, (req, reply) => { const on = req.body?.on; if (typeof on !== 'boolean') return reply.code(400).send({ error: '没有说要打开还是关掉' }); if (on && !more.sync?.state.on) return reply.code(400).send({ error: '要先在“同步”里连上手机' }); keys!.setShare(on); more.sync?.touch(); return board(); });
    app.post<{ Body: { id?: unknown } | null }>('/api/keys-first', { bodyLimit: 1024 }, (req, reply) => { const h = houseOf(String(req.body?.id ?? '')); if (req.body?.id && !h?.stock) return reply.code(400).send({ error: '没有这一家' }); keys!.prefer(h?.id); more.sync?.touch(); return board(); });
    app.get<{ Querystring: { q?: string } }>('/api/stocks/find', req => stocks.find(String(req.query.q ?? '').slice(0, 40)));
    app.post<{ Body: { code?: unknown } | null }>('/api/stocks/pick', { bodyLimit: 1024 }, async (req, reply) => { const got = await stocks.pick(String(req.body?.code ?? '')); if (!got) return reply.code(404).send({ error: '没有这只美股' }); await market.relist('us'); more.sync?.touch(); return got; });
  }
  app.get('/api/recovered', () => ({ got: recovered?.get() ?? null })); app.delete('/api/recovered', () => { recovered?.drop(); return { got: null }; });
  app.post('/api/retry', async () => { await market.retry(); return { done: true }; });

  app.get('/api/update', () => more.updates?.state ?? null);
  app.post<{ Body: { act?: unknown; set?: unknown } }>('/api/update', async (req, reply) => {
    quiet.add(req); const act = req.body?.act as UpdateAct, set = readUpdatePrefs(req.body?.set), some = Object.keys(set).length > 0; if (!some && !UPDATE_ACTS.includes(act)) return reply.code(400).send({ error: '不认得的操作' });
    if (!more.updates?.state) return reply.code(409).send({ error: '从源码运行时不能在这里更新' }); if (some) more.updates.set(set); else more.updates.act(act); return more.updates.state;
  });
  app.get('/api/instruments', () => market.instruments());
  app.get('/api/quotes', () => market.quotes());
  app.get<{ Querystring: { symbol?: string } }>('/api/ratio', async (req, reply) => { const { symbol = '' } = req.query; return await market.ratio(symbol) ?? reply.code(404).send({ error: `没有这个比值或价差：${symbol}` }); });

  if (icons) app.get<{ Querystring: { symbol?: string } }>('/api/icon', async (req, reply) => {
    const { symbol = '' } = req.query, i = (await market.instruments()).find(x => x.id === symbol) ?? /* 搜到了还没选过的美股 */ (more.stocks?.on && /^us:[A-Z.]{1,7}$/.test(symbol) ? { kind: 'stock' as const, underlying: symbol.slice(3).replace('.', '') } : undefined), icon = i && await icons.get(i);
    if (!icon) return reply.code(404).header('cache-control', i ? 'max-age=86400' : /* 名单还没拿到，不是真的没有 */ 'no-store').send({ error: '没有图标' });
    // 图标来自别的网站，就算里面藏了代码也不让运行
    return reply.header('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox").header('x-content-type-options', 'nosniff').header('cache-control', 'max-age=604800').type(icon.type).send(icon.body);
  });

  app.get<{ Querystring: { symbol?: string; interval?: string; to?: string; from?: string; limit?: string; quiet?: string; stored?: string } }>('/api/candles', async (req, reply) => {
    const { symbol = '', interval, from, to, limit = '1000', quiet, stored } = req.query, bad = (error: string) => reply.code(400).send({ error });
    if (!symbol) return bad('缺少品种，要写成 symbol=hl:BTC 这样');
    if (!market.has(symbol)) return reply.code(404).send({ error: `没有这个品种：${symbol}` });
    if (interval === undefined) return bad('缺少周期，要写成 interval=1h 这样');
    if (!isInterval(interval)) return bad(`不支持这个周期：${interval}`);
    for (const v of [from, to, limit]) if (v !== undefined && !/^\d{1,15}$/.test(v)) return bad('时间或数量格式不对');
    // 10 位数是秒。照毫秒算会落在 1970 年，什么都取不到，也看不出错在哪
    for (const v of [from, to]) if (v !== undefined && +v >= 1e9 && +v < 1e10) return bad('时间要用毫秒，这个像是秒');
    if (from !== undefined && +from > clock.now() + 864e5) return bad('开始时间还没到');
    if (+limit < 1 || +limit > 2000) return bad('一次最多取 2000 根，最少 1 根');
    /** 页面靠它知道换了一家，要整张图重新取 */ const via = () => { const v = market.viaOf(symbol, interval); return v && { via: v }; };
    if (stored === '1') return { candles: market.stored(symbol, interval, +limit), hasMore: true, ...via() };
    if (from !== undefined) { const candles = await market.since(symbol, interval, +from); return { candles, hasMore: true, ...via() }; }
    // 页面换了周期或品种，就不再替它去取
    const gone = new AbortController(), close = () => gone.abort(); reply.raw.once('close', close);
    try { return await market.page(symbol, interval, to === undefined ? undefined : +to, +limit, { signal: gone.signal, quiet: quiet === '1', short: true }); }
    catch (e) { if (gone.signal.aborted) return reply.code(499).send({ error: '已取消' }); throw e; }
    finally { reply.raw.off('close', close); }
  });

  app.get<{ Querystring: { symbol?: string; from?: string; have?: string; after?: string } }>('/api/flow', async (req, reply) => {
    const { symbol = '', from = '0', have, after } = req.query; if (!market.instrument(symbol) || isPair(symbol)) return reply.code(404).send({ error: `没有这个品种的成交：${symbol}` });
    for (const v of [from, have, after]) if (v !== undefined && !/^\d{1,15}$/.test(v)) return reply.code(400).send({ error: '时间格式不对' });
    return market.flow(symbol, +from, have === undefined ? undefined : +have, after === undefined ? undefined : +after);
  });

  if (companies) app.get<{ Querystring: { symbol?: string } }>('/api/company', async (req, reply) => {
    const i = market.instrument(req.query.symbol ?? ''); if (!i) return reply.code(404).send({ error: '没有这个品种' });
    try { return { company: await companies.get(i) }; } catch { return reply.code(502).send({ error: '财报暂时取不到' }); }
  });

  const sparks = new Sparks(market);
  app.post<{ Body: { symbols?: unknown } | null }>('/api/sparks', async (req, reply) => {
    const { symbols } = req.body ?? {}; if (!Array.isArray(symbols) || symbols.length > MAX_LIST_ITEMS || !symbols.every(s => typeof s === 'string')) return reply.code(400).send({ error: '品种无效' });
    return sparks.get(symbols as string[]);
  });
  const scanner = new Scanner(market);
  if (companies) app.post<{ Body: { symbols?: unknown } | null }>('/api/industries', async (req, reply) => {
    const { symbols } = req.body ?? {}; if (!Array.isArray(symbols) || symbols.length > MAX_LIST_ITEMS || !symbols.every(s => typeof s === 'string')) return reply.code(400).send({ error: '品种无效' });
    return companies.industries((symbols as string[]).flatMap(s => market.instrument(s) ?? []));
  });
  if (companies) app.post<{ Body: { symbols?: unknown } | null }>('/api/earnings', async (req, reply) => {
    const { symbols } = req.body ?? {}; if (!Array.isArray(symbols) || symbols.length > MAX_LIST_ITEMS || !symbols.every(s => typeof s === 'string')) return reply.code(400).send({ error: '品种无效' });
    return companies.earnings((symbols as string[]).flatMap(s => market.instrument(s) ?? []));
  });
  const points = new Points(id => market.instrument(id), id => market.provider(id), process.env.OM_OKX_REST);
  app.get<{ Querystring: { symbol?: string; kind?: string; period?: string; to?: string } }>('/api/points', async (req, reply) => {
    const { symbol = '', kind, period = '', to: text } = req.query, i = market.instrument(symbol), to = text === undefined ? undefined : Number(text); if (!i) return reply.code(404).send({ error: '没有这个品种' });
    if (to !== undefined && !(Number.isSafeInteger(to) && to > 0) || kind !== 'funding' && !(kind === 'oi' && Object.hasOwn(OI_PERIODS, period))) return reply.code(400).send({ error: '参数无效' });
    try { return await (kind === 'funding' ? points.funding(i, to, { quiet: true }) : points.openInterest(i, period as OiPeriod, to, { quiet: true })); } catch (e) { console.warn('历史数据没有取到', symbol, kind, (e as Error).message); return reply.code(502).send({ error: '暂时取不到' }); }
  });
  app.post<{ Body: { symbols?: unknown; interval?: unknown } | null }>('/api/scan', async (req, reply) => {
    const { symbols, interval } = req.body ?? {}, bad = (error: string) => reply.code(400).send({ error });
    if (!isScanInterval(interval)) return bad('不支持这个周期');
    if (!Array.isArray(symbols) || symbols.length > MAX_SCAN || !symbols.every(s => typeof s === 'string')) return bad(`一次最多算 ${MAX_SCAN} 个品种`);
    return scanner.ask([...new Set(symbols as string[])].filter(s => market.has(s)), interval);
  });

  const { payouts, ipos, econ, rates, outside, words = (s: string) => s } = more;
  if (payouts) app.get<{ Querystring: { symbol?: string } }>('/api/payouts', async (req, reply) => {
    const i = market.instrument(req.query.symbol ?? ''); if (!i) return reply.code(404).send({ error: '没有这个品种' });
    try { return { payouts: await payouts.get(i) }; } catch { return reply.code(502).send({ error: '分红和拆股暂时取不到' }); }
  });
  if (payouts) app.post<{ Body: { symbols?: unknown } | null }>('/api/dividends', async (req, reply) => {
    const { symbols } = req.body ?? {}; if (!Array.isArray(symbols) || symbols.length > 200 || !symbols.every(s => typeof s === 'string')) return reply.code(400).send({ error: '一次最多查 200 个品种' });
    return payouts.dividends((symbols as string[]).flatMap(s => market.instrument(s) ?? []));
  });
  if (ipos) app.get('/api/ipos', async (_req, reply) => { try { return await ipos.get(); } catch { return reply.code(502).send({ error: '纽交所的网站暂时连不上' }); } });
  if (econ) {
    app.get('/api/econ', () => econ.full()); app.get('/api/econ-remind', () => store.remind());
    app.put<{ Body: unknown }>('/api/econ-remind', async (req, reply) => { if (!isEconRemind(req.body)) return reply.code(400).send({ error: '提醒设置不对' }); store.setRemind(req.body); return store.remind(); });
  }
  if (rates) {
    app.get<{ Querystring: { area?: string; day?: string } }>('/api/yields', async (req, reply) => {
      const { area = 'us', day } = req.query; if (!isYieldArea(area) || day !== undefined && (!/^(19|20)\d\d-\d\d-\d\d$/.test(day) || !Number.isFinite(Date.parse(day)))) return reply.code(400).send({ error: '国家或日期不对' });
      try { return await (day ? rates.until(area, day) : rates.yields(area)); } catch { return reply.code(502).send({ error: `${{ us: '美国财政部', eu: '欧洲央行', jp: '日本财务省' }[area]}的网站暂时连不上` }); }
    });
    app.get<{ Querystring: { coin?: string } }>('/api/options', async (req, reply) => { const { coin } = req.query; if (!isOptionCoin(coin)) return reply.code(404).send({ error: '没有这个币的期权' }); try { return await rates.options(coin); } catch { return reply.code(502).send({ error: '期权数据暂时取不到' }); } });
  }
  if (outside) {
    const known = (c: string, reply: { code: (n: number) => { send: (v: unknown) => unknown } }) => isChannelName(c) ? c : void reply.code(404).send({ error: '没有这种通知方式' });
    app.get('/api/outside', () => outside.state()); app.get('/api/outside-log', () => outside.logs()); app.delete('/api/outside-log', () => { outside.clearLogs(); return outside.logs(); });
    app.put<{ Body: { all?: unknown } | null }>('/api/outside', async (req, reply) => { if (typeof req.body?.all !== 'boolean') return reply.code(400).send({ error: '设置不对' }); outside.setAll(req.body.all); return outside.state(); });
    app.put<{ Params: { id: string }; Body: { on?: unknown; values?: unknown } | null }>('/api/outside/:id', async (req, reply) => {
      const c = known(req.params.id, reply); if (!c) return reply; const { on, values } = req.body ?? {};
      if (typeof on !== 'boolean' || !values || typeof values !== 'object' || !Object.entries(values).every(([k, v]) => Object.hasOwn(OUTSIDE_FIELDS[c], k) && typeof v === 'string' && v.length <= 1000)) return reply.code(400).send({ error: '设置不对' });
      const bad = outside.set(c, on, values as Record<string, string>); return bad ? reply.code(400).send({ error: bad }) : outside.state();
    });
    app.get('/api/outside-chats', () => outside.chats());
    app.delete<{ Params: { id: string } }>('/api/outside/:id', async (req, reply) => { const c = known(req.params.id, reply); if (!c) return reply; outside.forget(c); return outside.state(); });
    app.post<{ Params: { id: string } }>('/api/outside/:id/test', async (req, reply) => { const c = known(req.params.id, reply); if (!c) return reply; const error = await outside.test(c, { title: words('OpenMarket 通知测试'), text: words('能看到这条，提醒触发时就会这样通知你。'), time: Date.now() }); return { error }; });
  }
  if (more.scripts) app.post<{ Body: { script?: unknown; symbols?: unknown; interval?: unknown } | null }>('/api/scan-script', async (req, reply) => {
    const { script, symbols, interval } = req.body ?? {}, bad = (error: string) => reply.code(400).send({ error }), found = store.scripts().find(s => s.id === script);
    if (!isScanInterval(interval)) return bad('不支持这个周期'); if (!found) return reply.code(404).send({ error: '没有这份脚本，可能已经删掉了' });
    if (!Array.isArray(symbols) || symbols.length > MAX_SCRIPT_SCAN || !symbols.every(s => typeof s === 'string')) return bad(`一次最多算 ${MAX_SCRIPT_SCAN} 个品种`);
    return more.scripts!.ask(found, [...new Set(symbols as string[])].filter(s => market.has(s)), interval);
  });

  if (backups) {
    app.get('/api/backups', () => ({ list: backups.list(), error: backups.error }));
    app.post('/api/backups', async (_req, reply) => { const error = backups.save(); return error ? reply.code(500).send({ error: `备份没有存成：${error}` }) : { saved: true }; });
    app.get('/api/backup-file', () => backups.file());
    app.post<{ Body: unknown }>('/api/backup-file', { bodyLimit: 64 * 1024 * 1024 }, async req => { const got = backups.take(req.body); alerts?.reset(); return got; });
    app.get('/api/page', () => store.page());
    app.patch<{ Body: unknown }>('/api/page', { bodyLimit: 8 * 1024 * 1024 }, async (req, reply) => { if (!isPagePatch(req.body)) return reply.code(400).send({ error: '页面设置无效' }); const was = store.page().rev, { rev } = store.patchPage(req.body); if (rev === was) quiet.add(req); return { was, rev }; });
    app.post<{ Params: { id: string } }>('/api/backups/:id/restore', async (req, reply) => { if (!isBackupId(req.params.id)) return reply.code(400).send({ error: '没有这份备份' }); const got = backups.restore(req.params.id); alerts?.reset(); return got; });
  }

  if (more.sync) {
    const sync = more.sync, done = (error: string, reply: { code(n: number): { send(v: object): unknown } }) => error ? reply.code(400).send({ error }) : sync.state;
    app.get('/api/sync', () => sync.state);
    // 手机关着也收提醒。手机存自己的收信地址，电脑来送
    app.get<{ Querystring: { id?: string } }>('/api/push', (req): PushState => {
      const all = store.extras(), read = <T>(raw: string | undefined, ok: (v: unknown) => v is T) => { try { const v: unknown = JSON.parse(raw ?? 'null'); return ok(v) ? v : undefined; } catch { return undefined; } }, key = read(all[PUSH_KEYS], isPushKeys)?.pub ?? null, id = req.query.id;
      return { key, phones: Object.entries(all).filter(([k, v]) => k.startsWith('push:') && k !== PUSH_KEYS && read(v, isPushSub)?.key === key).length, ...(isPushId(id) && { mine: read(all[`push:${id}`], isPushSub) }) };
    });
    app.put<{ Params: { id: string }; Body: unknown }>('/api/push/:id', { bodyLimit: 8192 }, async (req, reply) => {
      if (!isPushId(req.params.id) || !isPushSub(req.body)) return reply.code(400).send({ error: '通知地址不对' }); if (!sync.state.on) return reply.code(409).send({ error: '先和电脑配对同步，才能收到提醒' });
      const { endpoint, keys: { p256dh, auth }, key, lang, test } = req.body; store.setExtra(`push:${req.params.id}`, JSON.stringify({ endpoint, keys: { p256dh, auth }, key, lang, ...(test && { test }) })); sync.touch(); return { ok: true };
    });
    app.delete<{ Params: { id: string } }>('/api/push/:id', async (req, reply) => { if (!isPushId(req.params.id)) return reply.code(400).send({ error: '通知地址不对' }); store.setExtra(`push:${req.params.id}`, null); sync.touch(); return { ok: true }; });
    if (more.pusher) { const { pusher } = more; app.post('/api/push-test', () => ({ sent: pusher.test() })); }
    // 配对码能看到全部内容，只在要给别的设备扫时才取
    app.get('/api/sync/pair', async (_req, reply) => { const text = sync.pair; return text ? { text } : reply.code(404).send({ error: '还没有开始同步' }); });
    app.post<{ Body: { host?: unknown; code?: unknown } | null }>('/api/sync/create', { bodyLimit: 4096 }, async (req, reply) => done(sync.create(String(req.body?.host ?? ''), String(req.body?.code ?? '')), reply));
    app.post<{ Body: { text?: unknown } | null }>('/api/sync/join', { bodyLimit: 4096 }, async (req, reply) => done(sync.join(String(req.body?.text ?? '')), reply));
    app.get('/api/sync/invite', async (_req, reply) => { const text = sync.invite; return text ? { text } : reply.code(404).send({ error: '这台设备上没有开通码，请到第一台设备上邀请' }); });
    app.post<{ Body: { text?: unknown } | null }>('/api/sync/accept', { bodyLimit: 4096 }, async (req, reply) => done(sync.accept(String(req.body?.text ?? '')), reply));
    app.post('/api/sync/leave', async () => { sync.leave(); return sync.state; });
    app.post('/api/sync/end', async (_req, reply) => done(await sync.end(), reply));
  }

  if (more.paper) {
    const { paper } = more; paper.onChange(() => clients.forEach((_, f) => f({ type: 'changed', what: 'paper' })));
    app.get('/api/paper', () => paper.book());
    app.get<{ Querystring: { account?: string; before?: string; limit?: string } }>('/api/paper/fills', req => { const { account = '', before, limit } = req.query; return paper.fills(account, Math.min(500, Math.max(1, Number(limit) || 100)), Number(before) || undefined); });
    const page = (q: { account?: string; before?: string; limit?: string }): [string, number, number | undefined] => [String(q.account ?? ''), Math.min(500, Math.max(1, Number(q.limit) || 100)), Number(q.before) || undefined];
    app.get<{ Querystring: { account?: string; before?: string; limit?: string } }>('/api/paper/past', req => paper.past(...page(req.query)));
    app.get<{ Querystring: { account?: string; before?: string; limit?: string } }>('/api/paper/logs', req => paper.logs(...page(req.query)));
    app.get('/api/paper/trades', () => paper.trades());
    app.get('/api/paper/away', () => paper.away());
    app.get<{ Querystring: { account?: string } }>('/api/paper/curve', req => paper.curve(String(req.query.account ?? '')));
    app.get<{ Querystring: { symbol?: string } }>('/api/paper/quote', req => paper.quote(String(req.query.symbol ?? '')));
    // 时间用这里的，页面上的钟可能不准
    app.post<{ Body: unknown }>('/api/paper/request', { bodyLimit: 8192 }, async (req, reply) => { const r = { ...(req.body as object | null), at: Date.now() }; return isPaperRequest(r) ? paper.request(r) : reply.code(400).send({ error: '这条指令不对' }); });
    app.post('/api/paper/thaw', async (_req, reply) => { if (!paper.thaw) return reply.code(404).send({ error: '要在电脑上确认' }); paper.thaw(); return paper.book(); });
  }
  // ---- 交易日记 ----
  {
    const read = (key: string) => { const s = store.journal().get(key); try { return s === undefined ? undefined : JSON.parse(s) as JournalEntry; } catch { return undefined; } }, zones = () => store.zones() ?? [{ zone: Intl.DateTimeFormat().resolvedOptions().timeZone, from: 0 }];
    app.get('/api/journal', () => ({ zones: zones(), entries: Object.fromEntries([...store.journal().keys()].filter(k => k !== ZONES_KEY).flatMap(k => { const e = read(k); return e ? [[k, e]] : []; })) }));
    /** base 是打开时的样子。这段时间别处改过，就合起来，两边写的都留着 */
    app.put<{ Body: { key?: unknown; base?: unknown; entry?: unknown } | null }>('/api/journal', { bodyLimit: 2 * 1024 * 1024 }, async (req, reply) => {
      const { key, base, entry } = req.body ?? {}; if (typeof key !== 'string' || !isJournalKey(key) || key === ZONES_KEY || !isJournalEntry(entry) || base && !isJournalEntry(base)) return reply.code(400).send({ error: '这条日记存不了，可能太长了' });
      const now = read(key), mine: JournalEntry = { ...entry, edited: Date.now() }, next = now && !sameEntry(now, base as JournalEntry | undefined) ? mergeEntry(base as JournalEntry | undefined, mine, now) : mine; if ((next.text?.length ?? 0) > MAX_KEPT) return reply.code(400).send({ error: '这一篇太长了，存不下。先删掉一些' });
      // 内容没有变就不写，不然时间一变又要同步一次
      if (now && sameEntry(now, next) && journalText(now.trade ?? null) === journalText(next.trade ?? null)) return now; store.setJournal(key, journalText(next)); return next;
    });
    app.put<{ Body: { zone?: unknown } | null }>('/api/journal/zone', { bodyLimit: 1024 }, async (req, reply) => { const zone = req.body?.zone; if (!isTimeZone(zone)) return reply.code(400).send({ error: '没有这个时区' }); store.setJournal(ZONES_KEY, journalText(changeZone(zones(), zone, Date.now()))); return zones(); });
    /** 离开日记那一页，马上送出去 */
    app.post('/api/journal/send', async () => { more.sync?.hurry(); return { ok: true }; });
  }
  if (more.disk) { app.get('/api/disk', () => more.disk!.use()); app.post('/api/disk/clear', () => more.disk!.clear()); }

  app.post<{ Body: { url?: unknown } }>('/api/import/tradingview', { bodyLimit: 4096 }, async (req, reply) => {
    const id = publicListId(req.body?.url);
    if (!id) return reply.code(400).send({ error: '请粘贴 TradingView 自选表的分享链接' });
    try {
      const list = await readPublicList(id);
      return list ?? reply.code(422).send({ error: '无法读取完整自选表，请确认已开启分享，或改用文件导入' });
    } catch {
      return reply.code(502).send({ error: '读取超时或网络不可用，请稍后重试' });
    }
  });
  /** 自选里有过的。撤销删除时，已经下架的品种也要能放回来 */
  const seen = new Set<string>(), noted = () => { for (const s of store.watched()) seen.add(s); };
  app.get('/api/watchlists', () => store.watchlists());
  app.put<{ Params: { id: string }; Body: unknown }>('/api/watchlists/:id', { bodyLimit: 5 * 1024 * 1024 }, async (req, reply) => {
    const { id } = req.params, { name, items } = (req.body ?? {}) as Partial<WatchList>, others = store.watchlists().filter(l => l.id !== id), old = new Set(store.watched());
    const bad = (error: string) => reply.code(400).send({ error });
    if (!isListId(id) || !isListName(name)) return bad(`自选表的名字要 1 到 ${MAX_LIST_NAME} 个字`);
    if (others.some(l => l.name === name)) return bad(`已经有一张叫“${name}”的自选表`);
    if (others.length >= MAX_LISTS) return bad(`最多 ${MAX_LISTS} 张自选表`);
    // 已下架的旧品种可以留着，新加的必须存在。以 # 开头的是分组标题。
    const ok = (s: string) => s.startsWith('#') ? validSection(s) : isExternalRow(s) || old.has(s) || seen.has(s) || market.has(s);
    if (!Array.isArray(items) || new Set(items).size !== items.length || !items.every(s => typeof s === 'string' && ok(s))) return bad('自选列表无效');
    if (items.length > MAX_LIST_ITEMS) return bad(`一张自选表最多 ${MAX_LIST_ITEMS} 行`);
    noted(); store.setWatchlist({ id, name, items }); alerts?.listed();
    return { ok: true };
  });
  app.delete<{ Params: { id: string } }>('/api/watchlists/:id', async (req, reply) => {
    if (!store.watchlists().some(l => l.id !== req.params.id)) return reply.code(400).send({ error: '至少要留一张自选表' });
    noted(); store.deleteWatchlist(req.params.id); alerts?.listed();
    return { ok: true };
  });
  app.get('/api/flags', () => store.flags());
  app.put<{ Body: unknown }>('/api/flags', async (req, reply) => isFlags(req.body) ? store.setFlags(req.body) : reply.code(400).send({ error: '颜色标记无效' }));
  app.get('/api/me', () => store.me());
  app.put<{ Body: unknown }>('/api/me', { bodyLimit: 256 * 1024 }, async (req, reply) => isMePatch(req.body) ? store.setMe(req.body) : reply.code(400).send({ error: '名字或头像不对' }));
  app.get('/api/notes', () => store.notes());
  app.put<{ Body: unknown }>('/api/notes', { bodyLimit: 8 * 1024 * 1024 }, async (req, reply) => isNotes(req.body) ? store.setNotes(req.body) : reply.code(400).send({ error: `备注无效，每条最多 ${MAX_NOTE} 个字` }));

  app.get<{ Querystring: { symbol?: string } }>('/api/drawings', async (req, reply) => {
    const { symbol = '' } = req.query;
    if (!market.has(symbol)) return reply.code(404).send({ error: `没有这个品种：${symbol}` });
    return store.drawings(symbol);
  });
  app.put<{ Querystring: { symbol?: string }; Body: unknown }>('/api/drawings', { bodyLimit: 8 * 1024 * 1024 }, async (req, reply) => {
    const { symbol = '' } = req.query, items = req.body;
    if (!market.has(symbol)) return reply.code(404).send({ error: `没有这个品种：${symbol}` });
    if (!Array.isArray(items) || items.length > MAX_DRAWINGS || !items.every(isDrawing) || new Set(items.map(d => d.id)).size !== items.length)
      return reply.code(400).send({ error: '画线数据无效' });
    store.setDrawings(symbol, items); alerts?.drawn(symbol, items);
    return { saved: items.length };
  });

  app.patch<{ Querystring: { symbol?: string }; Body: unknown }>('/api/drawings', { bodyLimit: 8 * 1024 * 1024 }, async (req, reply) => {
    const { symbol = '' } = req.query, p = req.body;
    if (!market.has(symbol)) return reply.code(404).send({ error: `没有这个品种：${symbol}` });
    if (!isDrawingPatch(p)) return reply.code(400).send({ error: '画线数据无效' });
    const items = patchDrawings(store.drawings(symbol), p); if (items.length > MAX_DRAWINGS) return reply.code(400).send({ error: `每个品种最多 ${MAX_DRAWINGS} 条画线，请先删除一些` });
    store.setDrawings(symbol, items); alerts?.drawn(symbol, items); return items;
  });

  if (images) {
    app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer' }, (_req, body, done) => done(null, body));
    app.post<{ Body: unknown }>('/api/images', { bodyLimit: MAX_IMAGE }, async (req, reply) => Buffer.isBuffer(req.body) ? { id: await images.put(req.body) } : reply.code(400).send({ error: '没有收到图片' }));
    app.get<{ Params: { id: string } }>('/api/images/:id', async (req, reply) => {
      const got = await images.get(req.params.id); if (!got) return reply.code(404).send({ error: '没有这张图片' });
      return reply.header('content-security-policy', "default-src 'none'; sandbox").header('x-content-type-options', 'nosniff').header('cache-control', 'max-age=31536000, immutable').type(got.type).send(got.body);
    });
  }

  app.get('/api/templates', () => store.templates());
  app.put<{ Params: { id: string }; Body: unknown }>('/api/templates/:id', async (req, reply) => {
    const t = req.body, bad = (error: string) => reply.code(400).send({ error });
    if (!isTemplate(t) || t.id !== req.params.id) return bad('模板无效，或者内容太多');
    const all = store.templates(), old = all.find(x => x.id === t.id), others = all.filter(x => x.kind === t.kind && x.id !== t.id);
    if (old && old.kind !== t.kind) return bad('模板的种类不能改');
    if (others.some(x => x.name === t.name)) return bad(`已经有一个叫“${t.name}”的模板`);
    if (others.length >= MAX_TEMPLATES) return bad(`最多存 ${MAX_TEMPLATES} 个模板，请先删除一些`);
    store.setTemplate(t); return { ok: true };
  });
  app.delete<{ Params: { id: string } }>('/api/templates/:id', async req => { store.removeTemplate(req.params.id); return { ok: true }; });

  app.get('/api/scripts', () => store.scripts());
  app.put<{ Params: { id: string }; Body: unknown }>('/api/scripts/:id', { bodyLimit: 4 * 1024 * 1024 }, async (req, reply) => {
    const s = req.body, bad = (error: string) => reply.code(400).send({ error });
    if (!isScript(s) || s.id !== req.params.id) return bad('脚本数据无效，或者代码太长');
    const all = store.scripts();
    if (all.length >= MAX_SCRIPTS && !all.some(x => x.id === s.id)) return bad(`最多保存 ${MAX_SCRIPTS} 个脚本，请先删除一些`);
    store.setScript({ id: s.id, source: s.source, on: s.on, hidden: s.hidden, inputs: s.inputs, ...(s.looks && { looks: s.looks }) });
    return { saved: true };
  });
  app.delete<{ Params: { id: string } }>('/api/scripts/:id', async req => { store.removeScript(req.params.id); return { removed: true }; });

  if (alerts) {
    app.get('/api/alerts', () => alerts.state());
    app.put<{ Params: { id: string }; Body: unknown }>('/api/alerts/:id', { bodyLimit: 4 * 1024 * 1024 }, async (req, reply) => {
      const a = req.body, bad = (error: string) => reply.code(400).send({ error });
      if (!isAlertInput(a) || a.id !== req.params.id) return bad('提醒的内容不对，请检查后再保存');
      if (!market.has(a.symbol)) return reply.code(404).send({ error: `没有这个品种：${a.symbol}` });
      const error = alerts.put(a);
      return error ? bad(error) : { saved: true };
    });
    app.delete<{ Params: { id: string } }>('/api/alerts/:id', async req => { alerts.remove(req.params.id); return { removed: true }; });
    app.delete('/api/alert-events', async () => { alerts.clearEvents(); more.outside?.clearLogs(); return { removed: true }; });
    app.post<{ Body: { tone?: unknown; seconds?: unknown; volume?: unknown } | null }>('/api/alert-sound', async (req, reply) => {
      const { tone, seconds, volume } = req.body ?? {}; if (volume !== undefined && !isVolume(volume)) return reply.code(400).send({ error: '音量是 0 到 100 的整十数' });
      return isTone(tone) && TONE_SECONDS.includes(seconds as number) ? { error: await alerts.tryTone(tone, seconds as number, volume) } : reply.code(400).send({ error: '没有这种声音' });
    });
    app.put<{ Body: { volume?: unknown } | null }>('/api/alert-volume', async (req, reply) => { const v = req.body?.volume; if (!isVolume(v)) return reply.code(400).send({ error: '音量是 0 到 100 的整十数' }); alerts.setVolume(v); return { volume: v }; });
    app.delete('/api/alert-sound', async () => { alerts.hush(); return { stopped: true }; });
    app.post('/api/alert-test', async () => ({ error: await alerts.test() }));
  }

  app.get<{ Querystring: { window?: string } }>('/ws', { websocket: true }, (socket, req) => {
    const subs = new Map<string, () => void>();
    const send = (m: ServerMessage) => {
      // 页面卡住时丢掉实时更新，不让内存一直涨
      if (socket.readyState !== socket.OPEN || (socket.bufferedAmount > 4_000_000 && m.type !== 'status' && m.type !== 'changed')) return;
      socket.send(JSON.stringify(m));
    };
    // 现价一秒能来好几百条。同一个品种只发最后一个，攒一小下合成一次写出去
    const quotes = new Map<string, Quote>(); let due: NodeJS.Timeout | undefined, sent = 0;
    const flush = () => { due = undefined; sent = Date.now(); const pipe = (socket as unknown as { _socket?: Socket })._socket; pipe?.cork(); try { for (const [symbol, quote] of quotes) send({ type: 'quote', symbol, quote }); } finally { quotes.clear(); pipe?.uncork(); } };
    const quoted = (symbol: string, quote: Quote) => { quotes.set(symbol, quote); due ??= setTimeout(flush, Math.max(0, sent + QUOTE_GAP - Date.now())); };
    clients.set(send, req.query.window);
    for (const [provider, status] of market.statuses()) send({ type: 'status', provider, status }); if (clock.off) send({ type: 'clock', off: clock.off });
    socket.on('message', (raw: Buffer) => {
      try {
        const m = JSON.parse(raw.toString()) as ClientMessage, symbol = m.symbol;
        const key = `${m.channel} ${symbol} ${m.channel === 'candle' ? m.interval : m.channel === 'book' ? m.step : m.channel === 'depth' ? m.range : ''}`;
        if (m.op === 'unsub') { subs.get(key)?.(); subs.delete(key); if (m.channel === 'quote') quotes.delete(symbol); return; }
        if (m.op !== 'sub') throw new Error('不认得的操作，只有 sub 和 unsub'); if (subs.has(key)) return; if (subs.size >= 1200) throw new Error('一个页面最多同时看 1,200 项行情');
        if (m.channel === 'quote') subs.set(key, market.subscribeQuote(symbol, quote => quoted(symbol, quote)));
        else if (m.channel === 'book' && Number.isFinite(m.step) && m.step > 0) { const { step } = m; subs.set(key, market.subscribeBook(symbol, step, book => send({ type: 'book', symbol, step, book }))); }
        else if (m.channel === 'depth' && (DEPTH_RANGES as readonly number[]).includes(m.range)) { const { range } = m; subs.set(key, market.subscribeDepth(symbol, range, depth => send({ type: 'depth', symbol, range, depth }))); }
        else if (m.channel === 'trades') subs.set(key, market.subscribeTrades(symbol, e => send({ type: 'trades', symbol, ...e })));
        else if (m.channel === 'candle' && isInterval(m.interval)) {
          const { interval } = m;
          subs.set(key, market.subscribeCandle(symbol, interval, candle => send({ type: 'candle', symbol, interval, candle })));
        } else throw new Error(`这项行情订阅不了：${key}`);
      } catch (e) { send({ type: 'error', message: (e as Error).message }); }
    });
    socket.on('close', () => { clearTimeout(due); clients.delete(send); subs.forEach(f => f()); subs.clear(); });
  });
  alerts?.onChange(event => clients.forEach((_, f) => f(event ? { type: 'alert', event } : { type: 'alerts' })));
  clock.onChange(off => clients.forEach((_, f) => f({ type: 'clock', off })));
  market.onStatus((provider, status) => clients.forEach((_, f) => f({ type: 'status', provider, status })));
  market.onResync(provider => clients.forEach((_, f) => f({ type: 'resync', provider })));

  if (webDir && existsSync(webDir)) await app.register(fastifyStatic, {
    root: webDir,
    // 运行 Pine 脚本的线程不能联网，也不能加载别处的代码
    setHeaders: (res, path) => { if (/[\\/]pine-worker[^\\/]*\.js$/.test(path)) res.header('content-security-policy', "default-src 'none'; script-src 'self' 'unsafe-eval'; connect-src 'none'"); },
  });
  return app;
}
