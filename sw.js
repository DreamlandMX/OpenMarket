/* 把页面存在手机上，没网也能打开。行情不经过这里。打包时填进文件名和版本 */
const FILES = ["./","assets/index-CtXisCWH.js","assets/App-DOAQM2j-.js","assets/Backtest-f-fLhrg-.js","assets/CalendarPick-DzmPwQL9.js","assets/ChartSettings-Cj1ydRzj.js","assets/Check-CiUBzAWU.js","assets/Commands-Cm_S_7MN.js","assets/DataTable-2HKK63BQ.js","assets/DatePick-BI4i-GCI.js","assets/Heed-3x_lA-9g.js","assets/Icon--meTCF99.js","assets/LangPick-Cc-KZkYw.js","assets/Lists-CKieSSIP.js","assets/Markup-CB_7xDQs.js","assets/Me-Bs9vtyio.js","assets/Me-DUNBTh_D.js","assets/Menu-CCd4BqiT.js","assets/Options-Dt-T1M-M.js","assets/PineEditor-CgL1IucT.js","assets/ScreenerPick-C4DTmWl5.js","assets/Shortcuts-CL53BOhZ.js","assets/Spark-3oaekvcQ.js","assets/Sync-CqClkq-V.js","assets/Tabs-DK5e1Oab.js","assets/TemplateMenu-BeUxXrkc.js","assets/Today-BPO1da6M.js","assets/WatchPagePick-BWi-aBHA.js","assets/Watchlist-COvwRJHZ.js","assets/Welcome-B-53aaLx.js","assets/Yields-CRFm6tP6.js","assets/api-9J6n9G2e.js","assets/api-DucpRzWD.js","assets/boot-CiUxFQZF.js","assets/box-CIpqV7s3.js","assets/bridge-DfWSIydA.js","assets/calendar-VLcjtv91.js","assets/checks-B4RFlzyo.js","assets/checks-CCnpPVBl.js","assets/closes-DP2rriMR.js","assets/company-COixf-iF.js","assets/compare-DlIDOf0R.js","assets/dates-C3Vz9k8O.js","assets/econ-DvzT7stz.js","assets/engine-CaW9lK64.js","assets/english-CI1gSli6.js","assets/feed-B7tj0Mir.js","assets/feed-BC_D3HQo.js","assets/heikin-DCdyf2sc.js","assets/index.esm-a4sNBn7X.js","assets/indicators-BW3FU5G_.js","assets/keys-dn7TYKiO.js","assets/labels-B9kwCge-.js","assets/layer-w56Mgw-F.js","assets/listFile-uzgE4dOv.js","assets/look-D4hl1UHc.js","assets/market-C8ksmWfa.js","assets/newer-B9SFofoG.js","assets/overlays-r4JJxykU.js","assets/pageSettings-DkrB4EjU.js","assets/pageSettings-DxuGzX7H.js","assets/popover-D6SKgUMS.js","assets/quiet-4JfnkT9q.js","assets/react-CcjEkzvw.js","assets/react-dom-C99fzIBh.js","assets/rolldown-runtime-DN1TCW_I.js","assets/samples-BueEy0hc.js","assets/scale-CK9AHn8T.js","assets/snapshot-B1Ltoc4D.js","assets/src-4UCFQ_Ju.js","assets/start-Bnqprus6.js","assets/state-D671P_wF.js","assets/still-B59_tLsZ.js","assets/styles-uUiKkxMK.js","assets/terms-BDMUVmuM.js","assets/ui-Cl8UgWfy.js","assets/words-BhyXekxM.js","assets/engine-By8L-zFd.js","assets/index-COVTkV-u.css","assets/pine-worker-CbozIBUf.js","assets/child-Cf1Vtgru.js","assets/pine-worker-child-CThGzcgA.js","assets/sqlite3-1OfyVWLO.wasm","assets/sqlite3-opfs-async-proxy-DZfWh9lZ.js","attention-female.wav","attention-male.wav","boot.js","gate.js","icon-180.png","icon-192.png","icon-512.png","manifest.webmanifest","pine-worker-check.js"], NAME = 'openmarket-6e100e698b6b';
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
