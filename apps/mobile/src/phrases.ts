/** 电脑版里只对电脑说得通的句子，打包时换成手机上的说法：原来的中文、手机上的中文、英文。原句改了，测试会提醒 */
export const PHRASES: readonly (readonly [string, string, string])[] = [
  ['还没有提醒。点加号新建，条件满足时会弹出桌面通知，网页关掉也有效。', '还没有提醒。点加号新建。OpenMarket 开着时才会响，关掉期间错过的，下次打开会补上。', 'No alerts yet. Tap the plus to add one. Alerts go off while OpenMarket is open. Ones missed while it was closed are listed next time you open it.'],
  ["'桌面'", "'系统通知'", 'System'], ['"桌面通知"', '"系统通知"', 'System notification'], ['在屏幕右下角弹出，网页关掉也能收到。', '要先在“更多”里允许系统通知。想在 OpenMarket 关着时也收到，打开“手机关着也提醒”。', 'Allow notifications in More first. To get them while OpenMarket is closed, turn on Alerts while closed.'],
  ['放在这台电脑的数据文件夹里（data/backup/auto）', '放在这台手机的浏览器里', ''],
  ['备份文件已交给浏览器保存。换电脑、重装或手机丢了，用它就能找回来', '把这个文件留好。换手机、重装或手机丢了，用它就能找回来', 'Keep this file safe. Use it to get everything back on a new phone, after reinstalling, or if you lose this one'], ['换电脑或重装以后', '换手机或重装以后', 'On a new phone or after reinstalling'],
  ['鼠标停上去看内容', '点一下看内容', ''], ['在图上点右键恢复自动缩放', '在分析中心点“恢复缩放”', ''], ['真实成交会存在这台电脑上，看过的品种关掉图以后还会接着存 7 天', '真实成交会存在这台手机里，OpenMarket 开着时才会接着存', ''],
  ['这里算的是这台电脑上的数据文件夹，不含软件本身。', '这里算的是存在这台手机里的数据。', 'This counts the data stored on this phone.'], ['公布前发桌面通知', '公布前发通知', 'Notify before each release'],
  ['也可以按 Ctrl + V 粘贴，或者把图片拖到这里。', '从相册里选，或者直接拍一张。', 'Pick one from your photos, or take a new one.'],
  ['浏览器没让读剪贴板。直接按 Ctrl + V 也可以', '浏览器没让读剪贴板，请到 Pine 脚本里长按粘贴', 'The browser did not allow reading the clipboard. Open Pine scripts, then press and hold to paste'], ['也可以直接按 Ctrl + V。', '浏览器问能不能读剪贴板时，选允许。', 'Choose Allow when the browser asks to read the clipboard.'],
  ['除了桌面通知，还可以发到下面这些地方', '除了这台手机，还可以发到下面这些地方', ''], ['电脑要开着、OpenMarket 在运行才会发', 'OpenMarket 要开着才会发', ''], ['密码和令牌只存在这台电脑上', '密码和令牌只存在这台手机里', ''],
  ['链接已复制。只能在这台电脑上打开', '链接已复制，发给别人也能打开', 'Link copied. Anyone can open it'], ["'复制链接（本机用）'", "'复制链接'", 'Copy link'],
  ['在图上对着它点右键', '在图上点一下它，再从上面的按钮里改', ''], ["'依次单击，双击结束'", "'依次点，点完按“完成”'", 'Tap each point, then tap Done'], ["'依次单击至少 3 个角，双击结束'", "'依次点至少 3 个角，点完按“完成”'", 'Tap at least 3 corners, then tap Done'], ["'依次单击走势的转折点，双击结束'", "'依次点走势的转折点，点完按“完成”'", 'Tap each turning point, then tap Done'],
  ['在手机版的“更多”里点“扫码同步”，扫这个码', '在另一台手机的“更多”里点“扫码同步”，扫这个码', 'On another phone, open More, tap Scan to sync, then scan this code'], ['手机不能扫时，把配对码复制过去。', '电脑这类不能扫的，把配对码复制过去，粘贴在“设置”的“同步”里。', 'If a device cannot scan, copy the pairing code to it and paste it under Settings, Sync.'],
  ['坏的那份留在数据文件夹里，没有删。', '坏的那份也还留着，没有删。', 'The damaged copy is kept too.'],
  ['深浅色、窗口大小、正在看哪个标签页', '深浅色、正在看哪个标签页', ''],
];
/** 要等鼠标移上去才出现的按钮，手机上用不到，开关一起去掉 */
export const CUTS = [/* 手机上没有第二个窗口 */ "{ id: 'ownwin', name: '新开一个窗口', alias: '两个屏幕 独立 多窗口 window', run: openOwn }, ", /* 手机用系统的网络，没有自己的代理设置 */ '<button className="b text line" onClick={onNet}><Icon name="signal" />网络和代理</button>', "<h3>图上的按钮</h3>{check('tradeBtns', '左上角显示模拟卖出和买入')}{check('navBtns', '鼠标移到图的下边时，显示缩放和移动按钮')}{check('navStay', '缩放和移动按钮一直显示', !look.navBtns, '要先打开上面这一项')}{check('paneBtns', '鼠标移到指标那一格时，显示调整按钮')}", "{check('axisBtns', '鼠标移到价格轴时，显示自动和对数按钮')}"];
/** 美股时段的英文太长，自选的一格放不下，手机上用短的 */
const short = (v: string) => `{(document.documentElement.lang.startsWith('en') ? { pre: 'Pre', regular: 'Day', post: 'Post', night: 'Night', closed: 'Closed' }[${v}] : PHASE_LABEL[${v}])}`;
/** 不是文字的几处：数据表格一行要够手指点；手机第一次打开也显示引导 */
export const SIZES: readonly (readonly [string, string])[] = [/* 真的存好了才说存好了，说什么由 shell/picture.ts 定 */ [".then(() => setInfo(how === 'copy' ? '图片已复制，可以直接粘贴' : '图片已保存到浏览器的下载文件夹')", ".then(told => setInfo(how === 'copy' ? '图片已复制，可以直接粘贴' : String(told ?? ''))"], /* 一行三个小按钮太挤，编辑、复制和删除都收进一个有字的菜单 */ ['<button aria-label={`编辑 ${text}`} title="编辑" onClick={() => onEdit(a)}><Icon name="edit" /></button>', '<button aria-label="更多" onClick={() => setMenu({ id: a.id, x: 0, y: 0 })}><Icon name="dots" /></button>'], ['<button aria-label={`删除 ${text}`} title="删除" onClick={() => run(deleteAlert(a.id).then(() => onDropped?.(a)))}><Icon name="close" /></button>', ''], /* 第一次打开从最上面的股票看起，不滚到正在看的那个 */ ["document.querySelector('.side .wrow.on')?.scrollIntoView", "if (localStorage.getItem('om.phone.new') !== '1') document.querySelector('.side .wrow.on')?.scrollIntoView"], /* 网页读不到美国财政部，没有电脑送过来的就先看欧元区 */ ["useState<YieldArea[]>(['us'])", "useState<YieldArea[]>([localStorage.getItem('om.phone.yield') === 'eu' ? 'eu' : 'us'])"], ["HIDDEN = 'om.tablehidden', ROW = 28", "HIDDEN = 'om.tablehidden', ROW = 40"], ['need * 8 + 20', 'need * 8.5 + 20'], /* 默认的比特币来自 Binance。它的名单没取到时，先用别家的比特币顶上 */ ['byId.get(DEFAULT.symbol) ?? instruments[0]', "byId.get('bitget:BTCUSDT') ?? byId.get('hl:BTC') ?? byId.get(DEFAULT.symbol) ?? instruments[0]"], ["const NEW = localStorage.getItem('om.welcomed')", "const NEW = localStorage.getItem('om.phone.new') === '1' || localStorage.getItem('om.welcomed')"],
  ...['before.phase', 'now.phase'].map(v => [`<small className="part">{PHASE_LABEL[${v}]}`, `<small className="part">${short(v)}`] as const)];
