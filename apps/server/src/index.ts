import { stampLogs } from './log.ts';
import { clock } from './clock.ts';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DATA, WEB } from './paths.ts';
import { Binance } from './providers/binance.ts';
import { Bitget } from './providers/bitget.ts';
import { BinanceFutures } from './providers/binancef.ts';
import { Coinbase } from './providers/coinbase.ts';
import { CoinbaseFutures } from './providers/coinbasef.ts';
import { Okx } from './providers/okx.ts';
import { Bybit } from './providers/bybit.ts';
import { Cboe } from './providers/cboe.ts';
import { Stocks } from './providers/stocks.ts';
import { Keys } from './providers/keys.ts';
import { Cme } from './providers/cme.ts';
import { Oanda } from './providers/oanda.ts';
import { Kraken } from './providers/kraken.ts';
import { Gemini } from './providers/gemini.ts';
import { Htx } from './providers/htx.ts';
import { Deribit } from './providers/deribit.ts';
import { Gate } from './providers/gate.ts';
import { Mexc } from './providers/mexc.ts';
import { Hyperliquid } from './providers/hyperliquid.ts';
import { dropRecovered, isBroken, markHurt, openStore, readRecovered } from './recover.ts';
import { Net } from './net.ts';
import { Market } from './market/market.ts';
import { CapFeed } from './market/caps.ts';
import { desktop } from './alerts/notify.ts';
import { earningDates, LANG_KEY, sayLines, spanWords } from '@om/shared';
import en from '../../../packages/shared/src/en.json' with { type: 'json' };
import { player, speaker } from './alerts/sound.ts';
import { ScriptRunner } from './alerts/script.ts';
import { Alerts } from './alerts/watch.ts';
import { ScriptScanner } from './market/scriptscan.ts';
import { buildApp } from './app.ts';
import { Icons } from './icons.ts';
import { Companies } from './company.ts';
import { Backups } from './backup.ts';
import { Disk } from './disk.ts';
import { Images } from './images.ts';
import { PayoutFeed } from './payouts.ts';
import { Econ } from './econ.ts';
import { Ipos } from './ipo.ts';
import { Rates } from './market/rates.ts';
import { Updates } from './updates.ts';
import { Outside } from './alerts/outside.ts';
import { Feeds } from './sync/feeds.ts';
import { Pusher } from './sync/push.ts';
import { Sync } from './sync/sync.ts';
import { machineId, PaperStore } from './paper/book.ts';
import { PaperDesk } from './paper/desk.ts';
import { followZones, isZones, journalText, ZONES_KEY, type ZoneSpan } from '@om/shared';
import { PaperRelay } from './paper/relay.ts';

stampLogs();
// 没料到的错写清楚再退出，软件外壳会重新启动它
for (const k of ['uncaughtException', 'unhandledRejection'] as const) process.on(k, (e: unknown) => { console.error('后台意外停止', k, e); if (isBroken(e)) markHurt(db); process.exit(1); });
clock.onChange(off => console.warn(off ? `电脑时间和交易所差 ${Math.round(-off / 1000)} 秒（正数是电脑快了），已校准` : '电脑时间准了'));

const env = process.env;
const port = Number(env.OM_PORT ?? 4310);

mkdirSync(DATA, { recursive: true });
const db = env.OM_DB ?? join(DATA, 'openmarket.db'), auto = join(dirname(db), 'backup', 'auto'), store = openStore(db, auto), backups = new Backups(store, auto), net = new Net(join(dirname(db), 'proxy.json'), env.OM_PROXY), keys = new Keys(join(dirname(db), 'stocks.json'), { now: clock.now, base: env.OM_KEYS }), stocks = new Stocks(keys, join(DATA, 'stocks'));
const market = new Market(store, [new Bitget(env.OM_BITGET_REST, env.OM_BITGET_WS), new Hyperliquid(env.OM_HL_REST, env.OM_HL_WS), new Binance(env.OM_BINANCE_REST, env.OM_BINANCE_WS),
  // 前面几家没有的品种，按这个先后补。币安合约和 Bybit 在有的国家和地区连不上，那里就没有
  new BinanceFutures(env.OM_BINANCEF_REST, env.OM_BINANCEF_WS), new Bybit(env.OM_BYBIT_REST, env.OM_BYBIT_WS), new Mexc(env.OM_MEXC_REST, env.OM_MEXC_WS), new Gate(env.OM_GATE_REST, env.OM_GATE_WS), new Okx(env.OM_OKX_REST, env.OM_OKX_WS), new Coinbase(env.OM_COINBASE_REST, env.OM_COINBASE_WS), new CoinbaseFutures(env.OM_COINBASEF_REST, env.OM_COINBASEF_WS), new Cboe(env.OM_CBOE), new Kraken(env.OM_KRAKEN_REST, env.OM_KRAKEN_WS), new Gemini(env.OM_GEMINI_REST, env.OM_GEMINI_WS), new Htx(env.OM_HTX_REST, env.OM_HTX_WS), new Deribit(env.OM_DERIBIT_REST, env.OM_DERIBIT_WS),
  // 要自己填密钥的
  stocks, new Cme(keys, join(DATA, 'stocks')), new Oanda(keys)], clock.now);
