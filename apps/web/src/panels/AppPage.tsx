import { sayVersion } from '@om/shared';
import { useEffect, useState } from 'react';
import { app, askBrowser, asksBrowser, openInBrowser, type AppPrefs } from '../lib/desktop.ts';
import { Check } from '../ui/Check.tsx';
import { Icon } from '../ui/Icon.tsx';

/** 软件自己的设置，点了马上生效 */
export function AppPage() {
  const [now, setNow] = useState<AppPrefs>(), [asks, setAsks] = useState(asksBrowser), [error, setError] = useState('');
  const got = (p: Promise<AppPrefs>) => { setError(''); p.then(setNow, () => setError('软件设置没有读到，请重新打开软件')); };
  useEffect(() => got(app!.get()), []);
  if (!now) return <p className="note">{error || '正在读取'}</p>; const put = (v: Parameters<NonNullable<typeof app>['set']>[0]) => got(app!.set(v));
  return <>
    <div className="lline"><div className="lname">点图标时打开</div><div className="choice" role="group" aria-label="点图标时打开">{([['window', '软件窗口'], ['browser', '网页']] as const).map(([v, t]) => <button key={v} className={now.open === v ? 'on' : ''} aria-pressed={now.open === v} onClick={() => put({ open: v })}>{t}</button>)}</div></div>
    <Check on={asks} name="打开软件时，问要不要在网页上看" onClick={() => { askBrowser(!asks); setAsks(!asks); }} />
    <Check on={now.stay} name="关掉窗口后留在后台，提醒照常工作" onClick={() => put({ stay: !now.stay })} />
    <Check on={now.boot} name="开机自动启动，不弹出窗口" off={!now.installed} why="安装以后才能用" onClick={() => put({ boot: !now.boot })} />
    <div className="lline"><div className="lname">网页地址<small className="addr">{location.origin}</small></div><button className="b text line" onClick={() => openInBrowser()}><Icon name="browser" />在网页上打开</button></div>
    {error && <p className="note bad" role="alert">{error}</p>}
    <p className="note">这一页点了马上生效。留在后台时，右下角有 OpenMarket 的图标，点右键能退出。版本 {sayVersion(now.version)}。</p>
  </>;
}
