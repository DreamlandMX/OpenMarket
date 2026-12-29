import { engine, hooks, stopEngine } from './bridge.ts';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Box, useBox } from './box.ts';
import { holdMenus } from './touch.ts';
import { listen } from './sound.ts';
import { pullAll } from './pull.ts';
import { feelChart } from './feel.ts';
import { dropWithSync, hearTaps, keepPush } from './push.ts';
import { APK, settle } from './apk.ts';
import { hearBack } from './back.ts';
import { startWatching } from './keepwatch.ts';
import { lookDaily } from './newer.ts';
import { booted, stuck, unloaded } from './boot.ts';

const trouble = new Box(''), moved = new Box(false), Main = new Box<(() => React.JSX.Element) | null>(null);
/** 第一次在手机上打开时的样子。以后都按自己改过的来 */
const FIRST = { symbol: 'binance:BTCUSDT', interval: '15m', side: 'list', showDetails: false, version: 3, tools: ['fibext', 'long', 'short', 'path', 'trend', 'rect', 'frvp', 'hline', 'channel', 'prange', 'extended', 'flag', 'brush', 'arrow'], watch: { columns: ['last', 'pct'], label: 'code', logo: true } };
/** 引擎的文件没下载下来时没有原因，why 是空的 */
hooks.broken = why => { if (!Main.get() && (!why || unloaded(why))) return stuck(); trouble.set(`行情引擎停了：${why || '引擎没有加载成功'}`); };
/* 数据库同一时间只能给一个页面用。后打开的接手，先打开的让开 */
const pages = new BroadcastChannel('openmarket'); pages.onmessage = () => { stopEngine(); moved.set(true); };

/** 重开的一瞬间才换过去时，画面是旧版、缓存已经是新版。比一下，不是同一版就再开一次。同一版只试一次，不会一直重开 */
async function matched() {
  const src = document.querySelector<HTMLScriptElement>('script[type=module][src]')?.getAttribute('src'), mine = src?.split('/').pop(); if (!mine) return;
  try { const page = await (await fetch('./')).text(); if (!page.includes('<script') || page.includes(mine) || sessionStorage.getItem('om.phone.swapped') === mine) return; sessionStorage.setItem('om.phone.swapped', mine); location.reload(); } catch { /* 没有网也没有缓存，就先用着 */ }
}
/** 有新版时由用户决定什么时候换 */
function useFresh() {
  const [go, setGo] = useState<() => void>();
  useEffect(() => {
    if (APK) { const t = setTimeout(() => void lookDaily().then(n => { if (n) setGo(() => () => { location.href = n.url; }); }), 15_000); return () => clearTimeout(t); }
    if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return; let had = !!navigator.serviceWorker.controller; navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) location.reload(); had = true; });
    if (had) void matched();
    // 第一次打开时先让图出来，再去下载离线用的全部文件
    const later = new Promise<void>(done => { if (had || Main.get()) return done(); const off = Main.on(() => { off(); setTimeout(done, 2500); }); }); void later.then(() => navigator.serviceWorker.register('sw.js')).then(r => { const offer = (w: ServiceWorker | null) => { if (!w || !navigator.serviceWorker.controller) return; const tell = () => { if (w.state === 'installed') setGo(() => () => { w.postMessage('go'); /* 一直没换过去就自己重开一次 */ setTimeout(() => location.reload(), 6000); }); }; tell(); w.addEventListener('statechange', tell); }; offer(r.waiting); r.addEventListener('updatefound', () => offer(r.installing)); }).catch(e => console.warn('离线缓存没有装上', e));
  }, []); return go;
}
function Phone() {
  const fresh = useFresh(), gone = useBox(moved), bad = useBox(trouble), App = useBox(Main), [swapping, setSwapping] = useState(false);
  useEffect(() => { if (gone || bad || App) booted(); }, [gone, bad, App]);
  if (gone) return <div className="ph-cover"><p>已经在另一个页面继续</p><button type="button" className="ph-main" onClick={() => location.reload()}>回到这个页面</button></div>;
  if (bad) return <div className="ph-cover" role="alert"><p>{bad}</p><button type="button" className="ph-main" onClick={() => location.reload()}>重新打开</button></div>;
  return <>{App ? <App /> : <div className="ph-cover"><p>正在启动行情</p></div>}{fresh && <div className="ph-fresh"><span>有新版</span><button type="button" className="ph-main" disabled={swapping} onClick={() => { if (!APK) setSwapping(true); fresh(); }}>{APK ? '下载' : swapping ? '正在换' : '刷新'}</button></div>}</>;
}
createRoot(document.getElementById('root')!).render(<Phone />);
async function begin() {
  if (APK) { settle(); hearBack(); }
  pages.postMessage('take'); const s = await engine.start(); void navigator.storage?.persist?.().catch(() => false);
  // 数据表格只画看得见的几行，手机上它是整页，按屏幕长的那边算
  localStorage.setItem('om.tableheight', String(Math.max(screen.width, screen.height)));
  const fresh = !localStorage.getItem('om.view'); if (fresh) localStorage.setItem('om.view', JSON.stringify(FIRST)); localStorage.setItem('om.phone.new', fresh && !localStorage.getItem('om.welcomed') ? '1' : '');
  const { takeSettings } = await import('../../web/src/lib/pageSettings.ts'); await takeSettings();
  const [{ App }, { started, watchAway }] = await Promise.all([import('../../web/src/App.tsx'), import('./checks.ts')]); started.set(s); watchAway(text => trouble.set(text)); listen(); holdMenus(); pullAll(); feelChart(); hearTaps(); void dropWithSync(); Main.set(App); setTimeout(() => void keepPush(), 6000);
  if (APK) void startWatching().catch(e => console.warn('后台盯盘没有开起来', e));
}
begin().catch(e => { const why = (e as Error).message; if (unloaded(why)) stuck(); else trouble.set(why); });
