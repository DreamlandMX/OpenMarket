import { useEffect, useState } from 'react';
import { sayVersion } from '@om/shared';
import { stamp } from '../../../web/src/lib/dates.ts';
import { APK } from '../apk.ts';
import { look } from '../keepwatch.ts';
import { newer, type Newer } from '../newer.ts';

/* 电脑版的更新是下载安装包。手机版是网页，后台换好文件，点一下刷新就是新版 */
export const UpdatePop = () => null;
export const UpdateBar = () => null;
export const UpdatePage = () => APK ? <ApkPage /> : <WebPage />;
/** 安卓版要下载安装包 */
function ApkPage() {
  const [said, setSaid] = useState(''), [got, setGot] = useState<Newer>(), [now, setNow] = useState(''); useEffect(() => { void look().then(i => setNow(i.version), () => {}); }, []);
  const ask = async () => { setSaid('检查中'); try { const n = await newer(); setGot(n); setSaid(n ? `有新版 ${sayVersion(n.version)}` : '已经是最新的'); } catch { setSaid('没有连上，请稍后再试'); } };
  return <div className="ph-update"><p>安卓版 {sayVersion(now)}</p>{got ? <button type="button" className="ph-main" onClick={() => { location.href = got.url; }}>下载新版</button> : <button type="button" className="ph-second" onClick={() => void ask()}>检查更新</button>}{said && <p role="status">{said}</p>}<p className="note">点“下载新版”会用浏览器下载安装包，下载好后点它安装。直接装在现在的上面，自选、画线和提醒都会保留。不要先卸载，卸载会删掉数据。</p></div>;
}
function WebPage() {
  const [said, setSaid] = useState(''), look = async () => { setSaid('检查中'); try { const r = await navigator.serviceWorker.getRegistration(); await r?.update(); setSaid(r?.installing || r?.waiting ? '有新版，下载好后点下面的“刷新”' : '已经是最新的'); } catch { setSaid('没有连上，请稍后再试'); } };
  return <div className="ph-update"><p>手机版 {stamp(Date.parse(`${__BUILT__.replace(' ', 'T')}Z`), false)}</p><button type="button" className="ph-second" onClick={() => void look()}>检查更新</button>{said && <p role="status">{said}</p>}<p className="note">有新版时，页面下方会出现“有新版”，点“刷新”就换好了。自选、画线和提醒都会保留。</p></div>;
}
