import { useEffect, useState } from 'react';
import { CHANNELS, OUTSIDE_FIELDS, SENT_LABEL, type Channel, type OutsideState, type SentLog } from '@om/shared';
import { findChats, clearOutsideLog, forgetOutside, getOutside, getOutsideLog, putOutside, putOutsideAll, testOutside } from '../lib/api.ts';
import { stamp } from '../lib/dates.ts';
import { feed } from '../lib/feed.ts';
import { say } from '../lib/words.ts';
import { Check } from '../ui/Check.tsx';
import { Icon } from '../ui/Icon.tsx';

const MAILS: Record<string, [string, string]> = { 'QQ 邮箱': ['smtp.qq.com', '465'], '163 邮箱': ['smtp.163.com', '465'], '126 邮箱': ['smtp.126.com', '465'], Gmail: ['smtp.gmail.com', '465'], iCloud: ['smtp.mail.me.com', '587'], '阿里云邮箱': ['smtp.aliyun.com', '465'] };
const HOW: Record<Channel, string> = {
  mail: '用你自己的邮箱发给自己。先在邮箱的网页设置里开启 SMTP，它会给一串授权码，填在这里。授权码不是登录密码，Gmail 叫应用专用密码。收件邮箱空着就发给自己。',
  push: '手机上装免费的 ntfy，在里面订阅同一个主题名，就能收到推送。用公共服务器时，知道主题名的人都能看到内容，所以要取一个别人猜不到的，或者换成自己搭的服务器。',
  hook: '触发时往这个网址发一次请求。选飞书、企业微信或钉钉，就按它们机器人的格式发；钉钉的机器人要把安全设置里的关键词设成 OpenMarket 或品种代码。填了签名密钥，请求头 X-OpenMarket-Signature 里会带 HMAC-SHA256 签名。',
  telegram: '在 Telegram 里找 @BotFather 新建一个机器人，把它给的令牌填在这里并保存。再给你的机器人发一句话，点“查聊天编号”。',
  discord: '在 Discord 的频道设置里，整合、Webhook、新建，再把网址复制到这里。',
};
const PLACES: Record<string, string> = { host: 'smtp.qq.com', user: 'name@example.com', to: '空着就发给自己', topic: 'openmarket-', url: 'https://', chat: '例如 123456789' };

