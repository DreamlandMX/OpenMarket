/* 把页面存在手机上，没网也能打开。行情不经过这里。打包时填进文件名和版本 */
const FILES = ["./","assets/index-lFoTd6po.js","assets/App-BTtH98T1.js","assets/Backtest-BcKPKl0j.js","assets/CalendarPick-EaKUMfLv.js","assets/ChartSettings-BkVljDom.js","assets/Check-BFHJfYsP.js","assets/Commands-7HAFfeWx.js","assets/DataTable-Cl3EEJUV.js","assets/Icon-D6j1RtYL.js","assets/Markup-DY_Wije2.js","assets/Me-C-4rjcmB.js","assets/Me-CG2gQon-.js","assets/Menu-v68RX2ZS.js","assets/Options-BR-qU0WI.js","assets/PineEditor-vGNUfmhH.js","assets/ScreenerPick-to_U-q-s.js","assets/Shortcuts-gChixJYg.js","assets/Spark-BL4G4VbR.js","assets/Sync-3OdBQduV.js","assets/Tabs-DNnALDDp.js","assets/TemplateMenu-DoJypmbP.js","assets/Today-Bhzjmdis.js","assets/WatchPagePick-BkCPA1vO.js","assets/Watchlist-CRdDh91t.js","assets/Welcome-C2sVqRdH.js","assets/Yields-Dpy8xVCi.js","assets/api-C_JD3sx-.js","assets/api-Ca0Sx-4v.js","assets/box-CIpqV7s3.js","assets/bridge-4opeHDrG.js","assets/calendar-DLXJigkQ.js","assets/checks-GxT3pfJm.js","assets/checks-YnjSvQvI.js","assets/compare-BJXvjI2y.js","assets/dates-Cg01uBZH.js","assets/econ-DLCZP48V.js","assets/engine-Fbtrp3NN.js","assets/english-B1o6SRFj.js","assets/feed-C5cEK511.js","assets/feed-Dt3DLvOF.js","assets/heikin-DCdyf2sc.js","assets/index.esm-DqSoBSim.js","assets/indicators-EAYBwto2.js","assets/jsx-runtime-C0gDOdFy.js","assets/keys-DZne0w_S.js","assets/labels-CLxHchF4.js","assets/layer-B_-dWnj5.js","assets/look-fnzNujrw.js","assets/market-CINO5kyF.js","assets/overlays-CHpbSIqG.js","assets/pageSettings--sb16amW.js","assets/pageSettings-Dp-FVA3H.js","assets/pull-CDfvquAY.js","assets/push-CYemvnIX.js","assets/react-CcjEkzvw.js","assets/react-dom-C99fzIBh.js","assets/rolldown-runtime-DN1TCW_I.js","assets/samples-C0wo-Dyc.js","assets/snapshot-B7Tm6T_X.js","assets/src-DxBkR3_p.js","assets/start-49f4zDKL.js","assets/state-Cl4A2LPR.js","assets/styles-CXIZq8CY.js","assets/ui-v5Lkr1sL.js","assets/words-DyrNLuMD.js","assets/engine-CuOyuhH5.js","assets/index-CSpleVL5.css","assets/pine-worker-V9HlwcMc.js","assets/child-DVJcn5wa.js","assets/pine-worker-child-GET0Eitg.js","assets/sqlite3-1OfyVWLO.wasm","assets/sqlite3-opfs-async-proxy-DZfWh9lZ.js","attention-female.wav","attention-male.wav","icon-180.png","icon-192.png","icon-512.png","manifest.webmanifest","pine-worker-check.js"], NAME = 'openmarket-c678c9ce9c40';
/* GitHub 的网页不能设置响应头，由这里给运行 Pine 脚本的线程加上：不能联网，也不能加载别处的代码 */
const SEAL = "default-src 'none'; script-src 'self' 'unsafe-eval'; connect-src 'none'";
const seal = r => { if (!r.ok) return r; const headers = new Headers(r.headers); headers.set('content-security-policy', SEAL); return new Response(r.body, { status: r.status, statusText: r.statusText, headers }); };
self.addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(all => Promise.all(all.filter(k => k.startsWith('openmarket-') && k !== NAME).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('message', e => { if (e.data === 'go') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url); if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(caches.open(NAME).then(c => c.match(e.request.mode === 'navigate' && url.href.split(/[?#]/)[0] === self.registration.scope ? './' : e.request, { ignoreSearch: true })).then(hit => hit ?? fetch(e.request)).then(r => /\/pine-worker[^/]*\.js$/.test(url.pathname) ? seal(r) : r));
});
/* 电脑送来的提醒。手机关着、页面没开也会走到这里。苹果要求每条都弹出来 */
const SOON = 90_000;
self.addEventListener('push', e => e.waitUntil((async () => {
  let n = {}; try { n = e.data.json() ?? {}; } catch { /* 内容坏了也要弹，不然苹果会取消订阅 */ }
  const title = String(n.t || 'OpenMarket'), at = Number(n.at) || Date.now(), tag = String(n.id || at);
  // 页面在后台时可能已经自己弹过同一条
  for (const old of await self.registration.getNotifications().catch(() => [])) if (old.tag !== tag && old.title === title && Math.abs((old.data?.at ?? 0) - at) < SOON) old.close();
  // 页面正开着时它自己会响，这里只弹不响
  const seen = (await self.clients.matchAll({ type: 'window' })).some(c => c.visibilityState === 'visible');
  await self.registration.showNotification(title, { silent: seen, body: String(n.b ?? ''), icon: 'icon-192.png', tag, timestamp: at, data: { at, open: n.symbol, every: n.interval } });
})()));
self.addEventListener('notificationclick', e => { e.notification.close(); const { open, every } = e.notification.data ?? {}; e.waitUntil((async () => {
  const [page] = await self.clients.matchAll({ type: 'window' }); if (page) { if (open) page.postMessage({ open, every }); return page.focus(); }
  const to = new URL(self.registration.scope); if (open) { to.searchParams.set('open', open); if (every) to.searchParams.set('every', every); } return self.clients.openWindow(to.href);
})()); });
