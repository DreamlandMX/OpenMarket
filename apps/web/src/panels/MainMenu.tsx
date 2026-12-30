import { useState } from 'react';
import { isOwn, openOwn, turnOwn } from '../lib/ownWindow.ts';
import { app, openInBrowser } from '../lib/desktop.ts';
import { keyText, useKeys, type KeyId } from '../lib/keys.ts';
import { syncLine, useMe, useSyncState } from '../lib/me.ts';
import type { View } from '../lib/view.ts';
import { Face } from '../ui/Face.tsx';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { Menu } from '../ui/Menu.tsx';
import { LangPick } from './LangPick.tsx';

/** 左上角的主菜单 */
export function MainMenu({ onMe, onBoard, view, set, onFind, onSetup, onBackup, onUpdate, onSync, onFull, onKeys, onHelp }: { /** 改名字和头像 */ onMe: () => void; onUpdate: () => void; onSync: () => void; onBoard: (b: 'yields' | 'options' | 'today') => void; view: View; set: (v: Partial<View>) => void; onFind: () => void; onSetup: () => void; onBackup: () => void; onFull: () => void; onKeys: () => void; onHelp?: () => void }) {
  const [own, setOwn] = useState(isOwn); useKeys(); const me = useMe(), sync = useSyncState();
  return <Menu label="主菜单" width={264} className="ic mainbtn" trigger={/* 设过名字或头像就换成自己的 */ me.name || me.face ? <Face me={me} size={24} /> : <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3v10M11 3v10" stroke="currentColor" /><path className="u" d="M3.500 5h3v5h-3z" /><path className="d" d="M9.500 6h3v5h-3z" /></svg>}>{close => {
    const item = (icon: IconName, name: string, run: () => void, key?: KeyId) => <div className="item"><button onClick={() => { close(); run(); }}><Icon name={icon} /><span>{name}</span>{key && keyText(key) && <kbd>{keyText(key)}</kbd>}</button></div>;
    const flip = (icon: IconName, name: string, on: boolean, run: () => void) => <div className="item"><button role="switch" aria-checked={on} onClick={run}><Icon name={icon} /><span>{name}</span><i className={`flick ${on ? 'on' : ''}`} /></button></div>;
    return <>
      <button type="button" className="merow" onClick={() => { close(); onMe(); }}><Face me={me} size={40} /><span><b>{me.name || '设置名字和头像'}</b><small>{me.name || me.face ? '改名字和头像' : '给自己认的，不是账号'}</small></span></button>
      <button type="button" className="merow sync" onClick={() => { close(); onSync(); }}><Icon name="link" /><span><b>手机和电脑同步</b><small>{sync.on ? syncLine(sync) : '可选，不同步也能用'}</small></span></button><hr />
      {item('search', '搜功能', onFind, 'find')}{item('settings', '设置', onSetup)}{item('full', '全屏', onFull, 'full')}
      {flip('moon', '深色主题', view.theme === 'dark', () => set({ theme: view.theme === 'dark' ? 'light' : 'dark' }))}{flip('rail', '画图工具栏', view.rail, () => set({ rail: !view.rail }))}{flip('comment', '画图工具的说明', view.look.toolNotes, () => set({ look: { ...view.look, toolNotes: !view.look.toolNotes } }))}{flip('candle_solid', '红涨绿跌', view.updown === 'red', () => set({ updown: view.updown === 'red' ? 'green' : 'red' }))}
      <div className="item langrow"><span><Icon name="globe" />语言</span><LangPick /></div>
      <hr />{item('details', '今日概览', () => onBoard('today'))}{item('chart', '国债收益率曲线', () => onBoard('yields'))}{item('table', '期权链（BTC、ETH）', () => onBoard('options'))}<hr />
      {item('browser', '新开一个窗口', openOwn)}<div className="item"><button role="switch" aria-checked={own} title="打开后，这个窗口换品种、周期和标签页，不影响别的窗口。自选、画线、提醒和设置照样共用" onClick={() => { turnOwn(!own, 'om.tabs'); setOwn(!own); }}><Icon name="part" /><span>这个窗口自己看自己的</span><i className={`flick ${own ? 'on' : ''}`} /></button></div><hr />
      {onHelp && item('comment', '怎么用', onHelp)}{item('keys', '快捷键', onKeys, 'keys')}{item('save', '备份和恢复', onBackup)}{item('update', '检查更新', onUpdate)}
      {app && <><hr />{item('browser', '在网页上打开', () => openInBrowser())}{item('quit', '退出软件', () => app!.quit())}</>}
    </>;
  }}</Menu>;
}
