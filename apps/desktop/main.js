import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, powerMonitor, screen, session, shell, Tray } from 'electron';
import { spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeUpdater } from './dist/updater.js';

/* 软件外壳：在后台启动本机服务，再用自己的窗口或者浏览器打开。画面都在网页里，这里只管窗口、托盘和启动退出 */
const HERE = dirname(fileURLToPath(import.meta.url)), BODY = app.isPackaged ? join(process.resourcesPath, 'openmarket') : join(HERE, 'build', 'openmarket');
// 行情缓存会长到几百 MB，放在本机的目录，不放会跟着账号同步的那个
const HOME = process.env.OPENMARKET_HOME || join(process.env.LOCALAPPDATA ?? app.getPath('appData'), 'OpenMarket');
// 让网页引擎勤收垃圾。脚本多时占的内存差不多少一半，算起来慢一成左右
app.commandLine.appendSwitch('js-flags', '--memory-saver-mode');
app.setPath('userData', HOME); app.setAppUserModelId('app.openmarket.desktop');
const DATA = join(HOME, 'data'), CONFIG = join(HOME, 'desktop.json');

let config = { open: 'window', bounds: undefined, full: false, told: false, stay: true, lang: 'zh', update: undefined, tuck: false }, updater, old = true, tray, win, server, url = '', leaving = false, crashes = [];
try { config = { ...config, ...JSON.parse(readFileSync(CONFIG, 'utf8')) }; } catch { /* 第一次打开 */ old = false; }
const keep = more => { config = { ...config, ...more }; try { writeFileSync(`${CONFIG}.tmp`, JSON.stringify(config)); renameSync(`${CONFIG}.tmp`, CONFIG); } catch (e) { console.error(e); } };

/** 托盘菜单和报错跟着网页里选的语言 */
const ENGLISH = {
  "4310 到 4329 的端口都被别的程序占用了": "Ports 4310 to 4329 are all in use by other programs",
  "本机服务反复退出": "The local service keeps exiting",
  "OpenMarket 没有启动": "OpenMarket did not start",
  "OpenMarket 还在后台运行": "OpenMarket is still running",
  "提醒照常工作。要完全退出，在右下角图标上点右键，选“退出”。": "Alerts keep working. To quit, right-click the icon at the bottom right and choose “Quit”.",
  "打开软件窗口": "Open the app window",
  "在浏览器里打开": "Open in the browser",
  "点图标时打开": "The icon opens",
  "软件窗口": "App window",
  "浏览器": "Browser",
  "打开数据文件夹": "Open the data folder",
  "退出": "Quit",
  "退出码 {0}": "exit code {0}",
  "本机服务没有启动（{0}）。记录在 {1}": "The local service did not start ({0}). See the log at {1}",
  "本机服务 30 秒内没有响应。记录在 {0}": "The local service did not respond within 30 seconds. See the log at {0}",
};
const say = (text, ...args) => (config.lang === 'en' ? ENGLISH[text] ?? text : text).replace(/\{(\d)\}/g, (_, n) => String(args[n]));

const free = port => new Promise(done => { const s = createServer().once('error', () => done(false)).once('listening', () => s.close(() => done(true))).listen(port, '127.0.0.1'); });
async function findPort() { for (let p = 4310; p < 4330; p++) if (await free(p)) return p; throw new Error(say('4310 到 4329 的端口都被别的程序占用了')); }
const alive = async () => { try { return (await fetch(url, { signal: AbortSignal.timeout(1500) })).ok; } catch { return false; } };

/** 系统设的代理。浏览器会自己用，后台要告诉它。只有 SOCKS 的说一声用不了 */
let proxy = '';
async function findProxy() {
  const all = (await session.defaultSession.resolveProxy('https://api.bitget.com').catch(() => 'DIRECT')).split(';').map(s => s.trim().split(/\s+/)), first = all[0]?.[0] === 'DIRECT' ? undefined : all.find(([kind]) => kind === 'PROXY' || kind === 'HTTP');
  return first?.[1] ? `http://${first[1]}` : /^SOCKS/.test(all[0]?.[0] ?? '') ? 'socks' : '';
}
async function watchProxy() { const now = await findProxy(); if (now === proxy) return; proxy = now; if (server?.connected) server.send({ proxy }, () => { /* 正好断开，重新启动时会带上 */ }); }

