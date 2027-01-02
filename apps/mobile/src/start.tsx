import { engine, hooks, stopEngine } from './bridge.ts';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Box, useBox } from './box.ts';
import { holdMenus } from './touch.ts';
import { listen } from './sound.ts';
import { pullAll } from './pull.ts';
import { holdPops } from './pops.ts';
import { feelChart } from './feel.ts';
import { dropWithSync, hearTaps, keepPush } from './push.ts';
import { APK, settle, shell } from './apk.ts';
import { setSystem } from './scale.ts';
import { hearBack } from './back.ts';
import { startWatching } from './keepwatch.ts';
import { lookDaily } from './newer.ts';
import { notesIn, webNews, type News } from './notes.ts';
import { savedLang } from '../../web/src/lib/words.ts';
import { thrifty } from './thrifty.ts';
import { Fresh } from './shell/Fresh.tsx';
import { booted, stuck, unloaded } from './boot.ts';
import { isFull } from './roomy.ts';
import { Heed } from './shell/Heed.tsx';
import { Halt } from './shell/Halt.tsx';
import { Lost } from './shell/Lost.tsx';
import { guardStart } from './crash.ts';
import { desk, go } from './shell/state.ts';

const trouble = new Box(''), moved = new Box(false), Main = new Box<(() => React.JSX.Element) | null>(null);
/** 第一次在手机上打开时的样子。以后都按自己改过的来 */
const FIRST = { symbol: 'binance:BTCUSDT', interval: '15m', side: 'list', showDetails: false, version: 3, /* 收藏栏浮在图上会盖住 K 线，默认收着，点星标再出来 */ showTools: false, /* 左上角写今天涨跌多少 */ look: { legDay: true }, tools: ['fibext', 'long', 'short', 'path', 'trend', 'rect', 'frvp', 'hline', 'channel', 'prange', 'extended', 'flag', 'brush', 'arrow'], watch: { columns: ['last', 'pct'], label: 'code', logo: true } };
/** 引擎的文件没下载下来时没有原因，why 是空的 */
hooks.broken = why => { if (!Main.get() && (!why || unloaded(why))) return stuck(); trouble.set(`行情引擎停了：${why || '引擎没有加载成功'}`); };
hooks.hurt = () => trouble.set('存在手机里的数据有一部分坏了。重新打开，会自动换成还读得出来的内容，或者最近的备份');
/* 数据库同一时间只能给一个页面用。后打开的接手，先打开的让开 */
const pages = new BroadcastChannel('openmarket'); pages.onmessage = () => { stopEngine(); moved.set(true); };

