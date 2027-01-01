/* 把页面存在手机上，没网也能打开。行情不经过这里。打包时填进文件名和版本 */
const FILES = ["./","assets/index-DhPaKQeC.js","assets/App-CmtzqcvJ.js","assets/Backtest-_egUAKic.js","assets/CalendarPick-CgeJ4K-H.js","assets/ChartSettings-BEqPXhvG.js","assets/Check-2hG1CRi4.js","assets/Commands-BRpzWZZS.js","assets/DataTable-BFY1gL1m.js","assets/DatePick-BKw1XpME.js","assets/Heed-Cqu7g-dd.js","assets/Icon-DEfj3Lot.js","assets/LangPick-DsTC-qf4.js","assets/Lists-gDahKpjk.js","assets/Markup-D6gYAksJ.js","assets/Me-Bx9D3BRZ.js","assets/Me-DG-NF8Lh.js","assets/Menu-Dlpd0EZJ.js","assets/Options-6M2lad4z.js","assets/PineEditor-C83KFeP-.js","assets/ScreenerPick-ChfZnxcB.js","assets/Shortcuts-DbbOhiOo.js","assets/Spark-ByVbvT75.js","assets/Sync-DyC9JLj-.js","assets/Tabs-DNE-pIKG.js","assets/TemplateMenu-CzTvZr0Y.js","assets/Today-C8mG8ww0.js","assets/WatchPagePick-B4HjKkKL.js","assets/Watchlist-DHg2As33.js","assets/Welcome-DH36W58b.js","assets/Yields-4FC2SBaA.js","assets/api-BEwc5D0f.js","assets/api-Cwz4VZF6.js","assets/boot-CiUxFQZF.js","assets/box-CIpqV7s3.js","assets/bridge-CTnKUYjm.js","assets/calendar-kl_luXnU.js","assets/checks-DP2O9JwM.js","assets/checks-Jx3Hs6he.js","assets/closes-Bzrj6QTM.js","assets/company-COixf-iF.js","assets/compare-BctiUv3K.js","assets/dates-C1wgi7S4.js","assets/econ-Derf6mkk.js","assets/engine-BI9FXhFi.js","assets/english-DX0YwK7M.js","assets/feed-DCNmec5S.js","assets/feed-DG3tULoh.js","assets/heikin-DCdyf2sc.js","assets/index.esm-a4sNBn7X.js","assets/indicators-BQXVGSGD.js","assets/keys-Bx0d_gTk.js","assets/labels-B2kfZix3.js","assets/layer-BBIxFwKS.js","assets/listFile-DLRvGn5F.js","assets/look-CVu1-M1z.js","assets/market-DT9r-Z5A.js","assets/newer-X9xuoKEO.js","assets/overlays-DnVw4bm0.js","assets/pageSettings-BCckE0_c.js","assets/pageSettings-CizYmhBl.js","assets/popover-D6SKgUMS.js","assets/quiet-4JfnkT9q.js","assets/react-CcjEkzvw.js","assets/react-dom-C99fzIBh.js","assets/rolldown-runtime-DN1TCW_I.js","assets/samples-CZ3DIAHQ.js","assets/scale-CK9AHn8T.js","assets/snapshot-BWOCO40-.js","assets/src-DltX7U9r.js","assets/start-xqwj1jil.js","assets/state-D671P_wF.js","assets/still-B59_tLsZ.js","assets/styles-xIfwepbE.js","assets/terms-dUSLCUz5.js","assets/ui-0S5QJVOC.js","assets/words-_7eL5elX.js","assets/engine-BY2_z62W.js","assets/index-COVTkV-u.css","assets/pine-worker-CbozIBUf.js","assets/child-Cf1Vtgru.js","assets/pine-worker-child-CThGzcgA.js","assets/sqlite3-1OfyVWLO.wasm","assets/sqlite3-opfs-async-proxy-DZfWh9lZ.js","attention-female.wav","attention-male.wav","boot.js","gate.js","icon-180.png","icon-192.png","icon-512.png","manifest.webmanifest","pine-worker-check.js"], NAME = 'openmarket-f1216d4ce591';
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
