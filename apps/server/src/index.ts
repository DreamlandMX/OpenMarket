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
import { Gate } from './providers/gate.ts';
import { Mexc } from './providers/mexc.ts';
import { Hyperliquid } from './providers/hyperliquid.ts';
import { Store } from './db/store.ts';
import { Market } from './market/market.ts';
import { CapFeed } from './market/caps.ts';
import { desktop } from './alerts/notify.ts';
import { LANG_KEY, sayLines } from '@om/shared';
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

const env = process.env;
const port = Number(env.OM_PORT ?? 4310);

mkdirSync(DATA, { recursive: true });
const db = env.OM_DB ?? join(DATA, 'openmarket.db'), store = new Store(db), backups = new Backups(store, join(dirname(db), 'backup', 'auto'));
const market = new Market(store, [new Bitget(env.OM_BITGET_REST, env.OM_BITGET_WS), new Hyperliquid(env.OM_HL_REST, env.OM_HL_WS), new Binance(env.OM_BINANCE_REST, env.OM_BINANCE_WS),
  // 前面几家没有的品种，按这个先后补。币安合约和 Bybit 在有的国家和地区连不上，那里就没有
  new BinanceFutures(env.OM_BINANCEF_REST, env.OM_BINANCEF_WS), new Bybit(env.OM_BYBIT_REST, env.OM_BYBIT_WS), new Mexc(env.OM_MEXC_REST, env.OM_MEXC_WS), new Gate(env.OM_GATE_REST, env.OM_GATE_WS), new Okx(env.OM_OKX_REST, env.OM_OKX_WS), new Coinbase(env.OM_COINBASE_REST, env.OM_COINBASE_WS), new CoinbaseFutures(env.OM_COINBASEF_REST, env.OM_COINBASEF_WS), new Cboe(env.OM_CBOE)]);
const caps = new CapFeed(join(DATA, 'caps.json'), env.OM_COINGECKO);
const companies = new Companies(env.OM_COMPANY ?? join(DATA, 'company'));
const shares = async (s: string) => { const i = market.instrument(s); return i && (await companies.get(i))?.shares; };
// 筛选用自己的一份，不耽误提醒
const scripts = new ScriptScanner(market, new ScriptRunner(market, shares));
const words = (s: string) => store.page().page?.[LANG_KEY] === 'en' ? sayLines(en, s) : s;
const payouts = new PayoutFeed(join(DATA, 'payouts')), econ = new Econ(join(DATA, 'econ')), outside = new Outside(join(dirname(db), 'outside.json'));
const tell = desktop(), alerts = new Alerts(store, market, /* 通知跟着界面的语言 */ n => tell({ ...n, title: words(n.title), text: words(n.text) }), new ScriptRunner(market, shares), Date.now, speaker(player(() => store.volume())));
// 软件外壳启动的才有这条通道
const updates = new Updates(m => process.send?.(m)); process.on('message', m => updates.hear(m));
const images = new Images(join(dirname(db), 'images')), pusher = new Pusher(store, { words: (s, lang) => lang === 'en' ? sayLines(en, s) : s, changed: () => sync.touch() }), sync: Sync = new Sync({ store, kind: 'pc', alerts, has: s => market.has(s), extra: () => pusher.heard(), ready: () => pusher.ready() }, { images, backup: () => backups.save() });
const app = await buildApp(market, store, WEB, alerts, new Icons(env.OM_ICONS ?? join(DATA, 'icons')), companies, backups, images, { scripts, payouts, ipos: new Ipos(join(DATA, 'ipo.json')), econ, rates: new Rates(), outside, words, disk: new Disk(store, market, dirname(db)), updates, sync, pusher });
const feeds = new Feeds(store, { phone: () => sync.phone, instrument: id => market.instrument(id), changed: () => sync.touch(), ask: async (method, url, body) => { const r = await app.inject({ method, url, headers: { host: `127.0.0.1:${port}` }, ...(body !== undefined && { payload: body as object }) }); if (r.statusCode !== 200) throw new Error(String(r.statusCode)); return r.json(); } });
alerts.away = (n, forced) => { outside.send({ ...n, title: words(n.title), text: words(n.text) }, forced); pusher.send(n); };
econ.start(() => store.remind(), (title, text) => { void alerts.announce(title, text); pusher.send({ title, text, time: Date.now() }); outside.send({ title: words(title), text: words(text), time: Date.now() }, store.remind().away); }, words);

try { await app.listen({ host: '127.0.0.1', port }); } catch (e) {
  console.error((e as NodeJS.ErrnoException).code === 'EADDRINUSE' ? `端口 ${port} 已被占用，OpenMarket 可能已经在运行：http://127.0.0.1:${port}` : e);
  process.exit(1);
}
await caps.start(); market.start(); backups.start(); sync.start(); feeds.start();
void alerts.start().catch(e => console.error('提醒没有启动', e));
console.log(`OpenMarket 已启动：http://127.0.0.1:${port}`);

const stop = async () => { sync.close(); feeds.stop(); pusher.stop(); alerts.stop(); econ.stop(); outside.stop(); scripts.stop(); caps.stop(); market.stop(); await app.close(); backups.stop(); store.close(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
// 从软件外壳启动的，外壳一关这里也收尾退出
if (env.OM_PARENT) { process.stdin.on('end', stop).on('error', stop); process.stdin.resume(); }
