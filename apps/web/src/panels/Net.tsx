import { useEffect, useState } from 'react';
import type { NetMode, NetState, NetTry } from '@om/shared';
import { getNet, putNet, testNet } from '../lib/api.ts';
import { app } from '../lib/desktop.ts';

/** 行情走不走代理，和现在连得上哪几家 */
export function NetPage() {
  const [s, setS] = useState<NetState>(), [url, setUrl] = useState(''), [mode, setMode] = useState<NetMode>('auto'), [tries, setTries] = useState<NetTry[]>(), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const took = (v: NetState) => { setS(v); setMode(v.mode); setUrl(v.url); }; useEffect(() => { getNet().then(took, e => setError((e as Error).message)); }, []);
  if (!s) return <p className="note" role="status">{error || '正在读取'}</p>;
  const test = async () => { setTries(undefined); setTries(await testNet()); }, run = (job: () => Promise<void>) => { setBusy(true); setError(''); job().catch(e => setError((e as Error).message)).finally(() => setBusy(false)); };
  const pick = (m: NetMode) => { setMode(m); if (m !== 'manual') run(async () => { took(await putNet(m, '')); await test(); }); };
  return <>
    <div className="lline"><div className="lname">代理</div><div className="choice row" role="group" aria-label="代理">{([['auto', app ? '跟系统一样' : '默认'], ['off', '不用代理'], ['manual', '自己填']] as const).map(([k, t]) => <button key={k} className={mode === k ? 'on' : ''} aria-pressed={mode === k} onClick={() => { if (!busy) pick(k); }}>{t}</button>)}</div></div>
    {mode === 'manual' && <form className="netform" onSubmit={e => { e.preventDefault(); run(async () => { took(await putNet('manual', url)); await test(); }); }}><input aria-label="代理地址" value={url} spellCheck={false} placeholder="127.0.0.1:7890" onChange={e => setUrl(e.target.value)} /><button className="primary" disabled={busy || !url.trim()}>保存并测试</button></form>}
    <p className="note">{s.using ? `现在走代理 ${s.using.replace('http://', '')}` : '现在没有走代理'}</p>
    {s.socks && <p className="note caution">系统里只填了 SOCKS 代理，这里用不了。请选“自己填”，写上代理软件的 HTTP 端口。</p>}
    <div className="lline"><div className="lname">能不能连上</div><button className="b text line" disabled={busy} onClick={() => run(test)}>{busy ? '正在测试' : '测试连接'}</button></div>
    {tries && <ul className="nettry">{tries.map(t => <li key={t.name}><b>{t.name === 'Binance' ? '币安' : t.name}</b><span className={t.ok ? 'up' : 'bad'}>{t.ok ? `连得上，${t.ms} 毫秒` : t.shut ? '对方不对这个地区开放' : '连不上'}</span></li>)}</ul>}
    {tries && !tries.some(t => t.ok) && <p className="note caution">都连不上，是网络到不了这些网站。换个网络，或者打开代理软件以后再测。</p>}
    {error && <p className="note bad" role="alert">{error}</p>}
    <p className="note">这一页改了马上生效，不用重开。只支持 HTTP 代理，代理软件里一般叫“HTTP 端口”或“混合端口”。地址只存在这台电脑上，不进备份。</p>
  </>;
}
