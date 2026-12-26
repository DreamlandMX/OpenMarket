import { useCallback, useEffect, useState } from 'react';
import type { BackupInfo } from '@om/shared';
import { getBackups, saveBackup } from '../lib/api.ts';
import { sendSettings } from '../lib/pageSettings.ts';
import { stamp } from '../lib/dates.ts';

const about = (b: BackupInfo) => [`${b.lists} 张自选表`, `${b.drawings} 条画线`, `${b.scripts} 个脚本`, b.alerts && `${b.alerts} 条提醒`, b.templates && `${b.templates} 个布局和模板`].filter(Boolean).join('，');
/** 自动备份的列表，能换回以前的某一份 */
export function BackupPage({ onRestore }: { onRestore: (id: string) => Promise<void> }) {
  const [got, setGot] = useState<Awaited<ReturnType<typeof getBackups>> | null>(null), [error, setError] = useState(''), [asking, setAsking] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const load = useCallback(() => getBackups().then(v => { setGot(v); setError(''); }, e => setError((e as Error).message)), []); useEffect(() => { void load(); }, [load]);
  const run = (f: () => Promise<unknown>) => { setBusy(true); f().then(() => setError(''), e => setError((e as Error).message)).finally(() => setBusy(false)); };
  return <>
    <p className="note">每天自动存一份画线、脚本、自选、提醒、布局、模板和页面设置，留最近 30 天，放在这台电脑的数据文件夹里（data/backup/auto）。K 线能重新下载，不存。</p>
    <div className="lline"><div className="lname">今天的那份每小时更新</div><button className="b text" disabled={busy} onClick={() => run(async () => { await sendSettings(); await saveBackup(); await load(); })}>现在存一次</button></div>
    {(error || got?.error) && <p className="note bad" role="alert">{error || `自动备份没有存成：${got!.error}`}</p>}
    <div className="backups">{got?.list.map(b => <div key={b.id}>{asking === b.id ? <><span><b>换回这一份？</b><small>现在的内容会先另存一份，页面会重新打开。</small></span><button className="b text" autoFocus disabled={busy} onClick={() => setAsking(null)}>取消</button><button className="primary" disabled={busy} onClick={() => run(() => onRestore(b.id))}>换回</button></>
      : <><span><b>{stamp(b.at, false)}</b>{b.before && ' 恢复之前'}<small>{about(b)}</small></span><button className="b text" aria-label={`恢复 ${stamp(b.at, false)}`} disabled={busy} onClick={() => setAsking(b.id)}>恢复</button></>}</div>)}</div>
    {got && !got.list.length && <p className="note">还没有备份。</p>}
  </>;
}
