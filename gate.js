/* 在网站上直接打开时先看介绍页，见 test/gate.test.ts。从主屏幕打开的、网址里带参数的（?app、分享链接、通知、配对）、刷新的，照常进软件 */
(function () {
  if (!/\.github\.io$/.test(location.hostname)) return;
  var alone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches; if (alone) return;
  var nav = performance.getEntriesByType('navigation')[0], again = nav && nav.type === 'reload';
  if (location.search.length > 1 || location.hash.length > 1 || again) {
    // 分享链接和通知的参数用完会清掉。留一个 app，之后再打开这个标签页也还在软件里
    if (!/[?&]app(=|&|$)/.test(location.search)) history.replaceState(history.state, '', location.pathname + (location.search.length > 1 ? location.search + '&app' : '?app') + location.hash);
    return;
  }
  // 没有网时介绍页打不开，存着的软件能打开
  if (navigator.onLine === false) return;
  // 换页要等一小会，这期间软件先别启动，免得把别的标签页的数据库抢过来
  document.documentElement.setAttribute('data-leaving', ''); location.replace('home/');
})();
