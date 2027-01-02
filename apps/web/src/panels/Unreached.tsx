import { useEffect, useState } from 'react';
import { retryMarket } from '../lib/api.ts';
import { DESK } from '../lib/desk.ts';
import { Icon } from '../ui/Icon.tsx';

/** 行情网站还没连上时，图的位置写什么。刚打开要等一会儿，过 8 秒才说是网络的事 */
export function Unreached({ name, error, onNet }: { /** 哪一家，空的是一家都没连上 */ name: string; /** 本机服务自己的错 */ error: string; onNet: () => void }) {
  const [late, setLate] = useState(false), [busy, setBusy] = useState(false); useEffect(() => { setLate(false); const t = setTimeout(() => setLate(true), 8000); return () => clearTimeout(t); }, [name]);
  if (error || !late) return <div className="cover">{error || (name ? `正在连接 ${name}` : '正在加载品种列表')}</div>;
  return <div className="cover" role="alert"><p><b>{name ? `连不上 ${name}` : '行情网站都连不上'}</b></p><p>{name ? '这个品种的行情来自这家网站。别家的品种照常能看，连上以后这里会自己出来。' : '软件没有坏，是网络到不了行情网站。换个网络，或者打开代理再试。'}</p>
    <div className="go"><button className="b text line" onClick={onNet}><Icon name="signal" />网络和代理</button><button className="primary" disabled={busy} onClick={() => { setBusy(true); retryMarket().catch(() => { /* 下面还会自己重试 */ }).finally(() => setBusy(false)); }}>{busy ? '正在重试' : '重试'}</button></div></div>;
}
/** 正在看的要填密钥才有，但是没有密钥 */
export function NoKey({ onSetup }: { onSetup: () => void }) {
  if (!DESK) return <div className="cover" role="alert"><p><b>看这个品种要用数据密钥</b></p><p>密钥在电脑上填，再同步到这台手机。别的品种照常能看。</p><div className="go"><button className="primary" onClick={onSetup}>看怎么同步</button></div></div>;
  return <div className="cover" role="alert"><p><b>看这个品种，要先填一个免费密钥</b></p><p>填好以后这里会自己出来。别的品种照常能看。</p><div className="go"><button className="primary" onClick={onSetup}>去填密钥</button></div></div>;
}