/** 一次触发发到了哪些地方，各自怎么样 */
export const SentTo = ({ log }: { log: SentLog }) => <small className="sentto">{(Object.entries(log.to) as [Channel, NonNullable<SentLog['to'][Channel]>][]).map(([c, x]) => <span key={c} className={x.state === 'bad' ? 'bad' : ''} title={[stamp(x.at, false), x.tries > 1 && `试了 ${x.tries} 次`, x.error && say(x.error)].filter(Boolean).join('，')}>{CHANNELS[c]} {SENT_LABEL[x.state]}{(x.state === 'retry' || x.state === 'bad') && x.error && `：${say(x.error)}`}</span>)}</small>;
/** 每隔几秒看一次发得怎么样 */
export function useSent(on = true): [SentLog[], (l: SentLog[]) => void] {
  const [logs, setLogs] = useState<SentLog[]>([]); useEffect(() => { if (!on) return; const go = () => { if (!document.hidden) getOutsideLog().then(setLogs, () => {}); }; go(); const t = setInterval(go, 4000); return () => clearInterval(t); }, [on]); return [logs, setLogs];
}
/** 把提醒发到邮箱、手机这些地方。默认全关，在这里填的马上存在本机，不进备份 */
export function OutsidePage() {
  const [s, setS] = useState<OutsideState>(), [error, setError] = useState(''), [open, setOpen] = useState<Channel | null>(null), [logs, setLogs] = useSent();
  useEffect(() => { const go = () => getOutside().then(v => { setS(v); setError(''); }, e => setError((e as Error).message)); void go(); const t = setInterval(go, 5000), off = feed.changed.on(({ what }) => { if (what === 'outside' || what === 'all') void go(); }); return () => { clearInterval(t); off(); }; }, []);
  if (!s) return <p className={`note ${error ? 'bad' : ''}`} role={error ? 'alert' : 'status'}>{error || '正在读取'}</p>;
  return <>
    <p className="note">提醒触发时，除了桌面通知，还可以发到下面这些地方。默认都是关的，打开以后，品种、价格和你写的提醒内容会发给对应的服务商。电脑要开着、OpenMarket 在运行才会发。</p>
    {(Object.keys(CHANNELS) as Channel[]).map(c => { const v = s.channels[c], set = v.on || v.filled.length > 0 || Object.entries(v.values).some(([k, x]) => x && x !== OUTSIDE_FIELDS[c][k]?.usual); return <section key={c} className="outside">
      <button type="button" className="ohead" aria-expanded={open === c} onClick={() => setOpen(open === c ? null : c)}><b>{CHANNELS[c]}</b><span className={v.on ? 'live' : ''}>{v.on ? '已打开' : set ? '已填写，没打开' : '没有设置'}</span><Icon name="down" /></button>
      {v.on && (v.error || v.sent) && <p className={`note ${v.error ? 'bad' : ''}`}>{v.error ? say(v.error) : `上次发出 ${stamp(v.sent!, false)}`}{v.waiting > 0 && `，还有 ${v.waiting} 条在等`}</p>}
      {open === c && <Form c={c} state={v} onState={setS} />}
    </section>; })}
    <h3>哪些提醒会发</h3>
    <Check on={s.all} name="所有提醒都发" onClick={() => putOutsideAll(!s.all).then(setS, e => setError((e as Error).message))} />
    <p className="note">不选时，只发自己勾了“外部通知”的提醒，在新建或修改提醒时点“通知”就能勾。</p>
    <h3 className="senthead">发送记录{logs.length > 0 && <button type="button" className="b" onClick={() => clearOutsideLog().then(setLogs, e => setError((e as Error).message))}>清空</button>}</h3>
    {!logs.length ? <p className="note">还没有发过。每次触发发到了哪些地方、成没成，会记在这里。</p> : <ul className="sent">{logs.slice(0, 30).map(l => <li key={l.id}><b>{say(l.title)}</b><small className="mute">{stamp(l.time, false)}</small><SentTo log={l} /></li>)}</ul>}
    <p className="note">“已提交”是对方的服务器收下了，不等于手机上已经看到。</p>
    {error && <p className="note bad" role="alert">{error}</p>}
    <p className="note">密码和令牌只存在这台电脑上，不会放进备份，也不会再显示出来。发不出去会自动再试 4 次，前后大约 12 分钟。</p>
  </>;
}
function Form({ c, state, onState }: { c: Channel; state: OutsideState['channels'][Channel]; onState: (s: OutsideState) => void }) {
  const [v, setV] = useState<Record<string, string>>(state.values), [note, setNote] = useState<{ text: string; bad?: boolean }>(), [busy, setBusy] = useState(false), [chats, setChats] = useState<{ id: string; name: string }[]>([]);
  // 存好以后，或者在别的窗口改过，换成最新的，打过的密码也清掉
  const fresh = JSON.stringify([state.values, state.filled]); useEffect(() => setV(state.values), [fresh]);
  const put = (k: string, x: string) => setV(o => ({ ...o, [k]: x })), fields = Object.entries(OUTSIDE_FIELDS[c]);
  const run = (job: () => Promise<{ text: string; bad?: boolean } | undefined>) => { setBusy(true); setNote(undefined); void job().then(setNote, e => setNote({ text: (e as Error).message, bad: true })).finally(() => setBusy(false)); };
  // 没改过的秘密不送，后台照旧用原来的
  const values = () => Object.fromEntries(Object.entries(v).filter(([k, x]) => x || !OUTSIDE_FIELDS[c][k]?.secret)), save = async (on: boolean) => { const s = await putOutside(c, on, values()); onState(s); return s; };
  return <form className="oform" autoComplete="off" onSubmit={e => { e.preventDefault(); run(async () => { const s = await save(true); return { text: s.all ? '已保存并打开，以后所有提醒都会发到这里。可以点“发一条试试”' : '已保存并打开。现在只发自己勾了“外部通知”的提醒，要全部都发，在下面打开“所有提醒都发”' }; }); }}>
    <p className="note">{HOW[c]}</p>
    {c === 'mail' && <label><span>邮箱</span><select value={Object.keys(MAILS).find(k => MAILS[k]![0] === v.host) ?? ''} onChange={e => { const m = MAILS[e.target.value]; setV(o => ({ ...o, host: m?.[0] ?? '', port: m?.[1] ?? '465' })); }}><option value="">其他</option>{Object.keys(MAILS).map(k => <option key={k} value={k}>{k}</option>)}</select></label>}
    {fields.map(([k, f]) => <label key={k}><span>{f.name}{f.optional && <small>可以不填</small>}</span>{f.options ? <select value={v[k] || f.usual} onChange={e => put(k, e.target.value)}>{Object.entries(f.options).map(([o, n]) => <option key={o} value={o}>{n}</option>)}</select>
      : <input type={f.secret ? 'password' : 'text'} autoComplete={f.secret ? 'new-password' : 'off'} spellCheck={false} maxLength={1000} value={v[k] ?? ''} placeholder={state.filled.includes(k) ? '已填写，不改就空着' : PLACES[k] ?? ''} onChange={e => put(k, e.target.value)} />}</label>)}
    {c === 'push' && !v.topic && <button type="button" className="b" onClick={() => put('topic', `openmarket-${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`)}>随机取一个主题名</button>}
    {c === 'telegram' && <button type="button" className="b" disabled={busy} onClick={() => run(async () => { if (v.token) await save(state.on && !!v.chat); const r = await findChats(); setChats(r.chats); if (r.chats.length === 1) put('chat', r.chats[0]!.id); return r.error ? { text: say(r.error), bad: true } : { text: r.chats.length === 1 ? '找到了，已经填好，再点保存' : '找到几个，选一个' }; })}>查聊天编号</button>}
    {chats.length > 1 && <div className="chats">{chats.map(x => <button type="button" className="b" key={x.id} onClick={() => put('chat', x.id)}>{x.name || x.id}</button>)}</div>}
    {note && <p className={`note ${note.bad ? 'bad' : ''}`} role={note.bad ? 'alert' : 'status'}>{note.text}</p>}
    <div className="go">{(state.filled.length > 0 || state.on) && <button type="button" className="b" disabled={busy} onClick={() => run(async () => { onState(await forgetOutside(c)); return undefined; })}>清空</button>}<span className="grow" />
      {state.on && <button type="button" className="b" disabled={busy} onClick={() => run(async () => { await save(false); return { text: '已关掉，填的内容还留着' }; })}>关掉</button>}
      {state.on && <button type="button" className="b" disabled={busy} onClick={() => run(async () => { const r = await testOutside(c); return r.error ? { text: `没有发成：${say(r.error)}`, bad: true } : { text: '已经发出，去看看收到没有' }; })}>发一条试试</button>}
      <button className="primary" disabled={busy}>{state.on ? '保存' : '保存并打开'}</button></div>
  </form>;
}
