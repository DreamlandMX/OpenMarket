import { useEffect, useRef, useState, type ComponentProps, type ReactElement, type ReactNode } from 'react';
import { sayVersion, type Instrument, type SymbolId } from '@om/shared';
import { feed, useFeedState } from '../../../web/src/lib/feed.ts';
import { PROVIDER_LABEL, STATUS_LABEL } from '../../../web/src/lib/labels.ts';
import { useSyncState } from '../../../web/src/lib/me.ts';
import { LANGS, savedLang } from '../../../web/src/lib/words.ts';
import { LangPick } from '../../../web/src/panels/LangPick.tsx';
import type { TopBar } from '../../../web/src/panels/TopBar.tsx';
import { Icon, type IconName } from '../../../web/src/ui/Icon.tsx';
import { TickPrice } from '../../../web/src/ui/TickPrice.tsx';
import { useBox } from '../box.ts';
import { engine } from '../bridge.ts';
import { apple, checks, LABELS, report, runChecks, running, standalone } from '../checks.ts';
import { allowed, askNotice, setTicking, ticking } from '../sound.ts';
import { APK, saveBlob, shell } from '../apk.ts';
import { askFree, free, idle, watching, watchOff, watchOn } from '../keepwatch.ts';
import { setThrifty, thrifty } from '../thrifty.ts';
import { buzzing, canBuzz, crossing, setBuzzing, setCrossing, shakes } from '../haptics.ts';
import { canPush, pushing, pushOff, pushOn, pushTry } from '../push.ts';
import { Mine } from './Mine.tsx';
import { KeysPage } from './Keys.tsx';
import { allNames, type Names } from './names.ts';
import { readSize, setSize, SIZES } from './uiSize.ts';
import { useShown } from './shown.ts';
import { desk, go, run } from './state.ts';
import { Choice, Line, Sheet, Switch } from './ui.tsx';

type Deep = 'look' | 'notice' | 'feel' | 'store' | 'feeds' | 'keys' | 'about' | 'install' | 'checks' | 'rights';
/** 今天那三格：名字，和依次试哪几个品种 */
const TODAY: readonly (readonly [string, readonly SymbolId[]])[] = [['标普 500', ['bitget:SP500USDT', 'hl:xyz:SP500']], ['黄金', ['bitget:XAUUSDT', 'hl:xyz:GOLD']], ['比特币', ['binance:BTCUSDT', 'bitget:BTCUSDT', 'hl:BTC']]];

