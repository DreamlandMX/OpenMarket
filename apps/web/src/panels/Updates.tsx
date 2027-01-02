import { useEffect, useRef, useState } from 'react';
import { UPDATE_EVERY, sayVersion, type Release, type UpdatePrefs, type UpdateState } from '@om/shared';
import { stamp } from '../lib/dates.ts';
import { act, HISTORY, useUpdate } from '../lib/update.ts';
import { EN, say } from '../lib/words.ts';
import { Check } from '../ui/Check.tsx';
import { Icon } from '../ui/Icon.tsx';

const PARTS = [['new', '新增'], ['fix', '解决的问题'], ['note', '要注意']] as const;
/** 一版一段，写明加了什么、解决了什么 */
const Notes = ({ list }: { list: readonly Release[] }) => <div className="relnotes">{list.map(r => <section key={r.version}>
  <h3>{sayVersion(r.version)}<time>{r.date}</time></h3>
  {PARTS.map(([k, name]) => r[k] && <div key={k}><h4>{name}</h4><ul>{r[k].map(l => <li key={l[0]}>{l[EN ? 1 : 0]}</li>)}</ul></div>)}
</section>)}</div>;

const ERRORS: Record<string, string> = { offline: '没有连上 GitHub，请稍后再试', download: '下载没有完成，请再试一次', checksum: '下载的文件校验不对，没有安装。请再试一次', install: '更新没有装上，还是原来的版本。请再试一次' };
/** 下一步该点的按钮。没有要点的就不显示 */
function Go({ s, className = 'primary' }: { s: UpdateState; className?: string }) {
  if (s.phase === 'found') return <button className={className} onClick={() => act('download')}>更新到 {sayVersion(s.next!)}</button>;
  if (s.phase === 'downloading') return <span className="updoing" role="status"><i><i style={{ width: `${s.percent ?? 0}%` }} /></i>正在下载 {Math.floor(s.percent ?? 0)}%</span>;
  if (s.phase === 'ready') return <button className={className} title="软件会关闭几秒，装好后自动打开" onClick={() => act('install')}>重启并更新</button>;
  return s.phase === 'installing' ? <span className="updoing" role="status">正在安装，马上会重新打开</span> : null;
}

/** 有新版本时在角落弹一次。设置里能关掉。点了“以后再说”，这一版就不再弹 */
export function UpdatePop() {
  const s = useUpdate(), [open, setOpen] = useState(false); if (!s || s.phase !== 'found') return null; const all = (s.notes ?? []).flatMap(r => [...r.new ?? [], ...r.fix ?? []]);
  return <>{s.prefs.pop && !s.later && <aside className="webtip uppop" aria-label="有新版本">
    <span className="popside"><Icon name="update" /></span><div className="popbody"><header><b>有新版本 {sayVersion(s.next!)}</b><button className="b ic" aria-label="以后再说" title="以后再说" onClick={() => act('later')}><Icon name="close" /></button></header>
    {all.length > 0 && <ul>{all.slice(0, 3).map(l => <li key={l[0]}>{l[EN ? 1 : 0]}</li>)}</ul>}
    <div className="wtgo"><button className="b text" onClick={() => setOpen(true)}>更新了什么</button><button className="b text line" onClick={() => act('later')}>以后再说</button><Go s={s} /></div></div>
  </aside>}{open && <NotesDialog title={`${sayVersion(s.next!)} 更新了什么`} list={s.notes ?? []} s={s} onClose={() => setOpen(false)} />}</>;
}

/** 底栏上的更新按钮。有新版才出现 */
export function UpdateBar() {
  const s = useUpdate(), [open, setOpen] = useState(false); if (!s) return null;
  const on = s.phase !== 'idle' && s.phase !== 'checking';
  return <>{on && <span className="upbar"><Go s={s} /><button className="b text" onClick={() => setOpen(true)}>更新了什么</button></span>}
    {open && on && <NotesDialog title={`${sayVersion(s.next!)} 更新了什么`} list={s.notes ?? []} s={s} onClose={() => setOpen(false)} />}
    {!on && s.fresh && <NotesDialog title={`已更新到 ${sayVersion(s.version)}`} list={s.notes ?? HISTORY.slice(0, 1)} onClose={() => act('seen')} />}</>;
}

