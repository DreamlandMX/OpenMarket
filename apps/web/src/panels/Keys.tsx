import { useEffect, useRef, useState } from 'react';
import { houseOf, KEY_HOUSES, type KeyBoard, type KeyId, type KeyState } from '@om/shared';
import { dropKey, firstKey, getKeys, putKey, shareKeys } from '../lib/api.ts';
import { GUIDES, type Sketch, type Step } from '../lib/guides.ts';
import { PACE } from '../lib/labels.ts';
import { EN } from '../lib/words.ts';

export const clock = (t: number) => new Date(t).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' });
/** 现在能不能用，一句话 */
export const nowOf = (k: KeyState) => k.stuck === 'key' ? '密钥不对，要重新填' : k.stuck ? `${k.stuck === 'minute' ? '这一分钟用满了' : k.stuck === 'day' ? '今天用满了' : '连不上'}，${clock(k.until!)} 自动再试` : k.daily ? `今天用了 ${k.used} / ${k.daily} 次` : `每分钟能问 ${k.minute} 次`;

/** 那个网页大概的样子，英文照原样，旁边写中文 */
function Picture({ s }: { s: Sketch }) {
  return <figure className="sketch"><div className="sk"><p className="skurl">{s.url}</p><div>
    <b>{s.title}</b>{s.make && <span className="skb here">{s.make}</span>}
    {s.fields?.map(([raw, zh, put]) => <div key={raw} className="skf"><small><b>{raw}</b>{!EN && ` ${zh}`}</small><span>{put}</span></div>)}
    {s.keys?.map(([raw, zh]) => <div key={raw} className="skf"><small><b>{raw}</b>{!EN && ` ${zh}`}</small><div><span>••••••••••••</span><i className={s.make ? '' : 'here'}>复制</i></div></div>)}
    {s.check && <p className="skcheck">验证的小方块，等它打勾</p>}
    {s.ways?.map(w => <span key={w} className={`skb ${w === s.here ? 'here' : ''}`}>{w}</span>)}<em>{s.tell}</em></div></div>
    <figcaption>示意图。真的网页颜色和位置会不一样，认准英文字就行</figcaption></figure>;
}
const PASTE = (two: boolean): Step => two ? { title: '回到这里，粘贴，点保存', todo: ['点第一个框，按 Ctrl 加 V，粘贴 Key', '点第二个框，按 Ctrl 加 V，粘贴 Secret', '点“保存”，会自己试一下能不能用'] } : { title: '回到这里，粘贴，点保存', todo: ['点“粘贴到这里”那个框', '按 Ctrl 加 V，密钥就进去了', '点“保存”，会自己试一下能不能用'] };

function Teach({ id, paste, onDone, onBack }: { id: KeyId; /** 换密钥时直接到最后一步 */ paste: boolean; onDone: (b: KeyBoard) => void; onBack: () => void }) {
  const g = GUIDES.find(x => x.id === id)!, h = houseOf(id)!, steps = [...g.steps, PASTE(!!h.two)], [at, setAt] = useState(paste ? steps.length - 1 : 0), s = steps[at]!, end = at === steps.length - 1;
  const [key, setKey] = useState(''), [secret, setSecret] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const root = useRef<HTMLDivElement>(null); useEffect(() => { root.current?.closest('.lpage')?.scrollTo(0, 0); }, [at]);
  const save = () => { setBusy(true); setError(''); putKey(id, key, secret).then(onDone, e => setError((e as Error).message)).finally(() => setBusy(false)); };
  return <div className="teach" ref={root}><div className="thead"><button className="b text line" onClick={onBack}>返回</button><b>{h.name}</b><small>不用付钱</small></div>
    <p className="tstep" aria-live="polite">第 {at + 1} 步，一共 {steps.length} 步</p><div className="tbar" aria-hidden="true">{steps.map((_, n) => <i key={n} className={n <= at ? 'on' : ''} />)}</div>
    <div className={`tbody ${s.sketch ? 'two' : ''}`}><div><h3>{s.title}</h3><ol>{s.todo.map(t => <li key={t}>{t}</li>)}</ol>{s.go && <a className="primary tgo" href={s.go.url} target="_blank" rel="noreferrer">{s.go.name}</a>}{s.tip && <p className="ttip">{s.tip}</p>}</div>
      {s.sketch && <Picture s={s.sketch} />}
      {end && <form className="syncform" onSubmit={e => { e.preventDefault(); save(); }}>
        <label>{h.two ? 'Key（第一串）' : '密钥'}<input type="password" value={key} onChange={e => setKey(e.target.value)} placeholder="粘贴到这里" autoComplete="off" spellCheck={false} /></label>
        {h.two && <label>Secret（第二串）<input type="password" value={secret} onChange={e => setSecret(e.target.value)} placeholder="粘贴到这里" autoComplete="off" spellCheck={false} /></label>}
        {error && <p className="note bad" role="alert">{error}</p>}<button className="primary" disabled={busy || !key.trim() || !!h.two && !secret.trim()}>{busy ? '正在检查' : '保存'}</button>
        <p>说密钥不对的话，多半是少复制了几个字。回上一步，重新复制整串。</p></form>}</div>
    <div className="tnav"><button className="b text line" disabled={!at} onClick={() => { setAt(at - 1); setError(''); }}>上一步</button>{!end && <button className="primary" onClick={() => setAt(at + 1)}>我做好了，下一步</button>}</div></div>;
}

