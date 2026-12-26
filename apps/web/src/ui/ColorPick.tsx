import { useState } from 'react';
import { readColor } from '../chart/look.ts';
import { cssColor } from './ColorMenu.tsx';
import { Menu } from './Menu.tsx';

/** 每列从浅到深 */
const COMMON = ['#ffffff', '#d5d8da', '#9aa0a2', '#5d6465', '#2a2f33', '#0f1113', '#f3a29f', '#e5605c', '#a62f2c', '#f2c48d', '#d9923f', '#8f5a1c', '#f0e08c', '#dcc24a', '#8a7614', '#94d6b8', '#35b58a', '#0c6b4d', '#9ad5e0', '#45a9c0', '#1b6475', '#a5c3f0', '#4f87d6', '#234f94', '#efb7cb', '#d06b93', '#87345a'];

/** 选颜色：常用色，或者自己输入色号。own 是“默认”对应的颜色 */
export function ColorPick({ label, value, own, off, onPick }: { label: string; value: string | undefined; own: string; off?: boolean; onPick: (c: string | null) => void }) {
  return <span className={`pick ${off ? 'off' : ''}`}><Menu label={label} width={276} className="ic" trigger={<i className="swatch" style={{ background: cssColor(value ?? own) }} />}>{close => <Body key={value} value={value} own={own} onPick={onPick} close={close} />}</Menu></span>;
}
function Body({ value, own, onPick, close }: { value: string | undefined; own: string; onPick: (c: string | null) => void; close: () => void }) {
  const [text, setText] = useState(value ?? ''), typed = readColor(text), bad = text.trim() !== '' && !typed;
  return <>
    <div className="item"><button className={value ? '' : 'on'} aria-pressed={!value} onClick={() => { onPick(null); close(); }}><i className="swatch" style={{ background: cssColor(own) }} /><span>默认</span></button></div>
    <div className="palette">{COMMON.map(c => <button key={c} aria-label={c} title={c} aria-pressed={c === value} className={c === value ? 'on' : ''} onClick={() => { onPick(c); close(); }}><i style={{ background: c }} /></button>)}</div>
    <form className="hex" onSubmit={e => { e.preventDefault(); if (typed) { onPick(typed); close(); } }}><input aria-label="色号" placeholder="色号，例如 #35b58a" value={text} maxLength={9} spellCheck={false} aria-invalid={bad} onChange={e => setText(e.target.value)} /><button className="primary" disabled={!typed}>用这个</button></form>
    {bad && <p className="note" role="status">色号是 3 位或 6 位，只有 0–9 和 a–f</p>}
  </>;
}
