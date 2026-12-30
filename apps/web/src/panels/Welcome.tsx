import { useEffect, useRef } from 'react';
import { LangPick } from './LangPick.tsx';
import { Icon, type IconName } from '../ui/Icon.tsx';

const KEY = 'om.welcomed';
/** 第一次打开时说一下从哪里开始。每一项点了就直接打开 */
export function Welcome({ onSearch, onIndicator, onAlert, onSync, onClose }: { onSearch: () => void; onIndicator: () => void; onAlert: () => void; onSync: () => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), end = () => dialog.current!.close(), then = (f: () => void) => () => { end(); f(); }; useEffect(() => { dialog.current!.showModal(); dialog.current!.focus(); }, []);
  const line = (icon: IconName, name: string, text: string, run: () => void) => <button className="wstep" onClick={then(run)}><Icon name={icon} /><span><b>{name}</b><small>{text}</small></span></button>;
  return <dialog ref={dialog} tabIndex={-1} className="small wide welcome" aria-label="从哪里开始" onClose={() => { localStorage.setItem(KEY, '1'); onClose(); }} onClick={e => { if (e.target === dialog.current) end(); }}>
    <div className="dh"><h2>从哪里开始</h2><button className="b ic" aria-label="关闭" title="关闭" onClick={end}><Icon name="close" /></button></div>
    <div className="wsteps">{line('search', '找一个品种', '美股、指数、商品和加密货币都能搜', onSearch)}{line('indicator', '加一个指标', '均线、MACD、RSI，也能自己写 Pine', onIndicator)}{line('bell', '设一个提醒', '价格到了就通知你', onAlert)}{line('link', '手机和电脑同步', '可选。要先有朋友的邀请码，或者花五分钟自己搭，不急着用', onSync)}</div>
    <div className="go"><LangPick /><button className="primary" onClick={end}>直接看图</button></div>
  </dialog>;
}