async function startServer(second = false) {
  proxy = await findProxy();
  mkdirSync(DATA, { recursive: true }); const port = url ? Number(new URL(url).port) : await findPort(); url = `http://127.0.0.1:${port}`;
  const log = join(HOME, 'server.log'); if (existsSync(log) && statSync(log).size > 2e6) renameSync(log, `${log}.old`); const out = openSync(log, 'a');
  // stdin 断开时服务自己收尾退出，外壳意外关掉也不会留下没人管的进程
  const p = server = spawn(join(BODY, 'node.exe'), [join(BODY, 'server.js')], { windowsHide: true, stdio: ['pipe', out, out, 'ipc'], env: { ...process.env, OM_PORT: String(port), OM_DATA: DATA, OM_PARENT: '1', OM_PROXY: proxy } }); closeSync(out);
  // 页面点了更新，由服务转过来
  p.on('message', m => updater?.hear(m));
  let gone = ''; p.once('error', e => { gone = e.message; }); p.once('exit', code => { gone ||= say('退出码 {0}', code); if (server === p) { server = undefined; if (!leaving && p.ready) void again(); } });
  for (let n = 0; n < 150; n++) { /* 数据文件坏了：它记下来就退出，再启动一次时会换好 */ if (gone && !second && existsSync(join(DATA, 'openmarket.db.hurt'))) return startServer(true); if (gone) throw new Error(say('本机服务没有启动（{0}）。记录在 {1}', gone, log)); if (await alive()) { p.ready = true; updater?.say(); return; } await new Promise(r => setTimeout(r, 200)); }
  throw new Error(say('本机服务 30 秒内没有响应。记录在 {0}', log));
}
/** 服务意外退出就重新启动，一分钟里连着坏三次才停下来 */
async function again() {
  crashes = [...crashes.filter(t => Date.now() - t < 60_000), Date.now()];
  try { if (crashes.length > 3) throw new Error(say('本机服务反复退出')); await startServer(); } catch (e) { fail(e); }
}
function fail(e) { dialog.showErrorBox(say('OpenMarket 没有启动'), String(e?.message ?? e)); leaving = true; app.quit(); }
function stopServer() {
  const p = server; if (!p) return Promise.resolve();
  return new Promise(done => { const late = setTimeout(() => { p.kill(); done(); }, 6000); p.once('exit', () => { clearTimeout(late); done(); }); p.stdin.end(); });
}
/** 只有装好的软件才能更新 */
function startUpdates() {
  if (!app.isPackaged) return;
  updater = makeUpdater({
    version: app.getVersion(), saved: { ...config.update, old }, save: v => keep({ update: { ...config.update, ...v } }), idleFor: () => powerMonitor.getSystemIdleTime(),
    tell: update => { if (server?.connected) server.send({ update }, () => { /* 正好断开就算了，重新启动后会再说 */ }); },
    // 收在托盘里时更新的，装好以后也别弹出来
    stop: async () => { keep({ tuck: !win?.isVisible() && config.open === 'window' }); leaving = true; await stopServer(); }, back: async () => { leaving = false; keep({ tuck: false }); await startServer().catch(fail); },
  });
  setTimeout(() => updater.tick(), 8000); setInterval(() => updater.tick(), 60_000);
}

