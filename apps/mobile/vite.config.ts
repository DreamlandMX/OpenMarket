import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { words } from '../web/words/plugin.ts';
import { apply, scan } from '../web/words/scan.ts';
import { change } from './src/phrases.ts';
import { withPlain } from './src/softcolors.ts';

const { version } = JSON.parse(readFileSync(new URL('package.json', import.meta.url), 'utf8')) as { version: string };
/** npx vite build --mode apk 打的是装进安卓软件里的那一份 */
const apk = process.argv.includes('apk');
const at = (p: string) => fileURLToPath(new URL(p, import.meta.url)).replaceAll('\\', '/');
/** 手机直接用电脑版的主程序，只把这几个外壳换成手机上的样子。外壳自己引入的还是电脑版原来的 */
const SWAP: Record<string, string> = Object.fromEntries([['panels/TopBar', 'TopBar'], ['panels/Search', 'Search'], ['panels/Welcome', 'Welcome'], ['panels/BottomBar', 'BottomBar'], ['panels/FavoriteBar', 'FavoriteBar'], ['panels/DrawBar', 'DrawBar'], ['panels/MoreTools', 'MoreTools'], ['panels/Updates', 'Updates'], ['panels/Commands', 'Commands'], ['panels/Watchlist', 'Watchlist'], ['panels/Alerts', 'Picks'], ['panels/Keys', 'Keys'], ['panels/Paper', 'Paper'], ['panels/Trade', 'Trade'], ['panels/Journal', 'Journal'], ['panels/Calendar', 'CalendarPick'], ['panels/Screener', 'ScreenerPick'], ['panels/WatchPage', 'WatchPagePick'], ['panels/PineEditor', 'PineEditor'], ['panels/Options', 'Options'], ['panels/Indicators', 'Indicators'], ['ui/SideEdge', 'None'], ['ui/BrowserTip', 'None']].map(([from, to]) => [at(`../web/src/${from}.tsx`), at(`src/shell/${to}.tsx`)]));
SWAP[at('../web/src/panels/HelpPage.tsx')] = at('src/shell/HelpPage.tsx'); SWAP[at('../web/src/lib/uiSize.ts')] = at('src/shell/uiSize.ts'); SWAP[at('../web/src/lib/link.ts')] = at('src/shell/link.ts'); SWAP[at('../web/src/chart/snapshot.ts')] = at('src/shell/picture.ts'); SWAP[at('../web/src/lib/shell.ts')] = at('src/shell/shell.ts'); SWAP[at('../web/src/chart/PaperTags.tsx')] = at('src/shell/PaperTags.tsx'); SWAP[at('../web/src/chart/axis.ts')] = at('src/shell/axis.ts'); SWAP[at('../web/src/pine/backtest.ts')] = at('src/shell/backtest.ts'); SWAP[at('../../packages/shared/src/en.json')] = at('src/english.ts');
const swap = (): Plugin => ({
  name: 'om-swap', enforce: 'pre',
  async resolveId(id, from, o) {
    if (!id.startsWith('.') || !from || from.replaceAll('\\', '/').includes('/apps/mobile/')) return; const got = await this.resolve(id, from, { ...o, skipSelf: true }); return got ? SWAP[got.id.replaceAll('\\', '/').split('?')[0]!] : undefined;
  },
});
/** 只对电脑说得通的句子换成手机上的，要赶在查词表之前 */
const phrases = (): Plugin => ({ name: 'om-phrases', enforce: 'pre', transform(code, id) { return /\/apps\/web\/src\/(panels\/[^/]+|App)\.tsx?$/.test(id.replaceAll('\\', '/').split('?')[0]!) ? { code: change(code, apk), map: null } : null; } });
/** 画图库要画时先问 src/paint.ts：图被盖住就等一等 */
const DRAW = 'this._requestAnimationId = requestAnimationFrame(function () {\n                _this._requestAnimationId = DEFAULT_REQUEST_ID;\n                if (_this._destroyed) {';
const quiet = (): Plugin => ({ name: 'om-quiet', enforce: 'pre', transform(code, id) { if (!/\/klinecharts\/dist\/index\.esm\.js$/.test(id.replaceAll('\\', '/').split('?')[0]!)) return; const all = code.split(DRAW); if (all.length !== 2) throw new Error('画图库换了写法，src/paint.ts 接不上'); const end = all[1]!.indexOf('\n            });'); return { code: `${all[0]}${DRAW.replace('requestAnimationFrame(', '(globalThis.__omPaint ?? requestAnimationFrame)(')}${all[1]!.slice(0, end)}\n            }, this._element);${all[1]!.slice(end + '\n            });'.length)}`, map: null }; } });
/** 图库自己算的双指缩放，放大很快、缩小很慢，捏很多次才缩得回去。换成手指开多大图就放多大 */
const PINCH = 'var zoomScale = (scale - this._pinchScale) * 5;';
const pinch = (): Plugin => ({ name: 'om-pinch', enforce: 'pre', transform(code, id) { if (!/\/klinecharts\/dist\/index\.esm\.js$/.test(id.replaceAll('\\', '/').split('?')[0]!)) return; const all = code.split(PINCH); if (all.length !== 2) throw new Error('画图库换了写法，双指缩放接不上'); return { code: all.join('var zoomScale = (scale / this._pinchScale - 1) * 10;'), map: null }; } });
/** 手指滑动看图时压到画线、提醒线，会把线拖走。手指要先点一下选中才能拖，鼠标照旧 */
const HOLD = "            if (overlay.lock) {\n                return false;\n            }\n            var pane = _this.getWidget().getPane();\n            var paneId = pane.getId();";
const tame = (): Plugin => ({ name: 'om-tame', enforce: 'pre', transform(code, id) { if (!/\/klinecharts\/dist\/index\.esm\.js$/.test(id.replaceAll('\\', '/').split('?')[0]!)) return; const all = code.split(HOLD); if (all.length !== 2) throw new Error('画图库换了写法，先选中再拖接不上'); return { code: all.join(`${HOLD}\n            if (event.isTouch && !overlay.isDrawing() && (pane.getChart().getChartStore().getClickOverlayInfo().overlay || {}).id !== overlay.id) {\n                return false;\n            }`), map: null }; } });
/** 手机外壳里的中文也换成查词表，和电脑版的 words 做法一样 */
const own = (): Plugin => ({
  name: 'om-own-words', enforce: 'post',
  transform(code, id) {
    const file = id.replaceAll('\\', '/').split('?')[0]!; if (!/\/apps\/mobile\/src\/.*\.tsx?$/.test(file) || file.includes('/src/node/')) return null;
    const { edits } = scan(this.parse(code) as never); return edits.length ? { code: `import { t as __t, tx as __tx } from '/src/lib/words.ts';\n${apply(code, edits)}`, map: null } : null;
  },
});
/** 安卓的旧系统不给网页说状态栏有多高，由外壳写进这几个变量 */
const insets = (): Plugin => ({ name: 'om-insets', enforce: 'pre', transform(code, id) { return apk && id.replaceAll('\\', '/').split('?')[0]!.endsWith('/src/phone.css') ? { code: code.replace(/env\(safe-area-inset-(\w+)\)/g, 'var(--safe-area-inset-$1,env(safe-area-inset-$1,0px))'), map: null } : null; } });
/** 旧系统不认混色，配上后备 */
const soft = (): Plugin => ({ name: 'om-soft', enforce: 'pre', transform(code, id) { return /\/(style|phone)\.css$/.test(id.replaceAll('\\', '/').split('?')[0]!) ? { code: withPlain(code), map: null } : null; } });
/** 离线缓存要知道一共有哪些文件 */
const offline = (): Plugin => ({
  name: 'om-offline', apply: 'build', enforce: 'post',
  generateBundle(_, bundle) {
    // 安卓软件的文件本来就在包里，不用缓存；另外放一页，系统太旧时显示
    if (apk) { this.emitFile({ type: 'asset', fileName: 'old.html', source: readFileSync(at('old.html')) }); return; }
    const own = readdirSync(at('public')).filter(f => !f.startsWith('.')), files = ['./', ...Object.keys(bundle).filter(f => f !== 'index.html'), ...own], hash = createHash('sha256');
    for (const f of Object.values(bundle)) hash.update(f.fileName).update(f.type === 'chunk' ? f.code : f.source); for (const f of own) hash.update(readFileSync(at(`public/${f}`))); hash.update(readFileSync(at('sw.js')));
    // 新版改了什么。不进缓存，旧版的页面要能看到新的这份
    const [now] = JSON.parse(readFileSync(at('../../packages/shared/src/releases.json'), 'utf8')) as { version: string; new?: unknown[]; fix?: unknown[] }[]; this.emitFile({ type: 'asset', fileName: 'news.json', source: JSON.stringify({ version: now!.version, all: [...now!.new ?? [], ...now!.fix ?? []] }) });
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: readFileSync(at('sw.js'), 'utf8').replace('__FILES__', JSON.stringify(files)).replace('__VERSION__', hash.digest('hex').slice(0, 12)) });
  },
});
/** 打开时这几样一定会用到。先告诉浏览器，就不用一个等一个地下载 */
const early = (): Plugin => ({
  name: 'om-early', apply: 'build', transformIndexHtml: { order: 'post', handler(_, { bundle = {} }) {
    const all = Object.values(bundle), main = all.find(f => f.type === 'chunk' && f.isEntry), want = new Set<string>(), add = (file: string) => { const f = bundle[file]; if (want.has(file) || f?.type !== 'chunk') return; want.add(file); f.imports.forEach(add); };
    for (const f of all) if (f.type === 'chunk' && ['start', 'App'].includes(f.name)) add(f.fileName); if (main?.type === 'chunk') for (const f of [main.fileName, ...main.imports]) want.delete(f);
    const engine = all.find(f => /assets\/engine-[^/]*\.js$/.test(f.fileName) && !want.has(f.fileName) && f.type === 'asset')?.fileName, wasm = all.find(f => f.fileName.endsWith('.wasm'))?.fileName; if (!engine || !wasm || want.size < 2) throw new Error('没有找到要提前下载的文件');
    return [{ tag: 'link', attrs: { rel: 'preload', as: 'fetch', type: 'application/wasm', crossorigin: true, href: `./${wasm}` }, injectTo: 'head' as const }, ...[engine, ...want].map(f => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: `./${f}` }, injectTo: 'head' as const }))];
  } },
});
const node = (names: string, file: string) => ({ find: new RegExp(`^(${names})$`), replacement: at(`src/node/${file}.ts`) });
export default defineConfig({
  base: './', plugins: [quiet(), pinch(), tame(), swap(), phrases(), words(), own(), insets(), soft(), early(), offline()],
  define: { __BUILT__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' ')), __APK__: apk, __VERSION__: JSON.stringify(version) },
  // 引擎用电脑版后台的代码，这几样换成手机上的
  resolve: { alias: [{ find: '/src/lib/words.ts', replacement: at('../web/src/lib/words.ts') }, node('node:sqlite', 'sqlite'), node('node:fs|node:fs/promises|node:path|node:url|node:os', 'files'), node('node:crypto', 'crypto'), node('node:child_process', 'process'), node('ws', 'ws'), node('fastify', 'fastify'), node('@fastify/static|@fastify/websocket', 'nothing'), node('nodemailer', 'mail')], dedupe: ['react', 'react-dom'] },
  optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
  build: { outDir: apk ? 'dist-apk' : 'dist', target: ['es2022', 'safari16.4', 'chrome108'], chunkSizeWarningLimit: 2500 },
  worker: { format: 'es' },
  server: { host: '127.0.0.1', port: 5180 },
});
