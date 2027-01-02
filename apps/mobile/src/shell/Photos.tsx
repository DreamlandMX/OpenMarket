import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { pictureUrl } from '../../../web/src/chart/pictures.ts';
import { APK } from '../apk.ts';
import { canShare, nextShare, savePicture } from './picture.ts';
import { Line, Sheet } from './ui.tsx';

const android = APK || /Android/.test(navigator.userAgent), FROM = '/api/images/';
/** 里面的图片点了放大，能存到手机或者分享；放图片时安卓先问拍照还是从相册选（苹果自己会问） */
export function Photos({ children }: { children: ReactNode }) {
  const [id, setId] = useState<string>(), [asking, setAsking] = useState<HTMLInputElement>(), sure = useRef(false);
  const click = (e: MouseEvent) => {
    const el = e.target as HTMLElement; if (el.closest('.ph-photo')) return;
    if (android && el instanceof HTMLInputElement && el.type === 'file' && el.accept.startsWith('image')) { if (sure.current) { sure.current = false; return; } e.preventDefault(); e.stopPropagation(); setAsking(el); return; }
    const from = el.closest<HTMLImageElement>('.j-shots img,.j-doc img')?.dataset.from ?? el.closest('a.save')?.getAttribute('href'); if (!from?.startsWith(FROM)) return; e.preventDefault(); e.stopPropagation(); setId(from.slice(FROM.length));
  };
  const take = (shoot: boolean) => { const el = asking!; setAsking(undefined); if (shoot) el.setAttribute('capture', 'environment'); else el.removeAttribute('capture'); sure.current = true; el.click(); };
  return <div className="ph-photos" onClickCapture={click}>{children}{asking && createPortal(<Sheet title="放图片" kind="ph-photo" onClose={() => setAsking(undefined)}><div className="ph-scroll"><div className="ph-card"><Line icon="camera" name="拍一张" onClick={() => take(true)} /><Line icon="photo" name="从相册选" onClick={() => take(false)} /></div><p className="ph-note">图片只存在这台手机里，不同步，也不在备份文件里。</p></div></Sheet>, document.body)}{id && createPortal(<Look id={id} onClose={() => setId(undefined)} />, document.body)}</div>;
}
/** 相册认得的格式 */
async function asPng(id: string): Promise<Blob> {
  const r = await fetch(pictureUrl(id)); if (!r.ok) throw new Error('图片在另一台设备上'); const b = await createImageBitmap(await r.blob()), c = document.createElement('canvas'); c.width = b.width; c.height = b.height; c.getContext('2d')!.drawImage(b, 0, 0); b.close();
  return new Promise((ok, no) => c.toBlob(x => x ? ok(x) : no(new Error('图片没有处理成，换一张试试')), 'image/png'));
}
function Look({ id, onClose }: { id: string; onClose: () => void }) {
  // 先准备好。点了分享再去做，浏览器会说这不是用户点的
  const [png, setPng] = useState<Blob>(), [note, setNote] = useState(''); useEffect(() => { asPng(id).then(setPng, (e: Error) => setNote(e.message)); }, [id]);
  const give = (share: boolean) => { if (!png) return; if (share) nextShare(); setNote(''); savePicture(Promise.resolve(png), `OpenMarket-${id.slice(0, 8)}.png`).then(setNote, (e: Error) => setNote(e.message)); };
  return <Sheet title="看图片" tall kind="ph-photo ph-look" onClose={onClose}><div className="ph-lookat"><img src={pictureUrl(id)} alt="放大的图片" /></div><div className="ph-foot">{note && <p className="ph-note" role="status">{note}</p>}<div className="ph-pair"><button type="button" className="ph-second" disabled={!png} onClick={() => give(false)}>存到手机</button>{canShare && <button type="button" className="ph-main" disabled={!png} onClick={() => give(true)}>分享</button>}</div></div></Sheet>;
}