/** 收到托盘里，第一次说一声 */
function tuck(w) {
  w.hide(); if (!config.told) { tray?.displayBalloon({ iconType: 'info', title: say('OpenMarket 还在后台运行'), content: say('提醒照常工作。要完全退出，在右下角图标上点右键，选“退出”。') }); keep({ told: true }); }
}
/** 上次放窗口的那块屏幕可能已经拔掉了。标题栏露不出一截，就只留大小，由系统放到主屏幕中间 */
function placeOf(b) {
  if (!b) return {}; const seen = screen.getAllDisplays().some(({ workArea: a }) => Math.min(b.x + b.width, a.x + a.width) - Math.max(b.x, a.x) >= 160 && b.y >= a.y - 20 && b.y <= a.y + a.height - 60);
  const main = screen.getPrimaryDisplay().workArea; return seen ? b : { width: Math.min(b.width, main.width), height: Math.min(b.height, main.height), center: true };
}
const browse = () => shell.openExternal(url);
function showWindow() {
  if (win) { if (win.isMinimized()) win.restore(); const to = placeOf(win.getBounds()); if (to.center && !win.isMaximized()) { win.setSize(to.width, to.height); win.center(); } win.show(); win.focus(); return; }
  win = new BrowserWindow({ width: 1440, height: 900, minWidth: 900, minHeight: 600, ...placeOf(config.bounds), show: false, title: 'OpenMarket', icon: join(HERE, 'icon.ico'), backgroundColor: '#0b0c0d', autoHideMenuBar: true, webPreferences: { preload: join(HERE, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false } });
  const w = win, web = w.webContents;
  // 复制网址、图片和全屏要用，别的权限都用不到
  web.session.setPermissionRequestHandler((from, what, answer) => answer(from.getURL().startsWith(`${url}/`) && ['clipboard-read', 'clipboard-sanitized-write', 'fullscreen'].includes(what)));
  web.setWindowOpenHandler(({ url: to }) => {
    const u = URL.canParse(to) ? new URL(to) : undefined; if (!u || !['http:', 'https:'].includes(u.protocol)) return { action: 'deny' };
    if (u.origin !== url) void shell.openExternal(u.href);
    else if (u.searchParams.get('own') === '1') another();
    else { if (u.searchParams.get('browser') === 'always') { keep({ open: 'browser' }); menu(); } void browse(); tuck(w); }
    return { action: 'deny' };
  });
  web.on('will-navigate', (e, to) => { if (!URL.canParse(to) || new URL(to).origin !== url) e.preventDefault(); });
  web.on('render-process-gone', (_e, d) => { if (d.reason !== 'clean-exit') w.reload(); });
  w.once('ready-to-show', () => { if (config.full) w.maximize(); w.show(); });
  // 关掉窗口只是收起来，提醒照样响
  w.on('close', e => {
    if (!w.isMinimized()) keep({ full: w.isMaximized(), bounds: w.getNormalBounds() }); if (leaving) return;
    if (!config.stay) return app.quit(); e.preventDefault(); tuck(w);
  });
  w.on('closed', () => { win = undefined; });
  void w.loadURL(url);
}
/** 另开的窗口，自己看自己的。关掉就没了，提醒由后台照看，不受影响 */
const more = new Set();
function another() {
  const b = win?.getNormalBounds(), w = new BrowserWindow({ width: 1200, height: 800, minWidth: 900, minHeight: 600, ...(b && { x: b.x + 40, y: b.y + 40 }), show: false, title: 'OpenMarket', icon: join(HERE, 'icon.ico'), backgroundColor: '#0b0c0d', autoHideMenuBar: true, webPreferences: { preload: join(HERE, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false } });
  more.add(w); w.on('closed', () => more.delete(w)); w.once('ready-to-show', () => w.show());
  w.webContents.setWindowOpenHandler(({ url: to }) => { const u = URL.canParse(to) ? new URL(to) : undefined; if (u && ['http:', 'https:'].includes(u.protocol)) { if (u.origin !== url) void shell.openExternal(u.href); else if (u.searchParams.get('own') === '1') another(); else void browse(); } return { action: 'deny' }; });
  w.webContents.on('will-navigate', (e, to) => { if (!URL.canParse(to) || new URL(to).origin !== url) e.preventDefault(); }); w.webContents.on('render-process-gone', (_e, d) => { if (d.reason !== 'clean-exit') w.reload(); });
  void w.loadURL(`${url}/?own=1`);
}
const openUsual = () => config.open === 'browser' ? browse() : showWindow();
function menu() {
  const usual = (open, label) => ({ label, type: 'radio', checked: config.open === open, click: () => keep({ open }) });
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: say('打开软件窗口'), click: showWindow }, { label: say('在浏览器里打开'), click: browse }, { type: 'separator' },
    { label: say('点图标时打开'), submenu: [usual('window', say('软件窗口')), usual('browser', say('浏览器'))] }, { label: say('打开数据文件夹'), click: () => shell.openPath(DATA) }, { type: 'separator' },
    { label: say('退出'), click: () => app.quit() },
  ]));
}

const prefs = () => ({ open: config.open, stay: config.stay, boot: app.isPackaged && app.getLoginItemSettings({ args: ['--hidden'] }).openAtLogin, installed: app.isPackaged, version: app.getVersion() });
const ours = e => !!url && e.senderFrame?.url.startsWith(`${url}/`) && [win, ...more].some(w => w && !w.isDestroyed() && e.senderFrame === w.webContents.mainFrame);
ipcMain.handle('prefs', (e, v) => {
  if (!ours(e)) throw new Error('不认得的页面');
  if (v && typeof v === 'object') { if (v.open === 'window' || v.open === 'browser') keep({ open: v.open }); if (typeof v.stay === 'boolean') keep({ stay: v.stay }); if (v.lang === 'zh' || v.lang === 'en') keep({ lang: v.lang }); if (typeof v.boot === 'boolean' && app.isPackaged) app.setLoginItemSettings({ openAtLogin: v.boot, args: ['--hidden'] }); menu(); }
  return prefs();
});
ipcMain.on('folder', e => { if (!ours(e)) return; const to = join(DATA, 'backup', 'auto'); mkdirSync(to, { recursive: true }); void shell.openPath(to); });
ipcMain.on('quit', e => { if (ours(e)) app.quit(); });

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (url) void openUsual(); });
  app.on('window-all-closed', () => { /* 留在托盘里 */ });
  app.on('before-quit', e => { if (leaving && !server) return; leaving = true; if (server) { e.preventDefault(); void stopServer().then(() => app.quit()); } });
  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null); nativeTheme.themeSource = 'dark'; mkdirSync(HOME, { recursive: true });
    startUpdates(); await startServer(); setInterval(() => void watchProxy(), 10_000); tray = new Tray(join(HERE, 'icon.ico')); tray.setToolTip('OpenMarket'); tray.on('click', () => void openUsual()); menu(); const quiet = process.argv.includes('--hidden') || config.tuck; if (config.tuck) keep({ tuck: false }); if (!quiet) await openUsual();
  }).catch(fail);
}
