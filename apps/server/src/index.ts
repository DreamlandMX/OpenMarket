import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DATA, WEB } from './paths.ts';
import { Binance } from './providers/binance.ts';
import { Bitget } from './providers/bitget.ts';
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
import { Images } from './images.ts';
import { PayoutFeed } from './payouts.ts';
import { Econ } from './econ.ts';
import { Ipos } from './ipo.ts';
import { Rates } from './market/rates.ts';
import { Outside } from './alerts/outside.ts';

const env = process.env;
const port = Number(env.OM_PORT ?? 4310);

mkdirSync(DATA, { recursive: true });
const db = env.OM_DB ?? join(DATA, 'openmarket.db'), store = new Store(db), backups = new Backups(store, join(dirname(db), 'backup', 'auto'));
const market = new Market(store, [new Bitget(env.OM_BITGET_REST, env.OM_BITGET_WS), new Hyperliquid(env.OM_HL_REST, env.OM_HL_WS), new Binance(env.OM_BINANCE_REST, env.OM_BINANCE_WS)]);
const caps = new CapFeed(join(DATA, 'caps.json'), env.OM_COINGECKO);
const companies = new Companies(env.OM_COMPANY ?? join(DATA, 'company'));
const shares = async (s: string) => { const i = market.instrument(s); return i && (await companies.get(i))?.shares; };
// 筛选用自己的一份，不耽误提醒
const scripts = new ScriptScanner(market, new ScriptRunner(market, shares));
const words = (s: string) => store.page().page?.[LANG_KEY] === 'en' ? sayLines(en, s) : s;
const payouts = new PayoutFeed(join(DATA, 'payouts')), econ = new Econ(join(DATA, 'econ')), outside = new Outside(join(dirname(db), 'outside.json'));
const tell = desktop(), alerts = new Alerts(store, market, /* 通知跟着界面的语言 */ n => tell({ ...n, title: words(n.title), text: words(n.text) }), new ScriptRunner(market, shares), Date.now, speaker(player(() => store.volume())));
const app = await buildApp(market, store, WEB, alerts, new Icons(env.OM_ICONS ?? join(DATA, 'icons')), companies, backups, new Images(join(dirname(db), 'images')), { scripts, payouts, ipos: new Ipos(join(DATA, 'ipo.json')), econ, rates: new Rates(), outside, words });
alerts.away = (n, forced) => outside.send({ ...n, title: words(n.title), text: words(n.text) }, forced);
econ.start(() => store.remind(), (title, text) => { void alerts.announce(title, text); outside.send({ title: words(title), text: words(text), time: Date.now() }, store.remind().away); }, words);

try { await app.listen({ host: '127.0.0.1', port }); } catch (e) {
  console.error((e as NodeJS.ErrnoException).code === 'EADDRINUSE' ? `端口 ${port} 已被占用，OpenMarket 可能已经在运行：http://127.0.0.1:${port}` : e);
  process.exit(1);
}
await caps.start(); market.start(); backups.start();
void alerts.start().catch(e => console.error('提醒没有启动', e));
console.log(`OpenMarket 已启动：http://127.0.0.1:${port}`);

const stop = async () => { alerts.stop(); econ.stop(); outside.stop(); scripts.stop(); caps.stop(); market.stop(); await app.close(); backups.stop(); store.close(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
// 从软件外壳启动的，外壳一关这里也收尾退出
if (env.OM_PARENT) { process.stdin.on('end', stop).on('error', stop); process.stdin.resume(); }
