import { useEffect, useRef, useState } from 'react';
import { ACTIONS, actionOf, changedKeys, comboFor, comboOf, comboText, refuseCombo, resetKeys, setKey, useKeys, type KeyId } from '../lib/keys.ts';
import { Icon } from '../ui/Icon.tsx';

/** 固定不变的 */
const FIXED: Record<string, [string, string][]> = {
  常用: [['字母', '搜品种'], ['数字，再回车', '换周期，5 是 5 分钟，4h 是 4 小时'], [',', '打开换周期的小窗口'], ['Tab', '几张图时选下一张，加 Shift 是上一张'], ['Ctrl + Z', '撤销上一步，画线、指标、品种和周期都算'], ['Ctrl + Y', '重做'], ['Ctrl + /', '也能打开这张表'], ['Alt + 1 到 9', '切到第几个标签页'], ['Esc', '取消正在做的事']],
  图表: [['Shift + 滚轮', '左右移动'], ['Ctrl + 滚轮', '以光标为中心缩放']],
  画线: [['Ctrl + C', '复制选中的画线'], ['Ctrl + V', '粘贴画线'], ['双击画线', '打开它的设置'], ['画的时候按 Shift', '保持水平、竖直或 45 度'], ['Shift + 点图', '量涨跌和时间'], ['Ctrl + 拖画线', '拖出一条新的'], ['Ctrl + 点画线', '多选几条'], ['← → ↑ ↓', '选中画线时挪动它，加 Shift 是 10 倍'], ['Delete', '删除选中的画线']],
  回放: [['空格', '播放或暂停'], ['←', '往前退一根'], ['Shift + ↓', '播放或暂停'], ['→', '往后走一根'], ['Shift + →', '往后走一根']],
};
const nameOf = (id: KeyId) => ACTIONS.find(a => a.id === id)!.name;
export function Shortcuts({ onClose }: { onClose: () => void }) {
  useKeys();
  const dialog = useRef<HTMLDialogElement>(null); useEffect(() => dialog.current!.showModal(), []);
  /** 正在改哪一个。combo 是按下的、但有问题的那组 */
  const [now, setNow] = useState<{ id: KeyId; combo?: string; why?: string; taken?: KeyId } | null>(null), at = useRef(now); at.current = now;
  useEffect(() => {
    if (!now) return;
    const key = (e: KeyboardEvent) => {
      const { id, taken } = at.current!, onButton = (e.target as HTMLElement).closest('.keyask button'); if (e.isComposing || e.code === 'Tab' || onButton && (e.code === 'Enter' || e.code === 'Space')) return;
      e.preventDefault(); e.stopImmediatePropagation(); if (e.code === 'Escape') return setNow(null); if (e.repeat) return;
      const combo = comboOf(e); if (!combo) return; const why = refuseCombo(combo), who = actionOf(combo);
      if (why) return setNow({ id, combo, why }); if (who && who !== id) return setNow({ id, combo, taken: who }); void taken; setKey(id, combo); setNow(null);
    };
    addEventListener('keydown', key, true); return () => removeEventListener('keydown', key, true);
  }, [now !== null]);
  const [text, setText] = useState(''), want = text.trim().toLowerCase(), fits = (...s: string[]) => s.some(x => x.toLowerCase().replaceAll(' ', '').includes(want.replaceAll(' ', '')));
  const row = (id: KeyId) => {
    const combo = comboFor(id), on = now?.id === id, usual = ACTIONS.find(a => a.id === id)!.usual;
    return <div key={id} className={on ? 'on' : ''}><dt>{nameOf(id)}</dt><dd>
      {combo !== usual && !on && <button className="b ic" aria-label={`${nameOf(id)}恢复默认`} title={usual ? `恢复成 ${comboText(usual)}` : '恢复成没有快捷键'} onClick={() => { const who = usual ? actionOf(usual) : undefined; if (who && who !== id) setNow({ id, combo: usual, taken: who }); else setKey(id, usual); }}><Icon name="undo" /></button>}
      <button className={`setkey ${combo ? '' : 'none'}`} aria-pressed={on} aria-label={`${nameOf(id)}的快捷键${combo ? `，现在是 ${comboText(combo)}` : '，还没有'}，点一下修改`} onClick={() => setNow(on ? null : { id })}>{on ? '按下新的按键' : combo ? <kbd>{comboText(combo)}</kbd> : '设置'}</button></dd>
      {on && <div className="keyask" role="status">{now.taken ? <><p>{comboText(now.combo!)} 现在是“{nameOf(now.taken)}”。换过来以后，它就没有快捷键了。</p><button className="b text" onClick={() => { setKey(id, now.combo!); setNow(null); }}>换过来</button></> : <p>{now.why ? `${comboText(now.combo!)} 不能用。${now.why}。` : '直接按键盘，按 Esc 取消。'}</p>}
        {combo && !now.taken && <button className="b text" onClick={() => { setKey(id, ''); setNow(null); }}>去掉快捷键</button>}<button className="b text" onClick={() => setNow(null)}>取消</button></div>}
    </div>;
  };
  return <dialog ref={dialog} className="keys" aria-label="快捷键" onClose={onClose} onClick={e => { if (e.target === dialog.current) dialog.current!.close(); }}>
    <div className="dh"><h2>快捷键</h2><button className="b text" disabled={!Object.keys(changedKeys()).length} onClick={() => { setNow(null); resetKeys(); }}>全部恢复默认</button><button className="b ic" aria-label="关闭" onClick={() => dialog.current!.close()}><Icon name="close" /></button></div>
    <label className="searchbox"><Icon name="search" /><input type="search" value={text} placeholder="搜快捷键，例如 截图、Alt + H" aria-label="搜快捷键" onChange={e => { setNow(null); setText(e.target.value); }} /></label>
    <div className="keysets"><p className="note">点右边的按键就能改。灰色的是固定的，不能改。</p>{['常用', '图表', '画线', '回放'].map(name => ({ name, own: ACTIONS.filter(a => a.group === name && fits(a.name, comboText(comboFor(a.id)))), set: (FIXED[name] ?? []).filter(([key, what]) => fits(key, what)) })).filter(g => g.own.length + g.set.length).map(({ name, own, set }) => <section key={name}><h3>{name}</h3><dl>{own.map(a => row(a.id))}{set.map(([key, what]) => <div key={key} className="fixed"><dt>{what}</dt><dd><kbd>{key}</kbd></dd></div>)}</dl></section>)}{want && !ACTIONS.some(a => fits(a.name, comboText(comboFor(a.id)))) && !Object.values(FIXED).flat().some(([k, w]) => fits(k, w)) && <p className="note">没有找到这个快捷键。</p>}</div>
  </dialog>;
}
