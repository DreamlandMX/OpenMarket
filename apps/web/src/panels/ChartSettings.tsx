import { DESK } from '../lib/desk.ts';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { readSize, setSize, SIZES } from '../lib/uiSize.ts';
import { HelpPage } from './HelpPage.tsx';
import { currentZone, DATE_FORMATS, sampleDay, setZone, useZone, zoneName, ZONES, type DateFormat, type Zone } from '../lib/dates.ts';
import { AREAS, BLOCKS, ROWS, SPANS, type Span } from '../chart/tpo.ts';
import { BACKINGS, colorIn, DIGITS, FOOT_ROWS, FOOT_SHOWS, MAX_RIGHT, ownColor, PADS, TEXT_SIZES, TITLES, USUAL, type Title, withColor, type ChartLook, type FootShow, type LookColor, type Skin, type Switch } from '../chart/look.ts';
import { PHASE_NOTE } from '../chart/Sessions.tsx';
import { useAside } from '../ui/aside.ts';
import { Check } from '../ui/Check.tsx';
import { ColorPick } from '../ui/ColorPick.tsx';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { playTone, putVolume, stopTone } from '../lib/api.ts';
import { app } from '../lib/desktop.ts';
import { AppPage } from './AppPage.tsx';
import { UpdatePage } from './Updates.tsx';
import { LangPick } from './LangPick.tsx';
import { lookBody, lookOf } from '../lib/templates.ts';
import { tabRow } from '../lib/shell.ts';
import { SyncPage } from './Sync.tsx';
import { BackupPage } from './Backups.tsx';
import { DiskPage } from './Disk.tsx';
import { NetPage } from './Net.tsx';
import { KeysPage } from './Keys.tsx';
import { OutsidePage } from './Outside.tsx';
import { TemplateMenu, type TemplateActions } from './TemplateMenu.tsx';

