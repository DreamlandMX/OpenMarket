/* 把页面存在手机上，没网也能打开。行情不经过这里。打包时填进文件名和版本 */
const FILES = ["./","assets/index-nYnVT2KK.js","assets/App-BxsIkOIJ.js","assets/Backtest-qIcIlD7B.js","assets/CalendarPick-DXAhk4oV.js","assets/ChartSettings-C-n3WbiT.js","assets/Check-BsD4hIAS.js","assets/Commands-gEBwBDhF.js","assets/DataTable-Bs06ifDf.js","assets/DatePick-DN5miDCC.js","assets/Heed-xnxJfuxY.js","assets/Icon-BJU0snzK.js","assets/LangPick-C8CWeUWe.js","assets/Markup-CGP8EXYM.js","assets/Me-BCumpSAl.js","assets/Me-DcOsXpqf.js","assets/Menu-CnCeYNDq.js","assets/Options-samLrx4E.js","assets/PineEditor-tPW-tb8Z.js","assets/ScreenerPick-CyCm5Vvd.js","assets/Shortcuts-CLfPvNeM.js","assets/Spark-DiGA4DJr.js","assets/Sync-DK9ufYFm.js","assets/Tabs-Bhz2uW7l.js","assets/TemplateMenu-D9h0FXeN.js","assets/Today-BFYA5t9T.js","assets/WatchPagePick-CaEUMZUQ.js","assets/Welcome-B2F2ovyk.js","assets/Yields-BXhPzDag.js","assets/api-CgzKhaEX.js","assets/api-CubZzntO.js","assets/boot-CiUxFQZF.js","assets/box-CIpqV7s3.js","assets/bridge-nlNR_Da7.js","assets/calendar-BTV1jTpQ.js","assets/checks-CFkvb9dl.js","assets/checks-CmIIkIuM.js","assets/closes-DLL1KJ5f.js","assets/company-COixf-iF.js","assets/compare-DJVJA-Zm.js","assets/dates-ghqgdpmh.js","assets/econ-D3pV2WXQ.js","assets/engine-VnY9WpQc.js","assets/english-CrisqYR9.js","assets/feed-B2SINovv.js","assets/feed-C5JRWSEX.js","assets/heikin-DCdyf2sc.js","assets/index.esm-CYCWH7wA.js","assets/indicators-KbmwVtSn.js","assets/keys-Dt2RfpQ8.js","assets/labels-DuQWxV5K.js","assets/layer-K91xw8HH.js","assets/listFile-B8xmAMgf.js","assets/look-CKRIEzq9.js","assets/market-UWwLl7yF.js","assets/newer-C7fgjrbT.js","assets/overlays-C7wTyQBd.js","assets/pageSettings-CGHLXpUr.js","assets/pageSettings-DnYTaiWi.js","assets/popover-D6SKgUMS.js","assets/quiet-Blc_0rnX.js","assets/react-CcjEkzvw.js","assets/react-dom-C99fzIBh.js","assets/rolldown-runtime-DN1TCW_I.js","assets/samples-CNMiuECa.js","assets/scale-CK9AHn8T.js","assets/snapshot-ByTx4zmt.js","assets/src-BLWlsc4i.js","assets/start-BpJORT_T.js","assets/state-D671P_wF.js","assets/styles-BwcMOO2U.js","assets/terms-BmSetnKe.js","assets/ui-CAKUH8mS.js","assets/words-B1QIv9NR.js","assets/engine-DrcfY22H.js","assets/index-uN4mALnE.css","assets/pine-worker-DDa6DhQW.js","assets/child-CTsDsFeg.js","assets/pine-worker-child-B6UWo7zj.js","assets/sqlite3-1OfyVWLO.wasm","assets/sqlite3-opfs-async-proxy-DZfWh9lZ.js","attention-female.wav","attention-male.wav","boot.js","gate.js","icon-180.png","icon-192.png","icon-512.png","manifest.webmanifest","pine-worker-check.js"], NAME = 'openmarket-2c8f5be41f5c';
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