/** 各家行情的密钥，和股票先用哪家 */
export function KeysPage({ onSync }: { /** 去“同步”那一页 */ onSync: () => void }) {
  const [b, setB] = useState<KeyBoard>(), [error, setError] = useState(''), [open, setOpen] = useState<{ id: KeyId; paste: boolean } | null>(null), [done, setDone] = useState<KeyId | null>(null), [busy, setBusy] = useState(false);
  useEffect(() => { let gone = false; const load = () => getKeys().then(v => { if (!gone) setB(v); }, e => { if (!gone) setError((e as Error).message); }); void load(); const t = setInterval(load, 10_000); return () => { gone = true; clearInterval(t); }; }, []);
  if (!b) return <p className="note" role="status">{error || '正在读取'}</p>;
  if (open) return <Teach key={open.id} {...open} onBack={() => setOpen(null)} onDone={v => { setB(v); setOpen(null); setDone(open.id); }} />;
  const run = (job: Promise<KeyBoard>) => { setBusy(true); setError(''); job.then(setB, e => setError((e as Error).message)).finally(() => setBusy(false)); };
  const of = (id: KeyId) => b.keys.find(k => k.id === id)!, houses = KEY_HOUSES.filter(h => h.stock), order = b.first ? [...houses].sort((x, y) => +(y.id === b.first) - +(x.id === b.first)) : houses, some = houses.some(h => of(h.id).on), none = b.keys.every(k => !k.on);
  return <div className="keys">
    {done ? <div className="kdone" role="status"><b>好了，{houseOf(done)!.name} 可以用了</b><p>{done === 'oanda' ? '去搜索里输“黄金”或“欧元”，选右边写着 OANDA 的那一行。' : '去搜索里输“苹果”或 AAPL，选标着“正股”的那一行。'}</p></div>
      : none && <><h3>填一个免费密钥，就能看更多行情</h3><dl className="kwhat"><div><dt>密钥是什么</dt><dd>行情网站发给你的一串字，像一张免费的入场券。</dd></div><div><dt>要不要钱</dt><dd>不要。网页让你绑卡或升级，都不用点。</dd></div><div><dt>要填几个</dt><dd>填一个就能用。多填几个，一家用满了会自动换下一家。</dd></div></dl></>}
    {error && <p className="note bad" role="alert">{error}</p>}
    {GUIDES.map(g => { const k = of(g.id); return <div key={g.id} className="krow"><div><b>{houseOf(g.id)!.name}</b><em>{g.tag}</em><small>{g.gives}</small>{k.on && <small className={k.stuck ? 'kbad' : 'kok'}>{k.stuck ? '' : '已经填好。'}{nowOf(k)}</small>}</div>
      {k.on ? <div className="kbtns"><button className="b text line" disabled={busy} onClick={() => setOpen({ id: g.id, paste: true })}>换密钥</button><button className="b text line" disabled={busy} onClick={() => run(dropKey(g.id))}>删掉</button></div> : <button className={none && g.id === 'twelve' ? 'primary' : 'b text line'} onClick={() => setOpen({ id: g.id, paste: false })}>一步一步教我</button>}</div>; })}
    <div className="krow"><div><b>Kraken、Gemini、HTX、Deribit</b><small>加密货币。不用密钥，直接就能看</small></div><small className="kok">不用填</small></div>
    {some && <><h3>股票先用哪一家</h3><p className="note flush">从上往下用。上面的用满了、连不上，或者没有这只股票，就自动换到下面的，恢复了再换回来。整张图一起换，不会把两家的价格拼在一起。</p>
      <ol className="kroute">{order.map(h => { const k = of(h.id); return <li key={h.id} className={k.on && h.id === b.using ? 'on' : ''}><span><b>{h.name}</b><small className={k.on && k.stuck ? 'kbad' : ''}>{!k.on ? '没填密钥，跳过' : k.stuck ? nowOf(k) : `${h.id === b.using ? '正在用' : '等着'}，${PACE[h.pace]}`}</small></span>{k.on && h.id !== order[0]!.id && <button className="b text line" disabled={busy} onClick={() => run(firstKey(h.id))}>先用这家</button>}</li>; })}</ol>{b.first && <button className="textlink" disabled={busy} onClick={() => run(firstKey())}>恢复原来的次序</button>}</>}
    {!none && <><h3>手机上也能看</h3><div className="krow"><div><b>同步到我的手机</b><small>{b.synced ? '手机自己去取行情，电脑关着也能看。在这里换了或删了密钥，手机也跟着变' : '手机和电脑还没有连上同步，先去连上，再回来打开'}</small>{b.share && <small className="kok">已经打开。手机也要更新到 0.2.9.1 以上</small>}</div>
      {b.synced ? <button className={b.share ? 'b text line' : 'primary'} disabled={busy} aria-pressed={!!b.share} onClick={() => run(shareKeys(!b.share))}>{b.share ? '关掉' : '打开'}</button> : <button className="b text line" onClick={onSync}>去连手机</button>}</div>
      <p className="note flush">密钥先在这台电脑上加密，再送到扫过码的设备，中转看不懂。免费次数是电脑和手机一起用的。手机丢了，要到行情网站上换一个新密钥。</p></>}
    <p className="note flush">密钥存在这台电脑上，不进备份，只用来看行情，不会下单。只用免费的次数，用完就停，不会扣钱。</p>
    <p className="note flush">这些免费额度是给个人自己用的。把软件发给别人时，每个人要填自己的密钥。</p>
  </div>;
}
