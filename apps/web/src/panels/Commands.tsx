import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../ui/Icon.tsx';

/** 能搜到的一个功能。on 有值时是开关 */
export interface Command { id: string; group: string; name: string; /** 也能匹配的叫法 */ alias?: string; key?: string; on?: boolean; off?: boolean; run: () => void }
/** 数字越小越靠前，-1 是不匹配。几个词都要有 */
export function rank(c: Command, q: string): number {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean), name = c.name.toLowerCase(), all = `${name} ${c.group} ${c.alias ?? ''}`.toLowerCase(); if (!words.length) return 0;
  return !words.every(w => all.includes(w)) ? -1 : name === words.join(' ') ? 0 : name.startsWith(words[0]!) ? 1 : words.every(w => name.includes(w)) ? 2 : 3;
}
const RECENT = 'om.recent', recent = (): string[] => { try { const v = JSON.parse(localStorage.getItem(RECENT) ?? '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string').slice(0, 8) : []; } catch { return []; } };
const MOST = 60;
/** Ctrl + K：一个框搜全部功能。空着时先列最近用过的 */
export function Commands({ all, onClose }: { all: Command[]; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), box = useRef<HTMLDivElement>(null), [q, setQ] = useState(''), [at, setAt] = useState(0), [last] = useState(recent);
  useEffect(() => { dialog.current!.showModal(); /* 不然焦点会落在关闭按钮上 */ dialog.current!.querySelector<HTMLElement>('input')!.focus(); }, []);
  const found = useMemo(() => { if (!q.trim()) { const old = last.flatMap(id => all.find(c => c.id === id) ?? []); return [...old, ...all.filter(c => !old.includes(c))]; } return all.map(c => ({ c, s: rank(c, q) })).filter(x => x.s >= 0).sort((a, b) => a.s - b.s).map(x => x.c); }, [all, q, last]), shown = found.slice(0, MOST), mine = q.trim() ? 0 : last.filter(id => all.some(c => c.id === id)).length;
  useEffect(() => setAt(0), [q]); useEffect(() => { box.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); }, [at]);
  // 先关窗口，功能自己可能还要开别的窗口
  const go = (c: Command | undefined) => { if (!c || c.off) return; localStorage.setItem(RECENT, JSON.stringify([c.id, ...recent().filter(x => x !== c.id)].slice(0, 8))); dialog.current!.close(); c.run(); };
  return <dialog ref={dialog} className="tall commands" aria-label="搜功能" onClose={onClose} onClick={e => { if (e.target === dialog.current) dialog.current!.close(); }}>
    <div className="dh"><h2>搜功能</h2><span className="mute">{q.trim() && `${found.length} 个`}</span><button className="b ic" aria-label="关闭" onClick={() => dialog.current!.close()}><Icon name="close" /></button></div>
    <div className="sf"><input autoFocus value={q} placeholder="画图工具、指标、设置，例如 斐波那契、对数、截图" aria-label="搜功能" onChange={e => setQ(e.target.value)} onKeyDown={e => {
      const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); setAt(a => Math.max(0, Math.min(shown.length - 1, a + d))); } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); go(shown[at]); }
    }} /></div>
    <div className="scroll results" ref={box}>
      {shown.map((c, n) => <div key={c.id} className={`res ${n === at ? 'on' : ''}`} onMouseMove={() => { if (n !== at) setAt(n); }}><button className="row r cmd" disabled={c.off} onClick={() => go(c)}><span><b>{c.name}</b></span><small>{n < mine ? '最近用过' : c.group}</small>{c.on !== undefined && <i className="ckb">{c.on && <Icon name="check" />}</i>}{c.key && <kbd>{c.key}</kbd>}</button></div>)}
      {found.length > MOST && <p className="note">还有 {found.length - MOST} 个，多打几个字缩小范围。</p>}{!found.length && <p className="note">没有找到这个功能。</p>}
    </div>
  </dialog>;
}
