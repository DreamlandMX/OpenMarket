/* 把页面存在手机上，没网也能打开。行情不经过这里。打包时填进文件名和版本 */
const FILES = ["./","assets/index-B56Zu6FV.js","assets/App-Cf-MSd7Y.js","assets/Backtest-DlKuA59j.js","assets/CalendarPick-CcJrgaYO.js","assets/ChartSettings-DiyjwSCU.js","assets/Check-BAh7KMLV.js","assets/Commands-XPcThu54.js","assets/DataTable-BHSxBoga.js","assets/Icon-DHEg5O2o.js","assets/Markup-CwIPdQty.js","assets/Me-C3jZsoiy.js","assets/Me-UJa4l0HK.js","assets/Menu-v68RX2ZS.js","assets/Options-hieu_ZU0.js","assets/PineEditor-CszSrcqI.js","assets/ScreenerPick-BAnBsVW9.js","assets/Shortcuts-Ceblu78y.js","assets/Spark-S3dLF76w.js","assets/Sync-DwuQaUTF.js","assets/Tabs-DAgHFOst.js","assets/TemplateMenu-DUF9o3TW.js","assets/Today-BxlXIvf-.js","assets/WatchPagePick-oQeez7YG.js","assets/Watchlist-CwXzg5Of.js","assets/Welcome-CbVYu7Bp.js","assets/Yields-CIRkkLRS.js","assets/api-D5kZsYgt.js","assets/api-D6CODSBl.js","assets/box-CIpqV7s3.js","assets/bridge-D70S1VIv.js","assets/calendar-CR6T45-e.js","assets/checks-CSKZAcsl.js","assets/checks-sB8FqJUx.js","assets/compare-2MPYU1IR.js","assets/dates-DSXmYtoy.js","assets/econ-6JD25tR_.js","assets/engine-DmH74sQJ.js","assets/english-CoTDesCT.js","assets/feed-BygfI7f8.js","assets/feed-DveGSSCK.js","assets/heikin-DCdyf2sc.js","assets/index.esm-DqSoBSim.js","assets/indicators-BmoHbhpn.js","assets/jsx-runtime-C0gDOdFy.js","assets/keys-B6Lz07Au.js","assets/labels-Cr3cnnUV.js","assets/layer-DPO62R6D.js","assets/look-BBkTg8HU.js","assets/market-CdlBdyOS.js","assets/overlays-M-OYVCF3.js","assets/pageSettings-CSwBlq7a.js","assets/pageSettings-DBMMFujW.js","assets/pull-CDfvquAY.js","assets/push-CinFZMZf.js","assets/react-CcjEkzvw.js","assets/react-dom-C99fzIBh.js","assets/rolldown-runtime-DN1TCW_I.js","assets/samples-MxZRhtoh.js","assets/snapshot-Cuo4diTQ.js","assets/src--fsya-pm.js","assets/start-BwPOrmDW.js","assets/state-Cl4A2LPR.js","assets/styles-DTFhmnZl.js","assets/ui-BovcslnY.js","assets/words-oWYh4lIh.js","assets/engine-CuOyuhH5.js","assets/index-DVe-8Znb.css","assets/pine-worker-V9HlwcMc.js","assets/child-DVJcn5wa.js","assets/pine-worker-child-GET0Eitg.js","assets/sqlite3-1OfyVWLO.wasm","assets/sqlite3-opfs-async-proxy-DZfWh9lZ.js","attention-female.wav","attention-male.wav","icon-180.png","icon-192.png","icon-512.png","manifest.webmanifest","pine-worker-check.js"], NAME = 'openmarket-7517fdf7747c';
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