const bare = (s: string) => /^(['"]).*\1$/.test(s) ? s.slice(1, -1) : s;
/** 只换半句的，英文也只换对应的半句 */
const PARTS: readonly (readonly [string, string])[] = [
  ['in this computer’s data folder (data/backup/auto)', 'in this phone’s browser'], ["in this computer's data folder (data/backup/auto)", 'in this phone’s browser'], ['Hover to see details', 'Tap to see details'], ['right-click the chart to restore auto scaling', 'tap Reset zoom in the analysis hub to restore auto scaling'],
  ['are saved on this computer and keep being saved for 7 days after you close the chart', 'are saved on this phone and keep being saved for 7 days after you close the chart, while OpenMarket is open'], ['Images stay on this computer', 'Images stay on this phone'],
  ['besides the desktop', 'besides this phone'], ['Your computer must be on with OpenMarket running', 'OpenMarket must be open'], ['Passwords and tokens stay on this computer', 'Passwords and tokens stay on this phone'], ['right-click it on the chart', 'tap it on the chart and use the buttons that appear'],
];
/** 只在安卓软件里再换的几句：在上面换完以后接着换 */
export const APK_PHRASES: readonly (readonly [string, string, string?, string?])[] = [
  ['OpenMarket 开着时才会响，关掉期间错过的，下次打开会补上。', 'OpenMarket 开着时才会响。想锁屏以后也响，到“更多”的“提醒和通知”里打开“后台盯盘”。', 'Alerts go off while OpenMarket is open. Ones missed while it was closed are listed next time you open it.', 'Alerts go off while OpenMarket is open. To get them with the screen locked, open More, then Notifications, and turn on Background watch.'],
  ['想在 OpenMarket 关着时也收到，打开“手机关着也提醒”。', '想锁屏以后也收到，打开“后台盯盘”。', 'To get them while OpenMarket is closed, turn on Alerts while closed.', 'To get them with the screen locked, turn on Background watch.'], ['放在这台手机的浏览器里', '放在这个软件的数据里', 'in this phone’s browser', 'in this app’s data'],
  /* 软件里的地址别人打不开 */ ['`${location.origin}${location.pathname}`', "'https://dreamlandmx.github.io/OpenMarket/'"],
];
export const change = (code: string, apk = false) => { for (const c of CUTS) code = code.replaceAll(c, ''); for (const [from, to] of SIZES) code = code.replaceAll(from, to); for (const [from, to] of PHRASES) code = code.replaceAll(from, to); if (apk) for (const [from, to] of APK_PHRASES) code = code.replaceAll(from, to); return code; };
/** 换过的句子的英文，键是手机上的整句中文 */
export function phoneWords(shared: Record<string, string>) {
  const out: Record<string, string> = Object.fromEntries(PHRASES.filter(p => p[2]).map(p => [bare(p[1]), p[2]]));
  for (const [key, v] of Object.entries(shared)) { let k = key, e = v; for (const [from, to, en] of PHRASES) if (!en) k = k.replace(bare(from), bare(to)); if (k === key) continue; for (const [from, to] of PARTS) e = e.replace(from, to); out[k] = e; }
  for (const [k, e] of Object.entries(out)) for (const [from, to, en, now] of APK_PHRASES) if (en && k.includes(from)) out[k.replace(from, to)] = e.replace(en, now!);
  return out;
}