const PAGES = { candle: 'K 线', legend: '左上角', axis: '坐标和线', canvas: '画面', alerts: '提醒', away: '外部通知', events: '时段和事件', flow: '足迹和 TPO', app: '软件', keys: '数据密钥', net: '网络', update: '更新', sync: '同步', backup: '备份', disk: '占用空间', help: '怎么用' } as const;
const ICONS: Record<keyof typeof PAGES, IconName> = { candle: 'candle_solid', legend: 'list', axis: 'axes', canvas: 'pen', alerts: 'bell', away: 'globe', events: 'calendar', flow: 'flow', app: 'monitor', keys: 'chart', net: 'signal', update: 'update', sync: 'link', backup: 'save', disk: 'disk', help: 'comment' };
export type SettingsPage = keyof typeof PAGES;
/** 每一页管哪几项，“只恢复这一页”用。前面是选项，后面是颜色 */
const PARTS: Partial<Record<SettingsPage, [(keyof ChartLook)[], LookColor[]]>> = {
  candle: [['body', 'border', 'wick', 'prevColor'], ['up', 'down', 'upBorder', 'downBorder', 'upWick', 'downWick', 'volUp', 'volDown', 'area']],
  canvas: [['gradient', 'hgrid', 'vgrid', 'crossDash', 'mark', 'navBtns', 'navStay', 'paneBtns', 'tradeBtns', 'tabs', 'shades', 'toolNotes'], ['bg', 'bg2', 'hgrid', 'vgrid', 'cross', 'sep', 'mark']],
  events: [['phases', 'dayLines', 'reports', 'payouts', 'econ'], ['day']], alerts: [['alertLines', 'alertOff', 'popStay'], ['alert']],
  axis: [['digits', 'axisLeft', 'padTop', 'padBottom', 'axisBtns', 'plus', 'lastLine', 'lastTag', 'prevClose', 'prevTag', 'usLine', 'usTag', 'edgeLines', 'edgeTags', 'bidAsk', 'bidAskTags', 'valueNames', 'valueTags', 'lastName', 'countdown', 'spreadTags', 'highLow', 'date', 'hour12', 'rightBars', 'keepLeft', 'weekday', 'textSize'], ['prev', 'usClose', 'edge', 'bid', 'ask', 'text', 'axis']],
  flow: [['footRow', 'footShow', 'footPeak', 'footSum', 'tpoSpan', 'tpoBlock', 'tpoRows', 'tpoArea'], []],
  legend: [['legName', 'legTitle', 'legIcon', 'legKind', 'legPhase', 'legDay', 'legOhlc', 'legChange', 'legVolume', 'indName', 'indParams', 'indValues', 'legBack'], []],
};
/** 只把这一页的换回最初的样子 */
export function resetPage(look: ChartLook, page: SettingsPage): ChartLook {
  const p = PARTS[page]; if (!p) return look; let next = { ...look, ...Object.fromEntries(p[0].map(k => [k, k === 'mark' && DESK ? false : USUAL[k]])) } as ChartLook; for (const t of ['dark', 'light'] as const) for (const c of p[1]) next = withColor(next, t, c, null); return next;
}
/** 设置里能搜到的词，和它在哪一页 */
const FINDS: [SettingsPage, string[]][] = [
  ['candle', ['实体', '边框', '影线', '按前一根的收盘价上色', '成交量柱', '折线和面积图的线']], ['legend', ['名称和周期', '图标', '品种类型', '开市状态', '24 小时涨跌', '开高低收', '涨跌', '成交量', '参数', '数值', '文字底色']],
  ['axis', ['价格小数位', '价格轴', '锁定比例', '上方留白', '下方留白', '现价', '昨收', '美股收盘', '最高和最低', '买一和卖一', '指标', '收线倒计时', '标签挤在一起时自动错开', '时区', '日期写法', '时间写法', '右边留白', '日期前面带星期几', '坐标文字']],
  ['canvas', ['界面文字大小', '背景', '横网格线', '竖网格线', '十字线', '水印，图中间淡淡的品种名', '语言', '图上的按钮', '标签页', '按强弱分深浅，变弱时颜色变浅', '画图工具']], ['alerts', ['显示提醒线', '停用的提醒也画出来，用灰色', '提醒声音', '弹出的提醒卡片一直留着，点掉才收']],
  ['away', ['外部通知']], ['events', ['用底色标出盘前、盘后和夜盘', '每天之间画分隔线', '标出发布财报的日子', '标出除息日和拆股日', '标出美国的重要经济数据']], ['flow', ['成交量足迹图', 'TPO 图', '价值区']], ['sync', ['同步']], ['backup', ['导出备份', '从文件恢复', '自动备份']], ['disk', ['占用空间']], ['keys', ['数据密钥', '美股正股', '股票先用哪一家', '同步到我的手机']], ['update', ['更新']], ['help', ['怎么用']],
];
/** 说明太长时先写第一句，点了再看全部 */
function Note({ children }: { children: ReactNode }) {
  const [all, setAll] = useState(false), text = Array.isArray(children) ? children.join('') : String(children), m = /^([\s\S]{6,}?(?:。|\.\s))([\s\S]{12,})$/.exec(text);
  return <p className="note">{all || !m ? text : m[1]}{m && <button type="button" className="textlink" aria-expanded={all} onClick={() => setAll(!all)}>{all ? '收起' : '说明'}</button>}</p>;
}
/** 改了马上生效，关掉就留着。改错了点“撤销这次的改动” */
export function ChartSettings({ first, volume, onRestore, skin, templates, onChange, lock, noLock, onSave, onClose, onKeys }: { /** 看快捷键 */ onKeys: () => void; first: SettingsPage; /** 现在的提醒音量 */ volume: number; onRestore: (from: string | { file: unknown }) => Promise<void>; skin: Skin; templates: TemplateActions; onChange: (l: ChartLook) => void; /** 选中的那张图锁定的价格和时间比例 */ lock: number | null; /** 对比品种时不能锁 */ noLock: boolean; onSave: (lock: number | null) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), [page, setPage] = useState(first), { look, theme } = skin; useAside(dialog, true);
  const [began] = useState(look), [asking, setAsking] = useState(false), [find, setFind] = useState(''), lit = useRef('');
  const [ratio, setRatio] = useState(lock);
  const [size, resize] = useState(readSize), zone = useZone(), [was] = useState(currentZone), [loudness, setLoudness] = useState(volume), [heard, setHeard] = useState<string>(), playing = useRef(false);
  const hear = () => { if (playing.current) return void stopTone().catch(() => {}); playing.current = true; setHeard(''); playTone('chime', 3, loudness).then(r => setHeard(r.error || undefined), e => setHeard((e as Error).message)).finally(() => { playing.current = false; }); };
  const left = () => { if (playing.current) void stopTone().catch(() => {}); onSave(ratio); onClose(); }, loud = (n: number) => { putVolume(n).then(() => setHeard(undefined), e => setHeard(`音量没有保存：${(e as Error).message}`)); }, undo = () => { onChange(began); setRatio(lock); setZone(was); setAsking(false); if (loudness !== volume) { setLoudness(volume); loud(volume); } }, changed = JSON.stringify(look) !== JSON.stringify(began) || ratio !== lock || loudness !== volume || zone !== was;
  /** 跳到搜到的那一项，亮一下 */
  const jump = (p: SettingsPage, name: string) => { setPage(p); setFind(''); lit.current = name; };
  useEffect(() => { const name = lit.current; if (!name) return; lit.current = ''; const el = [...dialog.current!.querySelectorAll<HTMLElement>('.lpage .lname,.lpage h3,.lpage .check,.lpage button')].find(x => x.textContent?.includes(name)), row = el?.closest<HTMLElement>('.lline') ?? el; if (!row) return; row.scrollIntoView({ block: 'center' }); row.classList.add('lit'); const t = setTimeout(() => row.classList.remove('lit'), 1600); return () => clearTimeout(t); }, [page, find]);
  const wants = find.trim().toLowerCase(), hits = wants ? FINDS.flatMap(([p, all]) => all.filter(n => `${n} ${PAGES[p]}`.toLowerCase().includes(wants)).map(n => [p, n] as const)) : [];
  const put = (v: Partial<ChartLook>) => onChange({ ...look, ...v }), close = () => dialog.current!.close();
  const check = (k: Switch, name: string, off = false, why = '') => <Check on={look[k]} name={name} off={off} why={why} onClick={() => put({ [k]: !look[k] })} />;
  const color = (k: LookColor, label: string) => <ColorPick label={label} value={look.colors[theme][k]} own={ownColor(look.colors[theme], k)} onPick={c => onChange(withColor(look, theme, k, c))} />;
  const pair = (k: 'body' | 'border' | 'wick', name: string, up: LookColor, down: LookColor) => <Line name={check(k, name)}><small>涨</small>{color(up, `${name}，涨的颜色`)}<small>跌</small>{color(down, `${name}，跌的颜色`)}</Line>;
  /** 一样东西显示成线、标签，还是都要。现价没有单独的颜色 */
  const both = (name: string, l: Switch, t: Switch, ...colors: LookColor[]) => <Line name={name}><select aria-label={`${name}，显示成什么`} value={`${+look[l]}${+look[t]}`} onChange={e => put({ [l]: e.target.value[0] === '1', [t]: e.target.value[1] === '1' })}><option value="00">不显示</option><option value="01">标签</option><option value="10">线</option><option value="11">标签和线</option></select>{colors.map(c => <span key={c}>{color(c, c === 'ask' ? '卖一的颜色' : c === 'bid' ? '买一的颜色' : `${name}的颜色`)}</span>)}</Line>;
  return <dialog ref={dialog} className="small looks" aria-label="设置" onClose={left}>
    <div className="dh"><h2>设置</h2><button className="b ic" aria-label="关闭" title="关闭，改过的已经存好" onClick={close}><Icon name="close" /></button></div>
    <div className="lbody">
      <nav aria-label="设置分类"><input type="search" aria-label="搜设置" placeholder="搜设置" value={find} onChange={e => setFind(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && hits[0]) jump(...hits[0]); }} />{(Object.keys(PAGES) as SettingsPage[]).filter(k => k === 'app' ? app : k !== 'net' || document.documentElement.dataset.shell === 'web').map(k => <button key={k} className={k === page ? 'on' : ''} aria-current={k === page || undefined} onClick={() => setPage(k)}><Icon name={ICONS[k]} />{PAGES[k]}</button>)}</nav>
      <div className="lpage">
        {wants ? hits.length ? <div className="lfinds">{hits.map(([p, n]) => <button key={`${p} ${n}`} onClick={() => jump(p, n)}><Icon name={ICONS[p]} /><span>{n}<small>{PAGES[p]}</small></span></button>)}</div> : <p className="note">没有找到。换个词试试，或者关掉这里按 Ctrl + K 搜功能。</p> : <>
        {page === 'candle' && <>
          {pair('body', '实体', 'up', 'down')}{pair('border', '边框', 'upBorder', 'downBorder')}{pair('wick', '影线', 'upWick', 'downWick')}
          {check('prevColor', '按前一根的收盘价上色')}
          <Note>不选时，收盘价高于自己的开盘价算涨。选了以后，高于前一根的收盘价才算涨，成交量柱和现价标签也跟着变。Bitget 的开盘价总是等于前一根的收盘价，选了也看不出变化，平均 K 线除外。</Note>
          <Note>三个开关管实心、平均、成交量 K 线，还有砖形图、三线反转和等幅图。空心 K 线总有边框，其他图形用实体的颜色。没单独选颜色时，边框和影线跟着实体。</Note>
          <Line name="成交量柱"><small>涨</small>{color('volUp', '成交量柱，涨的颜色')}<small>跌</small>{color('volDown', '成交量柱，跌的颜色')}</Line>
          <Line name="折线和面积图的线">{color('area', '折线和面积图的线，颜色')}</Line>
        </>}
        {page === 'canvas' && <>
          <Line name="背景"><Two label="背景" value={look.gradient} options={['纯色', '渐变']} onPick={gradient => put({ gradient })} />{color('bg', look.gradient ? '背景上方的颜色' : '背景颜色')}{look.gradient && color('bg2', '背景下方的颜色')}</Line>
          <Line name={check('hgrid', '横网格线')}>{color('hgrid', '横网格线颜色')}</Line><Line name={check('vgrid', '竖网格线')}>{color('vgrid', '竖网格线颜色')}</Line>
          <Line name="十字线"><Two label="十字线" value={look.crossDash} options={['实线', '虚线']} onPick={crossDash => put({ crossDash })} />{color('cross', '十字线颜色')}</Line>
          <Line name="格子之间的分隔线">{color('sep', '格子之间的分隔线颜色')}</Line>
          <Line name={check('mark', '水印，图中间淡淡的品种名')}>{color('mark', '水印颜色')}</Line>
          <Line name="语言"><LangPick /></Line><Line name="界面文字大小"><select aria-label="界面文字大小" value={size} onChange={e => { setSize(+e.target.value); resize(+e.target.value); }}>{Object.entries(SIZES).sort(([a], [b]) => +a - +b).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Line>
          <h3>图上的按钮</h3>{check('tradeBtns', '左上角显示模拟卖出和买入')}{check('navBtns', '鼠标移到图的下边时，显示缩放和移动按钮')}{check('navStay', '缩放和移动按钮一直显示', !look.navBtns, '要先打开上面这一项')}{check('paneBtns', '鼠标移到指标那一格时，显示调整按钮')}
          {tabRow && <><h3>标签页</h3>{check('tabs', '最上面显示一排标签页，关掉后还能用快捷键切换')}</>}
          <h3>指标</h3>{check('shades', '按强弱分深浅，变弱时颜色变浅')}
          <h3>画图工具</h3>{check('toolNotes', '显示每个画图工具的用途，嫌多就关掉')}
          <Note>深色和浅色主题的颜色分开保存，现在改的是{theme === 'dark' ? '深色' : '浅色'}主题。</Note>
        </>}
        {page === 'events' && <>
          {check('phases', '用底色标出盘前、盘后和夜盘')}<Line name={check('dayLines', '每天之间画分隔线')}>{color('day', '每天的分隔线颜色')}</Line>{check('reports', '标出发布财报的日子')}{check('payouts', '标出除息日和拆股日')}{check('econ', '标出美国的重要经济数据')}
          <Note>底色只用在美股、4 小时以内的周期：{PHASE_NOTE}。每天的分隔线用在一天以内的周期，按“坐标”里选的时区分。</Note>
          <Note>时间轴上方的小圆圈：财是财报，息是除息，拆是拆股，只有美股有；宏是议息会议、CPI、非农、GDP 这类重要数据，4 小时以内的周期才标，还没公布的标在右边空白处。鼠标停上去看内容。除息和拆股只有已经公布过的，来自雅虎财经。</Note>
        </>}
        {page === 'alerts' && <>
          <h3>图上的提醒线</h3>
          <Line name={check('alertLines', '显示提醒线')}>{color('alert', '提醒线颜色')}</Line>{check('alertOff', '停用的提醒也画出来，用灰色', !look.alertLines, '要先显示提醒线')}
          <h3>通知</h3>
          <div className="lline volume"><div className="lname">提醒声音</div><Icon name="speaker" /><input type="range" min="0" max="100" step="10" aria-label="提醒声音多大" aria-valuetext={loudness ? `${loudness}%` : '静音'} value={loudness} onChange={e => setLoudness(+e.target.value)} onPointerUp={() => loud(loudness)} onKeyUp={() => loud(loudness)} /><small>{loudness ? `${loudness}%` : '静音'}</small><button className="b text" disabled={!loudness} onClick={hear}>{heard === '' ? '停止' : '试听'}</button></div>
          {heard && <p className="note bad" role="alert">{heard}</p>}
          {check('popStay', '弹出的提醒卡片一直留着，点掉才收')}
          <Note>音量管所有提醒，页面关着时也一样。弹出的卡片平时过一会儿自己收起。每条提醒要不要弹出、响哪种声音，在那条提醒的“通知”里选。</Note>
        </>}
        {page === 'away' && <OutsidePage />}
        {page === 'app' && <AppPage />}{page === 'net' && <NetPage />}{page === 'keys' && <KeysPage onSync={() => setPage('sync')} />}{page === 'update' && <UpdatePage />}{page === 'sync' && <SyncPage />}
        {page === 'axis' && <>
          <h3>价格轴</h3>
          <Line name="价格小数位"><select aria-label="价格小数位" value={look.digits ?? ''} onChange={e => put({ digits: e.target.value === '' ? null : +e.target.value })}><option value="">自动，按品种</option>{DIGITS.map(n => <option key={n} value={n}>{n ? `${n} 位` : '不要小数'}</option>)}</select></Line>
          <Line name="价格轴"><Two label="价格轴" value={look.axisLeft} options={['右边', '左边']} onPick={axisLeft => put({ axisLeft })} /></Line>
          <Line name="锁定比例"><RatioBox value={ratio} off={noLock} onPick={setRatio} /></Line>
          {([['padTop', '上方留白'], ['padBottom', '下方留白']] as const).map(([k, name]) => <Line key={k} name={name}><select aria-label={name} value={look[k] ?? ''} onChange={e => put({ [k]: e.target.value === '' ? null : +e.target.value })}><option value="">自动</option>{PADS.map(n => <option key={n} value={n}>{n}%</option>)}</select></Line>)}
          {check('axisBtns', '鼠标移到价格轴时，显示自动和对数按钮')}{check('plus', '价格轴旁的加号')}
          <Note>上下留白是 K 线离上下边多远，上方选自动会让开左上角的文字。拖过价格轴的图不受影响，在图上点右键恢复自动缩放。锁定比例是一根 K 线的宽度对应多少价格，只管选中的这张图，空着就是不锁。对比品种时不能锁。</Note>
          <h3>价格标签和线</h3>
          {both('现价', 'lastLine', 'lastTag')}{both('昨收', 'prevClose', 'prevTag', 'prev')}{both('美股收盘', 'usLine', 'usTag', 'usClose')}{both('最高和最低', 'edgeLines', 'edgeTags', 'edge')}{both('买一和卖一', 'bidAsk', 'bidAskTags', 'bid', 'ask')}
          <Line name="指标"><select aria-label="指标的标签" value={`${+look.valueNames}${+look.valueTags}`} onChange={e => put({ valueNames: e.target.value[0] === '1', valueTags: e.target.value[1] === '1' })}><option value="00">不显示</option><option value="10">名称</option><option value="01">数值</option><option value="11">名称和数值</option></select></Line>
          {check('lastName', '现价标签上写品种代码', !look.lastTag, '代码写在现价标签上面，要先显示现价标签')}{check('countdown', '收线倒计时', !look.lastTag, '倒计时写在现价标签下面，要先显示现价标签')}{check('spreadTags', '标签挤在一起时自动错开')}{check('highLow', '在 K 线上标出画面内的最高价和最低价')}
          <Note>现价线的颜色跟着 K 线涨跌。昨收是上一根日线的收盘价，日线从 UTC 零点算。美股收盘是上次美股收盘那一刻的合约价，只有美股有，盘中不显示。买一价和卖一价来自实时盘口，比值和价差没有。这三样回放时都不显示。</Note>
          <h3>时间轴</h3>
          <Line name="时区"><select aria-label="时区" value={zone} onChange={e => setZone(e.target.value as Zone)}>{(Object.keys(ZONES) as Zone[]).map(z => <option key={z} value={z}>{zoneName(z)}</option>)}</select></Line>
          <Line name="日期写法"><select aria-label="日期写法" value={look.date} onChange={e => put({ date: e.target.value as DateFormat })}>{(Object.keys(DATE_FORMATS) as DateFormat[]).map(f => <option key={f} value={f}>{sampleDay(f, Date.now())}（{DATE_FORMATS[f]}）</option>)}</select></Line>
          <Line name="时间写法"><Two label="时间写法" value={look.hour12} options={['24 小时', '上午下午']} onPick={hour12 => put({ hour12 })} /></Line>
          <Line name="右边留白"><NumberBox label="右边留几根" value={look.rightBars} most={MAX_RIGHT} empty="自动" onPick={rightBars => put({ rightBars })} /><small>根</small></Line>
          {check('keepLeft', '换周期时，画面左边停在原来的时间')}
          {check('weekday', '日期前面带星期几')}
          <p className="note">右边留白是最新一根右边空出几根的位置。星期几写在十字线下面、数据窗口和表格里。</p>
          <h3>坐标轴的样子</h3>
          <Line name="坐标文字"><select aria-label="坐标文字大小" value={look.textSize} onChange={e => put({ textSize: +e.target.value })}>{TEXT_SIZES.map(n => <option key={n} value={n}>{n} 号</option>)}</select>{color('text', '坐标文字颜色')}</Line>
          <Line name="坐标轴的线">{color('axis', '坐标轴的线，颜色')}</Line>
          <p className="note">小数位只改图上怎么写，几张图用同一个设置。</p>
        </>}
        {page === 'flow' && <>
          <h3>成交量足迹图</h3>
          <Line name="每格多高"><select aria-label="足迹图每格多高" value={look.footRow} onChange={e => put({ footRow: +e.target.value })}>{FOOT_ROWS.map(n => <option key={n} value={n}>{n ? `价格的 ${n}%` : '自动，跟着缩放'}</option>)}</select></Line>
          <Line name="格子里写"><select aria-label="足迹图格子里写什么" value={look.footShow} onChange={e => put({ footShow: e.target.value as FootShow })}>{Object.entries(FOOT_SHOWS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Line>
          {check('footPeak', '框出成交最多的价位')}{check('footSum', '写出每根的买卖差额和总量')}
          <Note>选了固定高度，格子太小时只画颜色，放大以后才写数字。真实成交会存在这台电脑上，看过的品种关掉图以后还会接着存 7 天。带 ≈ 的是估算，Hyperliquid 的品种不提供以前的逐笔成交，都是估算。</Note>
          <h3>TPO 图</h3>
          <Line name="多久一段"><select aria-label="TPO 多久一段" value={look.tpoSpan ?? ''} onChange={e => put({ tpoSpan: (e.target.value || null) as Span | null })}><option value="">自动，按周期</option>{Object.entries(SPANS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Line>
          <Line name="一个字母"><select aria-label="TPO 一个字母多久" value={look.tpoBlock} onChange={e => put({ tpoBlock: +e.target.value })}>{BLOCKS.map(n => <option key={n} value={n}>{!n ? '自动' : n < 60 ? `${n} 分钟` : `${n / 60} 小时`}</option>)}</select></Line>
          <Line name="一段分几格"><select aria-label="TPO 一段分几格" value={look.tpoRows} onChange={e => put({ tpoRows: +e.target.value })}>{ROWS.map(n => <option key={n} value={n}>大约 {n} 格</option>)}</select></Line>
          <Line name="价值区"><select aria-label="TPO 价值区" value={look.tpoArea} onChange={e => put({ tpoArea: +e.target.value })}>{AREAS.map(n => <option key={n} value={n}>{n}% 的时间</option>)}</select></Line>
          <Note>价值区是颜色深的那些价位，价格大部分时间待在里面。每段从 UTC 零点算起。选的比一根 K 线还短，或者字母不是周期的整数倍时，改用自动或一根一个字母。</Note>
        </>}
        {page === 'backup' && <BackupPage onRestore={onRestore} />}
        {page === 'disk' && <DiskPage />}{page === 'help' && <HelpPage onKeys={() => { close(); onKeys(); }} />}
        {page === 'legend' && <>
          <h3>品种</h3><Line name={check('legName', '名称和周期')}><select aria-label="名称写什么" value={look.legTitle} disabled={!look.legName} onChange={e => put({ legTitle: e.target.value as Title })}>{Object.entries(TITLES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Line><div className="ltwo">{check('legIcon', '图标')}{check('legKind', '品种类型')}{check('legPhase', '开市状态')}{check('legDay', '24 小时涨跌')}</div>
          <h3>这一根 K 线</h3><div className="ltwo">{check('legOhlc', '开高低收')}{check('legChange', '涨跌')}{check('legVolume', '成交量')}</div>
          <h3>指标</h3><div className="ltwo">{check('indName', '名称')}{check('indParams', '参数', !look.indName, '参数写在名称后面，要先显示名称')}{check('indValues', '数值')}</div>
          <Line name="文字底色"><select aria-label="文字底色" value={look.legBack} onChange={e => put({ legBack: +e.target.value })}>{Object.entries(BACKINGS).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Line>
          <Note>几张图一起看时每张都一样。断线、回放中和出错的提醒一直会显示。指标的名称和数值都关掉后，到右边的图层里改参数。</Note>
        </>}
        </>}
      </div>
    </div>
    {page !== 'backup' && page !== 'disk' && page !== 'app' && page !== 'net' && page !== 'update' && page !== 'sync' && page !== 'help' && page !== 'away' && !wants && <div className="lfoot"><TemplateMenu kind="look" actions={templates} className="text" what="现在的外观" trigger={<>模板<Icon name="down" /></>} now={() => lookBody(look)} onUse={t => onChange(lookOf(t.body))} detail={t => { const own = lookOf(t.body).colors[theme], show = (k: 'up' | 'down') => { const c = colorIn(own, k); return c.startsWith('--') ? `var(${c})` : c; }; return <b className="tones"><b style={{ background: show('up') }} /><b style={{ background: show('down') }} /></b>; }} />
      {asking ? <><span className="mute">恢复成最初的样子：</span><button className="b text line" autoFocus onClick={() => { onChange(resetPage(look, page)); if (page === 'alerts') { setLoudness(100); loud(100); } if (page === 'axis') setRatio(null); setAsking(false); }}>只这一页</button><button className="b text line" onClick={() => { onChange(USUAL); setLoudness(100); loud(100); setAsking(false); }}>全部设置</button><button className="b text" onClick={() => setAsking(false)}>不恢复</button></> : <><button className="b text" onClick={() => setAsking(true)}>恢复默认</button><i />{changed && <button className="b text" onClick={undo}>撤销这次的改动</button>}<button className="primary" onClick={close}>完成</button></>}</div>}
  </dialog>;
}
const Line = ({ name, children }: { name: ReactNode; children: ReactNode }) => <div className="lline"><div className="lname">{name}</div>{children}</div>;
/** 填整数，空着就是 null。填错时先不改 */
function NumberBox({ label, value, most, empty, onPick }: { label: string; value: number | null; most: number; empty: string; onPick: (v: number | null) => void }) {
  const [text, setText] = useState(value === null ? '' : String(value)), read = (t: string) => t.trim() === '' ? null : /^\d+$/.test(t.trim()) && +t <= most ? +t : undefined, bad = read(text) === undefined;
  // 恢复默认或套了模板时跟着变
  if (!bad && read(text) !== value) setText(value === null ? '' : String(value));
  return <input className="num" inputMode="numeric" aria-label={label} placeholder={empty} aria-invalid={bad} title={bad ? `填 0 到 ${most} 的整数，空着是${empty}` : undefined} value={text} onChange={e => { setText(e.target.value); const v = read(e.target.value); if (v !== undefined) onPick(v); }} />;
}
/** 锁定的比例，可以是小数，空着是不锁 */
function RatioBox({ value, off, onPick }: { value: number | null; off: boolean; onPick: (v: number | null) => void }) {
  const [text, setText] = useState(value === null ? '' : String(+value.toPrecision(7))), read = (t: string) => { const v = t.trim(); return v === '' ? null : /^\d*\.?\d+$/.test(v) && +v > 0 ? +v : undefined; }, bad = read(text) === undefined;
  return <input className="num wide" inputMode="decimal" aria-label="锁定比例" placeholder="不锁" disabled={off} aria-invalid={bad} title={bad ? '填大于 0 的数，空着是不锁' : undefined} value={text} onChange={e => { setText(e.target.value); const v = read(e.target.value); if (v !== undefined) onPick(v); }} />;
}
/** 二选一，value 为真是后一个 */
const Two = ({ label, value, options, onPick }: { label: string; value: boolean; options: [string, string]; onPick: (v: boolean) => void }) => <div className="choice" role="group" aria-label={label}>{options.map((t, i) => <button key={t} className={value === !!i ? 'on' : ''} aria-pressed={value === !!i} onClick={() => onPick(!!i)}>{t}</button>)}</div>;
