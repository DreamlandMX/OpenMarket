import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { FACES, INKS, MAX_NAME, MAX_PHOTO, tidyName, type Face as FaceOf, type FaceInk, type FacePic } from '@om/shared';
import { saveMe, useMe } from '../lib/me.ts';
import { Face } from '../ui/Face.tsx';
import { Icon } from '../ui/Icon.tsx';

const PIC_NAMES: Record<FacePic, string> = { candles: 'K 线', mountain: '山', wave: '海浪', sun: '太阳', moon: '月亮', star: '星星', leaf: '叶子', cat: '猫', whale: '鲸鱼', bull: '牛', bear: '熊', rocket: '火箭' };
const INK_NAMES: Record<FaceInk, string> = { slate: '灰', green: '绿', blue: '蓝', teal: '青', amber: '黄', red: '红', brown: '棕' };

/** 头像加名字的一行，点开就能改 */
export function MeCard() {
  const me = useMe(), [open, setOpen] = useState(false);
  return <><button type="button" className="mecard" onClick={() => setOpen(true)}><Face me={me} size={48} /><span><b>{me.name || '设置名字和头像'}</b><small>{me.name || me.face ? '点这里修改，所有设备一起换' : '给自己认的，不是账号'}</small></span><Icon name="right" /></button>{open && <MeDialog onClose={() => setOpen(false)} />}</>;
}

/** 改名字、选头像。选了就存，不用再点保存 */
export function MeDialog({ onClose }: { onClose: () => void }) {
  const me = useMe(), dialog = useRef<HTMLDialogElement>(null), file = useRef<HTMLInputElement>(null), [name, setName] = useState<string | null>(null), [error, setError] = useState(''), [photo, setPhoto] = useState<File | null>(null);
  const face = me.face && 'pic' in me.face ? me.face : null, [ink, setInk] = useState<FaceInk>('teal'), color = face?.ink ?? ink;
  useEffect(() => { dialog.current!.showModal(); }, []);
  const put = (p: Parameters<typeof saveMe>[0]) => { setError(''); saveMe(p).catch(e => setError(`没有存成：${(e as Error).message}`)); };
  const keep = () => { if (name === null) return; const v = tidyName(name); setName(null); if (v !== me.name) put({ name: v }); };
  return <dialog ref={dialog} className="small me" aria-label="名字和头像" onClose={e => { if (e.target !== dialog.current) return; keep(); onClose(); }} onClick={e => { if (e.target === dialog.current) dialog.current!.close(); }}>
    <div className="dh"><h2>{photo ? '裁一下照片' : '名字和头像'}</h2><button className="b ic" type="button" aria-label="关闭" onClick={() => dialog.current!.close()}><Icon name="close" /></button></div>
    {photo ? <Crop file={photo} onDone={f => { setPhoto(null); if (f) put({ face: f }); }} onError={t => { setPhoto(null); setError(t); }} /> : <div className="mebody">
      <div className="metop"><Face me={{ ...me, name: name === null ? me.name : tidyName(name) }} size={72} /><label>名字<input value={name ?? me.name} maxLength={MAX_NAME * 2} autoComplete="off" spellCheck={false} placeholder="可以不填" enterKeyHint="done" onChange={e => setName(e.target.value)} onBlur={keep} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur(); }} /></label></div>
      <h3>图案</h3><div className="mepics" role="group" aria-label="图案">{FACES.map(pic => <button key={pic} type="button" className={face?.pic === pic ? 'on' : ''} aria-pressed={face?.pic === pic} aria-label={PIC_NAMES[pic]} title={PIC_NAMES[pic]} onClick={() => put({ face: { pic, ink: color } })}><Face me={{ name: '', face: { pic, ink: color } }} size={44} /></button>)}</div>
      <h3>底色</h3><div className="meinks" role="group" aria-label="底色">{(Object.keys(INKS) as FaceInk[]).map(k => <button key={k} type="button" className={color === k ? 'on' : ''} aria-pressed={color === k} aria-label={INK_NAMES[k]} title={INK_NAMES[k]} onClick={() => { setInk(k); if (face) put({ face: { ...face, ink: k } }); }}><i style={{ background: INKS[k] }} /></button>)}</div>
      <div className="mego"><button type="button" className="b text line" onClick={() => { /* 手机选照片时页面可能被重开，名字先存好 */ keep(); file.current!.click(); }}><Icon name="photo" />选一张照片</button>{me.face && <button type="button" className="b text" onClick={() => put({ face: null })}>去掉头像</button>}</div>
      <input ref={file} type="file" hidden aria-label="照片文件" accept="image/jpeg,image/png,image/webp" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; setError(''); if (f) setPhoto(f); }} />
      {error && <p className="note bad" role="alert">{error}</p>}
      <p className="note">不是账号，别人看不到。开了同步，几台设备用同一个，送出去之前先加密。照片只留裁好的一小张，拍摄地点会去掉。</p>
    </div>}
  </dialog>;
}

