import { useEffect, useRef, useState } from 'react';
import type { Interval } from '@om/shared';
import { intervalLabel } from '../lib/labels.ts';
import { readInterval } from '../lib/typedInterval.ts';

/** 在图上直接打数字就换周期 */
export function IntervalJump({ first, onPick, onSearch, onClose }: { first: string; onPick: (i: Interval) => void; onSearch: (word: string) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), input = useRef<HTMLInputElement>(null), [text, setText] = useState(first), got = readInterval(text);
  useEffect(() => { dialog.current!.showModal(); const n = input.current!.value.length; input.current!.setSelectionRange(n, n); }, []);
  const go = () => { if (!got || 'bad' in got) return; dialog.current!.close(); if ('word' in got) onSearch(got.word); else onPick(got.interval); };
  return <dialog ref={dialog} className="small ivjump" aria-label="换周期" onClose={onClose} onClick={e => { if (e.target === dialog.current) dialog.current!.close(); }}>
    <form onSubmit={e => { e.preventDefault(); go(); }}><label><span>换周期</span><input ref={input} autoFocus autoComplete="off" maxLength={24} value={text} aria-invalid={!!got && 'bad' in got} aria-describedby="ivjump" onChange={e => setText(e.target.value)} /></label>
      <p id="ivjump" role="status" className={got && 'bad' in got ? 'bad' : ''}>{!got ? '打一个数字，例如 5' : 'bad' in got ? got.bad : 'word' in got ? <>按回车搜品种 <b>{got.word}</b></> : <>按回车换到 <b>{intervalLabel(got.interval)}</b></>}</p>
      <p className="mute">只写数字是分钟。后面加 h 是小时，d 是天，w 是周，大写 M 是月。</p></form>
  </dialog>;
}
