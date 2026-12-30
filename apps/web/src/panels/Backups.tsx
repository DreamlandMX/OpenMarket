import { useCallback, useEffect, useRef, useState } from 'react';
import type { BackupInfo } from '@om/shared';
import { getBackupFile, getBackups, saveBackup } from '../lib/api.ts';
import { app } from '../lib/desktop.ts';
import { saveFile } from '../lib/listFile.ts';
import { Icon } from '../ui/Icon.tsx';
import { sendSettings } from '../lib/pageSettings.ts';
import { stamp } from '../lib/dates.ts';

const about = (b: BackupInfo) => [`${b.lists} 张自选表`, `${b.drawings} 条画线`, `${b.scripts} 个脚本`, b.alerts && `${b.alerts} 条提醒`, b.templates && `${b.templates} 个布局和模板`].filter(Boolean).join('，');
/** 自动备份的列表，能换回以前的某一份 */
export function BackupPage({ onRestore }: { onRestore: (from: string | { file: unknown }) => Promise<void> }) {
  const [got, setGot] = useState<Awaited<ReturnType<typeof getBackups>> | null>(null), [error, setError] = useState(''), [asking, setAsking] = useState<string | null>(null), [busy, setBusy] = useState(false), [said, setSaid] = useState(''), [file, setFile] = useState<{ name: string; at: number; body: unknown }>(), pick = useRef<HTMLInputElement>(null);
  const load = useCallback(() => getBackups().then(v => { setGot(v); setError(''); }, e => setError((e as Error).message)), []); useEffect(() => { void load(); }, [load]);
  const [saidAt, setSaidAt] = useState<'file' | 'now'>('file'), run = (f: () => Promise<unknown>, at: 'file' | 'now' = 'file') => { setSaidAt(at); setSaid(''); setBusy(true); f().then(() => setError(''), e => setError((e as Error).message)).finally(() => setBusy(false)); };
  const out = async () => { await sendSettings(); const v = await getBackupFile(); saveFile(JSON.stringify(v), `OpenMarket 备份 ${stamp(v.at, false).replaceAll(':', '-')}.json`, 'application/json'); setSaid('备份文件已交给浏览器保存。换电脑、重装或手机丢了，用它就能找回来'); };
  const read = async (f: File) => { if (f.size > 60_000_000) throw new Error('这个文件太大，不像是备份'); const body = await f.text().then(t => JSON.parse(t) as { app?: string; at?: number }).catch(() => undefined); if (body?.app !== 'openmarket' || !Number.isFinite(body.at)) throw new Error('这个文件不是 OpenMarket 的备份，或者不完整'); setFile({ name: f.name, at: body.at!, body }); };
  return <>
    <h3>备份文件</h3>
    <div className="lline"><div className="lname">存成一个文件带走</div><button className="b text line" disabled={busy} onClick={() => run(out)}><Icon name="save" />导出备份</button></div>
    <div className="lline"><div className="lname">换电脑或重装以后</div><button className="b text line" disabled={busy} onClick={() => pick.current!.click()}><Icon name="folder" />从文件恢复</button></div>
    <input ref={pick} type="file" accept=".json,application/json" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; setSaid(''); if (f) run(() => read(f)); }} />
    {file && <div className="aask" role="alertdialog" aria-label="从文件恢复"><p><b>换成 {stamp(file.at, false)} 的这份？</b>现在的内容会先另存一份，页面会重新打开。</p><button className="b" autoFocus disabled={busy} onClick={() => setFile(undefined)}>取消</button><button className="primary" disabled={busy} onClick={() => run(() => onRestore({ file: file.body }))}>换成这份</button></div>}
    {said && saidAt === 'file' && <p className="note" role="status">{said}</p>}
    <p className="note">里面有画线、脚本、自选、提醒、布局、模板和页面设置。没有密码、令牌和同步的密钥。</p>
    <h3>自动备份</h3>
    <p className="note">每天自动存一份画线、脚本、自选、提醒、布局、模板和页面设置，留最近 30 天；当天有改动时，最近 24 次的每小时也各留一份。放在这台电脑的数据文件夹里（data/backup/auto）。K 线能重新下载，不存。</p>
    <div className="lline"><div className="lname">今天的那份每小时更新</div>{app?.folder && <button className="b text" onClick={() => app!.folder!()}>打开文件夹</button>}<button className="b text" disabled={busy} onClick={() => run(async () => { await sendSettings(); await saveBackup(); await load(); setSaid(`存好了，${stamp(Date.now(), false)}`); }, 'now')}>{busy && saidAt === 'now' ? '正在存' : '现在存一次'}</button></div>
    {said && saidAt === 'now' && <p className="note good" role="status">{said}</p>}
    {(error || got?.error) && <p className="note bad" role="alert">{error || `自动备份没有存成：${got!.error}`}</p>}
    <div className="backups">{got?.list.map(b => <div key={b.id}>{asking === b.id ? <><span><b>换回这一份？</b><small>现在的内容会先另存一份，页面会重新打开。</small></span><button className="b text" autoFocus disabled={busy} onClick={() => setAsking(null)}>取消</button><button className="primary" disabled={busy} onClick={() => run(() => onRestore(b.id))}>换回</button></>
      : <><span><b>{stamp(b.at, false)}</b>{b.before && ' 恢复之前'}<small>{about(b)}</small></span><button className="b text" aria-label={`恢复 ${stamp(b.at, false)}`} disabled={busy} onClick={() => setAsking(b.id)}>恢复</button></>}</div>)}</div>
    {got && !got.list.length && <p className="note">还没有备份。</p>}
  </>;
}
