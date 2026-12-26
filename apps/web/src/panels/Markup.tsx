import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { paintMark, textSize, worth, type Kind, type Mark } from './marks.ts';

const TOOLS: [Kind, IconName, string][] = [['pen', 'brush', '画笔'], ['arrow', 'arrow', '箭头'], ['rect', 'rect', '方框'], ['text', 'text', '文字']];
const COLORS: [string, string][] = [['#e5605c', '红'], ['#d9923f', '橙'], ['#35b58a', '绿'], ['#4f87d6', '蓝'], ['#ffffff', '白'], ['#0f1113', '黑']], SIZES = [2, 4, 6];

/** 在截好的图片上画几笔，再复制或保存。只改这张图片，不动图表 */
export function Markup({ picture, onCopy, onSave, onClose }: { picture: Blob; onCopy: (made: Promise<Blob>) => void; onSave: (made: Promise<Blob>) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), canvas = useRef<HTMLCanvasElement>(null), [image, setImage] = useState<ImageBitmap | null>(null), [bad, setBad] = useState(false);
  const [marks, setMarks] = useState<Mark[]>([]), [gone, setGone] = useState<Mark[]>([]), [draft, setDraft] = useState<Mark | null>(null), [tool, setTool] = useState<Kind>('pen'), [color, setColor] = useState(COLORS[0]![0]), [size, setSize] = useState(4), [asking, setAsking] = useState(false);
  // 高分屏的图片比看到的大，笔画按同样的倍数放大
  const k = devicePixelRatio;
  useEffect(() => { dialog.current!.showModal(); let live = true; createImageBitmap(picture).then(i => { if (live) setImage(i); else i.close(); }, () => setBad(true)); return () => { live = false; }; }, [picture]);
  useEffect(() => {
    const c = canvas.current; if (!c || !image) return; if (c.width !== image.width) { c.width = image.width; c.height = image.height; } const g = c.getContext('2d')!;
    g.clearRect(0, 0, c.width, c.height); g.drawImage(image, 0, 0); for (const m of draft && draft.kind !== 'text' ? [...marks, draft] : marks) paintMark(g, m);
  }, [image, marks, draft]);
  const at = (e: PointerEvent): [number, number] => { const c = canvas.current!, r = c.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * c.width, (e.clientY - r.top) / r.height * c.height]; };
  const add = (m: Mark | null) => { setDraft(null); if (m && worth(m)) { setMarks(a => [...a, m]); setGone([]); } };
  const down = (e: PointerEvent) => {
    if (e.button || !image) return; if (draft?.kind === 'text') { add(draft); return; } const p = at(e), base = { color, size: size * k };
    if (tool === 'text') { e.preventDefault(); setDraft({ kind: 'text', ...base, at: p, text: '' }); return; }
    e.currentTarget.setPointerCapture(e.pointerId); setDraft(tool === 'pen' ? { kind: 'pen', ...base, at: [p] } : { kind: tool, ...base, from: p, to: p });
  };
  const move = (e: PointerEvent) => { if (!draft || draft.kind === 'text') return; const p = at(e); setDraft(draft.kind === 'pen' ? { ...draft, at: [...draft.at, p] } : { ...draft, to: p }); };
  const undo = () => { const last = marks.at(-1); if (last) { setMarks(marks.slice(0, -1)); setGone([last, ...gone]); } }, redo = () => { const [next, ...rest] = gone; if (next) { setMarks([...marks, next]); setGone(rest); } };
  const made = () => new Promise<Blob>((ok, no) => { const c = document.createElement('canvas'); c.width = image!.width; c.height = image!.height; const g = c.getContext('2d')!; g.drawImage(image!, 0, 0); for (const m of draft && worth(draft) ? [...marks, draft] : marks) paintMark(g, m); c.toBlob(b => b ? ok(b) : no(new Error('图片没有生成')), 'image/png'); });
  const leave = () => { if (marks.length && !asking) setAsking(true); else dialog.current!.close(); };
  const box = canvas.current?.getBoundingClientRect(), shell = canvas.current?.parentElement?.getBoundingClientRect(), zoom = box && image ? box.width / image.width : 1;
  return <dialog ref={dialog} className="markup" aria-label="在截图上涂改" onClose={onClose} onCancel={e => { e.preventDefault(); if (draft) setDraft(null); else leave(); }} onKeyDown={e => { if (!(e.ctrlKey || e.metaKey) || (e.target as HTMLElement).tagName === 'TEXTAREA') return; const key = e.key.toLowerCase(); if (key === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); } else if (key === 'y') { e.preventDefault(); redo(); } }}>
    <div className="dh"><h2>在截图上涂改</h2>
      <div className="mtools" role="toolbar" aria-label="涂改工具">
        {TOOLS.map(([t, icon, name]) => <button key={t} className={`b ic ${t === tool ? 'on' : ''}`} aria-pressed={t === tool} aria-label={name} title={name} onClick={() => { if (draft) add(draft); setTool(t); }}><Icon name={icon} /></button>)}<span className="sep" />
        {COLORS.map(([c, name]) => <button key={c} className={`b ic ${c === color ? 'on' : ''}`} aria-pressed={c === color} aria-label={`${name}色`} title={`${name}色`} onClick={() => { setColor(c); if (draft?.kind === 'text') setDraft({ ...draft, color: c }); }}><i className="swatch" style={{ background: c }} /></button>)}<span className="sep" />
        {SIZES.map((s, i) => <button key={s} className={`b ic ${s === size ? 'on' : ''}`} aria-pressed={s === size} aria-label={['细', '中', '粗'][i]} title={['细', '中', '粗'][i]} onClick={() => { setSize(s); if (draft?.kind === 'text') setDraft({ ...draft, size: s * k }); }}><i className="stroke" style={{ height: s, width: 16 }} /></button>)}<span className="sep" />
        <button className="b ic" aria-label="撤销" title="撤销（Ctrl + Z）" disabled={!marks.length} onClick={undo}><Icon name="undo" /></button><button className="b ic" aria-label="重做" title="重做（Ctrl + Y）" disabled={!gone.length} onClick={redo}><Icon name="redo" /></button>
      </div>
      <button className="b text" disabled={!image} onClick={() => onCopy(made())}><Icon name="copy" />复制</button><button className="b text" disabled={!image} onClick={() => onSave(made())}><Icon name="save" />保存</button><button className="b ic" aria-label="关闭" title="关闭" onClick={leave}><Icon name="close" /></button></div>
    {asking && <div className="tplask" role="alert"><p>画的几笔还没有保存，关掉就没有了。</p><button className="b" onClick={() => setAsking(false)}>接着画</button><button className="primary" onClick={() => dialog.current!.close()}>不要了</button></div>}
    <div className="mshell">{bad ? <p className="note bad">这张截图打不开，请关掉重新截</p> : <canvas ref={canvas} className={tool} aria-label="截图" onPointerDown={down} onPointerMove={move} onPointerUp={() => { if (draft && draft.kind !== 'text') add(draft); }} onPointerCancel={() => { if (draft?.kind !== 'text') setDraft(null); }} />}
      {draft?.kind === 'text' && box && shell && <textarea key={draft.at.join()} autoFocus rows={1} aria-label="写在图上的字" placeholder="写字，点别处完成" value={draft.text} style={{ left: box.left - shell.left + draft.at[0] * zoom, top: box.top - shell.top + draft.at[1] * zoom, fontSize: Math.max(12, textSize(draft.size) * zoom), color: draft.color }} onChange={e => setDraft({ ...draft, text: e.target.value })} />}
    </div>
  </dialog>;
}
