import { sayVersion } from '@om/shared';
import { useState } from 'react';
import { Icon } from '../../../web/src/ui/Icon.tsx';
import { APK } from '../apk.ts';
import type { News } from '../notes.ts';
import { Sheet } from './ui.tsx';

const LATER = 'om.phone.later';
/** 有新版的那一条。能关掉，也能先看改了什么。关掉以后这一版不再提，“更多”里的“检查更新”一直在 */
export function Fresh({ news, run }: { news: News | undefined; run: () => void }) {
  const [shut, setShut] = useState(() => !!news && localStorage.getItem(LATER) === news.version && APK), [open, setOpen] = useState(false), [busy, setBusy] = useState(false); if (shut) return null;
  const later = () => { if (news) localStorage.setItem(LATER, news.version); setOpen(false); setShut(true); }, go = () => { if (!APK) setBusy(true); run(); }, main = <button type="button" className="ph-main" disabled={busy} onClick={go}>{APK ? '下载' : busy ? '正在换' : '刷新'}</button>;
  return <><div className="ph-fresh ph-new" role="status">{news?.notes.length ? <button type="button" className="ph-what1" onClick={() => setOpen(true)}><b>有新版</b><small>看看改了什么</small></button> : <span>有新版</span>}{main}<button type="button" className="ph-round" aria-label="以后再说" onClick={later}><Icon name="close" /></button></div>
    {open && news && <Sheet title={`新版 ${sayVersion(news.version)}`} onClose={() => setOpen(false)}><div className="ph-scroll"><ul className="ph-notes">{news.notes.map(n => <li key={n}>{n}</li>)}</ul></div><div className="ph-foot ph-pair"><button type="button" className="ph-second" onClick={later}>以后再说</button>{main}</div></Sheet>}</>;
}
