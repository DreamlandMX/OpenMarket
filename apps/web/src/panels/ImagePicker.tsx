import { useEffect, useRef, useState } from 'react';
import type { DrawingLayer } from '../chart/drawings.ts';
import { keepImage, pictureIn } from '../lib/images.ts';
import { Icon } from '../ui/Icon.tsx';

/** 挑一张图片放到图上：选文件、粘贴或者拖进来 */
export function ImagePicker({ layer }: { layer: DrawingLayer }) {
  const dialog = useRef<HTMLDialogElement>(null), file = useRef<HTMLInputElement>(null), alive = useRef(true), [busy, setBusy] = useState(false), [over, setOver] = useState(false), [error, setError] = useState('');
  useEffect(() => { alive.current = true; dialog.current!.showModal(); dialog.current!.querySelector<HTMLElement>('.primary')!.focus(); return () => { alive.current = false; }; }, []);
  const take = (f: File | null | undefined) => {
    if (!f) return setError('里面没有图片'); if (busy) return; setBusy(true); setError('');
    // 存的时候关掉了窗口，就不再放
    keepImage(f).then(p => { if (alive.current) layer.picture(p.id, p.width, p.height); }, e => { if (alive.current) { setBusy(false); setError((e as Error).message); } });
  };
  return <dialog ref={dialog} className="small putimage" aria-label="在图上放图片" onClose={() => layer.unchoose()} onPaste={e => { e.preventDefault(); take(pictureIn(e.clipboardData)); }} onClick={e => { if (e.target === dialog.current) dialog.current!.close(); }}>
    <div className="dh"><h2>在图上放图片</h2><button className="b ic" type="button" aria-label="关闭" onClick={() => dialog.current!.close()}><Icon name="close" /></button></div>
    <div className={`drop ${over ? 'on' : ''}`} onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); take(pictureIn(e.dataTransfer)); }}>
      <button className="primary" disabled={busy} onClick={() => file.current!.click()}>{busy ? '正在存图片' : '选择图片'}</button>
      <p>也可以按 Ctrl + V 粘贴，或者把图片拖到这里。</p>
      <input ref={file} type="file" hidden aria-label="图片文件" accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif" onChange={e => { take(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
    {error && <p className="note bad" role="alert">{error}</p>}
    <p className="note">图片只存在你自己的设备上，拍摄地点会去掉。开了同步，先加密再送到你别的设备。放好以后可以拖动，拉两个角改大小。</p>
  </dialog>;
}
