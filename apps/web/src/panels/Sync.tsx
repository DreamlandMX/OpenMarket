import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { readInvite, readPair, type SyncState } from '@om/shared';
import { acceptSync, createSync, endSync, getInvite, getPair, getPush, getSync, joinSync, leaveSync, testPush } from '../lib/api.ts';
import { stamp } from '../lib/dates.ts';
import { feed } from '../lib/feed.ts';
import { sendSettings } from '../lib/pageSettings.ts';
import { qr } from '../lib/qr.ts';
import { scanPair } from '../lib/shell.ts';
import { Icon } from '../ui/Icon.tsx';
import { MeCard } from './Me.tsx';

const WHY: Record<NonNullable<SyncState['why']>, string> = { code: '开通码不对，请重新填一次', token: '配对码不对，请重新扫一次', gone: '这一组已经全部断开了，请重新开始', full: '中转上的内容放满了', clock: '这台设备的时间不准，请先校准', bad: '中转没有看懂，请把所有设备更新到同一版', busy: '今天同步的次数到上限了，先停一停，过一阵会自己再试' };
const stageOf = (s: SyncState) => s.phase === 'ready' ? s.left ? `还有 ${s.left} 项正在送` : '已经同步' : s.phase === 'connecting' ? '正在连接' : s.phase === 'stopped' ? '同步停了' : '没有连上，会自动再试';

/** 设置里的“同步”一页。手机、软件和网页共用一份自选、画线和指标 */
export function SyncPage() {
  const [s, setS] = useState<SyncState | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [pair, setPair] = useState(''), [asking, setAsking] = useState<'leave' | 'end' | null>(null), [copied, setCopied] = useState(false);
  useEffect(() => { const load = () => getSync().then(setS, e => setError((e as Error).message)); void load(); return feed.changed.on(({ what }) => { if (what === 'sync' || what === 'all') void load(); }); }, []);
  const run: Run = f => { setBusy(true); setError(''); f().then(v => { setS(v); setPair(''); setAsking(null); }, e => setError((e as Error).message)).finally(() => setBusy(false)); };
  const show = () => { setError(''); getPair().then(v => setPair(v.text), e => setError((e as Error).message)); };
  if (!s) return <p className="note">{error || '正在读取'}</p>; const stopped = s.phase === 'stopped';
  const bad = error && <p className="note bad" role="alert">{error}</p>;
  if (!s.on || stopped) return <div className="uppage syncpage">
    <MeCard />
    <p className="note">手机、软件和网页共用一份自选、画线、指标、提醒、脚本和标签页，一边改了，另一边马上跟着变。内容先在这台设备上加密，中转看不懂，也不用注册账号。</p>
    {stopped && s.why && <p className="note bad" role="alert">{WHY[s.why]}</p>}
    <Start busy={busy} onRun={run} error={error || (stopped && s.why ? WHY[s.why] : '')} />
    <p className="note">开始之前会自动备份一次。两边已有的画线、脚本和自选都会留着，标签页也都留着。</p>
  </div>;
  return <div className="uppage syncpage">
    <MeCard />
    <div className="upnow"><span className="upmark"><Icon name={s.phase === 'ready' && !s.left ? 'check' : 'update'} /></span><div><b>{stageOf(s)}</b><small>{s.phase === 'ready' ? `现在连着 ${s.devices} 台设备，包括这一台` : s.left ? `有 ${s.left} 项改动先存在这台设备上，连上以后再送` : '改动先存在这台设备上，连上以后再送'}{s.last && s.phase !== 'ready' && <>，{stamp(s.last, false)} 对上过</>}</small></div>
      {s.phase !== 'connecting' && !pair && <button className="primary" onClick={show}>添加设备</button>}</div>
    {s.why && <p className="note bad" role="alert">{WHY[s.why]}</p>}{bad}{s.held > 0 && <p className="note">有 {s.held} 项这台设备放不下，或者没有对应的品种，先留着。</p>}
    {pair && <div className="syncpair"><Code text={pair} /><div><b>在手机版的“更多”里点“扫码同步”，扫这个码</b><p>手机不能扫时，把配对码复制过去。扫一次就一直连着，不会过期。</p><p>拿到这个码就能看到同步的全部内容，不要发给别人。可以自己存一份，换手机时还能用。</p>
      <div className="syncgo"><button className="b text line" onClick={() => { void navigator.clipboard.writeText(pair).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }, () => setError('浏览器没有允许复制')); }}><Icon name={copied ? 'check' : 'copy'} />{copied ? '配对码复制好了' : '复制配对码'}</button><button className="b text" onClick={() => setPair('')}>收起</button></div></div></div>}
    {!scanPair && <Phones />}{s.invite && <Invite />}
    <h3>断开连接</h3>
    {asking ? <div className="syncask"><p>{asking === 'leave' ? '这台设备不再同步，别的设备照常。自选和画线都留在这里，以后可以再扫码连上。' : '所有设备都不再同步，中转上的内容会删掉，配对码作废。每台设备自己的自选和画线都留着。'}</p><p>同步过的数据密钥还会留在手机上。想收回，先在“数据密钥”里关掉“同步到我的手机”，等手机连上一次再断开。手机不在手边，就到行情网站上换一个新密钥。</p><div className="syncgo"><button className="b text line" autoFocus disabled={busy} onClick={() => setAsking(null)}>取消</button><button className="primary" disabled={busy} onClick={() => run(asking === 'leave' ? leaveSync : endSync)}>{asking === 'leave' ? '断开这台设备' : '全部断开'}</button></div></div>
      : <><div className="lline"><div className="lname">这台设备<small>别的设备照常同步</small></div><button className="b text line" onClick={() => setAsking('leave')}>断开这台设备</button></div>
        <div className="lline"><div className="lname">所有设备<small>同时删掉中转上的内容</small></div><button className="b text line" onClick={() => setAsking('end')}>全部断开</button></div></>}
    <p className="note">深浅色、窗口大小、正在看哪个标签页，还有外部通知的密码，都不会同步。中转是 {s.host}，它能看到你的 IP 地址。</p>
  </div>;
}

