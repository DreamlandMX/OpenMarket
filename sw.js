/* 把页面存在手机上，没网也能打开。行情不经过这里。打包时填进文件名和版本 */
const FILES = ["./","assets/index-De1FUbBH.js","assets/App-oVHq5rmB.js","assets/Backtest-DsRwLpkA.js","assets/CalendarPick-DKLDBGMh.js","assets/ChartSettings-DBcTd1Rc.js","assets/Check-BBBzALqw.js","assets/Commands-DaMkb3Lj.js","assets/DataTable-CoSXtluT.js","assets/Icon-AEqLMEQ2.js","assets/Markup-D5-NxlOc.js","assets/Me-BjzgkGpv.js","assets/Me-DY26UgzV.js","assets/Menu-v68RX2ZS.js","assets/Options-iWEYorIN.js","assets/PineEditor-DLwmjOy2.js","assets/ScreenerPick-D61_sh-1.js","assets/Shortcuts-Ws87R_wv.js","assets/Spark-C0APV84X.js","assets/Sync-wiXWNrBn.js","assets/Tabs-CnbX8Su1.js","assets/TemplateMenu-CuY0Gth8.js","assets/Today-9dorlBrg.js","assets/WatchPagePick-JOe_7Cnm.js","assets/Watchlist-plrF7u5z.js","assets/Welcome-Db0S12rw.js","assets/Yields-DdqTZg4y.js","assets/api-C7J-0MzD.js","assets/api-CPjqdHzW.js","assets/boot-CiUxFQZF.js","assets/box-CIpqV7s3.js","assets/bridge-fz5or4EJ.js","assets/calendar-CnkW9OhZ.js","assets/checks-Djk72e7u.js","assets/checks-oMWHX8SQ.js","assets/compare-CBWJX61L.js","assets/dates-8dVG4fCU.js","assets/econ-CRZ5TcNT.js","assets/engine-BIsndLyU.js","assets/english-DkYJ8cQQ.js","assets/feed-C9bpbwwp.js","assets/feed-CUwOZezh.js","assets/heikin-DCdyf2sc.js","assets/index.esm-DqSoBSim.js","assets/indicators-DMEoaw0Z.js","assets/jsx-runtime-C0gDOdFy.js","assets/keys-B8R2-ujo.js","assets/labels-iIcmPHJ-.js","assets/layer-xsNhwZ7f.js","assets/look-Bfzhug7v.js","assets/market-BIm11zp_.js","assets/newer-Cew37yv4.js","assets/overlays-rmI26vQM.js","assets/pageSettings-AHR0RKtW.js","assets/pageSettings-Be2ghmJu.js","assets/popover-D6SKgUMS.js","assets/pull-CDfvquAY.js","assets/push-CBlAqPm0.js","assets/react-CcjEkzvw.js","assets/react-dom-C99fzIBh.js","assets/rolldown-runtime-DN1TCW_I.js","assets/samples-Dfqib-0j.js","assets/snapshot-JZUFLtNw.js","assets/src-BKfAzvN7.js","assets/start-DFotzMF9.js","assets/state-Cl4A2LPR.js","assets/styles-DTgpckRu.js","assets/ui-22ZIV1xf.js","assets/words-BuGeg0ws.js","assets/engine-CoqW8K4c.js","assets/index-DULKhijx.css","assets/pine-worker-V9HlwcMc.js","assets/child-DVJcn5wa.js","assets/pine-worker-child-GET0Eitg.js","assets/sqlite3-1OfyVWLO.wasm","assets/sqlite3-opfs-async-proxy-DZfWh9lZ.js","attention-female.wav","attention-male.wav","boot.js","gate.js","icon-180.png","icon-192.png","icon-512.png","manifest.webmanifest","pine-worker-check.js"], NAME = 'openmarket-7f6298e537d0';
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
  const to = new URL(self.registration.scope); to.searchParams.set('app', ''); if (open) { to.searchParams.set('open', open); if (every) to.searchParams.set('every', every); } return self.clients.openWindow(to.href);
})()); });
