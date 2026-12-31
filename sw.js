/* 把页面存在手机上，没网也能打开。行情不经过这里。打包时填进文件名和版本 */
const FILES = ["./","assets/index-CE-836QT.js","assets/App-CvH5iAKm.js","assets/Backtest-NEUk5rOl.js","assets/CalendarPick-COqJpwol.js","assets/ChartSettings-Cr92KzSf.js","assets/Check-CrpMPzhm.js","assets/Commands-D-OrInsf.js","assets/DataTable-Dslu8Ub_.js","assets/DatePick-CKxOuCnD.js","assets/Heed-Bc5ACLC9.js","assets/Icon-BRhb2FAy.js","assets/LangPick-CEZVVrCb.js","assets/Lists-CeK23DV8.js","assets/Markup-BuTjutmu.js","assets/Me-UG4LsGeD.js","assets/Me-XZdgGB20.js","assets/Menu-mQcreI4f.js","assets/Options-BpFI4c3H.js","assets/PineEditor-po2Fu41I.js","assets/ScreenerPick-Csw7H52f.js","assets/Shortcuts-uaqxrGYv.js","assets/Spark-GcoYBCee.js","assets/Sync-BajSml55.js","assets/Tabs-BSjrdCMX.js","assets/TemplateMenu-BxFjv-3a.js","assets/Today-CkSZOniQ.js","assets/WatchPagePick-CWJRYqTU.js","assets/Watchlist-BccM95jb.js","assets/Welcome-HjT5I9v5.js","assets/Yields-DidVfo-X.js","assets/api-CKWM-H0u.js","assets/api-D2VIfzGl.js","assets/boot-CiUxFQZF.js","assets/box-CIpqV7s3.js","assets/bridge-BZ4EGD9U.js","assets/calendar-BnSjKQj_.js","assets/checks-DZMeQzLw.js","assets/checks-pLNjrgvM.js","assets/closes-Do23ck2_.js","assets/company-COixf-iF.js","assets/compare-seKAW-bR.js","assets/dates-C9ac5Ktv.js","assets/econ-DIp1WdNo.js","assets/engine-CvcNrCYv.js","assets/english-Otkx4Nux.js","assets/feed-CxA0w3EJ.js","assets/feed-Mb5VSU43.js","assets/heikin-DCdyf2sc.js","assets/index.esm-CYCWH7wA.js","assets/indicators-h7ietJg0.js","assets/keys-BDwuYyC9.js","assets/labels-C3oEHODQ.js","assets/layer-Chj_0gH9.js","assets/listFile-iclqNnEA.js","assets/look-CUwBXa8L.js","assets/market-BXGdAzmB.js","assets/newer-De84MuM_.js","assets/overlays-DiXSCejz.js","assets/pageSettings-CK1LvJkg.js","assets/pageSettings-CXfZEiUj.js","assets/popover-D6SKgUMS.js","assets/quiet-4JfnkT9q.js","assets/react-CcjEkzvw.js","assets/react-dom-C99fzIBh.js","assets/rolldown-runtime-DN1TCW_I.js","assets/samples-DLC2W7WQ.js","assets/scale-CK9AHn8T.js","assets/snapshot-DzQbbhxQ.js","assets/src-Xd0uZh1g.js","assets/start-Oc9mi-T_.js","assets/state-D671P_wF.js","assets/styles-APHT-OhB.js","assets/terms-BtvN7uXy.js","assets/ui-DvrpC57a.js","assets/words-BeeoU_-A.js","assets/engine-VOxFK7T6.js","assets/index-B5pzeuyg.css","assets/pine-worker-DDa6DhQW.js","assets/child-CTsDsFeg.js","assets/pine-worker-child-B6UWo7zj.js","assets/sqlite3-1OfyVWLO.wasm","assets/sqlite3-opfs-async-proxy-DZfWh9lZ.js","attention-female.wav","attention-male.wav","boot.js","gate.js","icon-180.png","icon-192.png","icon-512.png","manifest.webmanifest","pine-worker-check.js"], NAME = 'openmarket-8eb40175725e';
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