/** 裁图框边长、存下来的边长 */
const VIEW = 240, SIZE = 192, MOST = 5;
/** 挪动和放大照片，只留圆圈里的。原图不解成整张大图，手机上才不会占太多内存 */
function Crop({ file, onDone, onError }: { file: File; onDone: (f: FaceOf | null) => void; onError: (text: string) => void }) {
  const [url, setUrl] = useState(''), img = useRef<HTMLImageElement>(null), [nat, setNat] = useState<{ w: number; h: number } | null>(null), [at, setAt] = useState({ z: 1, x: .5, y: .5 }), fingers = useRef(new Map<number, { x: number; y: number }>());
  useEffect(() => { const u = URL.createObjectURL(file); setUrl(u); return () => URL.revokeObjectURL(u); }, [file]);
  const least = nat ? Math.min(nat.w, nat.h) : 1;
  /** x、y 是圆心在照片的哪里，0 到 1。不许露出照片外面 */
  const fit = (p: typeof at) => { if (!nat) return p; const z = Math.min(MOST, Math.max(1, p.z)), side = least / z / 2, clamp = (v: number, whole: number) => Math.min(1 - side / whole, Math.max(side / whole, v)); return { z, x: clamp(p.x, nat.w), y: clamp(p.y, nat.h) }; };
  const drag = (dx: number, dy: number, more = 1) => setAt(p => { if (!nat) return p; const px = least / p.z / VIEW; return fit({ z: p.z * more, x: p.x - dx * px / nat.w, y: p.y - dy * px / nat.h }); });
  const move = (e: PointerEvent) => {
    const all = fingers.current, was = all.get(e.pointerId); if (!was) return; const now = { x: e.clientX, y: e.clientY }, other = [...all].find(([id]) => id !== e.pointerId)?.[1], gap = (p: { x: number; y: number }) => Math.max(1, Math.hypot(p.x - other!.x, p.y - other!.y));
    all.set(e.pointerId, now); drag((now.x - was.x) / all.size, (now.y - was.y) / all.size, other ? gap(now) / gap(was) : 1);
  };
  const up = (e: PointerEvent) => { fingers.current.delete(e.pointerId); };
  const done = () => {
    const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = SIZE; if (!g || !nat || !img.current) return onError('这张照片打不开，换一张试试'); const side = least / at.z;
    // 透明的地方不要变成黑的
    g.fillStyle = '#fff'; g.fillRect(0, 0, SIZE, SIZE); g.imageSmoothingQuality = 'high';
    try { g.drawImage(img.current, at.x * nat.w - side / 2, at.y * nat.h - side / 2, side, side, 0, 0, SIZE, SIZE); for (const q of [.86, .7, .5]) { const photo = c.toDataURL('image/jpeg', q); if (photo.startsWith('data:image/jpeg') && photo.length <= MAX_PHOTO) return onDone({ photo }); } } catch { /* 下面说 */ }
    onError('这张照片处理不了，换一张试试');
  };
  const k = nat ? VIEW * at.z / least : 0;
  return <div className="mebody mecrop">
    <div className="cropbox ph-own" role="group" aria-label="拖动照片，用方向键也能挪" tabIndex={0} style={{ width: VIEW, height: VIEW }}
      onPointerDown={e => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); if (fingers.current.size < 2) fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); }} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}
      onWheel={e => { drag(0, 0, Math.exp(-e.deltaY / 500)); }} onKeyDown={e => { const d = { ArrowLeft: [8, 0], ArrowRight: [-8, 0], ArrowUp: [0, 8], ArrowDown: [0, -8] }[e.key]; if (d) { e.preventDefault(); drag(d[0]!, d[1]!); } }}>
      {url && <img ref={img} src={url} alt="" draggable={false} style={(nat ? { width: nat.w * k, height: nat.h * k, transform: `translate(${VIEW / 2 - at.x * nat.w * k}px, ${VIEW / 2 - at.y * nat.h * k}px)` } : { opacity: 0 }) as CSSProperties} onLoad={e => setNat({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} onError={() => onError('这张照片打不开，换一张试试')} />}
    </div>
    <label className="cropzoom">大小<input type="range" className="ph-own" min={1} max={MOST} step={.01} value={at.z} onChange={e => { const z = Number(e.target.value); setAt(p => fit({ ...p, z })); }} /></label>
    <div className="mego"><button type="button" className="b text line" onClick={() => onDone(null)}>取消</button><button type="button" className="primary" disabled={!nat} onClick={done}>用这张</button></div>
  </div>;
}
