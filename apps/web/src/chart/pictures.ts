import { registerFigure, registerOverlay } from 'klinecharts';
import { isImageId } from '@om/shared';
import { common, label, type Look } from './overlays.ts';

/** width 是透明度档位 */
export const OPACITY = [1, 0.75, 0.5, 0.25] as const;
type Got = { image: HTMLImageElement; state: 'wait' | 'ready' | 'lost' };
const held = new Map<string, Got>(), listeners = new Set<() => void>();
/** 图片读到或读不到时说一声，好重画 */
export const onPicture = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const pictureUrl = (id: string) => `/api/images/${id}`;
function picture(id: string | undefined): Got | null {
  if (!isImageId(id) || typeof Image === 'undefined') return null;
  let got = held.get(id); if (got) return got;
  const image = new Image(), done = (state: Got['state']) => () => { got!.state = state; listeners.forEach(f => f()); /* 没读到的下次重画再试，别的时候服务可能就好了 */ if (state === 'lost') setTimeout(() => held.delete(id), 5000); };
  held.set(id, got = { image, state: 'wait' }); image.onload = done('ready'); image.onerror = done('lost'); image.src = pictureUrl(id); return got;
}
/** 在框里放得下的最大尺寸，居中，不变形 */
export function contain(w: number, h: number, box: { x: number; y: number; width: number; height: number }) {
  const s = Math.min(box.width / w, box.height / h); return { x: box.x + (box.width - w * s) / 2, y: box.y + (box.height - h * s) / 2, width: w * s, height: h * s };
}

interface Place { x: number; y: number; width: number; height: number; image?: HTMLImageElement }
registerFigure<Place, { alpha: number }>({
  name: 'om_picture',
  draw: (ctx, { image, x, y, width, height }, { alpha }) => { if (!image) return; ctx.save(); ctx.globalAlpha = alpha; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(image, x, y, width, height); ctx.restore(); },
  checkEventOn: (p, { x, y, width, height }) => p.x >= x && p.x <= x + width && p.y >= y && p.y <= y + height,
});
registerOverlay<Look>({
  ...common('image'), needDefaultXAxisFigure: false, needDefaultYAxisFigure: false,
  createPointFigures: ({ overlay, coordinates: [a, b] }) => {
    if (!a || !b) return []; const look = overlay.extendData, got = picture(look.image), box = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) };
    if (got?.state === 'ready' && box.width && box.height) return [{ type: 'om_picture', attrs: { image: got.image, ...contain(got.image.naturalWidth, got.image.naturalHeight, box) }, styles: { alpha: OPACITY[look.width - 1] ?? 1 } }];
    return [{ type: 'rect', attrs: box, styles: { style: 'stroke_fill', color: 'transparent', borderColor: look.color, borderSize: 1 } }, label(box.x + 4, box.y + 14, got?.state === 'lost' ? '图片找不到了' : '正在读图片', look.ink)];
  },
});