/** 重开的一瞬间才换过去时，画面是旧版、缓存已经是新版。比一下，不是同一版就再开一次。同一版只试一次，不会一直重开 */
async function matched() {
  const src = document.querySelector<HTMLScriptElement>('script[type=module][src]')?.getAttribute('src'), mine = src?.split('/').pop(); if (!mine) return;
  try { const page = await (await fetch('./')).text(); if (!page.includes('<script') || page.includes(mine) || sessionStorage.getItem('om.phone.swapped') === mine) return; sessionStorage.setItem('om.phone.swapped', mine); location.reload(); } catch { /* 没有网也没有缓存，就先用着 */ }
}
/** 有新版时由用户决定什么时候换 */
function useFresh() {
  const [go, setGo] = useState<{ news: News | undefined; run: () => void }>();
  useEffect(() => {
    if (APK) { const t = setTimeout(() => void lookDaily().then(n => { if (n) setGo({ news: { version: n.version, notes: notesIn(n.body, savedLang() === 'en') }, run: () => { location.href = n.url; } }); }), 15_000); return () => clearTimeout(t); }
    if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return; let had = !!navigator.serviceWorker.controller; navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) location.reload(); had = true; });
    if (had) void matched();
    // 第一次打开时先让图出来，再去下载离线用的全部文件
    const later = new Promise<void>(done => { if (had || Main.get()) return done(); const off = Main.on(() => { off(); setTimeout(done, 2500); }); }); void later.then(() => navigator.serviceWorker.register('sw.js')).then(r => { const offer = (w: ServiceWorker | null) => { if (!w || !navigator.serviceWorker.controller) return; const tell = () => { if (w.state === 'installed') void webNews(savedLang() === 'en').then(news => setGo({ news, run: () => { w.postMessage('go'); /* 一直没换过去就自己重开一次 */ setTimeout(() => location.reload(), 6000); } })); }; tell(); w.addEventListener('statechange', tell); }; offer(r.waiting); r.addEventListener('updatefound', () => offer(r.installing)); }).catch(e => console.warn('离线缓存没有装上', e));
  }, []); return go;
}
function Phone() {
  const fresh = useFresh(), gone = useBox(moved), bad = useBox(trouble), App = useBox(Main);
  useEffect(() => { if (gone || bad || App) booted(); }, [gone, bad, App]);
  if (gone) return <div className="ph-cover"><p>已经在另一个页面继续</p><button type="button" className="ph-main" onClick={() => location.reload()}>回到这个页面</button></div>;
  if (bad) return <div className="ph-cover" role="alert"><p>{bad}</p><button type="button" className="ph-main" onClick={() => location.reload()}>重新打开</button></div>;
  return <>{App && <Halt />}{App && <Lost />}{App && <Heed />}{App ? <App /> : <div className="ph-cover"><p>正在启动行情</p></div>}{fresh && <Fresh {...fresh} />}</>;
}
createRoot(document.getElementById('root')!).render(<Phone />);
/** 点别人发来的链接进来的，直接看那张图，不先停在自选页 */
const linked = () => location.hash.startsWith('#view=');
function showChart() { try { const v = JSON.parse(localStorage.getItem('om.view') ?? '{}') as object; localStorage.setItem('om.view', JSON.stringify({ ...v, side: null })); } catch { /* 存坏了就照默认的来 */ } }
async function begin() {
  await guardStart();
  addEventListener('hashchange', () => { if (linked() && desk.top) go('chart'); }, true);
  if (APK) { settle(); hearBack(); void shell('info').then(i => setSystem(i.font), () => {}); }
  pages.postMessage('take'); const s = await engine.start(); if (thrifty.get()) void engine.thrift(true); void navigator.storage?.persist?.().catch(() => false);
  // 数据表格只画看得见的几行，手机上它是整页，按屏幕长的那边算
  localStorage.setItem('om.tableheight', String(Math.max(screen.width, screen.height)));
  /* 第一次打开时，firstLook 可能已经写好了浅色，别的还没有 */ let had: object = {}; try { had = JSON.parse(localStorage.getItem('om.view') ?? '{}') as object; } catch { /* 坏了就当没有 */ } const fresh = !('symbol' in had); if (fresh) localStorage.setItem('om.view', JSON.stringify({ ...FIRST, ...had })); /* 在欢迎窗里换语言会重新打开，还算第一次 */ localStorage.setItem('om.phone.new', (fresh || localStorage.getItem('om.phone.new') === '1') && !linked() && !localStorage.getItem('om.welcomed') ? '1' : '');
  // 以前就在用的，也补上今天的涨跌。只补一次，自己关掉的不再打开
  if (!fresh && !localStorage.getItem('om.phone.day')) try { const v = JSON.parse(localStorage.getItem('om.view') ?? '{}') as { look?: object }; localStorage.setItem('om.view', JSON.stringify({ ...v, look: { ...v.look, legDay: true } })); } catch { /* 存坏了就照默认的来 */ } localStorage.setItem('om.phone.day', '1');
  const { takeSettings } = await import('../../web/src/lib/pageSettings.ts'); const seen = localStorage.getItem('om.welcomed'); await takeSettings(); /* 换回备份时设置也是旧的，欢迎窗不用再看一遍 */ if (seen) { localStorage.setItem('om.welcomed', seen); localStorage.setItem('om.phone.new', ''); } if (linked()) showChart();
  // 满屏的表格和筛选器不留到下次，打开先看到图或自选
  /* 下单那一屏也不留 */ try { const v = JSON.parse(localStorage.getItem('om.view') ?? '{}') as { side?: string }; if (v.side === 'trade') localStorage.setItem('om.view', JSON.stringify({ ...v, side: null })); } catch { /* 存坏了就照默认的来 */ }
  for (const k of ['om.table', 'om.screening', 'om.paper.open', 'om.journal.open']) localStorage.setItem(k, 'off'); localStorage.setItem('om.phone.yield', APK || await engine.fromPc().catch(() => 0) ? 'us' : 'eu');
  const [{ App }, { started, watchAway }] = await Promise.all([import('../../web/src/App.tsx'), import('./checks.ts')]); started.set(s); watchAway(text => trouble.set(text)); listen(); holdMenus(); pullAll(); holdPops(); feelChart(); hearTaps(); void dropWithSync(); Main.set(App); setTimeout(() => void keepPush(), 6000);
  if (APK) void startWatching().catch(e => console.warn('后台盯盘没有开起来', e));
}
begin().catch(e => { const why = (e as Error).message; if (unloaded(why)) stuck(); else trouble.set(isFull(e) ? '这台手机的空间满了，OpenMarket 打不开。先清出一点空间，再重新打开' : why); });
