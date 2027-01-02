import { useEffect, useState } from 'react';
import type { Interval } from '@om/shared';
import { RANGES } from '../chart/range.ts';
import { offsetName, seconds, setZone, useZone, zoneName, ZONES, type Zone } from '../lib/dates.ts';
import { useFeedState } from '../lib/feed.ts';
import { useKeys, withKey } from '../lib/keys.ts';
import { PROVIDER_LABEL, STATUS_LABEL } from '../lib/labels.ts';
import { Icon } from '../ui/Icon.tsx';
import { UpdateBar } from './Updates.tsx';
import { Menu } from '../ui/Menu.tsx';

export function BottomBar({ error, info, onRange, onGoTo, testing, onTest, tabling, onTable, papering, onPaper, docking, onDock }: { error: string; info: string; /** 图上没有策略时是 undefined */ testing: boolean | undefined; onTest: () => void; /** 表格开着 */ tabling: boolean; onTable: () => void; /** 模拟交易开着 */ papering: boolean; onPaper: () => void; /** 没有移下来的脚本表格时是 undefined */ docking: boolean | undefined; onDock: () => void; onGoTo: () => void; onRange: (interval: Interval, from: number) => void }) {
  const { connected, providers, off } = useFeedState(), wrong = Math.abs(off) >= 30_000 ? Math.abs(off) >= 90_000 ? `${Math.round(Math.abs(off) / 60_000)} 分钟` : `${Math.round(Math.abs(off) / 1000)} 秒` : ''; useKeys();
  return <footer className={`foot${Object.keys(providers).length > 4 ? ' many' : ''}`}>
    {RANGES.map(r => <button key={r.label} className="b" title={r.title} onClick={e => { /* 不留着选中的框：之后换了周期，它就不是现在的范围了 */ e.currentTarget.blur(); onRange(r.interval, r.from(Date.now())); }}>{r.label}</button>)}
    <button className="b ic" aria-label="跳到日期" title={withKey('跳到某一天', 'goto')} onClick={onGoTo}><Icon name="calendar" /></button>
    <button className={`b text test ${tabling ? 'on' : ''}`} aria-pressed={tabling} title="用表格看图上的数据" onClick={onTable}><Icon name="table" />表格</button>
    {testing !== undefined && <button className={`b text test ${testing ? 'on' : ''}`} aria-pressed={testing} onClick={onTest}><Icon name="chart" />策略回测</button>}
    <button className={`b text test ${papering ? 'on' : ''}`} aria-pressed={papering} title="用虚拟的钱按真实行情买卖" onClick={onPaper}><Icon name="flow" />模拟交易</button>
    {docking !== undefined && <button className={`b text test ${docking ? 'on' : ''}`} aria-pressed={docking} title="从图上移下来的脚本表格" onClick={onDock}><Icon name="table" />脚本表格</button>}
    <span className="grow" /><UpdateBar />
    {wrong && <span className="bad" role="status" title="K 线和提醒已经按交易所的时间算。图上的倒计时还跟着电脑时间，请在系统设置里把时间改准">{off < 0 ? `电脑时间快了 ${wrong}` : `电脑时间慢了 ${wrong}`}</span>}
    {error && <span className="bad" role="alert">{error}</span>}
    {!error && info && <span role="status">{info}</span>}
    {!connected && <span><i className="dot offline" />本机服务已断开</span>}
    {connected && Object.entries(providers).map(([p, s]) => <span key={p} title={`${PROVIDER_LABEL[p] ?? p}：${STATUS_LABEL[s]}`}><i className={`dot ${s}`} /><span className={s === 'live' ? 'srcname' : undefined}>{PROVIDER_LABEL[p] ?? p}</span>{s !== 'live' && `：${STATUS_LABEL[s]}`}</span>)}
    <Clock />
  </footer>;
}
/** 时间和时区，点开能换 */
function Clock() {
  const zone = useZone(), [now, setNow] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  return <Menu label="时区" width={232} className="zone" trigger={<time>{seconds(now)} {offsetName(now)}</time>}>{close => <>
    <h4>时区</h4>
    {(Object.keys(ZONES) as Zone[]).map(z => <div key={z} className={`item ${z === zone ? 'on' : ''}`}><button aria-pressed={z === zone} onClick={() => { setZone(z); close(); }}>{zoneName(z, now)}</button></div>)}
    <p className="note mute">日线、周线和月线的日期不变</p>
  </>}</Menu>;
}