function NotesDialog({ title, list, s, onClose }: { title: string; list: readonly Release[]; /** 还没更新时，下面放更新按钮 */ s?: UpdateState; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), close = () => dialog.current!.close(); useEffect(() => { dialog.current!.showModal(); }, []);
  return <dialog ref={dialog} className="small relbox" aria-label={title} onClose={onClose}>
    <div className="dh"><h2>{title}</h2><button className="b ic" aria-label="关闭" title="关闭" onClick={close}><Icon name="close" /></button></div>
    {list.length ? <Notes list={list} /> : <p className="note">这一版的说明没有取到，可以到 GitHub 的发布页看</p>}
    {s?.error && <p className="note bad" role="alert">{ERRORS[s.error] ?? say(s.error)}</p>}
    <div className="relgo">{s ? <><button className="b text line" onClick={close}>以后再说</button><Go s={s} /></> : <button className="primary" autoFocus onClick={close}>知道了</button>}</div>
  </dialog>;
}

const stageOf = (s: UpdateState) => s.phase === 'found' ? `有新版本 ${sayVersion(s.next!)}` : s.phase === 'downloading' ? `正在下载 ${sayVersion(s.next!)}` : s.phase === 'ready' ? `${sayVersion(s.next!)} 已经下载好` : s.phase === 'installing' ? `正在安装 ${sayVersion(s.next!)}` : s.phase === 'checking' ? '正在检查' : s.checked ? '已经是最新版' : '还没有检查过';
/** 设置里的“更新”一页 */
export function UpdatePage() {
  const s = useUpdate(), version = sayVersion(s?.version ?? HISTORY[0]!.version), waiting = s && s.phase !== 'idle' && s.phase !== 'checking';
  return <div className="uppage">
    <div className="upnow"><span className="upmark"><Icon name={s?.phase === 'idle' && !s.error && s.checked ? 'check' : 'update'} /></span>
      <div><b>{s ? stageOf(s) : `OpenMarket ${version}`}</b><small>{s ? <>现在是 {version}{s.checked && !waiting && <>，{stamp(s.checked, false)} 检查过</>}</> : '从源码运行时不能在这里更新'}</small></div>
      {s && (waiting ? <Go s={s} /> : <button className="b text line" disabled={s.phase === 'checking'} onClick={() => act('check')}>检查更新</button>)}</div>
    {s?.error && <p className="note bad" role="alert">{ERRORS[s.error] ?? say(s.error)}</p>}
    {s && <Prefs v={s.prefs} />}
    {waiting && !!s.notes?.length && <><h3 className="uphist">这次更新了什么</h3><Notes list={s.notes} /></>}
    <h3 className="uphist">更新记录</h3><Notes list={HISTORY} />
  </div>;
}

const EVERY: Record<UpdatePrefs['every'], string> = { 1: '每小时', 6: '每 6 小时', 24: '每天', 168: '每周' };
/** 怎么更新，点了马上生效 */
function Prefs({ v }: { v: UpdatePrefs }) {
  return <div className="upprefs">
    <div className="lline"><div className="lname">更新渠道<small>{v.channel === 'beta' ? '更早用到新功能，也更容易有问题' : '测过以后才发布，推荐用这个'}</small></div><div className="choice" role="group" aria-label="更新渠道">{([['stable', '正式版'], ['beta', '测试版']] as const).map(([k, t]) => <button key={k} className={v.channel === k ? 'on' : ''} aria-pressed={v.channel === k} onClick={() => act({ channel: k })}>{t}</button>)}</div></div>
    <Check on={v.auto} name="自动检查有没有新版本" onClick={() => act({ auto: !v.auto })} />
    <div className="lline"><div className="lname">检查间隔<small>打开软件时也会查一次</small></div><select aria-label="检查间隔" disabled={!v.auto} value={v.every} onChange={e => act({ every: +e.target.value as UpdatePrefs['every'] })}>{UPDATE_EVERY.map(h => <option key={h} value={h}>{EVERY[h]}</option>)}</select></div>
    <Check on={v.pop} name="有新版本时弹窗告诉我" onClick={() => act({ pop: !v.pop })} />
    <Check on={v.download} name="自动下载新版本" onClick={() => act({ download: !v.download })} />
    <Check on={v.download && v.restart} off={!v.download} why="先打开自动下载" name="下载好后自动重启更新" onClick={() => act({ restart: !v.restart })} />
    <p className="note">自动重启只在你 10 分钟没动电脑时进行，软件会关闭几秒，这时收不到提醒。自选、画线和脚本都会保留。</p>
    <p className="note">只向 GitHub 查版本号和下载，不发送你的任何资料。</p>
  </div>;
}