const down = new Map<string, number>(); market.onStatus((p, s) => { const at = down.get(p); if (s === 'live') { if (at) console.info(`行情恢复 ${p}，断了 ${Math.round((Date.now() - at) / 1000)} 秒`); down.delete(p); } else if (!at) { down.set(p, Date.now()); console.warn(`行情中断 ${p}（${s === 'stale' ? '连着但没有回应' : '连接断开'}）`); } });
const caps = new CapFeed(join(DATA, 'caps.json'), env.OM_COINGECKO);
const companies = new Companies(env.OM_COMPANY ?? join(DATA, 'company'));
const shares = async (s: string) => { const i = market.instrument(s); return i && (await companies.get(i))?.shares; };
// 筛选用自己的一份，不耽误提醒
const scripts = new ScriptScanner(market, new ScriptRunner(market, shares));
const words = (s: string) => store.page().page?.[LANG_KEY] === 'en' ? sayLines(en, s) : spanWords(s);
const payouts = new PayoutFeed(join(DATA, 'payouts')), econ = new Econ(join(DATA, 'econ')), outside = new Outside(join(dirname(db), 'outside.json'));
const tell = desktop(), alerts = new Alerts(store, market, /* 通知跟着界面的语言 */ n => tell({ ...n, title: words(n.title), text: words(n.text) }), new ScriptRunner(market, shares), clock.now, speaker(player(() => store.volume())));
// 软件外壳启动的才有这条通道
const updates = new Updates(m => process.send?.(m)); process.on('message', m => { updates.hear(m); net.hear(m); });
// 模拟交易。账本单独一个文件，恢复备份时不会跟着倒退；跑策略用自己的一份，不和提醒抢
const machine = machineId(), ledger = new PaperStore(join(dirname(db), 'paper.db'), machine, clock.now());
// 一天按哪里的时间算，日记和每日限额共用。第一次就用这台电脑的时区；账本里也留一份，主数据坏了还照原来的
if (!store.zones()) store.setJournal(ZONES_KEY, ledger.zones() ?? journalText([{ zone: Intl.DateTimeFormat().resolvedOptions().timeZone, from: 0 }]));
const own = (): ZoneSpan[] | undefined => { try { const v: unknown = JSON.parse(ledger.zones() ?? ''); return isZones(v) ? v : undefined; } catch { return undefined; } };
let kept: string | undefined, used: readonly ZoneSpan[] = own() ?? [{ zone: 'UTC', from: 0 }];
const zones = () => { const text = store.journal().get(ZONES_KEY); if (text && text !== kept) { kept = text; const want = store.zones(), mine = own(); if (want) { used = mine ? followZones(mine, want, clock.now()) : want; try { ledger.setZones(journalText(used)); } catch (e) { console.warn('时区没有存进账本', (e as Error).message); } } } return used; };
const desk = new PaperDesk({ store: ledger, market, runner: new ScriptRunner(market, shares), scripts: () => store.scripts(), now: clock.now, zones, splits: async s => { const i = market.instrument(s); return i ? (await payouts.get(i, true))?.splits ?? [] : []; }, tell: n => { void alerts.announce(n.title, n.text); pusher.send({ ...n, time: Date.now() }); outside.send({ title: words(n.title), text: words(n.text), time: Date.now() }, false); } }), paper = new PaperRelay({ desk, store: ledger, machine: machine ?? 'unknown', now: clock.now, changed: () => sync.touch() });
const images = new Images(join(dirname(db), 'images')), pusher = new Pusher(store, { words: (s, lang) => lang === 'en' ? sayLines(en, s) : spanWords(s), changed: () => sync.touch() }), sync: Sync = new Sync({ store, kind: 'pc', alerts, keys, paper: machine ? paper : undefined, has: s => market.has(s), extra: got => { if (got.some(k => k.startsWith('stk:'))) void market.relist('us').catch(() => {}); if (got.some(k => !k.startsWith('stk:'))) pusher.heard(); }, ready: () => pusher.ready() }, { images, backup: () => backups.save() });
const app = await buildApp(market, store, WEB, alerts, new Icons(env.OM_ICONS ?? join(DATA, 'icons')), companies, backups, images, { scripts, payouts, ipos: new Ipos(join(DATA, 'ipo.json')), econ, rates: new Rates(), outside, words, disk: new Disk(store, market, dirname(db)), updates, sync, pusher, paper: desk, net, stocks, keys, recovered: { get: () => readRecovered(dirname(db)), drop: () => dropRecovered(dirname(db)) }, broken: e => { if (!isBroken(e)) return; markHurt(db); /* 外壳会重新启动它，启动时就换好了 */ if (env.OM_PARENT) setTimeout(() => process.exit(1), 300); } });
const feeds = new Feeds(store, { phone: () => sync.phone, instrument: id => market.instrument(id), changed: () => sync.touch(), ask: async (method, url, body) => { const r = await app.inject({ method, url, headers: { host: `127.0.0.1:${port}` }, ...(body !== undefined && { payload: body as object }) }); if (r.statusCode !== 200) throw new Error(String(r.statusCode)); return r.json(); } });
/** 自选里的美股，预计公布财报的前一天说一声。每家每次只说一回 */
const dues = async () => {
  if (!store.remind().earn) return; const ids = [...new Set(store.watchlists().flatMap(l => l.items))].slice(0, 400), list = ids.flatMap(id => { const i = market.instrument(id); return i && i.kind.startsWith('stock') ? [i] : []; }); if (!list.length) return;
  const { rows } = await companies.earnings(list), now = Date.now(), told = store.reportsTold(), soon = new Map<string, string>();
  for (const i of list) { const e = rows[i.id], next = e && earningDates(e, now).next, key = `${i.underlying} ${next}`; if (!next || told.includes(key) || soon.has(key)) continue; const left = Date.parse(`${next}T00:00:00Z`) - now; if (left <= 30 * 36e5 && left > -12 * 36e5) soon.set(key, i.code); }
  if (!soon.size) return; store.tellReports([...told, ...soon.keys()]); const title = `快公布财报了：${[...soon.values()].join('、')}`.slice(0, 200), text = '日期是按去年同一季推算的，可能差几天，以公司公告为准。'; void alerts.announce(title, text); pusher.send({ title, text, time: now }); outside.send({ title: words(title), text: words(text), time: now }, store.remind().away);
};
setInterval(() => void dues().catch(e => console.warn('财报提醒没有查成', e)), 20 * 60_000).unref(); setTimeout(() => void dues().catch(() => {}), 90_000).unref();
alerts.away = (n, forced) => { outside.send({ ...n, title: words(n.title), text: words(n.text) }, forced); pusher.send(n); };
econ.start(() => store.remind(), (title, text) => { void alerts.announce(title, text); pusher.send({ title, text, time: Date.now() }); outside.send({ title: words(title), text: words(text), time: Date.now() }, store.remind().away); }, words);

try { await app.listen({ host: '127.0.0.1', port }); } catch (e) {
  console.error((e as NodeJS.ErrnoException).code === 'EADDRINUSE' ? `端口 ${port} 已被占用，OpenMarket 可能已经在运行：http://127.0.0.1:${port}` : e);
  process.exit(1);
}
await caps.start(); market.start(); backups.start(); sync.start(); feeds.start(); void desk.start().catch(e => console.error('模拟交易没有启动', e));
void alerts.start().catch(e => console.error('提醒没有启动', e));
console.log(`OpenMarket 已启动：http://127.0.0.1:${port}`);

const stop = async () => { sync.close(); desk.stop(); feeds.stop(); pusher.stop(); alerts.stop(); econ.stop(); outside.stop(); scripts.stop(); caps.stop(); market.stop(); await app.close(); backups.stop(); store.close(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
// 从软件外壳启动的，外壳一关这里也收尾退出
if (env.OM_PARENT) { process.stdin.on('end', stop).on('error', stop); process.stdin.resume(); }
