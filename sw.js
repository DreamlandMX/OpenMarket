/* 把页面存在手机上，没网也能打开。行情不经过这里。打包时填进文件名和版本 */
const FILES = ["./","assets/index-znfVjgVa.js","assets/App-B_Isl90U.js","assets/Backtest-D3MqZuCu.js","assets/CalendarPick-4vG6ShEQ.js","assets/ChartSettings-C8mMmLGh.js","assets/Check-BHbPUiUI.js","assets/Commands-CYSpsnuA.js","assets/DataTable-By9S5XIW.js","assets/Icon-BeCVORYE.js","assets/Markup-C49u7nKu.js","assets/Me-B_52fWV4.js","assets/Me-DR8y8Rbj.js","assets/Menu-v68RX2ZS.js","assets/Options-BC3Jj_Hv.js","assets/PineEditor-DeLBjxJT.js","assets/ScreenerPick--B_lz6EE.js","assets/Shortcuts-DTteh5uv.js","assets/Spark-BLDSA_cJ.js","assets/Sync-DIj4OQqS.js","assets/Tabs-BfFDifLW.js","assets/TemplateMenu-CyBnJfGX.js","assets/Today-ZUSHsAhf.js","assets/WatchPagePick-gHy83BVO.js","assets/Watchlist-DdggNbsb.js","assets/Welcome-CNYOwRu9.js","assets/Yields-BDmEQTwx.js","assets/api-CaElE0eB.js","assets/api-RNcYtuxk.js","assets/box-CIpqV7s3.js","assets/bridge-pf6oYuLd.js","assets/calendar-B7nGlpDw.js","assets/checks-DrWnh68r.js","assets/checks-bWHqrRM1.js","assets/compare-DPcdfSLF.js","assets/dates-CB19PNOY.js","assets/econ-40EFiLXI.js","assets/engine-CFHSxJb-.js","assets/english-CQuUs-7N.js","assets/feed-BSWHf1Ur.js","assets/feed-Dlrg8zWe.js","assets/heikin-DCdyf2sc.js","assets/index.esm-DqSoBSim.js","assets/indicators-Dx8KRmyt.js","assets/jsx-runtime-C0gDOdFy.js","assets/keys-C2rp5twk.js","assets/labels-jXiz3JBX.js","assets/layer-DfhL_Eh4.js","assets/look-DO_flAth.js","assets/market-CzODM2s-.js","assets/newer-CEIn058n.js","assets/overlays-yfUdIeNN.js","assets/pageSettings-B48XVJ3g.js","assets/pageSettings-YXMzSlek.js","assets/popover-D6SKgUMS.js","assets/pull-CDfvquAY.js","assets/push-Rtqb2_rG.js","assets/react-CcjEkzvw.js","assets/react-dom-C99fzIBh.js","assets/rolldown-runtime-DN1TCW_I.js","assets/samples-BaiIgQ1j.js","assets/snapshot-CFacVIbR.js","assets/src-D5f1L-YB.js","assets/start-iA-1YIiO.js","assets/state-Cl4A2LPR.js","assets/styles-BJ11Hini.js","assets/ui-Dms-gAk7.js","assets/words-D3cfsf-9.js","assets/engine-CPpW-gaj.js","assets/index-Dgumv3Tw.css","assets/pine-worker-V9HlwcMc.js","assets/child-DVJcn5wa.js","assets/pine-worker-child-GET0Eitg.js","assets/sqlite3-1OfyVWLO.wasm","assets/sqlite3-opfs-async-proxy-DZfWh9lZ.js","attention-female.wav","attention-male.wav","icon-180.png","icon-192.png","icon-512.png","manifest.webmanifest","pine-worker-check.js"], NAME = 'openmarket-2347570144b1';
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
