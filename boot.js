/* 有文件没下载成功时，不留一张空白页，见 test/boot.test.ts。先自动重开两次，还不行就说明原因、给一个重试按钮。
   浏览器会记住失败的文件，所以要整页重开。样式可能也没下来，这里的样子都自己写。启动好以后由 src/start.tsx 叫 ok */
(function () {
  if (document.documentElement.hasAttribute('data-leaving')) return;
  var KEY = 'om.phone.tries', WAIT = [1500, 4000], SLOW = 10000, done = false, stopped = false, box = null, en = false, light = false, shut = false, fresh = false;
  try {
    var view = localStorage.getItem('om.view'); en = localStorage.getItem('om.lang') === 'en'; light = JSON.parse(view || '{}').theme === 'light';
    // 第一次打开，跟着系统。真正定下来在 src/main.tsx
    if (!view && !localStorage.getItem('om.lang')) { fresh = true; en = !!navigator.language && !/^zh\b/i.test(navigator.language); light = typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: light)').matches; }
  } catch (e) { shut = true; /* 读不到就用中文和深色 */ }
  // 程序还没下来之前先有字看，见 index.html
  document.documentElement.setAttribute('data-boot', (en ? 'en ' : '') + (light ? 'light ' : '') + (fresh ? 'new' : ''));
  var SAY = en
    ? { slow: 'Still loading, please wait', again: 'Some files did not load. Trying again', bad: 'Some files did not load. Check your connection, then try again.', go: 'Try again', unfit: 'This browser cannot run OpenMarket. Open this page in Safari or Chrome.' }
    : { slow: '还在加载，请稍等', again: '没加载完，正在重试', bad: '没加载完，检查网络后重试', go: '重试', unfit: '这个浏览器打不开 OpenMarket。请换 Safari 或 Chrome。在微信里，点右上角“…”，选“在浏览器打开”。' };

  function clear() { if (box) box.remove(); box = null; }
  function show(text, button) {
    if (!document.body) return document.addEventListener('DOMContentLoaded', function () { if (!done) show(text, button); }, { once: true });
    clear(); box = document.createElement('div'); box.id = 'boot'; box.setAttribute('role', 'alert'); box.lang = en ? 'en' : 'zh-CN';
    box.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:32px;text-align:center;font:16px/1.5 system-ui,sans-serif;' + (light ? 'background:#eceeeb;color:#1b1f20' : 'background:#0f1113;color:#e9ebe8');
    var p = document.createElement('p'); p.textContent = text; p.style.cssText = 'margin:0;max-width:320px'; box.appendChild(p);
    if (button) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = SAY.go; b.style.cssText = 'min-width:120px;min-height:44px;padding:0 24px;border:0;border-radius:12px;font:600 16px system-ui,sans-serif;' + (light ? 'background:#1b1f20;color:#fafbf9' : 'background:#e9ebe8;color:#0f1113');
      b.onclick = function () { count(0); location.reload(); }; box.appendChild(b);
    }
    document.body.appendChild(box);
  }
  /** 记下重开过几次。存不了就当作用完了，免得一直重开 */
  function count(n) { try { sessionStorage.setItem(KEY, String(n)); return sessionStorage.getItem(KEY) === String(n); } catch (e) { return false; } }
  function tried() { try { return Number(sessionStorage.getItem(KEY)) || 0; } catch (e) { return WAIT.length; } }
  function stuck() {
    if (done || stopped) return; stopped = true; clearTimeout(slow); var n = tried();
    if (navigator.onLine !== false && n < WAIT.length && count(n + 1)) { show(SAY.again); setTimeout(function () { location.reload(); }, WAIT[n]); return; }
    show(SAY.bad, true); addEventListener('online', function () { location.reload(); }, { once: true });
  }
  // 少了这几样就跑不起来。微信里的浏览器、关了网站存储的、开着锁定模式的 iPhone 会这样
  if (shut || typeof Worker === 'undefined' || typeof BroadcastChannel === 'undefined' || typeof WebAssembly === 'undefined' || !navigator.storage || !navigator.storage.getDirectory) { stopped = true; show(SAY.unfit); }
  var slow = stopped ? 0 : setTimeout(function () { if (!done && !stopped) show(SAY.slow, true); }, SLOW);
  // 入口和样式自己没下来时，软件的代码跑不起来，只能在这里听
  addEventListener('error', function (e) { var t = e.target; if (t && (t.tagName === 'SCRIPT' && t.type === 'module' || t.tagName === 'LINK' && t.rel === 'stylesheet')) stuck(); }, true);
  window.omBoot = { stuck: stuck, ok: function () { if (done || stopped) return; done = true; clearTimeout(slow); clear(); try { sessionStorage.removeItem(KEY); } catch (e) { /* 本来就没存 */ } } };
})();