/** “更多”页：不属于某一张图的功能都在这里。首页只留一行一项，开关和说明在下一层 */
export function More({ view, set, menu }: ComponentProps<typeof TopBar>) {
  const { providers } = useFeedState(), notice = useBox(allowed), feel = useBox(buzzing), cross = useBox(crossing), ticks = useBox(ticking), away = useBox(pushing), back = useBox(watching), thrift = useBox(thrifty), [deep, setDeep] = useState<Deep | null>(null), [used, setUsed] = useState(''), [fromPc, setFromPc] = useState(0), sync = useSyncState(), synced = sync.on;
  const own = (menu as ReactElement<{ onSync: () => void; onUpdate: () => void }>).props, shut = () => setDeep(null), /** 先关掉这一层，再去做 */ off = (f: () => void) => () => { shut(); f(); };
  useEffect(() => { void engine.fromPc().then(setFromPc, () => {}); }, [synced, sync.last]);
  useEffect(() => { void navigator.storage?.estimate?.().then(e => setUsed(`${((e.usage ?? 0) / 1e6).toFixed(1)} MB`)); }, []);
  const feeds = Object.entries(providers), down = feeds.filter(([, s]) => s !== 'live'), feedsNow = !feeds.length ? '正在连接' : !down.length ? `${feeds.length} 家正常` : down.length === 1 ? `${PROVIDER_LABEL[down[0]![0]] ?? down[0]![0]} 连不上` : `${down.length} 家连不上`;
  const noticeNow = notice === 'denied' ? '没允许通知' : notice === 'none' ? apple && !standalone() ? '先添加到主屏幕' : '不支持' : notice === 'default' ? '还没允许' : away && !synced ? '同步断开了' : back ? '后台盯盘中' : '已开';
  return <section className="ph-page ph-home" aria-label="更多"><h1 className="ph-sr">更多</h1>
    {!standalone() && <a className="ph-seek ph-intro" href={savedLang() === 'en' ? 'home/en/' : 'home/'}><img src="icon-192.png" alt="" width={20} height={20} />介绍页</a>}
    <button type="button" className="ph-seek" aria-label="搜功能" onClick={() => run('find')}><Icon name="search" /></button>
    <Mine sync={sync} onSync={own.onSync} />
    {!standalone() && <Warn icon="full" name="添加到主屏幕" note={apple ? '从图标打开才能收到提醒' : '打开更快，也没有地址栏'} onClick={() => setDeep('install')} />}
    {notice === 'denied' && <Warn icon="bell" name="系统通知被关掉了" note="提醒到了也收不到，点这里看怎么打开" onClick={() => setDeep('notice')} />}
    <h3>今天<small>24 小时涨跌</small></h3><Today />
    <h3>工具</h3><div className="ph-card ph-kit"><Kit icon="filter" name="筛选器" onClick={() => run('screen')} /><Kit icon="memo" name="交易日记" onClick={() => run('journal')} /><Kit icon="calendar" name="财经日历" onClick={() => go('dues')} /><Kit icon="line" name="国债收益率" onClick={() => run('yields')} /><Kit icon="axes" name="期权链" onClick={() => run('options')} /><Kit icon="full" name="自选整页" onClick={() => run('widelist')} /><Kit icon="code" name="写指标" onClick={() => { go('chart'); run('pine'); }} /></div>
    <h3>设置</h3><div className="ph-card"><Row icon="moon" name="外观和语言" now={<>{view.theme === 'light' ? '浅色' : '深色'} · {LANGS[savedLang()]}</>} onClick={() => setDeep('look')} /><Row icon="bell" name="提醒和通知" now={noticeNow} onClick={() => setDeep('notice')} /><Row icon="speaker" name="震动和声音" now={canBuzz && feel || ticks ? '已开' : '已关'} onClick={() => setDeep('feel')} /><Row icon="settings" name="图表设置" onClick={() => run('setup')} /><Row icon="save" name="备份和空间" now={used} onClick={() => setDeep('store')} /><Row icon="globe" name="行情和流量" now={thrift ? '省流量' : feedsNow} good={!thrift && feeds.length > 0 && !down.length} onClick={() => setDeep('feeds')} /><Row icon="chart" name="数据密钥" onClick={() => setDeep('keys')} /></div>
    <div className="ph-card ph-last"><Row icon="update" name="检查更新" onClick={own.onUpdate} /><Row icon="details" name="关于 OpenMarket" onClick={() => setDeep('about')} /></div>
    {deep === 'look' && <Layer title="外观和语言" onClose={shut}><div className="ph-card"><Choice name="颜色" value={view.theme} all={[['dark', '深色'], ['light', '浅色']]} set={theme => set({ theme })} /><Choice name="涨跌" value={view.updown} all={[['green', '绿涨红跌'], ['red', '红涨绿跌']]} set={updown => set({ updown })} /><Letters /><div className="ph-line"><span>语言</span><LangPick /></div></div></Layer>}
    {deep === 'notice' && <Layer title="提醒和通知" onClose={shut}>{notice === 'denied' && <p className="ph-note">系统通知被关掉了。{apple ? '到手机的“设置”，点“通知”，找到 OpenMarket，打开“允许通知”。' : '按住 OpenMarket 的图标，点“应用信息”，再打开“通知”。用浏览器打开的，到浏览器的网站设置里允许。'}</p>}<div className="ph-card">{APK ? <Watching /> : <Away synced={synced} onSync={off(own.onSync)} />}{APK && notice === 'denied' && <Line icon="bell" name="打开系统通知" note="到手机的设置里允许" onClick={() => void shell('noticeSettings')} />}{notice === 'default' && <Line icon="bell" name="允许系统通知" note="切到别的软件时也能看到，要让 OpenMarket 留在后台" onClick={() => void askNotice()} />}<Line icon="speaker" name="提醒音量和弹出卡片" onClick={off(() => run('alertset'))} /><Line icon="globe" name="发到 Telegram、Discord 等" onClick={off(() => run('away'))} /></div></Layer>}
    {deep === 'feel' && <Layer title="震动和声音" onClose={shut}><div className="ph-card">{canBuzz && <Switch name="滑动时震动" note="换品种、换周期时，滑过一格轻轻震一下" on={feel} set={() => setBuzzing(!feel)} />}{canBuzz && feel && <Switch name="看价和画线时震动" note={shakes ? '按住图看价，每过一根 K 线震一下；画线吸到开高低收时也震' : '按住图看价和画线吸附时也震。苹果手机上还在试用，图不好拖的话请关掉'} on={cross} set={() => setCrossing(!cross)} />}<Switch name="滑动时有轻响" note="跟着手机的静音开关" on={ticks} set={() => setTicking(!ticks)} /></div></Layer>}
    {deep === 'store' && <Layer title="备份和空间" onClose={shut}><div className="ph-card"><Line icon="save" name="备份和恢复" onClick={off(() => run('backup'))} /><Line icon="disk" name="占用空间" note={used} onClick={off(() => run('disk'))} /></div></Layer>}
    {deep === 'feeds' && <Layer title="行情和流量" onClose={shut}><div className="ph-card"><Switch name="省流量" note="列表里的价格每 10 秒更新一次，图上的 K 线和提醒照样实时" on={thrift} set={() => setThrifty(!thrift)} /></div><h3>行情来源</h3><div className="ph-card">{feeds.map(([p, s]) => <div key={p} className="ph-line"><span>{PROVIDER_LABEL[p] ?? p}</span><small className={s === 'live' ? 'up' : ''}>{STATUS_LABEL[s]}</small></div>)}</div>
      <p className="ph-note">没有标“正股”的美股，价格来自交易所的永续合约，不是美股交易所的正式报价，两者可能有差别。{!APK && 'MEXC 和 Coinbase 合约不让手机网页读取，只在电脑和安卓安装包里有。'}</p><p className="ph-note">{APK ? '国债、财报和经济数据由这台手机直接去取。取不到时，用电脑同步过来的。' : fromPc ? '国债、财报和经济数据由电脑取好送过来。' : '国债、财报和经济数据，有些网站不让手机网页读取。和电脑同步以后，由电脑取好送过来。'}</p></Layer>}
    {deep === 'keys' && <Layer title="数据密钥" onClose={shut}><KeysPage onSync={off(own.onSync)} /></Layer>}
    {deep === 'about' && <Layer title="关于 OpenMarket" onClose={shut}><div className="ph-card"><Version onChecks={() => { setDeep('checks'); if (checks.get().size < 2) void runChecks(); }} /><Line name="下载源码" onClick={() => { if (APK) void fetch('source.zip').then(r => r.blob()).then(b => saveBlob(b, 'OpenMarket-source.zip')); else location.href = 'source.zip'; }} /><Line name="开源授权" onClick={() => { if (APK) setDeep('rights'); else window.open('licenses.txt', '_blank', 'noreferrer'); }} /></div>
      <p className="ph-note">{synced ? '自选、画线和提醒存在你自己的设备上，加密以后经过中转同步。' : '自选、画线和提醒只存在这台手机里。'}没有账号，也不收集使用数据。{APK ? '卸载 OpenMarket，这台手机里的数据会一起删掉。' : '从主屏幕删掉 OpenMarket，这台手机里的数据会一起删掉。'}</p><p className="ph-note">这里的内容只供查看，不是投资建议。</p></Layer>}
    {deep === 'install' && <Layer title="添加到主屏幕" onClose={shut}><p className="ph-how">{apple ? '在 Safari 里点“分享”，再点“添加到主屏幕”。以后从桌面图标打开，没有地址栏。主屏幕版的自选要重新设置。' : '在浏览器菜单里点“安装应用”或“添加到主屏幕”，以后从桌面图标打开。'}</p></Layer>}
    {deep === 'rights' && <Rights onClose={shut} />}
    {deep === 'checks' && <Checks onClose={shut} />}</section>;
}
function Letters() { const [now, set] = useState(readSize), all = Object.entries(SIZES).sort((a, b) => Number(a[0]) - Number(b[0])); return <Choice name="字体大小" value={String(now)} all={all} set={v => { setSize(Number(v)); set(Number(v)); }} />; }
/** 连点五下版本号，打开给开发用的真机检查 */
function Version({ onChecks }: { onChecks: () => void }) { const taps = useRef(0); return <div className="ph-line" onClick={() => { if (++taps.current < 5) return; taps.current = 0; onChecks(); }}><span>版本</span><small>{sayVersion(__VERSION__)}</small></div>; }
const Layer = ({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) => <Sheet title={title} onClose={onClose}><div className="ph-scroll">{children}</div></Sheet>;
/** 首页的一行，右边是现在的状态 */
const Row = ({ icon, name, now, good, onClick }: { icon: IconName; name: string; now?: ReactNode; good?: boolean; onClick: () => void }) => <button type="button" className="ph-row1" onClick={onClick}><Icon name={icon} /><span>{name}</span>{now && <small className={good ? 'up' : ''}>{now}</small>}<Icon name="right" /></button>;
const Kit = ({ icon, name, onClick }: { icon: IconName; name: string; onClick: () => void }) => <button type="button" onClick={onClick}><i><Icon name={icon} /></i><span>{name}</span></button>;
/** 有问题时才出现的提示 */
const Warn = ({ icon, name, note, onClick }: { icon: IconName; name: string; note: string; onClick: () => void }) => <button type="button" className="ph-card ph-warn" onClick={onClick}><Icon name={icon} /><span><b>{name}</b><small>{note}</small></span><Icon name="right" /></button>;

/** 标普、黄金、比特币的现价，和今日概览 */
function Today() {
  const [names, setNames] = useState<Names>(), [late, setLate] = useState(false);
  useEffect(() => { let on = true; const load = () => void allNames().then(m => { if (on) setNames(m); }, () => {}); load(); const t = setTimeout(() => setLate(true), 8000), off = feed.changed.on(({ what }) => { if (what === 'instruments' || what === 'all') load(); }); return () => { on = false; clearTimeout(t); off(); }; }, []);
  return <div className="ph-card"><div className="ph-three">{TODAY.map(([name, ids]) => { const i = ids.map(id => names?.get(id)).find(x => x); return i ? <Price key={i.id} name={name} i={i} late={late} /> : <div key={name} className="ph-one"><small>{name}</small><b>{late ? '暂无' : '—'}</b></div>; })}</div><button type="button" className="ph-over" onClick={() => run('today')}>今日概览：自选涨跌、数据和财报<Icon name="right" /></button></div>;
}
function Price({ name, i, late }: { name: string; i: Instrument; late: boolean }) {
  const { q, text, tone } = useShown(i), digits = Math.min(i.pricePrecision, q && q.last >= 10_000 ? 0 : 1);
  return <button type="button" className="ph-one" onClick={() => { go('chart'); desk.top!.set({ symbol: i.id }); }}><small>{name}</small><b>{q ? <TickPrice value={q.last} digits={digits} /> : late ? '暂无' : '—'}</b>{q && <em className={tone}>{text}</em>}</button>;
}
/** 手机关着也提醒，由电脑来送 */
function Away({ synced, onSync }: { synced: boolean; onSync: () => void }) {
  const on = useBox(pushing), notice = useBox(allowed), [busy, setBusy] = useState(false), [said, setSaid] = useState(''), name = '手机关着也提醒';
  const act = (f: () => Promise<void>, done = '') => { if (busy) return; setBusy(true); setSaid(''); f().then(() => setSaid(done), e => setSaid((e as Error).message)).finally(() => setBusy(false)); };
  if (!canPush) return <Line icon="bell" name={name} note={apple && !standalone() ? '先添加到主屏幕，再从桌面图标打开，就能开' : '这个浏览器不支持'} off onClick={() => {}} />;
  if (!synced && !on) return <Line icon="bell" name={name} note="要先和电脑配对同步，由电脑来送。点这里去配对" onClick={onSync} />;
  return <><Switch name={name} note={said || (busy ? '正在设置' : notice === 'denied' ? '通知被关掉了，请到手机的设置里打开 OpenMarket 的通知' : on ? synced ? '电脑开着、OpenMarket 在运行就会送到' : '同步断开了，重新配对以后才能收到' : '电脑开着、OpenMarket 在运行时，由它来送')} on={on} set={() => act(on ? pushOff : pushOn)} />
    {on && synced && <Line icon="bell" name="试一下" note="电脑收到后，过几秒这台手机会弹出一条" off={busy} onClick={() => act(pushTry, '已经告诉电脑了，几秒内会弹出来')} />}</>;
}
/** 安卓版：锁屏以后手机自己接着看 */
function Watching() {
  const on = useBox(watching), rest = useBox(idle), eased = useBox(free), [busy, setBusy] = useState(false), [said, setSaid] = useState(''), act = (f: () => Promise<void>) => { if (busy) return; setBusy(true); setSaid(''); f().catch(e => setSaid((e as Error).message)).finally(() => setBusy(false)); };
  return <><Switch name="后台盯盘（测试中）" note={said || (on ? rest ? '现在没有开着的提醒，先歇着。有了提醒会自己开始' : '锁屏、切到别的软件，提醒也照样看。通知栏会一直有一条，说现在的情况' : '打开后，锁屏、切到别的软件，提醒也照样看。会更费电。从最近任务里划掉 OpenMarket，它就会停')} on={on} set={() => act(on ? watchOff : watchOn)} />
    {on && !eased && <Line icon="settings" name="让系统别关掉它" note="系统为了省电可能会停掉后台盯盘。点这里，再选“允许”" off={busy} onClick={() => act(askFree)} />}
    {on && <p className="ph-note ph-own-note">有的手机（比如一加）还会另外关掉后台。如果收到“后台盯盘停了”，在系统设置里搜“电池优化”，找到 OpenMarket，选“不优化”。系统可能会自己改回去，停了就再看一眼。从最近任务里划掉 OpenMarket，盯盘也会停。</p>}</>;
}
function Rights({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState(''); useEffect(() => { void fetch('licenses.txt').then(r => r.text()).then(setText, () => setText('没有读出来')); }, []);
  return <Sheet title="开源授权" onClose={onClose} tall><div className="ph-scroll"><pre className="ph-rights">{text}</pre></div></Sheet>;
}
function Checks({ onClose }: { onClose: () => void }) {
  const all = useBox(checks), busy = useBox(running), [said, setSaid] = useState('复制结果'), copy = () => navigator.clipboard.writeText(report()).then(() => setSaid('已复制'), () => setSaid('复制不了，请截图'));
  return <Sheet title="真机检查" onClose={onClose} tall><div className="ph-scroll"><ul className="ph-checks">{[...all].map(([name, c]) => <li key={name}><b>{name}</b><span className={c.state === 'ok' ? 'up' : c.state === 'bad' ? 'bad' : ''}>{LABELS[c.state]}</span>{c.text && <small>{c.text}</small>}</li>)}</ul></div><div className="ph-foot ph-pair"><button type="button" className="ph-second" disabled={busy} onClick={() => void runChecks()}>{busy ? '检查中' : '重新检查'}</button><button type="button" className="ph-main" onClick={() => void copy()}>{said}</button></div></Sheet>;
}