/** 扫码连上别的设备，配对码和邀请码都认。没扫就返回 null，不行就抛出原因 */
export async function pairByScan(): Promise<SyncState | null> { const v = await scanPair?.(); if (!v) return null; await sendSettings(); return readInvite(v) ? acceptSync(v) : joinSync(v); }

/** Cloudflare 的一键搭建，照着源码里的 relay 文件夹建一份 */
const DEPLOY = 'https://deploy.workers.cloudflare.com/?url=https://github.com/DreamlandMX/OpenMarket/tree/main/relay', SIGNUP = 'https://dash.cloudflare.com/sign-up';
type Way = 'none' | 'friend' | 'own';
type Run = (f: () => Promise<SyncState>) => void;

/** 后面的设备填配对码；第一台设备选一种中转，也可以不同步 */
function Start({ busy, onRun, error }: { busy: boolean; onRun: Run; /** 刚才那次为什么没成，写在点的那个按钮旁边 */ error: string }) {
  const [from, setFrom] = useState<'pair' | 'friend' | 'own' | null>(null), why = (at: typeof from) => error && from === at && !busy ? <p className="note bad" role="alert">{error}</p> : null;
  const [text, setText] = useState(''), [way, setWay] = useState<Way>('none'), [invite, setInvite] = useState(''), [host, setHost] = useState(''), [code, setCode] = useState(''), go = (f: () => Promise<SyncState>) => onRun(async () => { await sendSettings(); return f(); });
  const on = (at: typeof from, f: () => Promise<SyncState>) => (e: FormEvent) => { e.preventDefault(); setFrom(at); go(f); };
  /** 填了但是不像，说一声为什么按钮是灰的 */
  const odd = (v: string, ok: boolean, head: string, name: string) => v.trim() && !ok ? <p className="note bad">{v.trim().startsWith(head) ? `${name}没有复制全，请整段再复制一次` : `这不是${name}，${name}是 ${head} 开头的一长串`}</p> : null;
  const pick = (id: Way, name: string, note: string, body?: ReactNode) => <div className={`syncway${way === id ? ' on' : ''}`}><label><input type="radio" name="syncway" checked={way === id} onChange={() => setWay(id)} /><span><b>{name}</b><small>{note}</small></span></label>{way === id && body}</div>;
  return <>
    <h3>别的设备已经开了同步</h3><form className="syncform" onSubmit={on('pair', () => joinSync(text))}><p>在那台设备上点“添加设备”，会出现二维码和配对码。</p>
      {scanPair && <button type="button" className="primary" disabled={busy} onClick={() => onRun(async () => await pairByScan() ?? getSync())}>扫码</button>}
      <label>配对码<input value={text} onChange={e => setText(e.target.value)} autoComplete="off" spellCheck={false} placeholder="OMSYNC1." /></label>{odd(text, !!(readPair(text) || readInvite(text)), text.trim().startsWith('OMJOIN1.') ? 'OMJOIN1.' : 'OMSYNC1.', '配对码')}{why('pair')}<button className="b text line" disabled={busy || !(readPair(text) || readInvite(text))}>连接</button></form>
    <h3>这是第一台设备</h3>
    {pick('none', '不同步', '什么都不用做，手机和电脑各用各的')}
    {pick('friend', '用朋友的中转', '最省事，向朋友要一个邀请码。你们各有各的内容，互相看不到',
      <form className="syncform" onSubmit={on('friend', () => acceptSync(invite))}><label>邀请码<input value={invite} onChange={e => setInvite(e.target.value)} autoComplete="off" spellCheck={false} placeholder="OMJOIN1." /></label>{odd(invite, !!readInvite(invite), 'OMJOIN1.', '邀请码')}{why('friend')}<button className="primary" disabled={busy || !readInvite(invite)}>开始同步</button></form>)}
    {pick('own', '自己搭一个中转', '免费，不用填银行卡，大约五分钟',
      <form className="syncform" onSubmit={on('own', () => createSync(host, code))}><ol className="syncsteps">
        <li><a href={SIGNUP} target="_blank" rel="noreferrer">注册 Cloudflare 账号</a>，再准备一个 GitHub 账号，都是免费的</li>
        <li><a href={DEPLOY} target="_blank" rel="noreferrer">打开一键搭建</a>，登录后在 OM_CODE 里填一个自己想的开通码，要长一点</li>
        <li>点页面上的部署按钮，等它完成，把显示的 workers.dev 网址复制回来</li></ol>
        <label>中转地址<input value={host} onChange={e => setHost(e.target.value)} autoComplete="off" spellCheck={false} inputMode="url" placeholder="openmarket-relay.名字.workers.dev" /></label><label>开通码<input type="password" value={code} onChange={e => setCode(e.target.value)} autoComplete="off" /></label>{why('own')}<button className="primary" disabled={busy || !host.trim() || !code.trim()}>开始同步</button></form>)}
  </>;
}

/** 手机关着也能收到提醒。在手机上打开，这里只看开了几台、试一下 */
function Phones() {
  const [n, setN] = useState<number | null>(null), [said, setSaid] = useState(''), load = () => getPush().then(v => setN(v.phones), () => {});
  useEffect(() => { void load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, []); if (n === null) return null;
  return <><h3>手机关着也收提醒</h3><div className="lline"><div className="lname">{n ? `${n} 台手机开了通知` : '还没有手机开通知'}<small>{said || (n ? '提醒响时由这台电脑直接送过去。电脑要开着，软件要在运行' : '在手机版的“更多”里打开“手机关着也提醒”。电脑要开着，软件要在运行，手机才收得到')}</small></div>{n > 0 && <button className="b text line" onClick={() => testPush().then(() => setSaid('送出去了，看一下手机'), e => setSaid((e as Error).message))}>发一条试试</button>}</div></>;
}

/** 请朋友用同一个中转。给的是邀请码，不是配对码 */
function Invite() {
  const [text, setText] = useState(''), [said, setSaid] = useState('');
  const show = () => { setSaid(''); getInvite().then(v => setText(v.text), e => setSaid((e as Error).message)); };
  const copy = () => { navigator.clipboard.writeText(text).then(() => { setSaid('邀请码复制好了'); setTimeout(() => setSaid(''), 2000); }, () => setSaid('没有复制成，请再点一次')); };
  return <><h3>让朋友也用这个中转</h3><div className="lline"><div className="lname">邀请朋友<small>朋友另开一组，和你互相看不到。大家一起用你的免费额度，用完了当天先停</small></div>{!text && <button className="b text line" onClick={show}>显示邀请码</button>}</div>
    {text ? <div className="syncpair"><Code text={text} label="邀请朋友用的二维码" /><div><b>朋友在“设置”的“同步”里选“用朋友的中转”</b><p>用手机扫这个码，或者把邀请码复制给朋友。里面有你的中转地址，只发给信得过的人。</p>
      <div className="syncgo"><button className="b text line" onClick={copy}><Icon name="copy" />{said || '复制邀请码'}</button><button className="b text" onClick={() => setText('')}>收起</button></div></div></div> : said && <p className="note bad" role="alert">{said}</p>}</>;
}

/** 二维码总是白底黑格，深色主题下也扫得到 */
function Code({ text, label = '配对用的二维码' }: { text: string; label?: string }) {
  const g = useMemo(() => qr(text), [text]); if (!g) return null; const n = g.length + 8;
  return <svg className="syncqr" viewBox={`0 0 ${n} ${n}`} role="img" aria-label={label} shapeRendering="crispEdges"><path fill="#fff" d={`M0 0h${n}v${n}H0z`} /><path fill="#000" d={g.flatMap((r, y) => r.map((on, x) => on ? `M${x + 4} ${y + 4}h1v1h-1z` : '')).join('')} /></svg>;
}
